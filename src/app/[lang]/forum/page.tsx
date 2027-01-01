import { notFound } from "next/navigation";
import { ForumClient } from "@/components/forum/forum-client";
import { hasLocale } from "@/lib/i18n";
import { fetchThreads } from "@/lib/public-forum";
import { pageMetadata } from "@/lib/search-metadata";

export async function generateMetadata({ params }: PageProps<"/[lang]/forum">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return pageMetadata(lang, "/forum", lang === "fa" ? "انجمن" : "Forum",
    lang === "fa" ? "پرسش و گفت‌وگو میان مردم و دوستداران سُه." : "Questions and conversation among Soh's people and friends.");
}

export default async function Forum({ params }: PageProps<"/[lang]/forum">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const initial = await fetchThreads({ category: "all", sort: "latest", offset: 0 });
  return <ForumClient lang={lang} initial={initial} />;
}
