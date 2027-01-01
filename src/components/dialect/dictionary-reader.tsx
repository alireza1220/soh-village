"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CloseIcon, SearchIcon } from "@/components/icons";
import { NOT_CONFIRMED, type DialectEntry } from "@/lib/dialect";
import { firstLetter, PERSIAN_LETTERS } from "@/lib/dialect-alphabet";
import { textLang } from "@/lib/forum";
import { dirOf, type Locale } from "@/lib/i18n";
import { foldText } from "@/lib/use-dialect";
import "@/styles/dictionary-reader.css";

export const dictionaryLabel = { fa: "نمای واژه‌نامه", en: "Dictionary view" };

export function BookIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
    <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v14" />
  </svg>;
}

export function matchesEntry(entry: Pick<DialectEntry, "soh" | "meaningFa" | "meaningEn" | "note">, query: string) {
  return !query || [entry.soh, entry.meaningFa, entry.meaningEn, entry.note].some(t => foldText(t).includes(query));
}

const other = { fa: "سایر", en: "Other" };
function visibleChapter(root: HTMLElement) {
  return Array.from(root.children).find((s): s is HTMLElement =>
    s instanceof HTMLElement && s.offsetTop + s.offsetHeight > root.scrollTop + 3);
}

export function LetterIndex({ lang, words, active, onSelect }: {
  lang: Locale; words: DialectEntry[]; active: string; onSelect: (letter: string) => void;
}) {
  const used = useMemo(() => new Set(words.map(e => firstLetter(e.soh))), [words]);
  return (
    <div className="dl-letters" dir="rtl" role="group" aria-label={lang === "fa" ? "الفبای فارسی" : "Persian alphabet"}>
      {PERSIAN_LETTERS.map(letter => (
        <button key={letter} type="button" lang="fa" aria-pressed={active === letter}
          disabled={!used.has(letter)} onClick={() => onSelect(letter)}>{letter}</button>
      ))}
      {used.has("other") && <button type="button" aria-pressed={active === "other"} onClick={() => onSelect("other")}>{other[lang]}</button>}
    </div>
  );
}

