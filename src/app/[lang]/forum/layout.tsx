import { notFound } from "next/navigation";
import { PageBanner } from "@/components/page-banner";
import { hasLocale } from "@/lib/i18n";
import "@/styles/forum.css";

export default async function ForumLayout({ params, children }: LayoutProps<"/[lang]/forum">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const fa = lang === "fa";
  const title = fa ? "انجمن" : "Forum";
  return (
    <>
      <PageBanner compact lang={lang} title={title} intro={fa ? "پرسش و گفت‌وگو میان مردم و دوستداران سُه." : "Questions and conversation among Soh's people and friends."} crumbs={[{ label: fa ? "خانه" : "Home", href: `/${lang}` }, { label: title }]} />
      <div className="wrap fo-page">
        {children}
      </div>
    </>
  );
}
