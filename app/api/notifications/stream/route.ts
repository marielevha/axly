import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { getCurrentUser } from "@/lib/server-user";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** How often the server looks for changes for this user (cheap indexed query). */
const CHECK_MS = 1500;
/** Keep-alive comment so proxies never close an idle stream. */
const HEARTBEAT_MS = 20_000;
/** Streams are recycled after a few minutes; EventSource reconnects on its own. */
const MAX_LIFETIME_MS = 5 * 60_000;

/**
 * GET /api/notifications/stream — Server-Sent Events.
 * Emits `event: change` as soon as the signed-in user's notifications change
 * (new notification, or something marked as read). The client then refetches
 * /api/notifications. Payload: { unread, latest }.
 */
export async function GET(req: Request) {
  const user = await getCurrentUser(req);
  if (!user) return new Response("Unauthorized", { status: 401 });
  const email = user.email;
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
          const res = await db.execute<{ total: number; unread: number; latest: string | null }>(sql`
            SELECT count(*)::int AS total,
                   count(*) FILTER (WHERE is_read = false)::int AS unread,
                   max(created_at)::text AS latest
            FROM (SELECT * FROM notifications WHERE (prompt_id IS NULL OR prompt_id IN (SELECT id FROM prompts WHERE deleted_at IS NULL))) notifications WHERE user_email = ${email}
          `);
          const row = res.rows[0];
          const signature = `${row?.total ?? 0}|${row?.unread ?? 0}|${row?.latest ?? ""}`;
          if (lastSignature !== null && signature !== lastSignature) {
            send(`event: change\ndata: ${JSON.stringify({ unread: row?.unread ?? 0 })}\n\n`);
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
