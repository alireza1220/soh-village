// SHARED CONTRACT: places (cards) that admins add to any section, with Markdown text and photos.
// Table public.site_places (server only), public view public.public_site_places. Pure TypeScript (browser + server).

export const SITE_PLACE_COLUMNS = "id,section,title_fa,title_en,text_fa,text_en,status,source,created_at";
export const SITE_PLACE_LIMITS = { title: 120, text: 50000, source: 200, perSection: 100 } as const;
// Stored with a place but not shown on the site.
export const PLACE_STATUSES = ["reported", "unverified", "family"] as const;
type Status = (typeof PLACE_STATUSES)[number];
export const isPlaceStatus = (v: unknown): v is Status => typeof v === "string" && (PLACE_STATUSES as readonly string[]).includes(v);

export type SitePlace = {
  id: string; section: string; titleFa: string; titleEn: string; textFa: string; textEn: string;
  status: Status | null; source: string | null; createdAt: string;
};

// POST /api/admin/site-places  (admins only; login or ADMIN_API_KEY)
//   { action: "create", section, fields: { titleFa?, titleEn?, textFa?, textEn?, status?, source? } } -> { ok, place }   (at least one title)
//   { action: "save-person", key, fields: {...}, expected?: {...} } -> { ok, place }   (partial edit under an original People card key)
//   { action: "update", id, fields: {...}, expected?: {...} }  -> { ok, place }
// The editor includes each changed field's old value in expected (empty string for null). A concurrent change returns 409 edit_conflict.
//   { action: "delete", id }                 -> { ok }   (also deletes the photos attached to the place)
// section is "village" or a section slug; at most SITE_PLACE_LIMITS.perSection places per section.
export type SitePlaceError = "bad_fields" | "too_long" | "title_required";

const clipLine = (v: unknown) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[‪-‮⁦-⁩﻿]/g, "").replace(/\s+/g, " ").trim() : "";
const clipText = (v: unknown) =>
  typeof v === "string"
    ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[‪-‮⁦-⁩﻿]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
    : "";
const has = (b: Record<string, unknown>, k: string) => b[k] !== undefined;

/** Validates create / update fields. ctx = the stored titles on update (so the result still has a title). Returns snake_case columns. */
export function parsePlaceInput(fields: unknown, mode: "create" | "update", ctx: { titleFa?: string; titleEn?: string } = {}):
  { ok: true; value: Record<string, string | null> } | { ok: false; error: SitePlaceError } {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return { ok: false, error: "bad_fields" };
  const b = fields as Record<string, unknown>;
  const v: Record<string, string | null> = {};
  const create = mode === "create";
  for (const [key, col] of [["titleFa", "title_fa"], ["titleEn", "title_en"]] as const) {
    if (create || has(b, key)) {
      const t = clipLine(b[key]);
      if (t.length > SITE_PLACE_LIMITS.title) return { ok: false, error: "too_long" };
      v[col] = t;
    }
  }
  for (const [key, col] of [["textFa", "text_fa"], ["textEn", "text_en"]] as const) {
    if (create || has(b, key)) {
      const t = clipText(b[key]);
      if (t.length > SITE_PLACE_LIMITS.text) return { ok: false, error: "too_long" };
      v[col] = t;
    }
  }
  if (has(b, "status")) {
    if (b.status === null || b.status === "") v.status = null;
    else if (isPlaceStatus(b.status)) v.status = b.status;
    else return { ok: false, error: "bad_fields" };
  }
  if (has(b, "source")) {
    const t = b.source === null ? "" : clipLine(b.source);
    if (t.length > SITE_PLACE_LIMITS.source) return { ok: false, error: "too_long" };
    v.source = t || null;
  }
  const fa = v.title_fa ?? ctx.titleFa ?? "";
  const en = v.title_en ?? ctx.titleEn ?? "";
  if (!fa && !en) return { ok: false, error: "title_required" };
  return { ok: true, value: v };
}

const s = (x: unknown) => (typeof x === "string" ? x : "");
export function sitePlaceFromRow(r: Record<string, unknown>): SitePlace {
  return {
    id: String(r.id), section: s(r.section), titleFa: s(r.title_fa), titleEn: s(r.title_en), textFa: s(r.text_fa), textEn: s(r.text_en),
    status: isPlaceStatus(r.status) ? r.status : null, source: typeof r.source === "string" && r.source ? r.source : null, createdAt: s(r.created_at),
  };
}

/** A section is capped at 100 additions but the combined public view can exceed a PostgREST page. */
export async function readSitePlaces(read: (query: string) => Promise<Response>): Promise<SitePlace[]> {
  const places: SitePlace[] = [];
  const limit = 1000;
  for (;;) {
    const r = await read(`public_site_places?select=${SITE_PLACE_COLUMNS}&order=created_at.asc,id.asc&limit=${limit}&offset=${places.length}`);
    if (!r.ok) throw new Error(`${r.status} public_site_places`);
    const data: unknown = await r.json();
    if (!Array.isArray(data)) throw new Error("Invalid places list");
    places.push(...data.map(sitePlaceFromRow));
    const total = Number(r.headers.get("content-range")?.split("/")[1]);
    if (!data.length || (Number.isFinite(total) ? places.length >= total : data.length < limit)) return places;
  }
}
/** Title / text in the reader's language, falling back to the other one. */
export const placeTitle = (p: SitePlace, lang: "fa" | "en") => (lang === "fa" ? p.titleFa || p.titleEn : p.titleEn || p.titleFa);
export const placeText = (p: SitePlace, lang: "fa" | "en") => (lang === "fa" ? p.textFa || p.textEn : p.textEn || p.textFa);
