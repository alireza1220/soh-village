import type { MetadataRoute } from "next";
import { DIALECT_PAGE_SIZE } from "@/lib/dialect";
import { locales } from "@/lib/i18n";
import { publicRows } from "@/lib/public-rows";
import { languageUrls } from "@/lib/search-metadata";
import { sections } from "@/lib/site";

// Public views reflect publication, edits and removals without a new deployment.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [entries, posts, threads] = await Promise.all([
    publicRows("public_dialect_entries?select=id&order=id.asc"),
    publicRows("public_posts?select=id,kind&order=id.asc"),
    publicRows("public_forum_threads?select=id&order=id.asc"),
  ]);
  const paths = new Set([
    "", "/book", "/connect", "/contact", "/contribute", "/credits", "/forum", "/map", "/news", "/photos", "/references",
    ...sections.map(s => `/${s.slug}`),
    ...entries.map(e => `/words/${e.id}`),
    ...posts.map(p => `/${p.kind === "book" ? "book" : "news"}/${p.id}`),
    ...threads.map(t => `/forum/${t.id}`),
  ]);
  for (let page = 2; page <= Math.ceil(entries.length / DIALECT_PAGE_SIZE); page++) {
    paths.add(`/words?page=${page}`);
  }
  return [...paths].flatMap(path => {
    const languages = languageUrls(path);
    return locales.map(lang => ({ url: languages[lang], alternates: { languages } }));
  });
}
