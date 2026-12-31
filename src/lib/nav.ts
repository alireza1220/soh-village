import { donationsEnabled } from "@/lib/donation-feature";
import type { L, Locale } from "./i18n";
import { sectionBySlug } from "./site";

// Header and footer navigation data (bilingual). Add or move a link here and the header mega-menu,
// the mobile drawer and the footer columns all follow.
//   slug  : a section from site.ts (label comes from its title) or a standalone route
//   label : only for standalone routes (news, photos, map, references, credits, contribute, my)
export type NavDef = { slug: string; label?: L };
export type NavGroupDef = { id: string; label: L; description: L; items: NavDef[] };

const routeLabels: Record<string, L> = {
  news: { fa: "خبر و رویداد", en: "News & events" },
  photos: { fa: "عکس‌ها و ویدیوها", en: "Photos and videos" },
  map: { fa: "نقشه", en: "Map" },
  references: { fa: "راهنما و منابع", en: "Guide and sources" },
  credits: { fa: "منبع عکس‌ها", en: "Photo credits" },
  contribute: { fa: "مشارکت", en: "Contribute" },
  donate: { fa: "همیاری با سُه", en: "Support Soh" },
  contact: { fa: "تماس با ما", en: "Contact us" },
  forum: { fa: "انجمن", en: "Forum" },
  book: { fa: "فرهنگ عامیانه مردم سُه", en: "Folk culture book" },
  my: { fa: "آگهی‌های من", en: "My ads" },
  profile: { fa: "مشخصات من", en: "My profile" },
  login: { fa: "ورود", en: "Log in" },
};

export const navGroups: NavGroupDef[] = [
  {
    id: "community",
    label: { fa: "جمع روستا", en: "Community" },
    description: { fa: "خبرها، گفت‌وگو و مشارکت.", en: "News, conversation and taking part." },
    items: [{ slug: "news" }, { slug: "forum" }, { slug: "donate" }, { slug: "contribute" }],
  },
  {
    id: "explore",
    label: { fa: "کاوش", en: "Explore" },
    description: { fa: "تاریخ، مردم، آیین‌ها، غذا، عکس‌ها و ویدیوها.", en: "History, people, traditions, food, photos and videos." },
    items: [{ slug: "history" }, { slug: "people" }, { slug: "traditions" }, { slug: "book" }, { slug: "food" }, { slug: "photos" }],
  },
  {
    id: "plan",
    label: { fa: "سفر به سُه", en: "Plan your visit" },
    description: { fa: "دیدنی‌ها، اقامت، خرید و بانک.", en: "Sights, stays, shopping, banks." },
    items: [{ slug: "tourism" }, { slug: "stay" }, { slug: "shop" }, { slug: "stores" }, { slug: "hospital" }, { slug: "banks" }, { slug: "map" }],
  },
  {
    id: "market",
    label: { fa: "بازارچه", en: "Market" },
    description: { fa: "خرید و فروش، نیازمندی و کار. بدون پرداخت.", en: "Buy, sell, wanted, jobs. No payments." },
    items: [{ slug: "market" }, { slug: "needs" }, { slug: "careers" }, { slug: "property" }, { slug: "my" }],
  },
  {
    id: "guide",
    label: { fa: "راهنما", en: "Guide" },
    description: { fa: "گویش، منابع و تماس.", en: "Dialect, sources, contact." },
    items: [{ slug: "words" }, { slug: "resources" }, { slug: "references" }, { slug: "credits" }, { slug: "contact" }],
  },
];

export type NavItem = { href: string; label: string; slug: string };
export type NavGroup = { id: string; label: string; description: string; items: NavItem[] };

/** Resolve the nav for one language: real hrefs (/fa/history) and plain strings, safe to pass to client components. */
export function resolveNav(lang: Locale): NavGroup[] {
  const showDonations = donationsEnabled();
  return navGroups.map((g) => ({
    id: g.id,
    label: g.label[lang],
    description: g.description[lang],
    items: g.items.filter((i) => showDonations || i.slug !== "donate").map((i) => ({
      slug: i.slug,
      href: `/${lang}/${i.slug}`,
      label: (i.label ?? routeLabels[i.slug] ?? sectionBySlug(i.slug)?.title)?.[lang] ?? i.slug,
    })),
  }));
}

/** Bilingual UI microcopy for the shell (header, drawer, footer, search button). */
export const ui = {
  skip: { fa: "پرش به محتوا", en: "Skip to main content" },
  mainNav: { fa: "منوی اصلی", en: "Main navigation" },
  footerNav: { fa: "پیوندهای پایین صفحه", en: "Footer links" },
  social: { fa: "شبکه‌های اجتماعی", en: "Social media" },
  search: { fa: "جستجو", en: "Search" },
  menu: { fa: "منو", en: "Menu" },
  closeMenu: { fa: "بستن منو", en: "Close menu" },
  contribute: { fa: "مشارکت", en: "Contribute" },
  logo: { fa: "روستای سُه، صفحه‌ی اصلی", en: "Soh village, home page" },
  footerAbout: { fa: "سایت جامعه‌ی روستای سُه، اصفهان.", en: "Community site for Soh village, Isfahan." },
  draft: { fa: "پیش‌نویس از منابع عمومی.", en: "Draft from public sources." },
  builtBy: { fa: "ساخته‌ی علیرضا مونسی سُهی", en: "Built by Alireza Mounesi Sohi" },
  credits: { fa: "منبع عکس‌ها", en: "Photo credits" },
  news: { fa: "خبر و رویداد", en: "News & events" },
  my: { fa: "آگهی‌های من", en: "My ads" },
  profile: { fa: "مشخصات من", en: "My profile" },
} satisfies Record<string, L>;
