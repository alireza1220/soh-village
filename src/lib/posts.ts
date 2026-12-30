// SHARED CONTRACT (server routes, client components, tests). Pure TypeScript: no browser-only or Node-only APIs.
// News, blog posts, events and book chapters written by admins. Table public.posts (server only), public view public.public_posts (published only).
// Owned by the architect: builders must not edit this file (report needed changes instead).
import { imageNamesIn } from "@/lib/md-images";
import type { Locale } from "@/lib/i18n";
import { isImageName } from "@/lib/listing-images";

export const POST_KINDS = ["news", "blog", "event", "book"] as const;
export type PostKind = (typeof POST_KINDS)[number];
export const isPostKind = (v: unknown): v is PostKind => typeof v === "string" && (POST_KINDS as readonly string[]).includes(v);

/** "book" = a chapter of the village book (/book, migration 020): never in news lists or on the home page. */
export const CHAPTER_MAX = 999;

/** normal: only in the news list. featured: second priority, a band lower on the home page. urgent: main news, a banner at the very top of the home page. Any kind of post can have any priority. */
export const POST_PRIORITIES = ["normal", "featured", "urgent"] as const;
export type PostPriority = (typeof POST_PRIORITIES)[number];
export const isPostPriority = (v: unknown): v is PostPriority => typeof v === "string" && (POST_PRIORITIES as readonly string[]).includes(v);

// One cover image per post, in the PUBLIC bucket "post-images" (same pair scheme as listing photos, see listing-images.ts):
//   <post uuid>/<id>.<ext> full size, <post uuid>/<id>-t.<ext> thumbnail. posts.cover holds the file name "<id>.<ext>" or null.
// Only admins can get a signed upload URL (POST /api/admin/posts {action:"cover_sign"}).
export const POST_IMAGE_BUCKET = "post-images";
export const postImageUrl = (supabaseUrl: string, postId: string, name: string, kind: "full" | "thumb" = "full") =>
  `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${POST_IMAGE_BUCKET}/${postId}/${kind === "thumb" ? name.replace(/\.(webp|jpg)$/, "-t.$1") : name}`;

// Images INSIDE a post's text (admin uploads, same public bucket, a separate folder so the cover cleanup never touches them):
//   b/<post uuid>/<id>.<ext>   one file each (long edge <= 1280 px, <= 600 KB). The Markdown refers to it as ![caption](img:<id>.<ext>);
//   the caption is the text between the brackets. Nothing in the database points at them: the text itself is the reference.
export const POST_BODY_IMAGE_MAX = 40;
export const postBodyImagePath = (postId: string, name: string) => `b/${postId}/${name}`;
export const postBodyImageUrl = (supabaseUrl: string, postId: string, name: string) =>
  `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${POST_IMAGE_BUCKET}/${postBodyImagePath(postId, name)}`;

/** Bodies are MARKDOWN (rendered by src/components/markdown.tsx: headings, bold, italic, links, lists, quotes, code, and images ![caption](img:name) from the post's own folder; no raw HTML, no outside images). */
export const POST_LIMITS = { title: 140, body: 100000, place: 120, caption: 1000 } as const;
/** Columns of the public view, in the order the browser asks for them. Never add author_id or published here. */
export const PUBLIC_POST_COLUMNS = "id,kind,title_fa,title_en,body_fa,body_en,event_at,place_fa,place_en,published_at,created_at,priority,cover,cover_caption_fa,cover_caption_en";

/** The book page's columns: chapter_no exists only after migration 020, so it must never join PUBLIC_POST_COLUMNS. */
export const PUBLIC_CHAPTER_COLUMNS = `${PUBLIC_POST_COLUMNS},chapter_no`;

