// The village book (/{lang}/book). Only what is known about it: title, author, year. Its chapters are written by admins (posts of kind "book").
import type { L } from "./i18n";

export const BOOK = {
  title: { fa: "فرهنگ عامیانه مردم روستای سُه", en: "Folk culture of the people of Soh" },
  author: { fa: "حاج سید ابوتراب هاشمی سُهی", en: "Haj Seyed Abutorab Hashemi Sohi" },
  year: { fa: "۱۳۷۳", en: "1373 (1994-95)" },
} satisfies Record<string, L>;
