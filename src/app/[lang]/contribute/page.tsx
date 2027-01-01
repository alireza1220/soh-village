import { pageMetadata } from "@/lib/search-metadata";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DialectActions } from "@/components/dialect/dialect-actions";
import { ContributeCard } from "@/components/contribute-card";
import { Arrow } from "@/components/icons";
import { MsBanner } from "@/components/ms-banner";
import { hasLocale, locales } from "@/lib/i18n";
import { contact, contribute } from "@/lib/site";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/contribute">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return pageMetadata(lang, "/contribute", lang === "fa" ? "مشارکت" : "Contribute",
    lang === "fa" ? "راه‌های فرستادن عکس، خاطره، واژه‌های سُهی و اطلاعات محلی برای سایت روستای سُه." : "How to share photos, memories, Sohi words and local information with the Soh Village website.");
}

export default async function Contribute({ params }: PageProps<"/[lang]/contribute">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const fa = lang === "fa";
  const ch = contact.channel;
  return (
    <article className="ms-page">
      <MsBanner lang={lang} file="soh-caravanserai.jpg" title={fa ? "مشارکت" : "Contribute"} intro={contact.note[lang]} />
      <div className="wrap ms-body">
        <div className="notice ms-read ms-channel" role="note">
          <p>{contact.pending[lang]}</p>
          <p><Link className="btn btn--primary" href={`/${lang}/contact?topic=share`}>{fa ? "باز کردن فرم تماس" : "Open the contact form"}</Link></p>
          {ch.url && <p><a className="link" href={ch.url} target="_blank" rel="noopener noreferrer">{ch.label || ch.url}</a></p>}
        </div>
        <section className="ms-block" aria-labelledby="send">
          <div className="ms-head">
            <p className="eyebrow">{fa ? "چه چیزی بفرستید" : "What to send"}</p>
            <h2 id="send">{fa ? "شش راه برای کمک" : "Six ways to help"}</h2>
          </div>
          <noscript><style>{".ms-give__body{display:flex!important}"}</style></noscript>
          <ul className="ms-cards">
            {contribute.map((c) => (
              <li key={c.title.en}>
                <ContributeCard title={c.title[lang]}>
                  <p className="ms-give__lead">{fa ? "لطفاً بفرستید:" : "Please send:"}</p>
                  <ul>
                    {c.send.map((x) => <li key={x.en}>{x[lang]}</li>)}
                  </ul>
                  {c.title.en === "Photos" && (
                    <Link className="link-arrow" href={`/${lang}/photos`}>{fa ? "فهرست عکس‌هایی که لازم داریم" : "See the list of photos we need"} <Arrow /></Link>
                  )}
                  {c.title.en === "Words and dialect" && <DialectActions lang={lang} fromContribute />}
                </ContributeCard>
              </li>
            ))}
          </ul>
        </section>
        <p className="notice ms-read">{fa ? "هیچ عکس، نام یا شماره‌ای بدون اجازه‌ی صاحبش منتشر نمی‌شود." : "No photo, name or phone number is published without its owner's permission."}</p>
      </div>
    </article>
  );
}
