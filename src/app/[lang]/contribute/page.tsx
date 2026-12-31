import Link from "next/link";
import { notFound } from "next/navigation";
import { ContributeCard } from "@/components/contribute-card";
import { Arrow } from "@/components/icons";
import { MsBanner } from "@/components/ms-banner";
import { donationsEnabled } from "@/lib/donation-feature";
import { hasLocale, locales } from "@/lib/i18n";
import { contact, contribute } from "@/lib/site";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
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
          {donationsEnabled() && (
            <p><Link className="link-arrow" href={`/${lang}/donate`}>{fa ? "کمک مالی به خانواده‌ها و آبادانی سُه" : "Support families and village projects"} <Arrow /></Link></p>
          )}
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
                  {c.title.en === "Words and dialect" && (
                    <Link className="link-arrow" href={`/${lang}/words#add-word`}>{fa ? "خودتان واژه یا جمله اضافه کنید" : "Add a word or sentence yourself"} <Arrow /></Link>
                  )}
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
