import { cache } from "react";
import { notFound } from "next/navigation";
import { PageBanner } from "@/components/page-banner";
import { EntryCard } from "@/components/dialect/dialect-entry";
import { DIALECT_COLUMNS, KIND_LABEL, dialectFromRow } from "@/lib/dialect";
import { dialectMetadata } from "@/lib/dialect-metadata";
import { hasLocale } from "@/lib/i18n";
import { publicRows } from "@/lib/public-rows";
import { pageMetadata } from "@/lib/search-metadata";
import { UUID } from "@/lib/server-guard";
import "@/styles/dialect.css";

// Share the lookup between the head and body for this request only. A removal
// must take effect on the very next request, even for an already visited URL.
const loadEntry = cache(async (id: string) => {
  if (!UUID.test(id)) notFound();
  const [row] = await publicRows(`public_dialect_entries?select=${DIALECT_COLUMNS}&id=eq.${id.toLowerCase()}&order=id.asc`);
  if (!row) notFound();
  return dialectFromRow(row);
});

type Props = PageProps<"/[lang]/words/[id]">;

export async function generateMetadata({ params }: Props) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) return {};
  const { path, title, description } = dialectMetadata(await loadEntry(id), lang);
  return pageMetadata(lang, path, title, description);
}

export default async function WordPage({ params }: Props) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const entry = await loadEntry(id);
  const { title, jsonLd } = dialectMetadata(entry, lang);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <PageBanner compact lang={lang} title={title} crumbs={[
        { label: lang === "fa" ? "خانه" : "Home", href: `/${lang}` },
        { label: lang === "fa" ? "واژه‌نامهٔ سُهی" : "The Sohi dictionary", href: `/${lang}/words` },
        { label: KIND_LABEL[entry.kind][lang] },
      ]} />
      <div className="wrap narrow section">
        <EntryCard lang={lang} entry={entry} />
      </div>
    </>
  );
}
