import { adminGate } from "@/lib/admin-server";
import { line, text } from "@/lib/dialect";
import { featureFromRow, isCat, isLat, isLon, isPath, isStatus, MAP_LIMITS, SHIPPED_ID } from "@/lib/map-features";
import { MAP_PLACES } from "@/lib/map-places";
import { mapFailure } from "@/lib/map-server";
import { failure, json, sbHeaders, UUID, type Row } from "@/lib/server-guard";

// POST /api/admin/map  (admins only; see src/lib/map-features.ts)  move, rename, hide and add places and roads on the public map.
const LIST_PAGE = 1000; // Supabase returns at most this many rows per request
const LIST_PAGES = 3;

const bad = () => json({ error: "bad_fields" }, 400);
const missing = () => json({ error: "not_found" }, 404);

// The four texts both kinds share, cleaned; null when one is not a string or too long, or both names are empty.
function textsOf(f: Row): Row | null {
  if ([f.nameFa, f.nameEn, f.noteFa, f.noteEn].some((v) => typeof v !== "string")) return null;
  const t = { name_fa: line(f.nameFa), name_en: line(f.nameEn), note_fa: text(f.noteFa), note_en: text(f.noteEn) };
  if ((!t.name_fa && !t.name_en) || t.name_fa.length > MAP_LIMITS.name || t.name_en.length > MAP_LIMITS.name || t.note_fa.length > MAP_LIMITS.note || t.note_en.length > MAP_LIMITS.note) return null;
  return t;
}

export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb, user, body: b } = ctx;
  const headers = sbHeaders(sb);
  const table = `${sb.url}/rest/v1/map_features`;
  const writeHeaders = (prefer = "return=representation") => ({ ...headers, "Content-Type": "application/json", Prefer: prefer });
  const author = user.id || null; // null for the admin API key
  // Insert, or replace the row with the same id (only the columns sent are changed).
  const upsert = (row: Row) => fetch(`${table}?on_conflict=id`, { method: "POST", headers: writeHeaders("resolution=merge-duplicates,return=representation"), body: JSON.stringify(row), cache: "no-store" });
  try {
    if (b.action === "list") {
      const rows: Row[] = [];
      for (let page = 0; page < LIST_PAGES; page++) {
        const res = await fetch(`${table}?select=*&order=created_at.asc,id.asc&limit=${LIST_PAGE}&offset=${page * LIST_PAGE}`, { headers, cache: "no-store" });
        if (!res.ok) return mapFailure("admin_map_list", res);
        const part = (await res.json()) as Row[];
        rows.push(...part);
        if (part.length < LIST_PAGE) break;
      }
      return json({ ok: true, features: rows.map(featureFromRow) });
    }

    if (b.action === "save_place" || b.action === "save_road") {
      const kind = b.action === "save_place" ? "place" : "road";
      const f = b.fields && typeof b.fields === "object" && !Array.isArray(b.fields) ? (b.fields as Row) : null;
      if (!f) return bad();
      const texts = textsOf(f);
      if (!texts) return bad();
      let shape: Row;
      if (kind === "place") {
        if (!isCat(f.cat) || !isStatus(f.status) || !isLat(f.lat) || !isLon(f.lon)) return bad();
        shape = { cat: f.cat, status: f.status, lat: f.lat, lon: f.lon, path: null };
      } else {
        if (!isPath(f.path)) return bad();
        shape = { cat: "area", status: "confirmed", lat: null, lon: null, path: f.path };
      }
      const row: Row = { kind, ...texts, ...shape, hidden: false, author_id: author };

      const given = b.id === undefined || b.id === null || b.id === "" ? null : b.id;
      let res: Response;
      if (given === null) {
        const cr = await fetch(`${table}?select=id`, { headers: { ...headers, Prefer: "count=exact", Range: "0-0" }, cache: "no-store" });
        if (!cr.ok) return mapFailure("admin_map_count", cr);
        if ((Number(cr.headers.get("content-range")?.split("/")[1] ?? 0) || 0) >= MAP_LIMITS.features) return json({ error: "too_many" }, 400);
        res = await fetch(table, { method: "POST", headers: writeHeaders(), body: JSON.stringify({ id: crypto.randomUUID(), ...row }), cache: "no-store" });
      } else if (typeof given === "string" && SHIPPED_ID.test(given)) {
        // Shipped ids are places only, and only ids that exist in map-places.ts.
        if (kind !== "place" || !MAP_PLACES.some((p) => p.id === given)) return missing();
        res = await upsert({ id: given, ...row });
      } else {
        if (typeof given !== "string" || !UUID.test(given)) return missing();
        res = await fetch(`${table}?id=eq.${given}&kind=eq.${kind}`, { method: "PATCH", headers: writeHeaders(), body: JSON.stringify(row), cache: "no-store" });
      }
      if (!res.ok) return mapFailure(`admin_map_${b.action}`, res);
      const saved = ((await res.json()) as Row[])[0];
      if (!saved) return given === null ? failure("admin_map_save_empty") : missing();
      return json({ ok: true, feature: featureFromRow(saved) });
    }

    if (b.action !== "delete" && b.action !== "restore") return json({ error: "bad_action" }, 400);
    const id = typeof b.id === "string" ? b.id : "";
    const shipped = SHIPPED_ID.test(id);
    if (shipped ? !MAP_PLACES.some((p) => p.id === id) : b.action === "restore" || !UUID.test(id)) return missing();

    // A shipped place is part of the code, so "delete" keeps a row that hides it.
    if (b.action === "delete" && shipped) {
      const res = await upsert({ id, kind: "place", hidden: true, author_id: author });
      if (!res.ok) return mapFailure("admin_map_hide", res);
      return json({ ok: true });
    }
    const res = await fetch(`${table}?id=eq.${id}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
    if (!res.ok) return mapFailure(`admin_map_${b.action}`, res);
    // restore of a place nobody changed is already done; deleting an admin-made row that is not there is 404
    if (!((await res.json()) as Row[]).length && b.action === "delete") return missing();
    return json({ ok: true });
  } catch (e) {
    return failure("admin_map_exception", undefined, e);
  }
}
