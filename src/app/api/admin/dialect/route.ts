import { adminGate, likeValue, offsetOf, PAGE_SIZE, postersFor, queryOf, totalOf } from "@/lib/admin-server";
import { dialectFromRow, type AdminDialectEntry } from "@/lib/dialect";
import { failure, json, sbHeaders, UUID, type Row } from "@/lib/server-guard";

// POST /api/admin/dialect  (admins only; see src/lib/dialect.ts)  confirm, hide, restore or delete words and sentences, removed ones included.
const SEARCHED = ["soh", "meaning_fa", "meaning_en", "note", "told_by"];

export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb, body: b } = ctx;
  const headers = sbHeaders(sb);
  const entries = `${sb.url}/rest/v1/dialect_entries`;
  try {
    // Rows with the contributor's full name (admins only). A Response means the name lookup failed.
    const out = async (rows: Row[]): Promise<AdminDialectEntry[] | Response> => {
      const posters = await postersFor(sb, rows.map((r) => r.author_id));
      if (posters instanceof Response) return posters;
      return rows.map((r) => {
        const authorId = typeof r.author_id === "string" ? r.author_id : null;
        const p = authorId ? posters.get(authorId) : undefined;
        return { ...dialectFromRow(r), status: r.status === "removed" ? "removed" : "ok", authorName: p ? `${p.firstName} ${p.familyName}`.trim() : "", authorId, updatedAt: String(r.updated_at ?? "") };
      });
    };

    if (b.action === "list") {
      const status = b.status === undefined || b.status === null ? "all" : b.status;
      if (status !== "all" && status !== "ok" && status !== "removed") return json({ error: "bad_status" }, 400);
      let filter = status === "all" ? "" : `&status=eq.${status}`;
      const q = queryOf(b.q);
      if (q) filter += `&or=${encodeURIComponent(`(${SEARCHED.map((c) => `${c}.ilike.${likeValue(q)}`).join(",")})`)}`;
      const res = await fetch(`${entries}?select=*${filter}&order=created_at.desc,id.asc&limit=${PAGE_SIZE}&offset=${offsetOf(b.offset)}`, { headers: { ...headers, Prefer: "count=exact" }, cache: "no-store" });
      if (!res.ok) return failure("admin_dialect_list", res);
      const list = await out((await res.json()) as Row[]);
      if (list instanceof Response) return list;
      return json({ ok: true, entries: list, total: totalOf(res) });
    }

    if (b.action !== "set" && b.action !== "delete") return json({ error: "bad_action" }, 400);
    const id = typeof b.id === "string" ? b.id : "";
    if (!UUID.test(id)) return json({ error: "not_found" }, 404);

    if (b.action === "set") {
      const f = b.fields && typeof b.fields === "object" && !Array.isArray(b.fields) ? (b.fields as Record<string, unknown>) : null;
      if (!f) return json({ error: "bad_fields" }, 400);
      const patch: Row = {};
      if (f.status !== undefined) { if (f.status !== "ok" && f.status !== "removed") return json({ error: "bad_status" }, 400); patch.status = f.status; }
      if (f.confirmed !== undefined) { if (typeof f.confirmed !== "boolean") return json({ error: "bad_fields" }, 400); patch.confirmed = f.confirmed; }
      if (Object.keys(patch).length === 0) return json({ error: "bad_fields" }, 400);
      // Confirming is for the text the admin has read: with seenUpdatedAt, an entry changed since then is left alone.
      let unchanged = "";
      if (patch.confirmed === true && b.seenUpdatedAt !== undefined) {
        const seen = typeof b.seenUpdatedAt === "string" ? b.seenUpdatedAt : "";
        if (seen.length > 40 || Number.isNaN(Date.parse(seen))) return json({ error: "bad_fields" }, 400);
        unchanged = `&updated_at=eq.${encodeURIComponent(seen)}`;
      }
      const res = await fetch(`${entries}?id=eq.${id}${unchanged}`, { method: "PATCH", headers: { ...headers, "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(patch), cache: "no-store" });
      if (!res.ok) return failure("admin_dialect_set", res);
      const list = await out((await res.json()) as Row[]);
      if (list instanceof Response) return list;
      if (!list[0]) {
        if (!unchanged) return json({ error: "not_found" }, 404);
        const cur = await fetch(`${entries}?select=*&id=eq.${id}&limit=1`, { headers, cache: "no-store" });
        if (!cur.ok) return failure("admin_dialect_current", cur);
        const now = await out((await cur.json()) as Row[]);
        if (now instanceof Response) return now;
        return now[0] ? json({ error: "entry_changed", entry: now[0] }, 409) : json({ error: "not_found" }, 404);
      }
      return json({ ok: true, entry: list[0] });
    }

    // delete: for good
    const res = await fetch(`${entries}?id=eq.${id}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
    if (!res.ok) return failure("admin_dialect_delete", res);
    if (!((await res.json()) as Row[]).length) return json({ error: "not_found" }, 404);
    return json({ ok: true });
  } catch (e) {
    return failure("admin_dialect_exception", undefined, e);
  }
}
