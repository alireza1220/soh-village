import { revalidateTag } from "next/cache";
import { adminGate } from "@/lib/admin-server";
import { failure, json, sbHeaders, UUID, type Row } from "@/lib/server-guard";
import { sectionBySlug } from "@/lib/site";
import { parsePlaceInput, sitePlaceFromRow, SITE_PLACE_LIMITS } from "@/lib/site-places";
import { SITE_PHOTO_BUCKET, sitePhotoPath } from "@/lib/site-photos";
import { placeKeyOf } from "@/lib/place-keys";
import { originalPerson, personKey } from "@/lib/people-cards";
import { removeObjects } from "@/lib/storage";
import { codeCards, LAYOUT_TAG } from "@/lib/site-layout";

// POST /api/admin/site-places  (admins only; see src/lib/site-places.ts)  places (cards) added to a section, with Markdown text.
const writeHeaders = (h: Record<string, string>) => ({ ...h, "Content-Type": "application/json", Prefer: "return=representation" });
// The pages show places from a cached snapshot, so every change expires it.
const expireSitePages = () => revalidateTag(LAYOUT_TAG, { expire: 0 });
const validSection = (v: unknown): v is string => typeof v === "string" && (v === "village" || !!sectionBySlug(v));
const originalPeople = new Map(codeCards("people", sectionBySlug("people")?.blocks ?? []).map(c => [c.key, originalPerson(c)]));
// Editing an existing biography must not consume a slot for an additional person.
const excludeOriginals = [...originalPeople.values()].map(p => p ? `&id=neq.${p.id}` : "").join("");

const conflict = () => json({ error: "edit_conflict" }, 409);

export async function POST(req: Request) {
  const ctx = await adminGate(req);
  if (ctx instanceof Response) return ctx;
  const { sb, user, body: b } = ctx;
  const base = `${sb.url}/rest/v1/site_places`;
  const headers = sbHeaders(sb);
  try {
    if (b.action === "create") {
      const section = b.section;
      if (!validSection(section)) return json({ error: "bad_fields" }, 400);
      const parsed = parsePlaceInput(b.fields, "create");
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      const filter = `section=eq.${section}${section === "people" ? excludeOriginals : ""}`;
      const cr = await fetch(`${base}?select=id&${filter}`, { headers: { ...headers, Prefer: "count=exact", Range: "0-0" }, cache: "no-store" });
      if (!cr.ok) return failure("admin_site_places_count", cr);
      if ((Number(cr.headers.get("content-range")?.split("/")[1] ?? 0) || 0) >= SITE_PLACE_LIMITS.perSection) return json({ error: "too_many_places" }, 400);
      const row = { ...parsed.value, section, author_id: user.id || null };
      const res = await fetch(base, { method: "POST", headers: writeHeaders(headers), body: JSON.stringify(row), cache: "no-store" });
      if (!res.ok) return failure("admin_site_places_create", res);
      const r = ((await res.json()) as Row[])[0];
      if (!r) return failure("admin_site_places_create_empty");
      expireSitePages();
      return json({ ok: true, place: sitePlaceFromRow(r) });
    }

    if (b.action === "update" || b.action === "save-person" || b.action === "delete") {
      const original = b.action === "save-person" && typeof b.key === "string" ? originalPeople.get(b.key) : undefined;
      if (b.action === "save-person" && !original) return json({ error: "bad_fields" }, 400);
      const id = original?.id ?? (typeof b.id === "string" ? b.id : "");
      if (!UUID.test(id)) return json({ error: "not_found" }, 404);
      if (b.action === "delete" && personKey(id)) return json({ error: "bad_fields" }, 400);
      const fr = await fetch(`${base}?select=*&id=eq.${id}&limit=1`, { headers, cache: "no-store" });
      if (!fr.ok) return failure("admin_site_places_find", fr);
      const cur = ((await fr.json()) as Row[])[0];
      const current = cur ? sitePlaceFromRow(cur) : original;
      if (!current) return json({ error: "not_found" }, 404);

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

      const parsed = parsePlaceInput(b.fields, "update", current);
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      if (!Object.keys(parsed.value).length) return json({ ok: true, place: current });

      // The editor sends the value each edited field had when typing began.
      // A second tab can safely edit a different field, including on the first save.
      if (b.expected !== undefined) {
        if (!b.expected || typeof b.expected !== "object" || Array.isArray(b.expected)) return json({ error: "bad_fields" }, 400);
        const expected = b.expected as Row;
        for (const field of ["titleFa", "titleEn", "textFa", "textEn", "source", "status"] as const) {
          if (Object.hasOwn(b.fields as Row, field) && expected[field] !== (current[field] ?? "")) return conflict();
        }
      }

      // Guard the interval between reading and writing too. A concurrent first
      // insert hits the primary key and a concurrent update changes updated_at.
      const row = cur ? parsed.value : {
        id, section: current.section, title_fa: current.titleFa, title_en: current.titleEn,
        text_fa: current.textFa, text_en: current.textEn, source: current.source, author_id: user.id || null,
        ...parsed.value,
      };
      const url = cur ? `${base}?id=eq.${id}&updated_at=eq.${encodeURIComponent(String(cur.updated_at))}` : base;
      const res = await fetch(url, { method: cur ? "PATCH" : "POST", headers: writeHeaders(headers), body: JSON.stringify(row), cache: "no-store" });
      if (!cur && res.status === 409) return conflict();
      if (!res.ok) return failure("admin_site_places_update", res);
      const r = ((await res.json()) as Row[])[0];
      if (!r) return conflict();
      expireSitePages();
      return json({ ok: true, place: sitePlaceFromRow(r) });
    }
    return json({ error: "bad_action" }, 400);
  } catch (e) {
    return failure("admin_site_places_exception", undefined, e);
  }
}
