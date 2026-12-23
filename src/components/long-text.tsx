"use client";
// A Markdown text that may be essay-long: short ones show whole; one taller than the fold starts folded with a "Show more" button.
import { useEffect, useId, useRef, useState } from "react";
import "@/styles/pages.css";
import { Markdown } from "@/components/markdown";
import { mainLang } from "@/lib/forum";
import type { Locale } from "@/lib/i18n";

const T = { more: { fa: "ادامه‌ی متن", en: "Show more" }, less: { fa: "بستن متن", en: "Show less" } };

export function LongText({ text, lang }: { text: string; lang: Locale }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const el = box.current;
    if (!el || open) return;
    // measured, not guessed from the length: the button shows only when something is really cut off
    const watch = new ResizeObserver(() => setLong(el.scrollHeight > el.clientHeight + 1));
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, [text, open]);
  return (
    <>
      {/* a link reached with the keyboard below the fold opens the text instead of hiding in it */}
      <div ref={box} id={id} className={open ? undefined : long ? "lt__clip lt__clip--more" : "lt__clip"} onFocus={(e) => { if (long && !open) { e.currentTarget.scrollTop = 0; setOpen(true); } }}>
        <Markdown text={text} lang={mainLang(text)} className="md--caption" />
      </div>
      {long && <button type="button" className="lt__btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>{open ? T.less[lang] : T.more[lang]}</button>}
    </>
  );
}
