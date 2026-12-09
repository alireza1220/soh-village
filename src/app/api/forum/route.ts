import { FORUM_LIMITS, parseCommentInput, parseThreadInput } from "@/lib/forum";
import { authenticate, failure, json, readBody, sbHeaders, UUID, type Row } from "@/lib/server-guard";
import { serverSupabase } from "@/lib/supabase";

// POST /api/forum  (members only; see src/lib/forum.ts)  start a thread, comment, delete your own. The author is always the verified login.
const writeHeaders = (h: Record<string, string>) => ({ ...h, "Content-Type": "application/json", Prefer: "return=representation" });

export async function POST(req: Request) {
  const sb = serverSupabase();
  if (!sb) return json({ error: "not_configured" }, 503);
  const auth = await authenticate(req, sb, "forum_post");
  if (auth instanceof Response) return auth;
  const b = await readBody(req);
  if (b instanceof Response) return b;
  const me = auth.user.id;
  const headers = sbHeaders(sb);
  const threads = `${sb.url}/rest/v1/forum_threads`;
  const comments = `${sb.url}/rest/v1/forum_comments`;
  try {
    if (b.action === "thread_create") {
      const parsed = parseThreadInput(b);
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      const since = encodeURIComponent(new Date(Date.now() - 86_400_000).toISOString());
      const cr = await fetch(`${threads}?select=id&author_id=eq.${me}&created_at=gte.${since}`, { headers: { ...headers, Prefer: "count=exact", Range: "0-0" }, cache: "no-store" });
      if (!cr.ok) return failure("forum_thread_count", cr);
      if ((Number(cr.headers.get("content-range")?.split("/")[1] ?? 0) || 0) >= FORUM_LIMITS.threadsPerDay) return json({ error: "too_many_threads" }, 400);
      const res = await fetch(threads, { method: "POST", headers: writeHeaders(headers), body: JSON.stringify({ ...parsed.value, author_id: me }), cache: "no-store" });
      if (!res.ok) return failure("forum_thread_create", res);
      const row = ((await res.json()) as Row[])[0];
      if (!row) return failure("forum_thread_create_empty");
      return json({ ok: true, id: String(row.id) });
    }

    if (b.action === "comment_create") {
      const threadId = typeof b.threadId === "string" ? b.threadId : "";
      if (!UUID.test(threadId)) return json({ error: "not_found" }, 404);
      const parsed = parseCommentInput(b);
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      const tr = await fetch(`${threads}?select=id,status,locked&id=eq.${threadId}&limit=1`, { headers, cache: "no-store" });
      if (!tr.ok) return failure("forum_comment_thread", tr);
      const t = ((await tr.json()) as Row[])[0];
      if (!t || t.status !== "open") return json({ error: "not_found" }, 404);
      if (t.locked === true) return json({ error: "thread_locked" }, 400);
      const nc = await fetch(`${comments}?select=id&thread_id=eq.${threadId}`, { headers: { ...headers, Prefer: "count=exact", Range: "0-0" }, cache: "no-store" });
      if (!nc.ok) return failure("forum_comment_count", nc);
      if ((Number(nc.headers.get("content-range")?.split("/")[1] ?? 0) || 0) >= FORUM_LIMITS.commentsPerThread) return json({ error: "thread_full" }, 400);
      const res = await fetch(comments, { method: "POST", headers: writeHeaders(headers), body: JSON.stringify({ thread_id: threadId, author_id: me, body: parsed.body }), cache: "no-store" });
      if (!res.ok) return failure("forum_comment_create", res);
      const row = ((await res.json()) as Row[])[0];
      if (!row) return failure("forum_comment_create_empty");
      // The thread moves to the top of "latest" (best effort: the comment is already saved).
      await fetch(`${threads}?id=eq.${threadId}`, { method: "PATCH", headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ last_activity_at: new Date().toISOString() }), cache: "no-store" }).catch(() => undefined);
      return json({ ok: true, id: String(row.id) });
    }

    if (b.action === "delete") {
      const id = typeof b.id === "string" ? b.id : "";
      if (!UUID.test(id) || (b.target !== "thread" && b.target !== "comment")) return json({ error: "not_found" }, 404);
      const url = `${b.target === "thread" ? threads : comments}?id=eq.${id}&author_id=eq.${me}`;
      const res = await fetch(url, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify({ status: "removed" }), cache: "no-store" });
      if (!res.ok) return failure("forum_delete", res);
      if (!((await res.json()) as Row[]).length) return json({ error: "not_found" }, 404);
      return json({ ok: true });
    }

    return json({ error: "bad_action" }, 400);
  } catch (e) {
    return failure("forum_exception", undefined, e);
  }
}
