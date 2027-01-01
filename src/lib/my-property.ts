import { errorText } from "@/lib/api-errors";
import type { L, Locale } from "@/lib/i18n";

export const PROPERTY_LIMITS = { title: 100, specification: 500, details: 4000, max: 20, images: 10, shares: 20 } as const;

export type PropertyFields = {
  title: string;
  specification: string;
  details: string;
  lat: number | null;
  lon: number | null;
};

// Usernames only. The recipient never sees the owner's grant list.
export type PropertyRecord = PropertyFields & {
  id: string;
  /** Present only in the owner's editable list. */
  revision?: number;
  images: string[];
  owner: string | null;
  sharedWith: string[];
};
// The inbox never needs to download other people's notes, exact pins or file names.
export type SharedSummary = { id: string; title: string; owner: string; pinned: boolean; photoCount: number };
export type PropertyList = { username: string | null; mine: PropertyRecord[]; shared: SharedSummary[] };

export function normalizeUsername(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = input.trim().replace(/^@/, "");
  return /^[a-zA-Z][a-zA-Z0-9_]{2,23}$/.test(name) ? name.toLowerCase() : null;
}

const messages: Record<string, L> = {
  bad_username: { fa: "با حرف لاتین شروع کنید. ۳ تا ۲۴ حرف لاتین، عدد یا زیرخط بنویسید.", en: "Use 3–24 letters (a–z), digits or underscores. Start with a letter." },
  username_taken: { fa: "این نام کاربری در دسترس نیست.", en: "That username is unavailable." },
  username_required: { fa: "اول نام کاربری خود را انتخاب کنید.", en: "Choose your username first." },
  share_failed: { fa: "دسترسی داده نشد. نام کاربری را بررسی کنید.", en: "Could not share. Check the username." },
  not_found: { fa: "این ملک در دسترس نیست.", en: "This property is unavailable." },
  too_many_images: { fa: "برای هر ملک تا ۱۰ عکس می‌توانید بگذارید.", en: "You can add up to 10 photos per property." },
  too_many_shares: { fa: "به هر ملک تا ۲۰ نفر می‌توانند دسترسی داشته باشند.", en: "You can share a property with up to 20 people." },
  conflict: { fa: "ملک تغییر کرده است. پیش از تازه‌سازی، ویرایش‌هایتان را کپی کنید.", en: "This property changed. Copy any edits before refreshing." },
  load_failed: { fa: "اطلاعات دریافت نشد. دوباره امتحان کنید.", en: "Could not load the data. Try again." },
  photo_unavailable: { fa: "عکس بار نشد.", en: "Could not load this photo." },
};

export function propertyError(code: string, lang: Locale) {
  return Object.hasOwn(messages, code) ? messages[code][lang] : errorText(code, lang);
}