/** A published post as the public sees it. Dates are ISO strings. */
export type PublicPost = {
  id: string;
  kind: PostKind;
  titleFa: string;
  titleEn: string;
  bodyFa: string;
  bodyEn: string;
  /** events: when it happens (ISO) */
  eventAt: string | null;
  placeFa: string | null;
  placeEn: string | null;
  publishedAt: string | null;
  createdAt: string;
  priority: PostPriority;
  /** cover file name ("<id>.<ext>") or null; URL via postImageUrl(supabaseUrl, id, cover) */
  cover: string | null;
  /** short captions shown under the cover (null = none) */
  coverCaptionFa: string | null;
  coverCaptionEn: string | null;
  /** book chapters only (0 to CHAPTER_MAX); null for everything else and when the column was not asked for */
  chapterNo: number | null;
};

/** A post as an admin sees it: also drafts and the author. */
export type AdminPost = PublicPost & { published: boolean; authorId: string | null; updatedAt: string };

/** What the admin form sends. Create: kind + at least one title. Update: any subset. eventAt: ISO string or null. */
export type PostFields = {
  kind?: PostKind;
  titleFa?: string;
  titleEn?: string;
  bodyFa?: string;
  bodyEn?: string;
  eventAt?: string | null;
  placeFa?: string | null;
  placeEn?: string | null;
  published?: boolean;
  priority?: PostPriority;
  /** file name of an uploaded cover, or null to remove it. The server checks that the objects exist. */
  cover?: string | null;
  /** caption under the cover image; "" or null removes it */
  coverCaptionFa?: string | null;
  coverCaptionEn?: string | null;
  /** book chapters only: a whole number 0 to CHAPTER_MAX. Ignored for other kinds. */
  chapterNo?: number | null;
};

/** Snake_case columns the server writes. */
export type PostRowPatch = {
  kind?: PostKind;
  title_fa?: string;
  title_en?: string;
  body_fa?: string;
  body_en?: string;
  event_at?: string | null;
  place_fa?: string | null;
  place_en?: string | null;
  published?: boolean;
  priority?: PostPriority;
  cover?: string | null;
  cover_caption_fa?: string | null;
  cover_caption_en?: string | null;
  chapter_no?: number | null;
};

export type PostError = "bad_fields" | "bad_priority" | "bad_cover" | "bad_kind" | "title_required" | "bad_date" | "event_date_required" | "bad_chapter" | "too_long";

// Control characters and bidi controls are dropped from single-line fields; bodies keep newlines and tabs.
const clipLine = (v: unknown) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[‪-‮⁦-⁩﻿]/g, "").replace(/\s+/g, " ").trim() : "";
const clipBody = (v: unknown) =>
  typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[‪-‮⁦-⁩﻿]/g, "").trim() : "";
const has = (b: Record<string, unknown>, k: string) => b[k] !== undefined;

/** ISO-looking date-time -> normalised ISO string, or null when it is not a real date (year 2000 to 2100). */
export function normalizeEventDate(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return null;
  const y = new Date(t).getUTCFullYear();
  return y >= 2000 && y <= 2100 ? new Date(t).toISOString() : null;
}

/**
 * Validates the body of an admin create / update. The same function runs in the browser (before sending) and on the server.
 * ctx.current: on update, the stored row's kind and titles, so the final row still satisfies "kind event needs a date" and "at least one title".
 * Unknown keys are ignored. Returns snake_case columns ready for the DB.
 */
