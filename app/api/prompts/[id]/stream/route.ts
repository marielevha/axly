import { promptAccessResponse } from '@/lib/prompt-access';
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { getCurrentUser } from "@/lib/server-user";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** How often the server looks for new activity on this prompt. */
const CHECK_MS = 1500;
/** Keep-alive comment so proxies never close an idle stream. */
const HEARTBEAT_MS = 20_000;
/** Streams are recycled after a few minutes; EventSource reconnects on its own. */
const MAX_LIFETIME_MS = 5 * 60_000;

/**
 * GET /api/prompts/:id/stream — Server-Sent Events.
 * Emits `event: change` as soon as a review, comment or reaction on this prompt
 * is added, edited or removed. The client then refetches the prompt silently.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser(req);
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const accessDenied = await promptAccessResponse(req, id);
  if (accessDenied) return accessDenied;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const encoder = new TextEncoder();

  let closed = false;
  let checkTimer: ReturnType<typeof setInterval> | null = null;
  let beatTimer: ReturnType<typeof setInterval> | null = null;
  let lifeTimer: ReturnType<typeof setTimeout> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          stop();
        }
      };

      function stop() {
        if (closed) return;
        closed = true;
        if (checkTimer) clearInterval(checkTimer);
        if (beatTimer) clearInterval(beatTimer);
        if (lifeTimer) clearTimeout(lifeTimer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }

      let lastSignature: string | null = null;
      let checking = false;
      const check = async () => {
        if (closed || checking) return;
        checking = true;
        try {
          const res = await db.execute<{ sig: string }>(sql`
            SELECT concat_ws('|',
              (SELECT count(*) FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) reviews WHERE prompt_id = ${id}::uuid),
              (SELECT max(updated_at)::text FROM (SELECT * FROM reviews WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) reviews WHERE prompt_id = ${id}::uuid),
              (SELECT count(*) FROM (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) comments WHERE prompt_id = ${id}::uuid),
              (SELECT max(COALESCE(edited_at, created_at))::text FROM (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) comments WHERE prompt_id = ${id}::uuid),
              (SELECT count(*) FROM (SELECT * FROM comment_reactions WHERE comment_id IN (SELECT id FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL))) r JOIN (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c ON c.id = r.comment_id WHERE c.prompt_id = ${id}::uuid),
              (SELECT max(r.created_at)::text FROM (SELECT * FROM comment_reactions WHERE comment_id IN (SELECT id FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL))) r JOIN (SELECT * FROM comments WHERE prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL)) c ON c.id = r.comment_id WHERE c.prompt_id = ${id}::uuid)
            ) AS sig
          `);
          const signature = res.rows[0]?.sig ?? "";
          if (lastSignature !== null && signature !== lastSignature) {
            send(`event: change\ndata: {}\n\n`);
          }
          lastSignature = signature;
        } catch {
          /* transient DB error — next tick retries */
        } finally {
          checking = false;
        }
      };

      send(`retry: 3000\n\n`);
      await check(); // baseline, no event
      send(`event: ready\ndata: {}\n\n`);

      checkTimer = setInterval(check, CHECK_MS);
      beatTimer = setInterval(() => send(`: ping\n\n`), HEARTBEAT_MS);
      lifeTimer = setTimeout(stop, MAX_LIFETIME_MS);
      req.signal.addEventListener("abort", stop);
    },
    cancel() {
      closed = true;
      if (checkTimer) clearInterval(checkTimer);
      if (beatTimer) clearInterval(beatTimer);
      if (lifeTimer) clearTimeout(lifeTimer);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
