import { revalidateTag } from "next/cache";
import { adminGate } from "@/lib/admin-server";
import { IMAGE_EXTS, MAX_FILE_BYTES, type ImageExt } from "@/lib/listing-images";
import { shots } from "@/lib/photos";
import { newCoverName } from "@/lib/post-images";
import { failure, json, sbHeaders, UUID, type Row, type Sb } from "@/lib/server-guard";
import { sectionBySlug, sections } from "@/lib/site";
import { LAYOUT_TAG } from "@/lib/site-layout";
import { listObjects, removeObjects, signUpload } from "@/lib/storage";
import { isPlaceKey, staticCardKey } from "@/lib/place-keys";
import { isPersonAlias } from "@/lib/people-cards";
import { parseSitePhotoInput, GALLERY_PLACE, HOME_PLACE, SITE_PHOTO_BUCKET, SITE_PHOTO_MAX_PER_PLACE, SITE_PHOTO_MAX_PER_SECTION, SITE_PHOTO_MAX_PER_SHOT, sitePhotoFromRow, sitePhotoPath } from "@/lib/site-photos";

// POST /api/admin/site-photos  (admins only; see src/lib/site-photos.ts)  photos for the "photo needed" boxes and extra photos of a section.
const writeHeaders = (h: Record<string, string>) => ({ ...h, "Content-Type": "application/json", Prefer: "return=representation" });
const OK_MIME = ["image/webp", "image/jpeg"];
/** Where a photo can be shown or hidden (alsoIn / hiddenIn). */
const PLACES: ReadonlySet<string> = new Set([HOME_PLACE, GALLERY_PLACE, "village", ...sections.map((s) => s.slug)]);
/** Keys of the cards written in the code for one section (e.g. "tourism/imamzadeh-yusuf"). */
function staticKeys(section: string): Set<string> {
  const out = new Set<string>();
  for (const b of sectionBySlug(section)?.blocks ?? []) if (b.t === "cards") for (const c of b.items) out.add(staticCardKey(section, c.title.en));
  return out;
}
const validSection = (v: unknown): v is string => typeof v === "string" && (v === "village" || !!sectionBySlug(v));

async function countRows(sb: Sb, filter: string): Promise<number | null> {
  const res = await fetch(`${sb.url}/rest/v1/site_photos?select=id&${filter}`, { headers: { ...sbHeaders(sb), Prefer: "count=exact", Range: "0-0" }, cache: "no-store" });
  if (!res.ok) return null;
  return Number(res.headers.get("content-range")?.split("/")[1] ?? 0) || 0;
}

