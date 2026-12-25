import { DIALECT_LIMITS, parseDialectInput } from "@/lib/dialect";
import { authenticate, failure, json, readBody, sbHeaders, UUID, type Row } from "@/lib/server-guard";
import { serverSupabase } from "@/lib/supabase";

// POST /api/dialect  (members only; see src/lib/dialect.ts)  add, change or delete your own word or sentence, and list your own ids.
// The author is always the verified login. No profile is required.
const writeHeaders = (h: Record<string, string>) => ({ ...h, "Content-Type": "application/json", Prefer: "return=representation" });
const MINE_PAGE = 1000; // Supabase returns at most this many rows per request
const MINE_PAGES = 20;

export async function POST(req: Request) {
  const sb = serverSupabase();
  if (!sb) return json({ error: "not_configured" }, 503);
  // The read-only "mine" lookup has its own hourly budget, so page visits never stop a member from adding. Peek on a copy of the body.
  const peek = (await req.clone().json().catch(() => null)) as { action?: unknown } | null;
  const auth = await authenticate(req, sb, peek?.action === "mine" ? "dialect_mine" : "dialect");
  if (auth instanceof Response) return auth;
  const b = await readBody(req);
  if (b instanceof Response) return b;
  const me = auth.user.id;
  const headers = sbHeaders(sb);
  const entries = `${sb.url}/rest/v1/dialect_entries`;
  try {
    if (b.action === "create") {
      const parsed = parseDialectInput(b);
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      // Every entry of the last 24 hours counts, deleted ones too.
      const since = encodeURIComponent(new Date(Date.now() - 86_400_000).toISOString());
      const cr = await fetch(`${entries}?select=id&author_id=eq.${me}&created_at=gte.${since}`, { headers: { ...headers, Prefer: "count=exact", Range: "0-0" }, cache: "no-store" });
      if (!cr.ok) return failure("dialect_count", cr);
      if ((Number(cr.headers.get("content-range")?.split("/")[1] ?? 0) || 0) >= DIALECT_LIMITS.perDay) return json({ error: "too_many_entries" }, 400);
      const res = await fetch(entries, { method: "POST", headers: writeHeaders(headers), body: JSON.stringify({ ...parsed.value, author_id: me }), cache: "no-store" });
      if (!res.ok) return failure("dialect_create", res);
      const row = ((await res.json()) as Row[])[0];
      if (!row) return failure("dialect_create_empty");
      return json({ ok: true, id: String(row.id) });
    }

    if (b.action === "update") {
      const id = typeof b.id === "string" ? b.id : "";
      if (!UUID.test(id)) return json({ error: "not_found" }, 404);
      const parsed = parseDialectInput(b);
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      // A changed entry has to be confirmed again.
      const res = await fetch(`${entries}?id=eq.${id}&author_id=eq.${me}&status=eq.ok`, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify({ ...parsed.value, confirmed: false }), cache: "no-store" });
      if (!res.ok) return failure("dialect_update", res);
      if (!((await res.json()) as Row[]).length) return json({ error: "not_found" }, 404);
      return json({ ok: true });
    }

    if (b.action === "delete") {
      const id = typeof b.id === "string" ? b.id : "";
      if (!UUID.test(id)) return json({ error: "not_found" }, 404);
      const res = await fetch(`${entries}?id=eq.${id}&author_id=eq.${me}`, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify({ status: "removed" }), cache: "no-store" });
      if (!res.ok) return failure("dialect_delete", res);
      if (!((await res.json()) as Row[]).length) return json({ error: "not_found" }, 404);
      return json({ ok: true });
    }

    if (b.action === "mine") {
      const ids: string[] = [];
      for (let page = 0; page < MINE_PAGES; page++) {
        const res = await fetch(`${entries}?select=id&author_id=eq.${me}&status=eq.ok&order=created_at.desc,id.asc&limit=${MINE_PAGE}&offset=${page * MINE_PAGE}`, { headers, cache: "no-store" });
        if (!res.ok) return failure("dialect_mine", res);
        const rows = (await res.json()) as Row[];
        ids.push(...rows.map((r) => String(r.id)));
        if (rows.length < MINE_PAGE) break;
      }
      return json({ ok: true, ids });
    }

    return json({ error: "bad_action" }, 400);
  } catch (e) {
    return failure("dialect_exception", undefined, e);
  }
}
