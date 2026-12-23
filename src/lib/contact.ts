// SHARED CONTRACT for the Contact us page: what a visitor sends, how it is validated, and how it looks to an admin.
// Pure TypeScript (browser + server). Table public.contact_requests (private, server only).
import { toAsciiDigits } from "@/lib/profile";

export const CONTACT_TOPICS = ["question", "suggestion", "problem", "share", "other"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];
export const isContactTopic = (v: unknown): v is ContactTopic => typeof v === "string" && (CONTACT_TOPICS as readonly string[]).includes(v);
export const CONTACT_STATUSES = ["new", "read", "done"] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];
export const isContactStatus = (v: unknown): v is ContactStatus => typeof v === "string" && (CONTACT_STATUSES as readonly string[]).includes(v);
export const CONTACT_LIMITS = { name: 80, email: 120, phone: 20, message: 10000, note: 500 } as const;

export const TOPIC_LABEL: Record<ContactTopic, { fa: string; en: string }> = {
  question: { fa: "پرسش", en: "Question" },
  suggestion: { fa: "پیشنهاد", en: "Suggestion" },
  problem: { fa: "گزارش مشکل", en: "Report a problem" },
  share: { fa: "فرستادن عکس یا اطلاعات", en: "Share a photo or information" },
  other: { fa: "موضوع دیگر", en: "Something else" },
};

// POST /api/contact  (PUBLIC; rate limited per IP and, when logged in, per user; an optional Authorization: Bearer attaches the user id)
//   body { topic, name, email?, phone?, message, lang, homepage? }   homepage is a honeypot: when it is filled the request is dropped silently (still answers ok).
//   -> { ok: true }   errors: 400 with a code from api-errors.ts, 429 rate_limited, 503 not_configured.
//   The request is saved first; the notification email is best effort (a mail failure never fails the visitor's request).
export type ContactInput = { topic: ContactTopic; name: string; email: string | null; phone: string | null; message: string; lang: "fa" | "en" };
export type ContactError = "bad_fields" | "request_name_required" | "request_contact_required" | "bad_email" | "bad_request_phone" | "request_message_required" | "too_long";

const clipLine = (v: unknown) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[‪-‮⁦-⁩﻿]/g, "").replace(/\s+/g, " ").trim() : "";
const clipText = (v: unknown) =>
  typeof v === "string"
    ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[‪-‮⁦-⁩﻿]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
    : "";
const EMAIL_RE = /^[^\s@<>,;:"']+@[^\s@<>,;:"']+\.[^\s@<>,;:"']{2,}$/;

/** Validates what the form sends. Unknown keys are ignored. */
export function parseContactInput(b: Record<string, unknown>): { ok: true; value: ContactInput } | { ok: false; error: ContactError } {
  if (!isContactTopic(b.topic)) return { ok: false, error: "bad_fields" };
  const name = clipLine(b.name);
  if (!name) return { ok: false, error: "request_name_required" };
  if (name.length > CONTACT_LIMITS.name) return { ok: false, error: "too_long" };
  const emailRaw = clipLine(b.email);
  const phoneRaw = toAsciiDigits(clipLine(b.phone)).replace(/[\s\-().]/g, "");
  if (!emailRaw && !phoneRaw) return { ok: false, error: "request_contact_required" };
  if (emailRaw && (emailRaw.length > CONTACT_LIMITS.email || !EMAIL_RE.test(emailRaw))) return { ok: false, error: "bad_email" };
  if (phoneRaw && !/^\+?[0-9]{6,15}$/.test(phoneRaw)) return { ok: false, error: "bad_request_phone" };
  const message = clipText(b.message);
  if (!message) return { ok: false, error: "request_message_required" };
  if (message.length > CONTACT_LIMITS.message) return { ok: false, error: "too_long" };
  return { ok: true, value: { topic: b.topic, name, email: emailRaw || null, phone: phoneRaw || null, message, lang: b.lang === "en" ? "en" : "fa" } };
}

/** A request as an admin sees it. */
export type ContactRequest = {
  id: string; topic: ContactTopic; name: string; email: string | null; phone: string | null; message: string; lang: "fa" | "en";
  loggedIn: boolean; status: ContactStatus; note: string | null; emailed: boolean; emailError: string | null; createdAt: string;
};
const s = (v: unknown) => (typeof v === "string" ? v : "");
const sn = (v: unknown) => (typeof v === "string" && v ? v : null);
export function contactFromRow(r: Record<string, unknown>): ContactRequest {
  return {
    id: String(r.id), topic: isContactTopic(r.topic) ? r.topic : "other", name: s(r.name), email: sn(r.email), phone: sn(r.phone), message: s(r.message),
    lang: r.lang === "en" ? "en" : "fa", loggedIn: typeof r.user_id === "string" && !!r.user_id, status: isContactStatus(r.status) ? r.status : "new",
    note: sn(r.admin_note), emailed: r.emailed === true, emailError: sn(r.email_error), createdAt: s(r.created_at),
  };
}
