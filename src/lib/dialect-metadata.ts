import { KIND_LABEL, NOT_CONFIRMED, type DialectEntry } from "@/lib/dialect";
import type { Locale } from "@/lib/i18n";
import { languageUrls } from "@/lib/search-metadata";

function excerpt(text: string, length: number) {
  const chars = Array.from(text);
  return chars.length <= length ? text : chars.slice(0, length - 1).join("").trimEnd() + "…";
}

export function dialectMetadata(entry: DialectEntry, lang: Locale) {
  const fa = lang === "fa";
  const meaning = fa ? entry.meaningFa || entry.meaningEn : entry.meaningEn || entry.meaningFa;
  const gloss = excerpt(meaning, 64);
  const title = fa ? `«${gloss}» به سُهی` : `"${gloss}" in Sohi`;
  const status = entry.confirmed ? "" : `${NOT_CONFIRMED[lang]}. `;
  const term = excerpt(entry.soh, 62);
  const description = status + (fa
    ? `${KIND_LABEL[entry.kind].fa}ٔ سُهی «${term}» به معنی «${excerpt(meaning, 72)}».`
    : `Sohi ${entry.kind} “${term}” means “${excerpt(meaning, 72)}”.`);
  const path = `/words/${entry.id}`;
  const url = languageUrls(path)[lang];
  // Sentences are examples. Don't present an unconfirmed contribution as a definition.
  const data = entry.kind === "word" && entry.confirmed
    ? { "@type": "DefinedTerm", name: entry.soh, description: meaning, inDefinedTermSet: languageUrls("/words")[lang] }
    : { "@type": "WebPage", name: title, description, inLanguage: lang };
  const jsonLd = JSON.stringify({ "@context": "https://schema.org", url, ...data }).replace(/</g, "\\u003c");
  return { path, title, description, jsonLd };
}
