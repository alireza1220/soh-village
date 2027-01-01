// SHARED CONTRACT for Soh dialect words and sentences: limits, validation, the shape of the public view, and the API. Pure TypeScript.
// Everyone reads the public_dialect_entries view; only logged-in members write, through POST /api/dialect.

export const DIALECT_KINDS = ["word", "sentence"] as const;
export type DialectKind = (typeof DIALECT_KINDS)[number];
export const isDialectKind = (v: unknown): v is DialectKind => typeof v === "string" && (DIALECT_KINDS as readonly string[]).includes(v);
export const KIND_LABEL: Record<DialectKind, { fa: string; en: string }> = {
  word: { fa: "واژه", en: "Word" },
  sentence: { fa: "جمله", en: "Sentence" },
};
export const NOT_CONFIRMED = { fa: "تأییدنشده", en: "Not confirmed" };
export const DIALECT_PAGE_SIZE = 12;
export const DIALECT_LIMITS = { soh: 500, meaning: 1000, note: 2000, toldBy: 100, perDay: 100 } as const;
export const DIALECT_COLUMNS = "id,kind,soh,meaning_fa,meaning_en,note,told_by,confirmed,author_name,created_at";

export type DialectInput = { kind: DialectKind; soh: string; meaning_fa: string; meaning_en: string; note: string; told_by: string };
export type DialectError = "bad_fields" | "dialect_soh_required" | "dialect_meaning_required" | "too_long";

const INVISIBLE = /[‪-‮⁦-⁩﻿]/g; // direction overrides and BOM; the Persian half-space (U+200C) stays
export const line = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(INVISIBLE, "").replace(/\s+/g, " ").trim() : "");
export const text = (v: unknown) =>
  typeof v === "string"
    ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(INVISIBLE, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
    : "";

/** The whole entry, for both "create" and "update" (an update replaces all six fields). At least one meaning (Persian or English). */
export function parseDialectInput(b: Record<string, unknown>): { ok: true; value: DialectInput } | { ok: false; error: DialectError } {
  if (!isDialectKind(b.kind)) return { ok: false, error: "bad_fields" };
  const value: DialectInput = { kind: b.kind, soh: line(b.soh), meaning_fa: line(b.meaningFa), meaning_en: line(b.meaningEn), note: text(b.note), told_by: line(b.toldBy) };
  if (!value.soh) return { ok: false, error: "dialect_soh_required" };
  if (!value.meaning_fa && !value.meaning_en) return { ok: false, error: "dialect_meaning_required" };
  if (value.soh.length > DIALECT_LIMITS.soh || value.meaning_fa.length > DIALECT_LIMITS.meaning || value.meaning_en.length > DIALECT_LIMITS.meaning || value.note.length > DIALECT_LIMITS.note || value.told_by.length > DIALECT_LIMITS.toldBy)
    return { ok: false, error: "too_long" };
  return { ok: true, value };
}

export type DialectEntry = {
  id: string; kind: DialectKind; soh: string; meaningFa: string; meaningEn: string; note: string; toldBy: string; confirmed: boolean; authorName: string | null; createdAt: string;
};
const s = (v: unknown) => (typeof v === "string" ? v : "");
export function dialectFromRow(r: Record<string, unknown>): DialectEntry {
  return {
    id: String(r.id), kind: isDialectKind(r.kind) ? r.kind : "word", soh: s(r.soh), meaningFa: s(r.meaning_fa), meaningEn: s(r.meaning_en), note: s(r.note), toldBy: s(r.told_by),
    confirmed: r.confirmed === true, authorName: typeof r.author_name === "string" && r.author_name ? r.author_name : null, createdAt: s(r.created_at),
  };
}

// Members only: Authorization: Bearer <login token>. Rate limited per IP and per user (kind "dialect"). No profile is required.
// POST /api/dialect
//   { action: "create", kind, soh, meaningFa, meaningEn, note, toldBy }      -> { ok, id }   (400 too_many_entries at DIALECT_LIMITS.perDay a day per member)
//   { action: "update", id, kind, soh, meaningFa, meaningEn, note, toldBy }  -> { ok }       (your own visible entry; an edit sets confirmed back to false; 404 not_found)
//   { action: "delete", id }                                                  -> { ok }       (your own; hidden, an admin can restore it)
//   { action: "mine" }                                                        -> { ok, ids }  (ids of your visible entries, so the page can offer edit / delete)
// Reading needs no login at all.
//
// Admin side: POST /api/admin/dialect (admins only)
//   { action: "list", status?: "ok"|"removed"|"all", q?, offset? } -> { ok, entries: AdminDialectEntry[], total }   (page of 50, newest first)
//   { action: "set", id, fields: { status?, confirmed? } }          -> { ok, entry }
//   { action: "delete", id }                                        -> { ok }   (for good)
export type AdminDialectEntry = Omit<DialectEntry, "authorName"> & { status: "ok" | "removed"; authorName: string; authorId: string | null };
