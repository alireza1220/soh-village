import { readFileSync } from "node:fs";
import path from "node:path";
import type { L } from "./i18n";
import { commentFor } from "./reference-comments";

export type RefItem = { url: string; comment: L };
export type RefGroup = { id: string; title: L; items: RefItem[] };

// Brackets in pairs belong to the address (File:Name_(14).jpg); a lone ")" closes the sentence's own bracket.
const URL_RE = /https?:\/\/(?:[^\s|<>()\]]|\([^\s|<>()\]]*\))+/g;
const STATUSES = new Set(["200", "404", "403", "blocked", "not checked", "not reached", "no dns", "snippet read", "not used", "listed", "200 (chrome)"]);

function isStatus(value: string) {
  return STATUSES.has(value.trim().toLowerCase());
}

const TITLES: Record<string, L> = {
  "1. About Soh itself": { fa: "درباره‌ی خود سُه", en: "About Soh itself" },
  "2. Soh caravanserai, heritage and Siroux": { fa: "کاروانسرا، میراث و سیرو", en: "Caravanserai, heritage and Siroux" },
  "3. Muharram and traditions": { fa: "محرم و آیین‌ها", en: "Muharram and traditions" },
  "4. Dialect and language": { fa: "گویش و زبان", en: "Dialect and language" },
  "5. Neighbouring places and region": { fa: "جاهای همسایه و منطقه", en: "Neighbouring places and the region" },
  "6. Videos (none of Soh itself)": { fa: "ویدیوهای منطقه در آپارات", en: "Regional clips on Aparat" },
  "7. Photos": { fa: "عکس‌ها، در فهرست اصلی", en: "Photos, in the master list" },
  "8. Practical: stay, shops, banks, property, law": { fa: "اقامت، خرید، بانک، ملک و قانون", en: "Stay, shops, banks, property and law" },
  "9. People and memorials": { fa: "افراد و یادبودها", en: "People and memorials" },
  "11. Second pass, 24 Nov 2026": { fa: "منابع تکمیلی، ۳ آذر ۱۴۰۵", en: "Additional sources, 24 Nov 2026" },
  "12. Sources of the blog posts, 24 Dec 2026": { fa: "منابع نوشته‌های وبلاگ، ۴ دی ۱۴۰۵", en: "Sources of the blog posts, 24 Dec 2026" },
  "B. Free-licence photos of the area (not used)": { fa: "دیگر عکس‌های آزاد منطقه", en: "Other free-licence photos of the area" },
  "C. Possibly Soh, identity uncertain (not used)": { fa: "شاید سُه باشد", en: "Possibly Soh" },
  "D. Real photos of Soh, protected by copyright (links only)": { fa: "پیوند به عکس‌های سُه که حق نشر دارند", en: "Links to copyrighted photos of Soh" },
};

/** Unrelated or never confirmed to mention Soh: kept in research/, not listed on the site. */
const NOT_LISTED = new Set([
  "Kojaro: villages that became film locations (Soh not confirmed in it)",
  "Siroux 1949 book (for sale listing)",
  "Isfahan heritage: boundaries of three historic caravanserais",
  "54 Iranian caravanserais on the UNESCO list",
  "13 caravanserais registered nationally",
  "Preview of Kurdisch-Persische Forschungen",
  "Columbia academic commons (dialect-related download)",
  "Iranian dialect papers (not Soh)",
  "SID dialect paper",
  "News on Isfahan's local dialects",
  "Isfahan Emrooz (county martyrs commemoration story; its article URL: https://esfahanemrooz.ir/بخش-شهرستان-شاهین-شهر-میمه-15/36243-بزرگداشت-سرداران-بیش-از)",
  "National martyrs database (no Soh entry found; https://shohada.org/fa/shahid/101025 was an unrelated person)",
  "Pages about Sohr, Sohra, Sohanak, Sohr va Firuzan, Soh in Sistan («سه‌کوهه», ), Tepe Sialk (), Tell Jemmeh, Atr Afshan, Pirasafneh, Esfeh, Esfahanak-e Sofla, Mount Soffeh",
  "old-photo pages (120-year-old village photo; not Soh",
  "Other Iranica articles that came up",
  "Road crash on the Kalahrud road, 10 Mehr 1404 (unrelated to tourism)",
  "Soha Village Resort, a different place); (unrelated fan page",
  "general Shahin Shahr pages, no Soh content",
  "Tepe Kohneh Deh Sehkani, a different \"Seh\"",
  "Vercel pricing pages ( , ) from the hosting question",
]);

function cleanUrl(url: string) {
  return url.replace(/[.,;]+$/g, "");
}

function headingOf(part: string) {
  const nl = part.indexOf("\n");
  return { title: (nl === -1 ? part : part.slice(0, nl)).trim(), body: nl === -1 ? "" : part.slice(nl + 1) };
}

function cellsOf(line: string) {
  return line.trim().split("|").map((c) => c.trim()).filter(Boolean);
}

function noteFrom(line: string, urls: string[]) {
  const trimmed = line.trim();
  if (trimmed.startsWith("|")) {
    const cells = cellsOf(trimmed);
    if (!cells.length || cells[0] === "Status" || cells[0] === "File" || cells[0] === "What" || /^-+$/.test(cells[0] ?? "")) return null;
    if (isStatus(cells[0] ?? "")) return cells.slice(2).join(" · ") || cells.slice(1).join(" · ");
    if ((cells[0] ?? "").startsWith("http")) return cells.slice(1).join(" · ");
    return cells.filter((c) => !c.startsWith("http")).join(" · ") || cells[0] || "";
  }
  let text = trimmed.replace(/^[-*]\s*/, "");
  for (const url of urls) text = text.replace(url, "");
  return text.replace(/\s+/g, " ").replace(/^[,;:\-–—()\s]+|[,;:\-–—()\s]+$/g, "").trim();
}

function groupsFrom(name: string): RefGroup[] {
  // The folder is spelled out so the build traces only research/, not the whole project.
  const text = readFileSync(path.join(process.cwd(), "research", name), "utf8");
  const parts = text.split(/^## /m).slice(1);
  const groups: RefGroup[] = [];
  for (const part of parts) {
    const { title, body } = headingOf(part);
    const items: RefItem[] = [];
    const seen = new Set<string>();
    for (const line of body.split("\n")) {
      const urls = [...line.matchAll(URL_RE)].map((m) => cleanUrl(m[0]));
      if (!urls.length) continue;
      const note = noteFrom(line, urls);
      if (note === null || NOT_LISTED.has(note)) continue;
      for (const url of urls) {
        const key = `${url}\n${note}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({ url, comment: commentFor(note) });
      }
    }
    if (!items.length) continue;
    groups.push({
      id: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
      title: TITLES[title] ?? { fa: title, en: title },
      items,
    });
  }
  return groups;
}

/** Every URL kept in the research notes, in the order the notes list them. */
export function loadResearchLinks(): RefGroup[] {
  return [...groupsFrom("all-links.md"), ...groupsFrom("photo-links.md")];
}
