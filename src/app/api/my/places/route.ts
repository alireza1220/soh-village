import { line, text } from "@/lib/dialect";
import { isLat, isLon } from "@/lib/map-features";
import { mapFailure } from "@/lib/map-server";
import { MY_PLACES, type MyPlace } from "@/lib/my-places";
import { authenticate, failure, json, readBody, sbHeaders, UUID, type Row } from "@/lib/server-guard";
import { serverSupabase } from "@/lib/supabase";

// POST /api/my/places  (members only; see src/lib/my-places.ts)  list, add, change and delete your own places on the map.
// They are private: every read, change and delete is filtered by the verified login's id. No profile is required.
const writeHeaders = (h: Record<string, string>) => ({ ...h, "Content-Type": "application/json", Prefer: "return=representation" });

const toPlace = (r: Row): MyPlace => ({ id: String(r.id), name: String(r.name ?? ""), note: String(r.note ?? ""), lat: Number(r.lat), lon: Number(r.lon) });

export async function POST(req: Request) {
  const sb = serverSupabase();
  if (!sb) return json({ error: "not_configured" }, 503);
  // The read-only "list" has its own hourly budget, so visits to the map never stop a member from saving. Peek on a copy of the body.
  const peek = (await req.clone().json().catch(() => null)) as { action?: unknown } | null;
  const auth = await authenticate(req, sb, peek?.action === "list" ? "my_places_list" : "my_places");
  if (auth instanceof Response) return auth;
  const b = await readBody(req);
  if (b instanceof Response) return b;
  const me = auth.user.id;
  const headers = sbHeaders(sb);
  const places = `${sb.url}/rest/v1/user_places`;
  try {
    if (b.action === "list") {
      const res = await fetch(`${places}?select=*&user_id=eq.${me}&order=created_at.desc,id.asc&limit=1000`, { headers, cache: "no-store" });
      if (!res.ok) return mapFailure("my_places_list", res);
      return json({ ok: true, places: ((await res.json()) as Row[]).map(toPlace) });
    }

    if (b.action === "add") {
      const name = line(b.name);
      const note = b.note === undefined ? "" : typeof b.note === "string" ? text(b.note) : null;
      if (!name || name.length > MY_PLACES.name || note === null || note.length > MY_PLACES.note || !isLat(b.lat) || !isLon(b.lon)) return json({ error: "bad_fields" }, 400);
      const cr = await fetch(`${places}?select=id&user_id=eq.${me}`, { headers: { ...headers, Prefer: "count=exact", Range: "0-0" }, cache: "no-store" });
      if (!cr.ok) return mapFailure("my_places_count", cr);
      if ((Number(cr.headers.get("content-range")?.split("/")[1] ?? 0) || 0) >= MY_PLACES.max) return json({ error: "too_many" }, 400);
      const res = await fetch(places, { method: "POST", headers: writeHeaders(headers), body: JSON.stringify({ user_id: me, name, note, lat: b.lat, lon: b.lon }), cache: "no-store" });
      if (!res.ok) return mapFailure("my_places_add", res);
      const row = ((await res.json()) as Row[])[0];
      if (!row) return failure("my_places_add_empty");
      return json({ ok: true, place: toPlace(row) });
    }

    if (b.action === "update") {
      const id = typeof b.id === "string" ? b.id : "";
      if (!UUID.test(id)) return json({ error: "not_found" }, 404);
      const name = line(b.name);
      if (!name || name.length > MY_PLACES.name) return json({ error: "bad_fields" }, 400);
      // note, lat and lon are optional: what is not sent stays as it is.
      const patch: Row = { name };
      if (b.note !== undefined) {
        const note = typeof b.note === "string" ? text(b.note) : null;
        if (note === null || note.length > MY_PLACES.note) return json({ error: "bad_fields" }, 400);
        patch.note = note;
      }
      if (b.lat !== undefined) { if (!isLat(b.lat)) return json({ error: "bad_fields" }, 400); patch.lat = b.lat; }
      if (b.lon !== undefined) { if (!isLon(b.lon)) return json({ error: "bad_fields" }, 400); patch.lon = b.lon; }
      const res = await fetch(`${places}?id=eq.${id}&user_id=eq.${me}`, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify(patch), cache: "no-store" });
      if (!res.ok) return mapFailure("my_places_update", res);
      const row = ((await res.json()) as Row[])[0];
      if (!row) return json({ error: "not_found" }, 404);
      return json({ ok: true, place: toPlace(row) });
    }

    if (b.action === "delete") {
      const id = typeof b.id === "string" ? b.id : "";
      if (!UUID.test(id)) return json({ error: "not_found" }, 404);
      const res = await fetch(`${places}?id=eq.${id}&user_id=eq.${me}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
      if (!res.ok) return mapFailure("my_places_delete", res);
      if (!((await res.json()) as Row[]).length) return json({ error: "not_found" }, 404);
      return json({ ok: true });
    }

    return json({ error: "bad_action" }, 400);
  } catch (e) {
    return failure("my_places_exception", undefined, e);
  }
}