export function parsePostInput(
  fields: unknown,
  mode: "create" | "update",
  ctx: { kind?: PostKind; titleFa?: string; titleEn?: string; eventAt?: string | null; chapterNo?: number | null } = {},
): { ok: true; value: PostRowPatch } | { ok: false; error: PostError } {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return { ok: false, error: "bad_fields" };
  const b = fields as Record<string, unknown>;
  const create = mode === "create";
  const v: PostRowPatch = {};
  const fail = (error: PostError) => ({ ok: false as const, error });

  if (create || has(b, "kind")) {
    if (!isPostKind(b.kind)) return fail("bad_kind");
    v.kind = b.kind;
  }
  for (const [key, col, max] of [["titleFa", "title_fa", POST_LIMITS.title], ["titleEn", "title_en", POST_LIMITS.title]] as const) {
    if (create || has(b, key)) {
      const s = clipLine(b[key]);
      if (s.length > max) return fail("too_long");
      v[col] = s;
    }
  }
  for (const [key, col] of [["bodyFa", "body_fa"], ["bodyEn", "body_en"]] as const) {
    if (create || has(b, key)) {
      const s = clipBody(b[key]);
      if (s.length > POST_LIMITS.body) return fail("too_long");
      v[col] = s;
    }
  }
  for (const [key, col] of [["placeFa", "place_fa"], ["placeEn", "place_en"]] as const) {
    if (create || has(b, key)) {
      const s = b[key] === null ? "" : clipLine(b[key]);
      if (s.length > POST_LIMITS.place) return fail("too_long");
      v[col] = s || null;
    }
  }
  if (create || has(b, "eventAt")) {
    if (b.eventAt === null || b.eventAt === undefined || b.eventAt === "") v.event_at = null;
    else {
      const d = normalizeEventDate(b.eventAt);
      if (!d) return fail("bad_date");
      v.event_at = d;
    }
  }
  if (has(b, "priority")) {
    if (!isPostPriority(b.priority)) return fail("bad_priority");
    v.priority = b.priority;
  }
  for (const [key, col] of [["coverCaptionFa", "cover_caption_fa"], ["coverCaptionEn", "cover_caption_en"]] as const) {
    if (has(b, key)) {
      const c = b[key] === null ? "" : clipLine(b[key]);
      if (c.length > POST_LIMITS.caption) return fail("too_long");
      v[col] = c || null;
    }
  }
  if (has(b, "cover")) {
    if (b.cover !== null && !isImageName(b.cover)) return fail("bad_cover");
    v.cover = b.cover as string | null;
  }
  if (has(b, "published")) {
    if (typeof b.published !== "boolean") return fail("bad_fields");
    v.published = b.published;
  }

  if (has(b, "chapterNo") && b.chapterNo !== null && b.chapterNo !== "") {
    const n = b.chapterNo;
    if (typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= CHAPTER_MAX) v.chapter_no = n;
    else if ((v.kind ?? ctx.kind) === "book") return fail("bad_chapter");
  } else if (has(b, "chapterNo")) v.chapter_no = null;

  // The final row must satisfy the table's checks.
  const kind = v.kind ?? ctx.kind;
  const titleFa = v.title_fa ?? ctx.titleFa ?? "";
  const titleEn = v.title_en ?? ctx.titleEn ?? "";
  if (!titleFa && !titleEn) return fail("title_required");
  const eventAt = v.event_at !== undefined ? v.event_at : (ctx.eventAt ?? null);
  if (kind === "event" && !eventAt) return fail("event_date_required");
  if (kind !== "event" && v.event_at) v.event_at = null; // only events carry a date
  if (kind === "book") {
    // A new chapter (or a post turned into one) needs its number; it cannot be taken away either.
    const no = v.chapter_no !== undefined ? v.chapter_no : (ctx.chapterNo ?? null);
    if (no === null && (create || v.chapter_no !== undefined || (!!v.kind && ctx.kind !== "book"))) return fail("bad_chapter");
    // A chapter has no priority or place.
    if (v.priority !== undefined || v.kind !== undefined) v.priority = "normal";
    if (v.place_fa !== undefined || v.kind !== undefined) v.place_fa = null;
    if (v.place_en !== undefined || v.kind !== undefined) v.place_en = null;
  } else delete v.chapter_no; // the column is only there after migration 020: other posts never send it
  return { ok: true, value: v };
}

