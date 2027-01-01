import { notFound } from "next/navigation";
import { BookClient } from "@/components/book/book-client";
import { BOOK } from "@/lib/book";
import { hasLocale } from "@/lib/i18n";
import { getContents, getPost } from "@/lib/posts-server";
import { pageMetadata } from "@/lib/search-metadata";
import { pageReadSignal } from "@/lib/supabase";

export async function generateMetadata({ params }: PageProps<"/[lang]/book">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const { title, author, year } = BOOK;
  return pageMetadata(lang, "/book", title[lang], lang === "fa"
    ? `${title.fa}، نوشته‌ی ${author.fa}، سال ${year.fa}.`
    : `${title.en}, written by ${author.en} in ${year.en}.`);
}

export default async function Book({ params }: PageProps<"/[lang]/book">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const signal = pageReadSignal();
  // Older installations lack chapter_no. Leave the existing browser fallback intact.
  const contents = await getContents(signal).catch(() => null);
  // The first chapter can disappear between reads. The index still exists.
  const chapter = contents?.length ? await getPost(contents[0].id, "book", signal).catch(() => undefined) : undefined;
  return <BookClient lang={lang} contents={contents} chapter={chapter} />;
}
