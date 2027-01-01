"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Chevron, SearchIcon, CloseIcon } from "@/components/icons";
import { useSession } from "@/components/use-session";
import "@/styles/admin.css";
import "@/styles/dialect.css";
import type { Locale } from "@/lib/i18n";
import { compareSohi, firstLetter } from "@/lib/dialect-alphabet";
import { DIALECT_PAGE_SIZE as STEP, type DialectEntry, type DialectKind } from "@/lib/dialect";
import type { DialectPage } from "@/lib/dialect-list-server";
import { dialectPost, fetchDialect, foldText, myDialectIds, type DialectList } from "@/lib/use-dialect";
import { BookIcon, DictionaryReader, dictionaryLabel, LetterIndex, matchesEntry } from "./dictionary-reader";
import { addHash, addLabel, openPanel, replacePanel } from "./dialect-actions";
import { EntryCard, type EntryText } from "./dialect-entry";
import { DialectForm, dialectErrorText } from "./dialect-form";

const filters = {
  all: { fa: "همه", en: "All" },
  word: { fa: "واژه‌ها", en: "Words" },
  sentence: { fa: "جمله‌ها", en: "Sentences" },
  mine: { fa: "نوشته‌های من", en: "My entries" },
};
type Filter = keyof typeof filters;
const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const getHash = () => window.location.hash;

type Props = { lang: Locale; initial: DialectPage };

export function DialectClient({ lang, initial }: Props) {
  const { session, ready } = useSession();
  const user = session?.user.id ?? "";
  // A sign-out or new account in another tab must not inherit edits, drafts or ownership.
  return <Collection key={`${user}:${initial.page}`} lang={lang} initial={initial} user={user} ready={ready} />;
}

