import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContactForm } from "@/components/contact-form";
import { Arrow } from "@/components/icons";
import { MsBanner } from "@/components/ms-banner";
import { hasLocale, locales } from "@/lib/i18n";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/contact">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: lang === "fa" ? "تماس با ما · روستای سُه" : "Contact us · Soh Village" };
}

export default async function Contact({ params }: PageProps<"/[lang]/contact">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const fa = lang === "fa";
  return (
    <article className="ms-page">
      <MsBanner
        lang={lang}
        file="opening.jpg"
        title={fa ? "تماس با ما" : "Contact us"}
        intro={fa ? "پرسش، پیشنهاد یا گزارش مشکل دارید؟ برای ما بنویسید." : "A question, a suggestion or a problem to report? Write to us."}
      />
      <div className="wrap ms-body">
        <section className="ms-block" aria-labelledby="cf-title">
          <div className="ms-head">
            <p className="eyebrow">{fa ? "پیام" : "Message"}</p>
            <h2 id="cf-title">{fa ? "برای ما بنویسید" : "Send us a message"}</h2>
          </div>
          <div className="cf-wrap"><ContactForm lang={lang} /></div>
        </section>
        <p className="notice ms-read">
          {fa ? "برای فرستادن عکس، واژه یا اطلاعات درباره‌ی سُه، راهنمای " : "To send photos, words or information about Soh, see "}
          <Link className="link-arrow" href={`/${lang}/contribute`}>{fa ? "مشارکت" : "Contribute"} <Arrow /></Link>
        </p>
      </div>
    </article>
  );
}
