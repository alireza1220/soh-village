import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ForumClient } from "@/components/forum/forum-client";
import { PageBanner } from "@/components/page-banner";
import { hasLocale, locales } from "@/lib/i18n";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/forum">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: lang === "fa" ? "انجمن · روستای سُه" : "Forum · Soh Village" };
}

export default async function Forum({ params }: PageProps<"/[lang]/forum">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const fa = lang === "fa";
  const title = fa ? "انجمن" : "Forum";
  return (
    <>
      <PageBanner compact lang={lang} title={title} intro={fa ? "پرسش و گفت‌وگو میان مردم و دوستداران سُه." : "Questions and conversation among Soh's people and friends."} crumbs={[{ label: fa ? "خانه" : "Home", href: `/${lang}` }, { label: title }]} />
      <div className="wrap fo-page">
        <ForumClient lang={lang} />
      </div>
    </>
  );
}
