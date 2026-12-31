// Shared by the pledge form, the coordinator and the donation routes.
// Amounts are whole tomans throughout. A pledge never represents money received.
import type { Locale } from "./i18n";
import { normalizePhone, toAsciiDigits } from "./profile";

export const CAUSE_LABEL = {
  families: { fa: "کمک به خانواده‌ها", en: "Families in need" },
  village: { fa: "آبادانی روستا", en: "Village projects" },
};
export type Cause = keyof typeof CAUSE_LABEL;
export type Pledge = {
  id: string;
  cause: Cause;
  amountToman: number;
  phone: string;
  status: "pledged" | "received" | "closed";
  createdAt: string;
  resolvedAt: string | null;
};

export const pledgeRef = (id: string) => id.slice(0, 8).toUpperCase();
export const formatAmount = (n: number, lang: Locale) => n.toLocaleString(lang === "fa" ? "fa-IR" : "en-US");
export const formatToman = (n: number, lang: Locale) =>
  formatAmount(n, lang) + (lang === "fa" ? " تومان" : n === 1 ? " toman" : " tomans");

export function parseToman(raw: unknown): number | null {
  if (typeof raw !== "string" || raw.length > 24) return null;
  const s = toAsciiDigits(raw.trim());
  // Only strip properly grouped thousands. Never reinterpret a decimal as a larger pledge.
  if (!/^(?:[0-9]{1,10}|[0-9]{1,3}(?:[,٬][0-9]{3}){1,3})$/.test(s)) return null;
  const n = Number(s.replace(/[,٬]/g, ""));
  return n >= 1 && n <= 9_999_999_999 ? n : null;
}

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type PledgeRow = { id: string; cause: Cause; amount_toman: number; phone: string };
export function parsePledge(b: Record<string, unknown>):
  | { ok: true; value: PledgeRow }
  | { ok: false; error: "bad_fields" | "bad_amount" | "bad_phone" | "iran_only" } {
  if (b.inIran !== true) return { ok: false, error: "iran_only" };
  if (typeof b.id !== "string" || !uuidV4.test(b.id) || (b.cause !== "families" && b.cause !== "village")) {
    return { ok: false, error: "bad_fields" };
  }
  const amount = parseToman(b.amountToman);
  if (amount === null) return { ok: false, error: "bad_amount" };
  const phone = typeof b.phone === "string" && b.phone.length <= 24 && normalizePhone(b.phone);
  if (!phone) return { ok: false, error: "bad_phone" };
  return { ok: true, value: { id: b.id.toLowerCase(), cause: b.cause, amount_toman: amount, phone } };
}

export const PURPOSES = {
  families: ["food", "health", "education", "essentials"],
  village: ["water", "repairs", "public_spaces", "heritage"],
} as const;
export type Purpose = (typeof PURPOSES)[Cause][number];
export const PURPOSE_LABEL = {
  food: { fa: "مواد غذایی", en: "Groceries" },
  health: { fa: "درمان و دارو", en: "Medical care" },
  education: { fa: "آموزش و لوازم مدرسه", en: "School expenses" },
  essentials: { fa: "نیازهای ضروری خانه", en: "Household essentials" },
  water: { fa: "آب‌رسانی", en: "Water supply" },
  repairs: { fa: "تعمیر و نگهداری", en: "Repairs" },
  public_spaces: { fa: "فضاهای عمومی", en: "Public spaces" },
  heritage: { fa: "حفظ آثار تاریخی", en: "Heritage conservation" },
};
export type ReportEntry = { month: string; cause: Cause; purpose: "received" | Purpose; amountToman: number };
export function isPurpose(cause: Cause, purpose: unknown): purpose is Purpose {
  return typeof purpose === "string" && (PURPOSES[cause] as readonly string[]).includes(purpose);
}
export function parseDistribution(b: Record<string, unknown>) {
  if (b.confirmed !== true || typeof b.id !== "string" || !uuidV4.test(b.id) ||
      (b.cause !== "families" && b.cause !== "village") || !isPurpose(b.cause, b.purpose)) return null;
  const amount = parseToman(b.amountToman);
  if (amount === null) return null;
  return { p_id: b.id.toLowerCase(), p_cause: b.cause, p_purpose: b.purpose, p_amount_toman: amount };
}
