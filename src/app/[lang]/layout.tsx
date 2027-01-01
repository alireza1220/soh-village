import type { Metadata } from "next";
import { Fraunces, Poppins, Vazirmatn } from "next/font/google";
import { notFound } from "next/navigation";
import "../globals.css";
import { dirOf, hasLocale, locales } from "@/lib/i18n";
import { ui } from "@/lib/nav";
import { siteName } from "@/lib/site";
import { AiRibbon } from "@/components/ai-ribbon";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ToTop } from "@/components/to-top";

const poppins = Poppins({ variable: "--font-body", subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });
const fraunces = Fraunces({ variable: "--font-serif", subsets: ["latin"], weight: ["600"], display: "swap" });
const vazir = Vazirmatn({ variable: "--font-fa", subsets: ["arabic", "latin"], weight: ["400", "500", "600", "700"], display: "swap" });

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const google = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const bing = process.env.BING_SITE_VERIFICATION?.trim();
  return {
    title: siteName[lang],
    verification: {
      google: google || undefined,
      other: bing ? { "msvalidate.01": bing } : undefined,
    },
  };
}

export default async function LangLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return (
    <html lang={lang} dir={dirOf(lang)} data-scroll-behavior="smooth" className={`${poppins.variable} ${fraunces.variable} ${vazir.variable}`}>
      <body lang={lang} className="min-h-screen flex flex-col">
        <a href="#main" className="skip-link">{ui.skip[lang]}</a>
        <AiRibbon lang={lang} />
        <SiteHeader lang={lang} />
        <main id="main" tabIndex={-1} className="flex-1 outline-none">{children}</main>
        <SiteFooter lang={lang} />
        <ToTop lang={lang} />
      </body>
    </html>
  );
}
