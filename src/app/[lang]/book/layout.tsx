import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/breadcrumb";
import { BOOK } from "@/lib/book";
import { hasLocale } from "@/lib/i18n";
import "@/styles/chrome.css";
import "@/styles/pages.css";
import "@/styles/news.css";
import "@/styles/book.css";

export default async function BookLayout({ params, children }: LayoutProps<"/[lang]/book">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const fa = lang === "fa";
  return (
    <article>
      {/* The title page of the book */}
      <header className="page-banner page-banner--compact pg-banner">
        <div className="wrap page-banner__inner pg-banner__inner">
          <Breadcrumb lang={lang} items={[{ label: fa ? "خانه" : "Home", href: `/${lang}` }, { label: fa ? "کتاب" : "Book" }]} />
          <div className="bk-title">
            <h1>{BOOK.title[lang]}</h1>
            {!fa && <p className="bk-title__original" lang="fa" dir="rtl">{BOOK.title.fa}</p>}
            <p className="bk-title__author">{fa ? "نوشته‌ی" : "Written by"} {BOOK.author[lang]}</p>
            <p className="bk-title__year">{fa ? "سال نگارش:" : "Written in"} {BOOK.year[lang]}</p>
          </div>
        </div>
      </header>
      <div className="wrap bk-page">
        {children}
      </div>
    </article>
  );
}
