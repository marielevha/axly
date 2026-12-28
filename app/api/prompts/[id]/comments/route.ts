import { paginateQuery } from '@/lib/paginated-query';
import type { Pagination } from '@/lib/pagination';
import { publicIdentityJson } from '@/lib/public-identity';
import { applyDisplayNames } from '@/lib/display-names';

import { translate } from "@/lib/translations";
import { promptAccessResponse } from '@/lib/prompt-access';
import { NextResponse } from "next/server";
import { requireVerifiedEmail } from '@/lib/auth/verification';
import { db } from "@/lib/db";
import { comments, notifications, activities } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { getCurrentUser, getRequestLang, errText, refreshBadges } from "@/lib/server-user";
import { toIso } from "@/lib/queries";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

interface CommentRow {
  id: string;
  parent_id: string | null;
  body: string;
  mentions: string[];
  author_email: string;
  author_name: string;
  created_at: Date;
  edited_at: Date | null;
}

async function loadThread(promptId: string, viewerEmail: string | null, req: Request) {
  let pagination: Pagination | undefined;
  let selected = sql``;
  let cte = sql``;
  let totalComments: number | undefined;
  if (new URL(req.url).searchParams.has('page')) {
    const roots = await paginateQuery<{id:string}>(sql`SELECT id FROM comments WHERE prompt_id=${promptId} AND parent_id IS NULL ORDER BY created_at ASC,id`,req,'comments');
    pagination = roots.pagination;
    const count = await db.execute<{total:number}>(sql`SELECT count(*)::int AS total FROM comments WHERE prompt_id=${promptId}`);
    totalComments = Number(count.rows[0]?.total ?? 0);
    const ids = roots.rows.map(r=>r.id);
    cte = sql`WITH RECURSIVE selected_thread(id) AS (
      SELECT id FROM comments WHERE prompt_id=${promptId} AND ${ids.length ? sql`id IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)})` : sql`false`}
      UNION ALL SELECT child.id FROM comments child JOIN selected_thread parent ON child.parent_id=parent.id WHERE child.prompt_id=${promptId}
    )`;
    selected = sql`AND c.id IN (SELECT id FROM selected_thread)`;
  }
  const rows = await db.execute<{
    id: string;
    parent_id: string | null;
    body: string;
    mentions: string[];
    author_email: string;
    author_name: string;
    created_at: Date;
    edited_at: Date | null;
    reactions: { emoji: string; users: string[] }[];
  }>(sql`
    ${cte}
    SELECT c.id, c.parent_id, c.body, c.mentions, c.author_email, c.author_name, c.created_at, c.edited_at,
      COALESCE(
        (SELECT json_agg(json_build_object('emoji', x.emoji, 'users', x.users))
         FROM (
           SELECT cr.emoji, array_agg(cr.user_email ORDER BY cr.user_email) AS users
           FROM (SELECT * FROM comment_reactions WHERE comment_id IN (SELECT id FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL))) cr WHERE cr.comment_id = c.id GROUP BY cr.emoji
         ) x),
        '[]'::json
      ) AS reactions
    FROM (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c
    WHERE c.prompt_id = ${promptId} ${selected}
    ORDER BY c.created_at ASC,c.id
  `);

  const map = new Map<
    string,
    {
      id: string;
      parentId: string | null;
      body: string;
      mentions: string[];
      authorEmail: string;
      authorName: string;
      createdAt: string;
      editedAt: string | null;
      isMine: boolean;
      reactions: { emoji: string; count: number; mine: boolean }[];
      replies: unknown[];
    }
  >();
  for (const r of await applyDisplayNames(rows.rows, 'author_email', 'author_name')) {
    map.set(r.id, {
      id: r.id,
      parentId: r.parent_id,
      body: r.body,
      mentions: r.mentions ?? [],
      authorEmail: r.author_email,
      authorName: r.author_name,
      createdAt: toIso(r.created_at),
      editedAt: r.edited_at ? toIso(r.edited_at) : null,
      isMine: viewerEmail === r.author_email,
      reactions: (r.reactions ?? []).map((x) => ({
        emoji: x.emoji,
        count: x.users.length,
        mine: viewerEmail !== null && x.users.includes(viewerEmail),
      })),
      replies: [],
    });
  }
  const roots: unknown[] = [];
  for (const c of map.values()) {
    if (c.parentId && map.has(c.parentId)) map.get(c.parentId)!.replies.push(c);
    else roots.push(c);
  }
  return { comments: roots, pagination, totalComments };
}

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  const result = await loadThread(id, user?.email ?? null, req);
  return publicIdentityJson(req, { ...result }, { headers: { "cache-control": "no-store" } });
}