export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb, user, body: b } = ctx;
  const base = `${sb.url}/rest/v1/site_photos`;
  const headers = sbHeaders(sb);
  try {
    if (b.action === "sign" || b.action === "create") {
      if (!validSection(b.section)) return json({ error: "bad_fields" }, 400);
      const section = b.section;

      if (b.action === "sign") {
        if (typeof b.ext !== "string" || !(IMAGE_EXTS as readonly string[]).includes(b.ext)) return json({ error: "bad_cover" }, 400);
        const present = await listObjects(sb, section, SITE_PHOTO_BUCKET);
        if (!present) return json({ error: "upload_failed" }, 502);
        if (present.length >= SITE_PHOTO_MAX_PER_SECTION + 6) return json({ error: "too_many_site_photos" }, 400); // saved photos plus a few stray half-uploads
        const name = newCoverName(b.ext as ImageExt);
        const url = await signUpload(sb, sitePhotoPath(section, name), SITE_PHOTO_BUCKET);
        if (!url) return json({ error: "upload_failed" }, 502);
        return json({ ok: true, name, upload: { url, method: "PUT" } });
      }

      // create: the box (if any) must belong to this section; a groupId joins an existing set (another angle of the same event).
      let shotId: string | null = null;
      let setKey: string | null = null;
      let placeKey: string | null = null;
      let fieldsIn: unknown = b.fields;
      let placements: Row = {}; // a new angle is shown in the same places as its set
      if (b.groupId !== undefined && b.groupId !== null) {
        if (typeof b.groupId !== "string" || !UUID.test(b.groupId)) return json({ error: "bad_fields" }, 400);
        const hr = await fetch(`${base}?select=*&id=eq.${b.groupId}&limit=1`, { headers, cache: "no-store" });
        if (!hr.ok) return failure("admin_site_photo_head", hr);
        const head = ((await hr.json()) as Row[])[0];
        if (!head || head.section !== section) return json({ error: "bad_fields" }, 400);
        setKey = typeof head.group_id === "string" ? head.group_id : String(head.id);
        shotId = typeof head.shot_id === "string" ? head.shot_id : null;
        placeKey = typeof head.place_key === "string" ? head.place_key : null;
        if (placeKey && isPersonAlias(placeKey)) return json({ error: "bad_fields" }, 400);
        if (Array.isArray(head.also_in) && Array.isArray(head.hidden_in)) placements = { also_in: head.also_in, hidden_in: head.hidden_in };
        const f = b.fields && typeof b.fields === "object" && !Array.isArray(b.fields) ? (b.fields as Record<string, unknown>) : {};
        // The new angle takes the set's box, captions, credit and licence; only the file and its size come from the request.
        fieldsIn = { file: f.file, width: f.width, height: f.height, captionFa: head.caption_fa, captionEn: head.caption_en, credit: head.credit, license: head.license };
      } else if (b.placeKey !== undefined && b.placeKey !== null) {
        // A card: one written in the code (it must exist in this section) or a place an admin added to this section. Not together with a box.
        if (b.shotId !== undefined && b.shotId !== null) return json({ error: "bad_fields" }, 400);
        if (!isPlaceKey(b.placeKey) || isPersonAlias(b.placeKey)) return json({ error: "bad_fields" }, 400);
        if (b.placeKey.startsWith("p:")) {
          const pr = await fetch(`${sb.url}/rest/v1/site_places?select=id,section&id=eq.${b.placeKey.slice(2)}&limit=1`, { headers, cache: "no-store" });
          if (!pr.ok) return failure("admin_site_photo_place", pr);
          const pl = ((await pr.json()) as Row[])[0];
          if (!pl || pl.section !== section) return json({ error: "bad_fields" }, 400);
        } else if (!staticKeys(section).has(b.placeKey)) return json({ error: "bad_fields" }, 400);
        placeKey = b.placeKey;
      } else if (b.shotId !== undefined && b.shotId !== null) {
        const shot = shots.find((s) => s.id === b.shotId);
        if (!shot || shot.section !== section) return json({ error: "bad_fields" }, 400);
        shotId = shot.id;
      }
      const parsed = parseSitePhotoInput(fieldsIn, "create");
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      const nSection = await countRows(sb, `section=eq.${section}`);
      const nShot = shotId ? await countRows(sb, `shot_id=eq.${shotId}`) : 0;
      const nPlace = placeKey ? await countRows(sb, `place_key=eq.${encodeURIComponent(placeKey)}`) : 0;
      if (nSection === null || nShot === null || nPlace === null) return json({ error: "store_failed" }, 502);
      if (nSection >= SITE_PHOTO_MAX_PER_SECTION || nShot >= SITE_PHOTO_MAX_PER_SHOT || nPlace >= SITE_PHOTO_MAX_PER_PLACE) return json({ error: "too_many_site_photos" }, 400);
      const file = String(parsed.value.file);
      const present = await listObjects(sb, section, SITE_PHOTO_BUCKET);
      if (!present) return json({ error: "upload_failed" }, 502);
      const o = present.find((x) => x.name === file);
      if (!o || o.size > MAX_FILE_BYTES || !OK_MIME.includes(o.mimetype)) return json({ error: "bad_cover" }, 400);
      // One stored file belongs to one photo row (a double submit must not create two rows that share, and later lose, the file).
      const dup = await fetch(`${base}?select=id&section=eq.${section}&file=eq.${encodeURIComponent(file)}&limit=1`, { headers, cache: "no-store" });
      if (!dup.ok) return failure("admin_site_photo_dup", dup);
      if (((await dup.json()) as Row[]).length) return json({ error: "bad_cover" }, 400);
      const row = { ...parsed.value, ...placements, section, shot_id: shotId, place_key: placeKey, group_id: setKey, author_id: user.id || null };
      const res = await fetch(base, { method: "POST", headers: writeHeaders(headers), body: JSON.stringify(row), cache: "no-store" });
      if (!res.ok) return failure("admin_site_photo_create", res);
      const r = ((await res.json()) as Row[])[0];
      if (!r) return failure("admin_site_photo_create_empty");
      revalidateTag(LAYOUT_TAG, { expire: 0 });
      return json({ ok: true, photo: sitePhotoFromRow(r) });
    }

    if (b.action === "update" || b.action === "delete") {
      const id = typeof b.id === "string" ? b.id : "";
      if (!UUID.test(id)) return json({ error: "not_found" }, 404);
      if (b.action === "delete") {
        const res = await fetch(`${base}?id=eq.${id}`, { method: "DELETE", headers: { ...headers, Prefer: "return=representation" }, cache: "no-store" });
        if (!res.ok) return failure("admin_site_photo_delete", res);
        const gone = ((await res.json()) as Row[])[0];
        if (!gone) return json({ error: "not_found" }, 404);
        revalidateTag(LAYOUT_TAG, { expire: 0 });
        await removeObjects(sb, [sitePhotoPath(String(gone.section), String(gone.file))], SITE_PHOTO_BUCKET); // best effort
        return json({ ok: true });
      }
      const parsed = parseSitePhotoInput(b.fields, "update", PLACES);
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      if (Object.keys(parsed.value).length === 0) return json({ error: "bad_fields" }, 400);
      // By default only THIS photo changes. { scope: "set" } applies the same captions, credit, licence and places to every photo of its event.
      const gr = await fetch(`${base}?select=id,group_id,section&id=eq.${id}&limit=1`, { headers, cache: "no-store" });
      if (!gr.ok) return failure("admin_site_photo_find", gr);
      const cur = ((await gr.json()) as Row[])[0];
      if (!cur) return json({ error: "not_found" }, 404);
      // Its own section and the gallery need no tick, so they are not stored in also_in.
      if (Array.isArray(parsed.value.also_in)) parsed.value.also_in = parsed.value.also_in.filter((x) => x !== cur.section && x !== GALLERY_PLACE);
      const key = typeof cur.group_id === "string" ? cur.group_id : id;
      const target = b.scope === "set" ? `or=${encodeURIComponent(`(id.eq.${key},group_id.eq.${key})`)}` : `id=eq.${id}`;
      const res = await fetch(`${base}?${target}`, { method: "PATCH", headers: writeHeaders(headers), body: JSON.stringify(parsed.value), cache: "no-store" });
      if (!res.ok) {
        // PostgREST does not know the columns: migration 021 has not been run.
        if (("also_in" in parsed.value || "hidden_in" in parsed.value) && /also_in|hidden_in/.test(await res.clone().text())) return json({ error: "placements_not_ready" }, 503);
        return failure("admin_site_photo_update", res);
      }
      const rows = (await res.json()) as Row[];
      const r = rows.find((x) => String(x.id) === id) ?? rows[0];
      if (!r) return json({ error: "not_found" }, 404);
      revalidateTag(LAYOUT_TAG, { expire: 0 });
      return json({ ok: true, photo: sitePhotoFromRow(r) });
    }
    return json({ error: "bad_action" }, 400);
  } catch (e) {
    return failure("admin_site_photos_exception", undefined, e);
  }
}
