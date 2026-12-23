// SHARED CONTRACT: photos that admins upload from the site, for the "photo needed" boxes (src/lib/photos.ts, `shots`) and as extra photos of any section.
// Table public.site_photos (server only), public view public.public_site_photos, public bucket "site-photos" (files "<section>/<name>").
// They show on the section page and in the gallery (/photos).
// Pure TypeScript (browser + server). The static photos in photos.ts keep working; these are added on top of them.
import { isImageName } from "@/lib/listing-images";

export const SITE_PHOTO_BUCKET = "site-photos";
export const SITE_PHOTO_MAX_PER_SHOT = 20;
export const SITE_PHOTO_MAX_PER_SECTION = 600;
export const SITE_PHOTO_MAX_PER_PLACE = 20;
export const SITE_PHOTO_COLUMNS = "id,section,shot_id,file,width,height,caption_fa,caption_en,credit,license,created_at,group_id,place_key";
/** Captions may run to several lines and use Markdown (rendered by the safe <Markdown>: no raw HTML). */
export const SITE_PHOTO_LIMITS = { caption: 20000, credit: 80, license: 80 } as const;
export const DEFAULT_LICENSE = "Used with permission";
export const sitePhotoPath = (section: string, name: string) => `${section}/${name}`;
export const sitePhotoUrl = (supabaseUrl: string, section: string, name: string) =>
  `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${SITE_PHOTO_BUCKET}/${sitePhotoPath(section, name)}`;

export type SitePhoto = {
  id: string; section: string; /** the box it fills, or null for an extra photo */ shotId: string | null; file: string; width: number; height: number;
  captionFa: string | null; captionEn: string | null; credit: string; license: string; createdAt: string;
  /** photos of one event (angles) share this id (the first photo's id); null = on its own */
  groupId: string | null;
  /** the card it belongs to ("<section>/<title slug>" or "p:<place id>"), or null for the Photos band */
  placeKey: string | null;
};

/** The key a photo belongs to: its set's id, or its own id when it is on its own. */
export const groupKey = (p: Pick<SitePhoto, "id" | "groupId">): string => p.groupId ?? p.id;

/** Photos grouped into sets (one set per event), in the order of each set's first photo; inside a set oldest first. */
export function groupSitePhotos(list: SitePhoto[]): SitePhoto[][] {
  const order: string[] = [];
  const by = new Map<string, SitePhoto[]>();
  for (const p of list) {
    const k = groupKey(p);
    if (!by.has(k)) { by.set(k, []); order.push(k); }
    by.get(k)!.push(p);
  }
  return order.map((k) => by.get(k)!);
}

// POST /api/admin/site-photos  (admins only; login or ADMIN_API_KEY)
//   { action: "sign", section, ext: "webp"|"jpg" }  -> { ok, name, upload: { url, method: "PUT" } }   (one file, <= 600 KB, long edge <= 1280)
//   { action: "create", section, shotId?, placeKey?, groupId?, fields: { file, width, height, captionFa?, captionEn?, credit, license? } } -> { ok, photo }   (the file must already be uploaded)
//        groupId = the id of a photo of the same section: the new photo joins that photo's set (another angle of the same event) and
//        takes its box / card, captions, credit and licence (those fields are then not needed). Counts toward the same limits.
//        placeKey = a place card (see src/lib/place-keys.ts) the photo belongs to (instead of a box); at most SITE_PHOTO_MAX_PER_PLACE per card.
//   { action: "update", id, scope?: "set", fields: { captionFa?, captionEn?, credit?, license? } } -> { ok, photo }   (only that photo; scope "set" = every photo of its event)
//   { action: "delete", id } -> { ok }   (row and file)
// section is "village" or a section slug. shotId (optional) must be a box of that section in `shots`; at most SITE_PHOTO_MAX_PER_SHOT per box and SITE_PHOTO_MAX_PER_SECTION per section.
export type SitePhotoError = "bad_fields" | "too_long" | "bad_cover";

const clipLine = (v: unknown) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[‪-‮⁦-⁩﻿]/g, "").replace(/\s+/g, " ").trim() : "";
// A caption keeps its line breaks (Markdown): control and bidi characters go, runs of blank lines shrink to one.
const clipText = (v: unknown) =>
  typeof v === "string"
    ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
    : "";
/** A caption as one plain line for alt text: Markdown marks removed, first 125 characters. */
export function captionAlt(md: string): string {
  const t = md
    .replace(/<[^>]*>/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "").replace(/(\*\*|__|~~|[*_`])/g, "").replace(/\s+/g, " ").trim();
  return t.length > 125 ? `${t.slice(0, 124).trimEnd()}…` : t;
}
const has = (b: Record<string, unknown>, k: string) => b[k] !== undefined;
const dim = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 6000;

/** Validates create / update fields. Returns snake_case columns. */
export function parseSitePhotoInput(fields: unknown, mode: "create" | "update"):
  { ok: true; value: Record<string, string | number | null> } | { ok: false; error: SitePhotoError } {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return { ok: false, error: "bad_fields" };
  const b = fields as Record<string, unknown>;
  const v: Record<string, string | number | null> = {};
  const create = mode === "create";
  if (create) {
    if (!isImageName(b.file)) return { ok: false, error: "bad_cover" };
    if (!dim(b.width) || !dim(b.height)) return { ok: false, error: "bad_fields" };
    v.file = b.file; v.width = b.width as number; v.height = b.height as number;
  }
  for (const [key, col] of [["captionFa", "caption_fa"], ["captionEn", "caption_en"]] as const) {
    if (has(b, key)) {
      const c = b[key] === null ? "" : clipText(b[key]);
      if (c.length > SITE_PHOTO_LIMITS.caption) return { ok: false, error: "too_long" };
      v[col] = c || null;
    }
  }
  if (create || has(b, "credit")) {
    const c = clipLine(b.credit);
    if (!c) return { ok: false, error: "bad_fields" };
    if (c.length > SITE_PHOTO_LIMITS.credit) return { ok: false, error: "too_long" };
    v.credit = c;
  }
  if (has(b, "license") || create) {
    const l = has(b, "license") ? clipLine(b.license) : DEFAULT_LICENSE;
    if (!l) return { ok: false, error: "bad_fields" };
    if (l.length > SITE_PHOTO_LIMITS.license) return { ok: false, error: "too_long" };
    v.license = l;
  }
  return { ok: true, value: v };
}

const s = (x: unknown) => (typeof x === "string" ? x : "");
const sn = (x: unknown) => (typeof x === "string" && x ? x : null);
export function sitePhotoFromRow(r: Record<string, unknown>): SitePhoto {
  return {
    id: String(r.id), section: s(r.section), shotId: sn(r.shot_id), file: s(r.file), width: Number(r.width) || 0, height: Number(r.height) || 0,
    captionFa: sn(r.caption_fa), captionEn: sn(r.caption_en), credit: s(r.credit), license: s(r.license) || DEFAULT_LICENSE, createdAt: s(r.created_at), groupId: sn(r.group_id), placeKey: sn(r.place_key),
  };
}