/** A single scrollable book. The collection behind the modal keeps its filters and reading position. */
export function DictionaryReader({ lang, words, onClose }: { lang: Locale; words: DialectEntry[]; onClose: () => void }) {
  const fa = lang === "fa";
  const dialog = useRef<HTMLDialogElement>(null);
  const pages = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [letter, setLetter] = useState("");
  const [size, setSize] = useState(1);
  const anchor = useRef<{ word: HTMLElement; fraction: number } | null>(null);
  const [showIndex, setShowIndex] = useState(false);
  const q = foldText(query);
  const { matches, groups } = useMemo(() => {
    const matches = words.filter(word => matchesEntry(word, q));
    const groups = new Map<string, DialectEntry[]>();
    for (const word of matches) {
      const initial = firstLetter(word.soh);
      if (!groups.has(initial)) groups.set(initial, []);
      groups.get(initial)!.push(word);
    }
    return { matches, groups };
  }, [words, q]);
  const current = groups.has(letter) ? letter : groups.keys().next().value ?? "";
  const count = matches.length.toLocaleString(lang);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    pages.current?.focus({ preventScroll: true });
    return () => modal.close();
  }, []);

  // Keep the same word just below the sticky initial as earlier chapters reflow.
  function resize(next: number) {
    const root = pages.current!;
    const chapter = visibleChapter(root);
    const top = root.scrollTop + (chapter?.querySelector("h3")?.offsetHeight ?? 0);
    const word = Array.from(chapter?.querySelectorAll<HTMLElement>("article") ?? [])
      .find(el => el.offsetTop + el.offsetHeight > top);
    if (word) anchor.current = { word, fraction: (top - word.offsetTop) / word.offsetHeight };
    setSize(next);
  }
  useLayoutEffect(() => {
    if (!anchor.current || !pages.current) return;
    const { word, fraction } = anchor.current;
    const heading = word.parentElement?.querySelector("h3")?.offsetHeight ?? 0;
    pages.current.scrollTop = word.offsetTop + word.offsetHeight * fraction - heading;
    anchor.current = null;
  }, [size]);

  function jump(initial: string) {
    const section = document.getElementById("dr-" + initial);
    if (!section || !pages.current) return;
    setShowIndex(false);
    setLetter(initial);
    section.focus({ preventScroll: true });
    pages.current.scrollTop = section.offsetTop;
  }
  function followScroll() {
    const current = visibleChapter(pages.current!);
    if (current?.id) setLetter(current.id.slice(3));
  }
  function search(value: string) {
    setQuery(value);
    setLetter("");
    if (pages.current) pages.current.scrollTop = 0;
  }

  return (
    <dialog ref={dialog} className="dr" aria-labelledby="dr-title" onCancel={e => { e.preventDefault(); onClose(); }}>
      <header className="dr-bar on-dark">
        <h2 id="dr-title"><BookIcon />{fa ? "واژه‌نامهٔ سُهی" : "Sohi dictionary"}</h2>
        <div className="dr-size" role="group" aria-label={fa ? "اندازهٔ نوشته" : "Text size"}>
          <button type="button" aria-label={fa ? "کوچک‌تر" : "Smaller text"} disabled={size === 0} onClick={() => resize(size - 1)}>−</button>
          <span aria-hidden="true">{fa ? "آ" : "Aa"}</span>
          <button type="button" aria-label={fa ? "بزرگ‌تر" : "Larger text"} disabled={size === 3} onClick={() => resize(size + 1)}>+</button>
        </div>
        <button type="button" className="dr-close" onClick={onClose} aria-label={fa ? "بستن واژه‌نامه" : "Close dictionary"}>
          <CloseIcon /><span>{fa ? "بستن" : "Close"}</span>
        </button>
      </header>
      <div className="dr-body">
        <aside className="dr-side">
          <div className="dr-nav">
            <div className="dl-search">
              <SearchIcon size={19} />
              <input type="search" value={query} dir={query ? "auto" : undefined} onChange={e => search(e.target.value)}
                aria-label={fa ? "جست‌وجو در واژه‌نامه" : "Search the dictionary"} placeholder={fa ? "واژه یا معنی" : "Word or meaning"} />
              {query && <button type="button" className="icon-btn" aria-label={fa ? "پاک کردن" : "Clear"} onClick={() => search("")}><CloseIcon size={16} /></button>}
            </div>
            <button className="dr-index-toggle" type="button" aria-expanded={showIndex} aria-controls="dr-index" onClick={() => setShowIndex(!showIndex)}>
              {fa ? "الفبا" : "Alphabet"}
            </button>
          </div>
          <div className="dr-index" id="dr-index" data-open={showIndex}>
            <h3>{fa ? "الفبای فارسی" : "Persian alphabet"}</h3>
            <LetterIndex lang={lang} words={matches} active={current} onSelect={jump} />
          </div>
          <p role="status">{count} {fa ? "واژه" : matches.length === 1 ? "word" : "words"}</p>
        </aside>
        <div ref={pages} className="dr-pages" tabIndex={0} role="region" aria-label={fa ? "خواندن واژه‌ها" : "Read words"}
          style={{ fontSize: [17, 20, 23, 27][size] }} onScroll={followScroll}>
          {[...groups].map(([initial, entries]) => (
            <section key={initial} id={"dr-" + initial} className="dr-chapter" tabIndex={-1}>
              <h3 lang={initial === "other" ? lang : "fa"}>{initial === "other" ? other[lang] : initial}</h3>
              {entries.map(e => (
                <article key={e.id} className="dr-word" dir={dirOf(textLang(e.soh))}>
                  <h4 lang={textLang(e.soh)}><a className="hover:underline" href={`/${lang}/words/${e.id}`}>{e.soh}</a></h4>
                  {!e.confirmed && <small dir={dirOf(lang)}>{NOT_CONFIRMED[lang]}</small>}
                  {e.meaningFa && <p lang="fa" dir="rtl">{e.meaningFa}</p>}
                  {e.meaningEn && <p lang="en" dir="ltr">{e.meaningEn}</p>}
                  {e.note && <p className="dr-note"><bdi lang={textLang(e.note)}>{e.note}</bdi></p>}
                  {e.toldBy && <p className="dr-source" dir={fa ? "rtl" : "ltr"}>{fa ? "به روایت" : "Told by"} <bdi>{e.toldBy}</bdi></p>}
                </article>
              ))}
            </section>
          ))}
          {!matches.length && <div className="dl-empty">
            <p>{q ? (fa ? "واژه‌ای پیدا نشد." : "No words match your search.") : (fa ? "هنوز واژه‌ای ثبت نشده است." : "No words have been added yet.")}</p>
            {query && <button type="button" className="dl-link" onClick={() => search("")}>{fa ? "نمایش همه" : "Show all words"}</button>}
          </div>}
        </div>
      </div>
    </dialog>
  );
}
