// SHARED CONTRACT for the admin playground: draft pages that only admins can read, write and comment on. Never public, never published.
// Pure TypeScript (browser + server). Tables playground_pages and playground_comments (server only), private bucket "playground-images".
import { isImageName } from "@/lib/listing-images";

export const PLAYGROUND_IMAGE_BUCKET = "playground-images";
export const PLAYGROUND_IMAGE_MAX = 40;
export const PLAYGROUND_LIMITS = { title: 140, body: 200000, comment: 10000, quote: 300 } as const;
/** Object path inside the bucket. */
export const playgroundImagePath = (pageId: string, name: string) => `${pageId}/${name}`;

export type PlaygroundLang = "fa" | "en";
export const isPlaygroundLang = (v: unknown): v is PlaygroundLang => v === "fa" || v === "en";

export type PlaygroundPage = {
  id: string; title: string; body: string; lang: PlaygroundLang;
  authorName: string; createdAt: string; updatedAt: string;
};
/** List rows carry the comment counts (and no body). */
export type PlaygroundListItem = Omit<PlaygroundPage, "body"> & { comments: number; open: number };
export type PlaygroundComment = {
  id: string; pageId: string; authorName: string; quote: string | null; body: string; resolved: boolean; createdAt: string;
};
/** A stored image with a short-lived private address. */
export type PlaygroundImage = { name: string; url: string };

// POST /api/admin/playground   (admins only, normal login or ADMIN_API_KEY; rate limited like the other admin routes)
//   { action: "list" }                                       -> { ok, pages: PlaygroundListItem[] }          (newest edit first, max 200)
//   { action: "get", id }                                    -> { ok, page, comments: PlaygroundComment[], images: PlaygroundImage[] }   (comments oldest first; image URLs valid for 1 hour)
//   { action: "create", fields: { title?, body?, lang? } }   -> { ok, page }
//   { action: "update", id, fields: { title?, body?, lang? } }-> { ok, page }
//   { action: "delete", id }                                 -> { ok }   (comments and images go with it)
//   { action: "image_sign", id, ext: "webp"|"jpg" }          -> { ok, name, upload: { url, method: "PUT" } }  (up to PLAYGROUND_IMAGE_MAX per page)
//   { action: "comment_add", id, body, quote? }              -> { ok, comment }
//   { action: "comment_resolve", commentId, resolved }       -> { ok, comment }
//   { action: "comment_delete", commentId }                  -> { ok }
// The text refers to an uploaded image as ![caption](img:<name>), the same syntax as in posts.

export type PlaygroundError = "bad_fields" | "too_long" | "bad_comment";

const clipLine = (v: unknown) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[‪-‮⁦-⁩﻿]/g, "").replace(/\s+/g, " ").trim() : "";
const clipBody = (v: unknown) =>
  typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[‪-‮⁦-⁩﻿]/g, "").trim() : "";

/** Validates a page create / update body. Returns snake_case columns. Unknown keys are ignored. */
export function parsePageInput(fields: unknown, mode: "create" | "update"):
  { ok: true; value: { title?: string; body?: string; lang?: PlaygroundLang } } | { ok: false; error: PlaygroundError } {
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return { ok: false, error: "bad_fields" };
  const b = fields as Record<string, unknown>;
  const v: { title?: string; body?: string; lang?: PlaygroundLang } = {};
  if (mode === "create" || b.title !== undefined) {
    const t = clipLine(b.title);
    if (t.length > PLAYGROUND_LIMITS.title) return { ok: false, error: "too_long" };
    v.title = t;
  }
  if (mode === "create" || b.body !== undefined) {
    const t = clipBody(b.body);
    if (t.length > PLAYGROUND_LIMITS.body) return { ok: false, error: "too_long" };
    v.body = t;
  }
  if (b.lang !== undefined) {
    if (!isPlaygroundLang(b.lang)) return { ok: false, error: "bad_fields" };
    v.lang = b.lang;
  }
  return { ok: true, value: v };
}

/** Validates a comment: 1 to 2000 characters, optional quote of up to 300. */
export function parseComment(body: unknown, quote: unknown): { ok: true; body: string; quote: string | null } | { ok: false; error: PlaygroundError } {
  const text = clipBody(body);
  if (!text || text.length > PLAYGROUND_LIMITS.comment) return { ok: false, error: "bad_comment" };
  const q = quote === undefined || quote === null ? "" : clipLine(quote);
  if (q.length > PLAYGROUND_LIMITS.quote) return { ok: false, error: "too_long" };
  return { ok: true, body: text, quote: q || null };
}

type Row = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : "");

export function pageFromRow(r: Row): PlaygroundPage {
  return {
    id: String(r.id), title: s(r.title), body: s(r.body), lang: r.lang === "en" ? "en" : "fa",
    authorName: s(r.author_name), createdAt: s(r.created_at), updatedAt: s(r.updated_at),
  };
}
export function commentFromRow(r: Row): PlaygroundComment {
  return {
    id: String(r.id), pageId: String(r.page_id), authorName: s(r.author_name),
    quote: typeof r.quote === "string" && r.quote ? r.quote : null, body: s(r.body), resolved: r.resolved === true, createdAt: s(r.created_at),
  };
}
export const isStoredName = isImageName;
