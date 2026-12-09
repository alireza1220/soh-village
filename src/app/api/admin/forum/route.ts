import { adminGate, likeValue, offsetOf, PAGE_SIZE, postersFor, queryOf, totalOf } from "@/lib/admin-server";
import { isForumCategory, type AdminForumComment, type AdminForumThread } from "@/lib/forum";
import { failure, json, sbHeaders, UUID, type Row } from "@/lib/server-guard";

// POST /api/admin/forum  (admins only; see src/lib/forum.ts)  moderation: threads and comments, removed ones included.
const writeHeaders = (h: Record<string, string>) => ({ ...h, "Content-Type": "application/json", Prefer: "return=representation" });

export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb, body: b } = ctx;
  const headers = sbHeaders(sb);
  const threads = `${sb.url}/rest/v1/forum_threads`;
  const comments = `${sb.url}/rest/v1/forum_comments`;
  try {
    const nameOf = async (rows: Row[]) => {
      const posters = await postersFor(sb, rows.map((r) => r.author_id));
      if (posters instanceof Response) return posters;
      return (r: Row) => {
        const p = typeof r.author_id === "string" ? posters.get(r.author_id) : undefined;
        return p ? `${p.firstName} ${p.familyName}`.trim() : "";
      };
    };
    const threadOut = (r: Row, name: string, comments: number): AdminForumThread => ({
      id: String(r.id), category: isForumCategory(r.category) ? r.category : "other", title: String(r.title ?? ""), body: String(r.body ?? ""), status: r.status === "removed" ? "removed" : "open",
      pinned: r.pinned === true, locked: r.locked === true, createdAt: String(r.created_at ?? ""), lastActivityAt: String(r.last_activity_at ?? ""), authorName: name, authorId: typeof r.author_id === "string" ? r.author_id : null, comments,
    });
    const commentOut = (r: Row, name: string): AdminForumComment => ({
      id: String(r.id), threadId: String(r.thread_id), body: String(r.body ?? ""), status: r.status === "removed" ? "removed" : "ok", createdAt: String(r.created_at ?? ""), authorName: name, authorId: typeof r.author_id === "string" ? r.author_id : null,
    });

    if (b.action === "list") {
      const status = b.status === undefined || b.status === null ? "all" : b.status;
      if (status !== "all" && status !== "open" && status !== "removed") return json({ error: "bad_status" }, 400);
      let filter = status === "all" ? "" : `&status=eq.${status}`;
      const q = queryOf(b.q);
      if (q) filter += `&or=${encodeURIComponent(`(title.ilike.${likeValue(q)},body.ilike.${likeValue(q)})`)}`;
      const res = await fetch(`${threads}?select=*${filter}&order=last_activity_at.desc&limit=${PAGE_SIZE}&offset=${offsetOf(b.offset)}`, { headers: { ...headers, Prefer: "count=exact" }, cache: "no-store" });
      if (!res.ok) return failure("admin_forum_list", res);
      const rows = (await res.json()) as Row[];
      const nm = await nameOf(rows);
      if (nm instanceof Response) return nm;
      // One exact count per thread (a single big read would be cut at the server's row limit).
      const counts = new Map<string, number>();
      const cr = await Promise.all(rows.map(async (r) => {
        const res2 = await fetch(`${comments}?select=id&thread_id=eq.${String(r.id)}`, { headers: { ...headers, Prefer: "count=exact", Range: "0-0" }, cache: "no-store" });
        return { id: String(r.id), res: res2 };
      }));
      for (const { id, res: r2 } of cr) { if (!r2.ok) return failure("admin_forum_counts", r2); counts.set(id, totalOf(r2)); }
      return json({ ok: true, threads: rows.map((r) => threadOut(r, nm(r), counts.get(String(r.id)) ?? 0)), total: totalOf(res) });
    }

    if (b.action === "list_comments") {
      const threadId = typeof b.threadId === "string" ? b.threadId : "";
      if (!UUID.test(threadId)) return json({ error: "not_found" }, 404);
      const res = await fetch(`${comments}?select=*&thread_id=eq.${threadId}&order=created_at.asc&limit=500`, { headers, cache: "no-store" });
      if (!res.ok) return failure("admin_forum_comments", res);
      const rows = (await res.json()) as Row[];
      const nm = await nameOf(rows);
      if (nm instanceof Response) return nm;
      return json({ ok: true, comments: rows.map((r) => commentOut(r, nm(r))) });
    }

    if (!["set_thread", "delete_thread", "set_comment", "delete_comment"].includes(String(b.action))) return json({ error: "bad_action" }, 400);
    const id = typeof b.id === "string" ? b.id : "";
    if (!UUID.test(id)) return json({ error: "not_found" }, 404);

    if (b.action === "set_thread") {
      const f = b.fields && typeof b.fields === "object" && !Array.isArray(b.fields) ? (b.fields as Record<string, unknown>) : null;
      if (!f) return json({ error: "bad_fields" }, 400);
      const patch: Row = {};
      if (f.status !== undefined) { if (f.status !== "open" && f.status !== "removed") return json({ error: "bad_status" }, 400); patch.status = f.status; }
      for (const k of ["pinned", "locked"] as const) if (f[k] !== undefined) { if (typeof f[k] !== "boolean") return json({ error: "bad_fields" }, 400); patch[k] = f[k]; }
      if (Object.keys(patch).length === 0) return json({ error: "bad_fields" }, 400);
      const res = await fetch(`${threads}?id=eq.${id}`, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify(patch), cache: "no-store" });
      if (!res.ok) return failure("admin_forum_set_thread", res);
      const row = ((await res.json()) as Row[])[0];
      if (!row) return json({ error: "not_found" }, 404);
      const nm = await nameOf([row]);
      if (nm instanceof Response) return nm;
      return json({ ok: true, thread: threadOut(row, nm(row), 0) });
    }

    if (b.action === "delete_thread") {
      // Votes on the thread and on its comments go first (they have no foreign key), then the thread (its comments cascade).
      const cr = await fetch(`${comments}?select=id&thread_id=eq.${id}&limit=5000`, { headers, cache: "no-store" });
      const ids = cr.ok ? ((await cr.json()) as Row[]).map((r) => String(r.id)) : [];
      await fetch(`${sb.url}/rest/v1/forum_votes?target_type=eq.thread&target_id=eq.${id}`, { method: "DELETE", headers, cache: "no-store" }).catch(() => undefined);
      for (let i = 0; i < ids.length; i += 100) await fetch(`${sb.url}/rest/v1/forum_votes?target_type=eq.comment&target_id=in.(${ids.slice(i, i + 100).join(",")})`, { method: "DELETE", headers, cache: "no-store" }).catch(() => undefined);
      const res = await fetch(`${threads}?id=eq.${id}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
      if (!res.ok) return failure("admin_forum_delete_thread", res);
      if (!((await res.json()) as Row[]).length) return json({ error: "not_found" }, 404);
      return json({ ok: true });
    }

    if (b.action === "set_comment") {
      if (b.status !== "ok" && b.status !== "removed") return json({ error: "bad_status" }, 400);
      const res = await fetch(`${comments}?id=eq.${id}`, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify({ status: b.status }), cache: "no-store" });
      if (!res.ok) return failure("admin_forum_set_comment", res);
      const row = ((await res.json()) as Row[])[0];
      if (!row) return json({ error: "not_found" }, 404);
      const nm = await nameOf([row]);
      if (nm instanceof Response) return nm;
      return json({ ok: true, comment: commentOut(row, nm(row)) });
    }

    // delete_comment
    await fetch(`${sb.url}/rest/v1/forum_votes?target_type=eq.comment&target_id=eq.${id}`, { method: "DELETE", headers, cache: "no-store" }).catch(() => undefined);
    const res = await fetch(`${comments}?id=eq.${id}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
    if (!res.ok) return failure("admin_forum_delete_comment", res);
    if (!((await res.json()) as Row[]).length) return json({ error: "not_found" }, 404);
    return json({ ok: true });
  } catch (e) {
    return failure("admin_forum_exception", undefined, e);
  }
}
