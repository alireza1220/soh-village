import { notFound } from "next/navigation";
import { BookClient } from "@/components/book/book-client";
import { excerptOf } from "@/components/news/news-common";
import { BOOK } from "@/lib/book";
import { hasLocale } from "@/lib/i18n";
import { postText } from "@/lib/posts";
import { getContents, getPost } from "@/lib/posts-server";
import { pageMetadata } from "@/lib/search-metadata";

export async function generateMetadata({ params }: PageProps<"/[lang]/book/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const chapter = await getPost(id, "book");
  const { title, body } = postText(chapter, lang);
  return pageMetadata(lang, `/book/${chapter.id}`, title, `${BOOK.title[lang]} · ${excerptOf(body, 115) || title}`);
}

export default async function Chapter({ params }: PageProps<"/[lang]/book/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const [chapter, contents] = await Promise.all([getPost(id, "book"), getContents()]);
  return <BookClient lang={lang} contents={contents} chapter={chapter} />;
}
