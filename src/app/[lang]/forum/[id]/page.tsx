import { cache } from "react";
import { notFound } from "next/navigation";
import { ForumThreadView } from "@/components/forum/forum-thread";
import { excerptOf } from "@/components/news/news-common";
import { hasLocale } from "@/lib/i18n";
import { fetchThread, fetchComments } from "@/lib/public-forum";
import { pageMetadata } from "@/lib/search-metadata";
import { UUID } from "@/lib/server-guard";
import { publicSupabase } from "@/lib/supabase";

const getThread = cache(async (id: string) => {
  if (!UUID.test(id) || !publicSupabase()) notFound();
  const thread = await fetchThread(id.toLowerCase());
  if (thread === null) throw new Error("Forum unavailable");
  if (!thread) notFound();
  return thread;
});

export async function generateMetadata({ params }: PageProps<"/[lang]/forum/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const thread = await getThread(id);
  const label = lang === "fa" ? "انجمن سُه" : "Soh forum";
  return pageMetadata(lang, `/forum/${thread.id}`, thread.title, `${label} · ${excerptOf(thread.body) || thread.title}`);
}

export default async function Conversation({ params }: PageProps<"/[lang]/forum/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const thread = await getThread(id);
  const comments = await fetchComments(thread.id);
  if (!comments) throw new Error("Forum comments unavailable");
  return <ForumThreadView lang={lang} id={thread.id} initial={{ thread, comments }} />;
}