interface CommentBody {
  body?: string;
  parentId?: string | null;
  mentions?: string[];
}

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  const user = await getCurrentUser(req);
  if (!user) return NextResponse.json({ error: errText(req, "prompts.id.comments.sign.in.to.comment") }, { status: 401 });
  const unverified = await requireVerifiedEmail(req, user.email, "comment.create");
  if (unverified) return unverified;
  const b = (await req.json()) as CommentBody;
  const body = (b.body ?? "").trim();
  if (!body) return NextResponse.json({ error: errText(req, "comments.id.comment.cannot.be.empty") }, { status: 400 });
  if (body.length > 1500) return NextResponse.json({ error: errText(req, "prompts.id.comments.comment.is.too.long.1500.max") }, { status: 400 });

  // extract @mentions
  const mentions = Array.from(body.matchAll(/@([a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+|[\wÀ-ÿ'-]+)/g))
    .map((m) => m[1])
    .slice(0, 5);

  // a reply must target an existing comment of the same prompt
  let parentAuthorEmail: string | null = null;
  let parentId: string | null = null;
  if (b.parentId) {
    if (!/^[0-9a-f-]{36}$/i.test(b.parentId)) {
      return NextResponse.json({ error: errText(req, "comments.id.comment.not.found") }, { status: 404 });
    }
    const parent = await db.execute<{ author_email: string }>(
      sql`SELECT author_email FROM (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) comments WHERE id = ${b.parentId}::uuid AND prompt_id = ${id}`,
    );
    if (!parent.rows[0]) {
      return NextResponse.json({ error: errText(req, "prompts.id.comments.the.comment.you.are.replying.to.no.longer") }, { status: 404 });
    }
    parentAuthorEmail = parent.rows[0].author_email;
    parentId = b.parentId;
  }

  const [row] = await db
    .insert(comments)
    .values({
      promptId: id,
      parentId,
      body,
      mentions,
      authorEmail: user.email,
      authorName: user.name,
    })
    .returning({ id: comments.id });

  await db.insert(activities).values({
    type: "comment",
    actorEmail: user.email,
    actorName: user.name,
    promptId: id,
    promptTitle: "",
    detail: b.parentId ? "replied to a comment" : "commented on a prompt",
  });

  // notify mentioned users + prompt author
  const [promptRow] = await db.execute<{ author_email: string; title: string }>(
    sql`SELECT author_email, title FROM (SELECT * FROM prompts WHERE deleted_at IS NULL) prompts WHERE id = ${id}`,
  ).then((r) => r.rows);
  const lang = getRequestLang(req);
  if (promptRow) {
    // one notification per person and comment: reply > prompt author > mention
    const notified = new Set<string>([user.email]);
    if (parentAuthorEmail && !notified.has(parentAuthorEmail)) {
      notified.add(parentAuthorEmail);
      await db.insert(notifications).values({
        userEmail: parentAuthorEmail,
        type: "comment",
        title: translate(lang, "prompts.id.comments.replied.to.your.comment", { name: user.name }),
        body:
          translate(lang, "prompts.id.comments.message", { title: promptRow.title, slice080: body.slice(0, 80) }),
        promptId: id,
      });
    }
    if (!notified.has(promptRow.author_email)) {
      notified.add(promptRow.author_email);
      await db.insert(notifications).values({
        userEmail: promptRow.author_email,
        type: "comment",
        title: translate(lang, "prompts.id.comments.commented.on.your.prompt", { name: user.name }),
        body:
          translate(lang, "prompts.id.comments.message", { title: promptRow.title, slice080: body.slice(0, 80) }),
        promptId: id,
      });
    }
    // resolve mentions to real profiles by name or email prefix
    if (mentions.length > 0) {
      const mentioned = await db.execute<{ email: string }>(sql`
        SELECT email FROM profiles
        WHERE ${sql.join(
          mentions.map((m) => sql`lower(name) LIKE ${`%${m.toLowerCase()}%`} OR lower(split_part(email, '@', 1)) = ${m.toLowerCase()}`),
          sql` OR `,
        )}
      `);
      for (const m of mentioned.rows) {
        if (!notified.has(m.email)) {
          notified.add(m.email);
          await db.insert(notifications).values({
            userEmail: m.email,
            type: "mention",
            title: translate(lang, "prompts.id.comments.mentioned.you", { name: user.name }),
            body: translate(lang, "prompts.id.comments.message.ba82cc", { slice090: body.slice(0, 90) }),
            promptId: id,
          });
        }
      }
    }
  }

  // badge: comments count towards "Knowledge Builder"
  await refreshBadges(user.email, { lang });

  const result = await loadThread(id, user.email, req);
  return publicIdentityJson(req, { ok: true, ...result }, { status: 201 });
}
