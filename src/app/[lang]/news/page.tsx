import { PageBanner } from "@/components/page-banner";
import { notFound } from "next/navigation";
import { hasLocale, locales } from "@/lib/i18n";
import { NewsClient } from "@/components/news/news-client";
import { getNews } from "@/lib/posts-server";
import { pageMetadata } from "@/lib/search-metadata";
import "@/styles/news.css";

const titles = { fa: "خبر و رویداد", en: "News & events" };
const intros = { fa: "خبرها، نوشته‌ها و رویدادهای پیش‌روی سُه.", en: "News, posts and upcoming events from Soh." };

export async function generateMetadata({ params }: PageProps<"/[lang]/news">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return pageMetadata(lang, "/news", titles[lang], intros[lang]);
}

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const fa = lang === "fa";
  const title = titles[lang];
  const intro = intros[lang];
  const { posts, now } = await getNews();
  return (
    <>
      <PageBanner compact lang={lang} title={title} intro={intro} crumbs={[{ label: fa ? "خانه" : "Home", href: `/${lang}` }, { label: title }]} />
      <div className="wrap nw-page">
        <NewsClient lang={lang} initial={posts} now={now} />
      </div>
    </>
  );
}
