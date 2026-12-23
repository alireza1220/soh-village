"use client";
// A Markdown text that may be essay-long: short ones show whole, long ones start folded with a "Show more" button.
import { useId, useState } from "react";
import "@/styles/pages.css";
import { Markdown } from "@/components/markdown";
import type { Locale } from "@/lib/i18n";
import { textLang } from "@/lib/forum";

const T = { more: { fa: "ادامه‌ی متن", en: "Show more" }, less: { fa: "بستن متن", en: "Show less" } };

export function LongText({ text, lang, limit = 400 }: { text: string; lang: Locale; limit?: number }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const long = text.length > limit;
  return (
    <>
      <div id={id} className={long && !open ? "lt__clip" : undefined}><Markdown text={text} lang={textLang(text)} className="md--caption" /></div>
      {long && <button type="button" className="lt__btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>{open ? T.less[lang] : T.more[lang]}</button>}
    </>
  );
}
