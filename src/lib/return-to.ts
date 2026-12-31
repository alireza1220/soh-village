// SHARED CONTRACT. "Where did the visitor want to go" before being sent to log in or finish the profile.
// Pure helpers plus a tiny localStorage memory (the e-mail link may open in another tab, so sessionStorage is not enough).
// The login redirect_to NEVER carries a query string (the Supabase redirect allow-list is exact), so `next` is remembered here.
// Owned by the architect.
import type { Locale } from "@/lib/i18n";

const KEY = "soh.next";
const TTL_MS = 60 * 60 * 1000;

/** A same-site path "/fa/..." or "/en/..." (optionally with ?query and #hash), or null. Never login / reset-password (loops). */
export function safeNext(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const p = raw.trim();
  if (p.length < 3 || p.length > 2048) return null;
  if (!/^\/(fa|en)(?:[/?#][\x21-\x7e]*)?$/.test(p) || p.includes("//") || p.includes("\\")) return null;
  const path = p.split(/[?#]/)[0];
  if (/\/(login|reset-password)\/?$/.test(path) || new URL(p, "https://soh.invalid").pathname !== path) return null;
  if (/[?&#](?:access_token|refresh_token|token_hash|code)=/i.test(p)) return null;
  return p;
}

export const loginHref = (lang: Locale, next?: string) => `/${lang}/login${safeNext(next) ? `?next=${encodeURIComponent(next!)}` : ""}`;
export const profileHref = (lang: Locale, next?: string) => `/${lang}/profile${safeNext(next) ? `?next=${encodeURIComponent(next!)}` : ""}`;

/** The header and Create menu return to the current page, including its filter and card anchor. */
export function pageLoginHref(lang: Locale, pathname: string, suffix = "", signup = false) {
  const next = safeNext(pathname + suffix) ?? safeNext(pathname);
  const href = loginHref(lang, next ?? undefined);
  return signup ? `${href}${next ? "&" : "?"}view=signup` : href;
}

/** Reading a page or using admin tools doesn't require an ad seller's address. */
export function canResumePage(path: string | null) {
  return !!path && !/^\/(fa|en)\/(market|careers|needs|property)(?:\?[^#]*)?#pg-form-title$/.test(path);
}

/** Dictionary submissions require a login, but no marketplace profile. */
export const isDialectContribution = (path: string | null) =>
  path !== null && /^\/(fa|en)\/words#add-(word|sentence)$/.test(path);

function store(key: string, p: string | null): void {
  try { localStorage.setItem(key, JSON.stringify({ p, t: Date.now() })); } catch { /* private mode */ }
}

// An explicit null means the email was requested from a bare login page.
function read(key: string, consume = false): string | null | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (consume) localStorage.removeItem(key);
    if (!raw) return;
    const o = JSON.parse(raw) as { p?: unknown; t?: unknown };
    if (typeof o.t !== "number" || Date.now() - o.t > TTL_MS) return;
    return safeNext(typeof o.p === "string" ? o.p : null);
  } catch {
    return;
  }
}

export function rememberNext(path: string | null | undefined): void {
  const p = safeNext(path);
  if (p) store(KEY, p);
}

export const peekNext = () => read(KEY) ?? null;
export const takeNext = () => read(KEY, true) ?? null;

// Another tab can visit login while the mail is in transit. Keep the requesting
// tab's destination separately, once per exact callback URL, with the same expiry.
type Callback = "login" | "reset-password";
const emailKey = (lang: Locale, callback: Callback) => `${KEY}.email.${lang}.${callback}`;

export function rememberEmailNext(lang: Locale, callback: Callback, path: string | null): void {
  store(emailKey(lang, callback), safeNext(path));
}

export function takeEmailNext(lang: Locale, callback: Callback, fallback: string | null): string | null {
  const next = read(emailKey(lang, callback), true);
  return next === undefined ? safeNext(fallback) : next;
}