const s = (v: unknown) => (typeof v === "string" ? v : "");
const sn = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Row of public_posts (or of posts) -> PublicPost. */
export function publicPostFromRow(r: Record<string, unknown>): PublicPost {
  return {
    id: String(r.id),
    kind: isPostKind(r.kind) ? r.kind : "news",
    titleFa: s(r.title_fa),
    titleEn: s(r.title_en),
    bodyFa: s(r.body_fa),
    bodyEn: s(r.body_en),
    eventAt: sn(r.event_at),
    placeFa: sn(r.place_fa),
    placeEn: sn(r.place_en),
    publishedAt: sn(r.published_at),
    createdAt: s(r.created_at),
    priority: isPostPriority(r.priority) ? r.priority : "normal",
    cover: isImageName(r.cover) ? r.cover : null,
    coverCaptionFa: sn(r.cover_caption_fa),
    coverCaptionEn: sn(r.cover_caption_en),
    chapterNo: typeof r.chapter_no === "number" ? r.chapter_no : null,
  };
}

/** Row of posts (select=*) -> AdminPost. */
export function adminPostFromRow(r: Record<string, unknown>): AdminPost {
  return { ...publicPostFromRow(r), published: r.published === true, authorId: sn(r.author_id), updatedAt: s(r.updated_at) };
}

const IMAGE_LINE = /!\[[^\]]*\]\(img:[^)\s]+\)/g;
const imageLines = (text: string): string[] => text.match(IMAGE_LINE) ?? [];
const hasWords = (text: string): boolean => text.replace(IMAGE_LINE, "").trim().length > 0;

/** The post's text in the reader's language, falling back to the other language when one is missing. */
export function postText(p: PublicPost, lang: Locale): {
  title: string; body: string; place: string | null; fellBack: boolean; titleLang: Locale; bodyLang: Locale; placeLang: Locale;
} {
  const fa = lang === "fa";
  const other: Locale = fa ? "en" : "fa";
  const title = (fa ? p.titleFa : p.titleEn) || (fa ? p.titleEn : p.titleFa);
  const wantBody = fa ? p.bodyFa : p.bodyEn;
  const otherBody = fa ? p.bodyEn : p.bodyFa;
  // A body that is only pictures is not a text: the other language's words are shown rather than a lone photo.
  const own = hasWords(wantBody) || (!!wantBody && !hasWords(otherBody));
  const picked = own ? wantBody : otherBody;
  // A language whose text has no picture at all borrows the other one's (photos added before the translation was written).
  const body = picked && imageNamesIn(picked).length === 0 ? [picked, ...imageLines(own ? otherBody : wantBody)].join("\n\n") : picked;
  const wantPlace = fa ? p.placeFa : p.placeEn;
  const place = wantPlace || (fa ? p.placeEn : p.placeFa);
  const fellBack = !(fa ? p.titleFa : p.titleEn) || (!!body && !own);
  return {
    title, body, place, fellBack,
    titleLang: (fa ? p.titleFa : p.titleEn) ? lang : other,
    bodyLang: own ? lang : other,
    placeLang: wantPlace ? lang : other,
  };
}

/** The cover caption in the reader's language, falling back to the other one. "" when there is none. */
export const coverCaptionOf = (p: PublicPost, lang: Locale): string =>
  (lang === "fa" ? p.coverCaptionFa || p.coverCaptionEn : p.coverCaptionEn || p.coverCaptionFa) ?? "";

/** The village's own time zone: event times are typed, stored and shown in it, whatever the device's zone is. */
export const SITE_TZ = "Asia/Tehran";

/** Upcoming = event today or later (compared by instant; an event stays "upcoming" until 6 hours after it starts). */
export const isUpcoming = (p: PublicPost, nowMs: number) => p.kind === "event" && !!p.eventAt && Date.parse(p.eventAt) + 6 * 3600_000 >= nowMs;

/** Order for lists: urgent first, then featured, then normal; inside a group newest first. */
export const PRIORITY_RANK: Record<PostPriority, number> = { urgent: 0, featured: 1, normal: 2 };
export const byPriorityThenNewest = (a: PublicPost, b: PublicPost) =>
  PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || Date.parse(b.publishedAt ?? b.createdAt) - Date.parse(a.publishedAt ?? a.createdAt);
