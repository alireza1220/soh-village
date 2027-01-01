import type { Metadata } from "next";
import type { L, Locale } from "@/lib/i18n";
import { siteName } from "@/lib/site";

export const SITE_URL = "https://www.soh-village.site";

// Some of the short on-page introductions need context in a search result.
export const sectionDescriptions: Record<string, L> = {
  history: {
    fa: "روایت‌های تاریخی دربارهٔ نام و پیشینهٔ روستای سُه، راه کاروان‌رو و بناهای قدیمی روستا.",
    en: "Read accounts of the origins of Soh’s name, the old caravan road and the village’s historic buildings.",
  },
  tourism: {
    fa: "راهنمای دیدنی‌های روستای سُه، از کاروانسرا و آسیاب‌ها تا زیارتگاه‌ها و مسیرهای طبیعت‌گردی.",
    en: "Explore Soh’s caravanserai, mills, shrines and walking routes in and around the village.",
  },
  people: {
    fa: "زندگی‌نامه و روایت‌هایی دربارهٔ چهره‌ها و خانواده‌های مرتبط با روستای سُه در استان اصفهان.",
    en: "Biographies and accounts of people and families connected to Soh village in Isfahan province.",
  },
  resources: {
    fa: "پیوندهای مربوط به روستای سُه در وب‌سایت‌ها، خبرگزاری‌ها و شبکه‌های اجتماعی.",
    en: "Find websites, news coverage and social media posts about Soh village.",
  },
};

/** Paths start after the locale, e.g. "/history" or "" for the home page. */
export function languageUrls(path: string) {
  return { fa: `${SITE_URL}/fa${path}`, en: `${SITE_URL}/en${path}` };
}

export function pageMetadata(lang: Locale, path: string, title: string, description: string): Metadata {
  const languages = languageUrls(path);
  return {
    title: path ? `${title} · ${siteName[lang]}` : title,
    description,
    alternates: { canonical: languages[lang], languages },
  };
}