function Collection({ lang, initial, user, ready }: Props & { user: string; ready: boolean }) {
  const fa = lang === "fa";
  const hash = useSyncExternalStore(subscribe, getHash, () => "");
  const adding = hash === addHash("word") ? "word" : hash === addHash("sentence") ? "sentence" : null;
  // The server sends one page. After hydration fetchDialect enables whole-collection search and sorting.
  const [list, setList] = useState<DialectPage | DialectList | null>(initial);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [page, setPage] = useState(initial.page);
  const pageOnly = list?.status === "ready" && "more" in list ? list : null;
  const [own, setOwn] = useState<{ user: string; ids: string[] }>({ user: "", ids: [] });
  const [mineFailed, setMineFailed] = useState("");
  const [mineTry, setMineTry] = useState(0);
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [alphabetical, setAlphabetical] = useState(true);
  const [letter, setLetter] = useState("");
  const readerButton = useRef<HTMLButtonElement>(null);
  const [limit, setLimit] = useState<number | { reveal: string; minimum: number }>(STEP);
  const [editing, setEditing] = useState<{ entry: DialectEntry; kind: DialectKind } | null>(null);
  const [ask, setAsk] = useState<DialectEntry | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean; again?: DialectKind } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const returnId = useRef("");
  const reload = () => setVersion(n => n + 1);

  useEffect(() => {
    let live = true;
    void fetchDialect().then(r => {
      if (!live) return;
      setRefreshFailed(r.status !== "ready");
      setList(cur => r.status !== "ready" && cur?.status === "ready" ? cur : r);
    });
    return () => { live = false; };
  }, [version]);

  const addOwn = useCallback((user: string, ids: string[]) => {
    setOwn(cur => ({ user, ids: [...new Set([...(user === cur.user ? cur.ids : []), ...ids])] }));
  }, []);

  useEffect(() => {
    if (!user) return;
    let live = true;
    void myDialectIds(user).then(ids => {
      if (!live) return;
      setMineFailed(ids ? "" : user);
      if (ids) addOwn(user, ids);
    });
    return () => { live = false; };
  }, [user, mineTry, addOwn]);

  const items = useMemo(() => list?.status === "ready" ? list.items : [], [list]);
  const words = useMemo(() => items.filter(e => e.kind === "word").sort((a, b) => compareSohi(a.soh, b.soh)), [items]);
  const mine = new Set(user && own.user === user ? own.ids : []);
  const edit = editing && !adding && mine.has(editing.entry.id) ? editing : null;
  const kind = adding ?? edit?.kind;
  const active = filter === "mine" && !user ? "all" : filter;
  const q = foldText(query);
  const matches = q ? items.filter(e => matchesEntry(e, q)) : items;
  const byLetter = active === "word" && alphabetical;
  const groups = {
    all: matches,
    word: byLetter ? words.filter(e => matchesEntry(e, q)) : matches.filter(e => e.kind === "word"),
    sentence: matches.filter(e => e.kind === "sentence"),
    mine: matches.filter(e => mine.has(e.id)),
  };
  const results = groups[active];
  const unfiltered = active === "all" && !q;
  const offset = unfiltered && !pageOnly ? (page - 1) * STEP : 0;
  const found = byLetter && letter ? results.filter(e => firstLetter(e.soh) === letter) : offset ? results.slice(offset) : results;
  // A rename or type change can send the edited entry to another results page.
  const shown = typeof limit === "number" ? limit : Math.max(limit.minimum, found.findIndex(e => e.id === limit.reveal) + 1);
  const more = pageOnly ? pageOnly.more : found.length > shown;
  const moreLabel = fa ? "نمایش بیشتر" : "Show more";
  const pageHref = (n: number) => `/${lang}/words${n > 1 ? `?page=${n}` : ""}#entries`;
  const num = (n: number) => n.toLocaleString(fa ? "fa-IR" : "en-US");
  const retry = fa ? "تلاش دوباره" : "Try again";
  const title = kind ? (edit ? (fa ? "ویرایش نوشته" : "Edit entry") : addLabel[kind][lang]) : (fa ? "نوشته‌های اهالی" : "Community entries");
  const composing = !!kind && ready;
  const focusList = () => heading.current?.focus({ preventScroll: true });
  // Both links work directly, including when returning from login. Switching type keeps the draft.
  useEffect(() => {
    if (composing) {
      heading.current?.scrollIntoView({ block: "start", behavior: "instant" });
      heading.current?.focus({ preventScroll: true });
    } else if (returnId.current) {
      const target = document.getElementById("dl-" + returnId.current) ?? heading.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "nearest", behavior: "instant" });
      returnId.current = "";
    }
  }, [composing]);

  function close(id = "list") {
    returnId.current = id;
    setEditing(null);
    if (adding) replacePanel("");
  }
  function saved(id: string, fields: EntryText) {
    if (!edit) addOwn(user, [id]);
    // Reflect a successful write even when the following read is slow.
    setList(cur => {
      if (cur?.status !== "ready") return cur;
      const entry = { id, createdAt: new Date().toISOString(), authorName: null, ...edit?.entry, ...fields, confirmed: false };
      return { ...cur, items: edit ? cur.items.map(e => e.id === id ? entry : e) : [entry, ...cur.items] };
    });
    if (edit) {
      if (active === "word" || active === "sentence") setFilter(fields.kind);
      if (letter && (fields.kind !== "word" || firstLetter(fields.soh) !== letter)) setLetter("");
      if (!matchesEntry(fields, q)) setQuery("");
      setLimit({ reveal: id, minimum: shown });
    } else {
      setPage(1); setQuery(""); setFilter("all"); setLimit(STEP); setLetter("");
    }
    setMessage(edit ? { text: fa ? "تغییرات ذخیره شد." : "Changes saved." } : {
      text: fa ? "نوشتهٔ شما منتشر شد." : "Your entry is published.", again: fields.kind,
    });
    close(edit ? id : "list");
    reload();
  }
  async function remove() {
    if (!ask || delBusy || !mine.has(ask.id)) return;
    setDelBusy(true);
    const result = await dialectPost({ action: "delete", id: ask.id }, user);
    if (!heading.current) return;
    setDelBusy(false);
    setAsk(null);
    if (!result.ok) {
      setMessage({ bad: true, text: dialectErrorText(result.error, lang) });
    } else {
      setList(cur => cur?.status === "ready" ? { ...cur, items: cur.items.filter(e => e.id !== ask.id) } : cur);
      setLetter("");
      setMessage({ text: fa ? "نوشته حذف شد." : "Entry deleted." });
      reload();
    }
    requestAnimationFrame(() => { focusList(); heading.current?.scrollIntoView({ block: "nearest" }); });
  }

  return (
    <section className="dl" aria-labelledby="dl-title" id={adding ? addHash(adding).slice(1) : "entries"}>
      <div className="dl-head">
        <h2 id="dl-title" ref={heading} tabIndex={-1}>{title}</h2>
        {!kind && !pageOnly && list?.status === "ready" && (
          <button className="dl-read btn btn--primary" ref={readerButton} type="button" aria-haspopup="dialog"
            onClick={() => { openPanel("#dictionary"); }}>
            <BookIcon />{dictionaryLabel[lang]}
          </button>
        )}
        {!kind && !pageOnly && items.length > 0 && (
          <div className="dl-search">
            <SearchIcon size={21}/>
            <input id="dl-q" ref={search} type="search" dir={query ? "auto" : undefined} autoComplete="off"
              aria-label={fa ? "جست‌وجو در سُهی، فارسی و انگلیسی" : "Search Sohi, Persian and English"}
              placeholder={fa ? "جست‌وجو به سُهی، فارسی یا انگلیسی" : "Search Sohi, Persian or English"}
              value={query} onChange={e => { setQuery(e.target.value); setLetter(""); setLimit(STEP); }} />
            {query && <button type="button" className="icon-btn" aria-label={fa ? "پاک کردن جست‌وجو" : "Clear search"}
              onClick={() => { setQuery(""); setLetter(""); setLimit(STEP); search.current?.focus(); }}><CloseIcon size={17}/></button>}
          </div>
        )}
      </div>
      {hash === "#dictionary" && !pageOnly && list?.status === "ready" && (
        <DictionaryReader lang={lang} words={words} onClose={() => {
          replacePanel("");
          requestAnimationFrame(() => readerButton.current?.focus({ preventScroll: true }));
        }} />
      )}
      {kind && ready ? (
        <DialectForm key={edit?.entry.id ?? "add"} lang={lang} kind={kind} user={user} offline={list?.status === "off"}
          entry={edit?.entry} items={items} onKind={k => edit ? setEditing({ ...edit, kind: k }) : replacePanel(addHash(k))}
          onSaved={saved} onCancel={() => { setMessage(null); close(edit?.entry.id); }} />
      ) : !list || kind ? <p role="status">{fa ? "در حال بارگذاری…" : "Loading…"}</p> : (
        <>
          {message && <div className={message.bad ? "dl-error" : "dl-success"} role={message.bad ? "alert" : "status"}>
            <p>{message.text}</p>
            {message.again && <a href={addHash(message.again)} onClick={e => openPanel(e.currentTarget.hash, e)} className="dl-link">{fa ? "یکی دیگر بنویسید" : "Add another"}</a>}
          </div>}
          {list.status === "off" && <p className="notice" role="status">{fa ? "فهرست واژه‌ها فعلاً در دسترس نیست." : "The collection is currently unavailable."}</p>}
          {(list.status === "error" || (pageOnly && refreshFailed)) && <div className="notice" role="alert">
            <p>{fa ? "فهرست بارگذاری نشد." : "Could not load the entries."}</p>
            <button type="button" className="dl-link" onClick={() => { if (!pageOnly) setList(null); setRefreshFailed(false); reload(); }}>{retry}</button>
          </div>}
          {user && mineFailed === user && list.status === "ready" && <div className="notice" role="alert">
            <p>{fa ? "نوشته‌های شما مشخص نشد. شاید دکمه‌های ویرایش و حذف دیده نشوند." : "We couldn’t identify your entries. Edit and delete controls may be missing."}</p>
            <button type="button" className="dl-link" onClick={() => setMineTry(n => n + 1)}>{retry}</button>
          </div>}
          {!pageOnly && list.status === "ready" && items.length > 0 && <>
            <div className="dl-tools">
              <div className="dl-filters" role="group" aria-label={fa ? "نمایش" : "Filter entries"}>
                {(Object.keys(filters) as Filter[]).map(f => (f !== "mine" || !!user) && (
                  <button key={f} type="button" aria-pressed={active === f} onClick={() => { setFilter(f); setLetter(""); setLimit(STEP); setMessage(null); }}>
                    {filters[f][lang]} <span>{num(groups[f].length)}</span>
                  </button>
                ))}
              </div>
              {active === "word" && <label className="dl-sort">
                <select aria-label={fa ? "ترتیب واژه‌ها" : "Sort words"} value={alphabetical ? "alpha" : "new"}
                  onChange={e => { setAlphabetical(e.target.value === "alpha"); setLetter(""); setLimit(STEP); }}>
                  <option value="alpha">{fa ? "الفبایی (ا تا ی)" : "Persian alphabet"}</option>
                  <option value="new">{fa ? "تازه‌ترین" : "Newest first"}</option>
                </select>
                <Chevron />
              </label>}
            </div>
            {byLetter && <div className="dl-alphabet">
              <div className="dl-row">
                <strong>{fa ? "حرف اول واژه" : "First letter"}</strong>
                <button type="button" className="dl-link" aria-pressed={!letter} onClick={() => { setLetter(""); setLimit(STEP); }}>
                  {fa ? "همهٔ حروف" : "All letters"}
                </button>
              </div>
              <LetterIndex lang={lang} words={results} active={letter} onSelect={key => {
                setLetter(letter === key ? "" : key);
                setLimit(STEP);
              }} />
            </div>}
            <p className="sr-only" role="status">{num(found.length)} {fa ? "مورد" : found.length === 1 ? "entry" : "entries"}</p>
          </>}
          {unfiltered && page > 1 && <a className="dl-link" rel="prev" href={pageHref(page - 1)}>{fa ? "صفحهٔ قبل" : "Previous page"}</a>}
          {list.status === "ready" && found.length === 0 && <div className="dl-empty">
            <h3>{!items.length ? (fa ? "اولین واژه یا جمله را شما بنویسید" : "Be the first to share a word or sentence")
              : active === "mine" && !q ? (fa ? "هنوز چیزی ننوشته‌اید." : "You haven’t added an entry yet.")
              : (fa ? "چیزی پیدا نشد." : "No matching entries")}</h3>
            {!!items.length && <button type="button" className="dl-link" onClick={() => { setPage(1); setQuery(""); setFilter("all"); setLetter(""); setLimit(STEP); focusList(); }}>
              {fa ? "نمایش همه" : "Show all entries"}
            </button>}
            <a className="dl-link" href={addHash(active === "sentence" ? "sentence" : "word")} onClick={e => openPanel(e.currentTarget.hash, e)}>
              {addLabel[active === "sentence" ? "sentence" : "word"][lang]}
            </a>
          </div>}
          {found.length > 0 && <ul className="dl-list">
            {found.slice(0, shown).map(e => (
              <li key={e.id}>
                <EntryCard entry={e} lang={lang} linked>
                  {mine.has(e.id) && <div className="dl-owner">
                    <button type="button" aria-describedby={`dl-term-${e.id}`} className="dl-link" onClick={() => { setMessage(null); setEditing({ entry: e, kind: e.kind }); }}>{fa ? "ویرایش" : "Edit"}</button>
                    <button type="button" aria-describedby={`dl-term-${e.id}`} className="dl-link" onClick={() => { setMessage(null); setAsk(e); }}>{fa ? "حذف" : "Delete"}</button>
                  </div>}
                </EntryCard>
              </li>
            ))}
          </ul>}
          {more && (unfiltered ? <a className="btn btn--ghost dl-more" rel="next" href={pageHref(page + Math.ceil(shown / STEP))}
            onClick={e => {
              if (pageOnly || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              setLimit(shown + STEP);
            }}>
            {moreLabel} <Chevron />
          </a> : <button type="button" className="btn btn--ghost dl-more" onClick={() => setLimit(shown + STEP)}>
            {moreLabel} <Chevron />
          </button>)}
        </>
      )}
      <ConfirmDialog lang={lang} open={!!ask && mine.has(ask.id)} title={fa ? `«${ask?.soh ?? ""}» حذف شود؟` : `Delete “${ask?.soh ?? ""}”?`}
        text={fa ? "نوشته از واژه‌نامه پنهان می‌شود. فقط مدیر می‌تواند آن را برگرداند." : "This hides the entry from everyone. Only an administrator can restore it."}
        confirmLabel={fa ? "حذف نوشته" : "Delete entry"} busy={delBusy} onConfirm={() => void remove()} onCancel={() => setAsk(null)} />
    </section>
  );
}
