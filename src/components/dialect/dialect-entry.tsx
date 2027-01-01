"use client";

import { useState, type ReactNode } from "react";
import { KIND_LABEL, NOT_CONFIRMED, type DialectEntry } from "@/lib/dialect";
import { textLang } from "@/lib/forum";
import type { Locale } from "@/lib/i18n";
import { KindIcon } from "./dialect-actions";

export type EntryText = Pick<DialectEntry, "kind" | "soh" | "meaningFa" | "meaningEn" | "note" | "toldBy">;

function CopyEntry({ lang, entry }: { lang: Locale; entry: EntryText & { id?: string } }) {
  const fa = lang === "fa";
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const label = fa ? "کپی واژه یا جمله و معنی" : "Copy entry and meanings";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText([entry.soh, entry.meaningFa, entry.meaningEn].filter(Boolean).join("\n"));
      setResult("copied");
    } catch { setResult("failed"); }
  };
  return (
    <button type="button" className="dl-copy" aria-describedby={entry.id ? `dl-term-${entry.id}` : undefined} onClick={copy} onBlur={() => setResult(null)} title={label} aria-label={label}>
      <span role="status">
        {result === "copied" && (fa ? "کپی شد" : "Copied")}
        {result === "failed" && (fa ? "متن را انتخاب و کپی کنید" : "Select text to copy")}
      </span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {result === "copied" ? <path d="m4 12 5 5L20 6" /> : <><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 4v-1H5a2 2 0 0 0-2 2v10h1"/></>}
      </svg>
    </button>
  );
}

/** Use the same layout and language directions in the editor preview and the collection. */
export function EntryCard({ lang, entry, preview, linked, children }: {
  lang: Locale; entry: EntryText & Partial<DialectEntry>; preview?: boolean; linked?: boolean; children?: ReactNode;
}) {
  const fa = lang === "fa";
  const { kind, soh, meaningFa, meaningEn, note, toldBy, authorName } = entry;
  const empty = !soh.trim();
  return (
    <article className="dl-card" data-kind={kind} id={entry.id ? `dl-${entry.id}` : undefined} tabIndex={preview ? undefined : -1}>
      <div className="dl-meta">
        <span className="dl-type"><KindIcon kind={kind} size={16}/>{KIND_LABEL[kind][lang]}</span>
        {!preview && entry.confirmed === false && <small>{NOT_CONFIRMED[lang]}</small>}
        {!preview && <CopyEntry lang={lang} entry={entry} />}
      </div>
      <h3 id={entry.id ? `dl-term-${entry.id}` : undefined} className={`dl-soh${empty ? " dl-placeholder" : ""}`} lang={empty ? lang : textLang(soh)} dir="auto">
        {empty ? (kind === "word" ? (fa ? "واژهٔ شما" : "Your Sohi word") : (fa ? "جملهٔ شما" : "Your Sohi sentence"))
          : linked && entry.id ? <a className="hover:underline" href={`/${lang}/words/${entry.id}`}>{soh}</a> : soh}
      </h3>
      <dl className="dl-meanings">
        {meaningFa && <div><dt>{fa ? "فارسی" : "Persian"}</dt><dd lang="fa" dir="auto">{meaningFa}</dd></div>}
        {meaningEn && <div><dt>{fa ? "انگلیسی" : "English"}</dt><dd lang="en" dir="auto">{meaningEn}</dd></div>}
      </dl>
      {!meaningFa && !meaningEn && preview && <p className="dl-placeholder">{fa ? "معنی اینجا نمایش داده می‌شود." : "The meaning will appear here."}</p>}
      {note && <p className="dl-note" lang={textLang(note)} dir="auto">{note}</p>}
      {(toldBy || authorName || children) && <footer className="dl-byline">
        {toldBy && <span>{fa ? "به روایت" : "Told by"} <bdi lang={textLang(toldBy)}>{toldBy}</bdi></span>}
        {authorName && <span>{fa ? "ثبت‌شده توسط" : "Added by"} <bdi lang={textLang(authorName)}>{authorName}</bdi></span>}
        {children}
      </footer>}
    </article>
  );
}
