import type { L } from "./i18n";

// Official community channels. Icons live in src/components/icons.tsx (SocialIcon, by id).
/** One of several pages behind a single icon (the icon then opens a small menu instead of a link). */
export type SocialAccount = { handle: string; href: string };
export type SocialLink = { id: "facebook" | "instagram" | "telegram"; href: string; label: L; accounts?: SocialAccount[] };

export const socialLinks: SocialLink[] = [
  { id: "facebook", href: "https://www.facebook.com/sohiran", label: { fa: "فیس‌بوک سُه", en: "Soh on Facebook" } },
  {
    id: "instagram", href: "https://www.instagram.com/soh_village/", label: { fa: "اینستاگرام سُه", en: "Soh on Instagram" },
    // Three pages behind the one icon. Share-tracking parameters (?avpt=..., ?jplx=...) are left off the links on purpose.
    accounts: [
      { handle: "@soh_village", href: "https://www.instagram.com/soh_village/" },
      { handle: "@soh_nature", href: "https://www.instagram.com/soh_nature/" },
      { handle: "@nature_soh", href: "https://www.instagram.com/nature_soh/" },
    ],
  },
  { id: "telegram", href: "https://t.me/esfahansohi", label: { fa: "تلگرام سُه", en: "Soh on Telegram" } },
];
