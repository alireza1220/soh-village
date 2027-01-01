import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageBanner } from "@/components/page-banner";
import { MyPropertyClient } from "@/components/property/my-property-client";
import { hasLocale, locales } from "@/lib/i18n";
import "@/styles/market.css";
import "@/styles/my-property.css";

export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true } };

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const title = lang === "fa" ? "ملک من" : "My property";
  return (
    <>
      <PageBanner compact lang={lang} title={title} crumbs={[{ label: lang === "fa" ? "خانه" : "Home", href: `/${lang}` }, { label: title }]} />
      <div className="wrap narrow mp-page">
        <MyPropertyClient lang={lang} />
      </div>
    </>
  );
}
