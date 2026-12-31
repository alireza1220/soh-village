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
        file="soh-caravanserai.jpg"
        title={fa ? "تماس با ما" : "Contact us"}
        intro={fa ? "پرسش، پیشنهاد یا گزارش مشکل دارید؟ برای ما بنویسید." : "A question, a suggestion or a problem to report? Write to us."}
      />
      <div className="wrap ms-body">
        <section className="ms-block cf-col" aria-labelledby="cf-title">
          <div className="ms-head">
            <p className="eyebrow">{fa ? "پیام" : "Message"}</p>
            <h2 id="cf-title">{fa ? "برای ما بنویسید" : "Send us a message"}</h2>
          </div>
          <p className="notice">
            {fa ? "عکس، خاطره یا اصلاح هم از همین فرم بفرستید. چه چیزی به کار می‌آید: " : "Photos, memories and corrections go through this form too. What helps: "}
            <Link className="link-arrow" href={`/${lang}/contribute`}>{fa ? "مشارکت" : "Contribute"} <Arrow /></Link>
          </p>
          <ContactForm lang={lang} />
        </section>
      </div>
    </article>
  );
}
