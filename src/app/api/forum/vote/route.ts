import { authenticate, failure, json, readBody, sbHeaders, UUID, type Row } from "@/lib/server-guard";
import { serverSupabase } from "@/lib/supabase";

// POST /api/forum/vote  (members only; see src/lib/forum.ts)  like / dislike a thread or a comment, and read your own votes and posts.
export async function POST(req: Request) {
  const sb = serverSupabase();
  if (!sb) return json({ error: "not_configured" }, 503);
  const auth = await authenticate(req, sb, "forum_vote");
  if (auth instanceof Response) return auth;
  const b = await readBody(req);
  if (b instanceof Response) return b;
  const me = auth.user.id;
  const headers = sbHeaders(sb);
  const votes = `${sb.url}/rest/v1/forum_votes`;
  try {
    if (b.action === "my_votes") {
      const pick = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 100) : []);
      const ids = [...pick(b.threadIds), ...pick(b.commentIds)];
      if (ids.length === 0) return json({ ok: true, votes: {} });
      const res = await fetch(`${votes}?select=target_id,value&user_id=eq.${me}&target_id=in.(${ids.join(",")})`, { headers, cache: "no-store" });
      if (!res.ok) return failure("forum_my_votes", res);
      const out: Record<string, number> = {};
      for (const r of (await res.json()) as Row[]) if (r.value === 1 || r.value === -1) out[String(r.target_id)] = r.value as number;
      return json({ ok: true, votes: out });
    }

    // Which of the conversation's posts are mine (the public views hide authors, so this is how an author finds their own to delete).
    if (b.action === "my_posts") {
      const threadId = typeof b.threadId === "string" ? b.threadId : "";
      if (!UUID.test(threadId)) return json({ error: "not_found" }, 404);
      const [tr, cr] = await Promise.all([
        fetch(`${sb.url}/rest/v1/forum_threads?select=id&id=eq.${threadId}&author_id=eq.${me}&status=eq.open&limit=1`, { headers, cache: "no-store" }),
        fetch(`${sb.url}/rest/v1/forum_comments?select=id&thread_id=eq.${threadId}&author_id=eq.${me}&status=eq.ok&limit=500`, { headers, cache: "no-store" }),
      ]);
      if (!tr.ok) return failure("forum_my_posts_thread", tr);
      if (!cr.ok) return failure("forum_my_posts_comments", cr);
      return json({ ok: true, thread: ((await tr.json()) as Row[]).length > 0, comments: ((await cr.json()) as Row[]).map((r) => String(r.id)) });
    }

    if (b.action === "vote") {
      const id = typeof b.id === "string" ? b.id : "";
      if (!UUID.test(id) || (b.target !== "thread" && b.target !== "comment")) return json({ error: "not_found" }, 404);
      if (b.value !== 1 && b.value !== -1 && b.value !== 0) return json({ error: "bad_vote" }, 400);
      const view = b.target === "thread" ? "public_forum_threads" : "public_forum_comments";
      // Only visible things can be voted on (an open thread, a comment that is shown).
      const vis = await fetch(`${sb.url}/rest/v1/${view}?select=id&id=eq.${id}&limit=1`, { headers, cache: "no-store" });
      if (!vis.ok) return failure("forum_vote_find", vis);
      if (!((await vis.json()) as Row[])[0]) return json({ error: "not_found" }, 404);
      if (b.value === 0) {
        const del = await fetch(`${votes}?user_id=eq.${me}&target_type=eq.${b.target}&target_id=eq.${id}`, { method: "DELETE", headers: { ...headers, Prefer: "return=minimal" }, cache: "no-store" });
        if (!del.ok) return failure("forum_vote_clear", del);
      } else {
        // One atomic upsert on the primary key: a double click or two fast clicks end with exactly one stored vote (the last one), never none.
        const ins = await fetch(`${votes}?on_conflict=user_id,target_type,target_id`, {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({ user_id: me, target_type: b.target, target_id: id, value: b.value }),
          cache: "no-store",
        });
        if (!ins.ok) return failure("forum_vote_insert", ins);
      }
      const cnt = await fetch(`${sb.url}/rest/v1/${view}?select=up,down&id=eq.${id}&limit=1`, { headers, cache: "no-store" });
      if (!cnt.ok) return failure("forum_vote_counts", cnt);
      const row = ((await cnt.json()) as Row[])[0] ?? {};
      return json({ ok: true, up: Number(row.up) || 0, down: Number(row.down) || 0, myVote: b.value });
    }

    return json({ error: "bad_action" }, 400);
  } catch (e) {
    return failure("forum_vote_exception", undefined, e);
  }
}
