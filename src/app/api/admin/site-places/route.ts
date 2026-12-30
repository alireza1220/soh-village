import { revalidateTag } from "next/cache";
import { adminGate } from "@/lib/admin-server";
import { failure, json, sbHeaders, UUID, type Row } from "@/lib/server-guard";
import { sectionBySlug } from "@/lib/site";
import { parsePlaceInput, sitePlaceFromRow, SITE_PLACE_LIMITS } from "@/lib/site-places";
import { SITE_PHOTO_BUCKET, sitePhotoPath } from "@/lib/site-photos";
import { placeKeyOf } from "@/lib/place-keys";
import { removeObjects } from "@/lib/storage";
import { LAYOUT_TAG } from "@/lib/site-layout";

// POST /api/admin/site-places  (admins only; see src/lib/site-places.ts)  places (cards) added to a section, with Markdown text.
const writeHeaders = (h: Record<string, string>) => ({ ...h, "Content-Type": "application/json", Prefer: "return=representation" });
// The pages show places from a cached snapshot, so every change expires it.
const expireSitePages = () => revalidateTag(LAYOUT_TAG, { expire: 0 });
const validSection = (v: unknown): v is string => typeof v === "string" && (v === "village" || !!sectionBySlug(v));

export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb, user, body: b } = ctx;
  const base = `${sb.url}/rest/v1/site_places`;
  const headers = sbHeaders(sb);
  try {
    if (b.action === "create") {
      if (!validSection(b.section)) return json({ error: "bad_fields" }, 400);
      const parsed = parsePlaceInput(b.fields, "create");
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      const cr = await fetch(`${base}?select=id&section=eq.${b.section}`, { headers: { ...headers, Prefer: "count=exact", Range: "0-0" }, cache: "no-store" });
      if (!cr.ok) return failure("admin_site_places_count", cr);
      if ((Number(cr.headers.get("content-range")?.split("/")[1] ?? 0) || 0) >= SITE_PLACE_LIMITS.perSection) return json({ error: "too_many_places" }, 400);
      const res = await fetch(base, { method: "POST", headers: writeHeaders(headers), body: JSON.stringify({ ...parsed.value, section: b.section, author_id: user.id || null }), cache: "no-store" });
      if (!res.ok) return failure("admin_site_places_create", res);
      const r = ((await res.json()) as Row[])[0];
      if (!r) return failure("admin_site_places_create_empty");
      expireSitePages();
      return json({ ok: true, place: sitePlaceFromRow(r) });
    }

    if (b.action === "update" || b.action === "delete") {
      const id = typeof b.id === "string" ? b.id : "";
      if (!UUID.test(id)) return json({ error: "not_found" }, 404);
      const fr = await fetch(`${base}?select=*&id=eq.${id}&limit=1`, { headers, cache: "no-store" });
      if (!fr.ok) return failure("admin_site_places_find", fr);
      const cur = ((await fr.json()) as Row[])[0];
      if (!cur) return json({ error: "not_found" }, 404);

      if (b.action === "delete") {
        // The photos go first (rows, then their files); if that fails the place still exists, so the admin can simply retry.
        const pr = await fetch(`${sb.url}/rest/v1/site_photos?place_key=eq.${encodeURIComponent(placeKeyOf(id))}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
        if (!pr.ok) return failure("admin_site_places_delete_photos", pr);
        const gone = (await pr.json()) as Row[];
        if (gone.length) await removeObjects(sb, gone.map((g) => sitePhotoPath(String(g.section), String(g.file))), SITE_PHOTO_BUCKET); // best effort: a leftover file is harmless
        const res = await fetch(`${base}?id=eq.${id}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
        if (!res.ok) return failure("admin_site_places_delete", res);
        // its own show / hide row goes too (best effort: a leftover, or a table that is not there yet, is harmless)
        await fetch(`${sb.url}/rest/v1/site_placements?item_key=eq.${encodeURIComponent(placeKeyOf(id))}`, { method: "DELETE", headers: { ...headers, Prefer: "return=minimal" }, cache: "no-store" });
        expireSitePages();
        return json({ ok: true });
      }

      const parsed = parsePlaceInput(b.fields, "update", { titleFa: String(cur.title_fa ?? ""), titleEn: String(cur.title_en ?? "") });
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      if (Object.keys(parsed.value).length === 0) return json({ ok: true, place: sitePlaceFromRow(cur) });
      const res = await fetch(`${base}?id=eq.${id}`, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify(parsed.value), cache: "no-store" });
      if (!res.ok) return failure("admin_site_places_update", res);
      const r = ((await res.json()) as Row[])[0];
      if (!r) return json({ error: "not_found" }, 404);
      expireSitePages();
      return json({ ok: true, place: sitePlaceFromRow(r) });
    }
    return json({ error: "bad_action" }, 400);
  } catch (e) {
    return failure("admin_site_places_exception", undefined, e);
  }
}
