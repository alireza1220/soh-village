import { notFound } from "next/navigation";
import { PageBanner } from "@/components/page-banner";
import { excerptOf, nt } from "@/components/news/news-common";
import { PostCard } from "@/components/news/post-card";
import { hasLocale } from "@/lib/i18n";
import { postText } from "@/lib/posts";
import { getPost } from "@/lib/posts-server";
import { pageMetadata } from "@/lib/search-metadata";
import "@/styles/news.css";

export async function generateMetadata({ params }: PageProps<"/[lang]/news/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const post = await getPost(id, "news");
  const { title, body } = postText(post, lang);
  return pageMetadata(lang, `/news/${post.id}`, title, `${nt[post.kind][lang]} · ${excerptOf(body) || title}`);
}

export default async function NewsPost({ params }: PageProps<"/[lang]/news/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const post = await getPost(id, "news");
  const fa = lang === "fa";
  return (
    <>
      <PageBanner compact lang={lang} title={postText(post, lang).title} crumbs={[
        { label: fa ? "خانه" : "Home", href: `/${lang}` },
        { label: fa ? "خبر و رویداد" : "News & events", href: `/${lang}/news` },
        { label: nt[post.kind][lang] },
      ]} />
      <div className="wrap nw-page"><PostCard post={post} lang={lang} open /></div>
    </>
  );
}
