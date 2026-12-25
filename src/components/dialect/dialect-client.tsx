"use client";
// Soh words and sentences on the "words" page. Everyone reads, searches and filters. Members add, and edit or delete their own.
// The add form opens when the address ends in #add-word, so logging in brings the visitor back to it.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { AuthGate } from "@/components/auth-gate";
import { useSession } from "@/components/use-session";
import "@/styles/admin.css";
import "@/styles/dialect.css";
import type { Locale } from "@/lib/i18n";
import { KIND_LABEL, type DialectEntry, type DialectKind } from "@/lib/dialect";
import { textLang } from "@/lib/forum";
import { loginHref, rememberNext } from "@/lib/return-to";
import { dialectPost, fetchDialect, foldText, myDialectIds, type DialectList } from "@/lib/use-dialect";
import { DialectForm, dialectErrorText } from "./dialect-form";

const T = {
  title: { fa: "واژه‌ها و جمله‌های سُهی", en: "Sohi words and sentences" },
  add: { fa: "افزودن واژه یا جمله", en: "Add a word or sentence" },
  search: { fa: "جست‌وجو در سُهی، فارسی و انگلیسی", en: "Search Sohi, Persian and English" },
  show: { fa: "نمایش", en: "Show" },
  all: { fa: "همه", en: "All" },
  words: { fa: "واژه‌ها", en: "Words" },
  sentences: { fa: "جمله‌ها", en: "Sentences" },
  loading: { fa: "در حال بارگذاری...", en: "Loading..." },
  failed: { fa: "فهرست بارگذاری نشد. کمی بعد دوباره امتحان کنید.", en: "Could not load the list. Try again in a little while." },
  retry: { fa: "تلاش دوباره", en: "Try again" },
  off: { fa: "فهرست واژه‌ها هنوز فعال نیست.", en: "The word list is not available yet." },
  empty: { fa: "هنوز چیزی اضافه نشده. اولین واژه یا جمله را شما بنویسید.", en: "Nothing has been added yet. Write the first word or sentence." },
  none: { fa: "چیزی پیدا نشد. املای دیگری امتحان کنید.", en: "Nothing found. Try another spelling." },
  count: { fa: "مورد", en: "entries" },
  count1: { fa: "مورد", en: "entry" },
  more: { fa: "نمایش بیشتر", en: "Show more" },
  confirmed: { fa: "تأییدشده", en: "Confirmed" },
  unconfirmed: { fa: "تأییدنشده", en: "Not confirmed" },
  fa: { fa: "فارسی", en: "Persian" },
  en: { fa: "انگلیسی", en: "English" },
  note: { fa: "توضیح", en: "Note" },
  toldBy: { fa: "گوینده", en: "Told by" },
  addedBy: { fa: "افزوده‌ی", en: "Added by" },
  edit: { fa: "ویرایش", en: "Edit" },
  del: { fa: "حذف", en: "Delete" },
  delQ: { fa: "این مورد حذف شود؟", en: "Delete this entry?" },
  delText: { fa: "از چشم همه پنهان می‌شود. اگر پشیمان شدید فقط مدیران می‌توانند برش گردانند.", en: "It is hidden from everyone. If you change your mind only an admin can bring it back." },
  delGo: { fa: "بله، حذف کن", en: "Yes, delete" },
  mineFailed: { fa: "نتوانستیم موردهای خودتان را پیدا کنیم؛ برای همین شاید دکمه‌های ویرایش و حذف دیده نشوند.", en: "We could not check which entries are yours, so their Edit and Delete buttons may be missing." },
  saved: { fa: "تغییرات ذخیره شد.", en: "Your changes are saved." },
  deleted: { fa: "حذف شد.", en: "Deleted." },
};

const STEP = 50; // entries drawn at a time (all of them are loaded, so search covers everything)
const ADD = "#add-word";
const subscribe = (cb: () => void) => { window.addEventListener("hashchange", cb); return () => window.removeEventListener("hashchange", cb); };
const getHash = () => window.location.hash;
const setHash = (h: string) => { try { window.history.pushState(null, "", `${window.location.pathname}${window.location.search}${h}`); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch { /* ignore */ } };

type Filter = "all" | DialectKind;

export function DialectClient({ lang }: { lang: Locale }) {
  const { session, ready } = useSession();
  const member = !!session;
  const userId = session?.user.id ?? "";
  const hash = useSyncExternalStore(subscribe, getHash, () => "");
  const [list, setList] = useState<DialectList | null>(null);
  const [own, setOwn] = useState<{ user: string; ids: string[] }>({ user: "", ids: [] }); // ids of this member's entries
  const [mineFailed, setMineFailed] = useState("");  // the user id whose lookup failed
  const [mineTry, setMineTry] = useState(0);
  const [version, setVersion] = useState(0); // bumped after a change or a retry
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(STEP);
  const [editing, setEditing] = useState<string | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null);
  const addHead = useRef<HTMLHeadingElement>(null);
  const listHead = useRef<HTMLHeadingElement>(null);
  const focusCard = useRef<string | null>(null);
  const focusList = useRef(false);

  useEffect(() => {
    let live = true;
    // A failed reload keeps the list that is already on screen.
    void fetchDialect().then((r) => { if (live) setList((cur) => (r.status === "error" && cur?.status === "ready" ? cur : r)); });
    return () => { live = false; };
  }, [version]);

  // Ids are only ever added: a failed lookup keeps what is known, and a new entry is remembered without asking again.
  const addOwn = useCallback((user: string, more: string[]) => setOwn((cur) => ({ user, ids: [...new Set([...(cur.user === user ? cur.ids : []), ...more])] })), []);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    void myDialectIds().then((r) => {
      if (!live) return;
      setMineFailed(r ? "" : userId);
      if (r) addOwn(userId, r);
    });
    return () => { live = false; };
  }, [userId, mineTry, addOwn]);

  const off = list?.status === "off";
  const adding = hash === ADD && !off;
  // Opened by the button, or on return from login: bring the form into view and put keyboard focus on it.
  useEffect(() => {
    if (!adding || !ready) return;
    addHead.current?.scrollIntoView({ block: "start" });
    addHead.current?.focus({ preventScroll: true });
  }, [adding, ready]);

  // After closing the edit form, focus goes back to that entry.
  useEffect(() => {
    if (editing || !focusCard.current) return;
    document.getElementById(`dl-${focusCard.current}`)?.focus();
    focusCard.current = null;
  }, [editing]);

  // After a delete the card and its button are gone: once the dialog has closed, focus goes to the list's title.
  useEffect(() => {
    if (ask || !focusList.current) return;
    listHead.current?.focus();
    focusList.current = false;
  }, [ask]);

  const reload = useCallback(() => setVersion((n) => n + 1), []);
  const closeEdit = (id: string) => { focusCard.current = id; setEditing(null); };

  const remove = async () => {
    if (!ask) return;
    setDelBusy(true); setMsg(null);
    const r = await dialectPost({ action: "delete", id: ask });
    setDelBusy(false);
    const id = ask;
    focusList.current = r.ok;
    setAsk(null);
    if (!r.ok) { setMsg({ bad: true, text: dialectErrorText(r.error, lang) }); return; }
    setList((cur) => (cur?.status === "ready" ? { status: "ready", items: cur.items.filter((e) => e.id !== id) } : cur));
    setMsg({ bad: false, text: T.deleted[lang] });
    reload();
  };

  const items = list?.status === "ready" ? list.items : [];
  const q = foldText(query);
  const found = items.filter((e) => (filter === "all" || e.kind === filter) && (!q || [e.soh, e.meaningFa, e.meaningEn].some((t) => foldText(t).includes(q))));
  const mine = userId && own.user === userId ? own.ids : [];
  const num = (n: number) => n.toLocaleString(lang === "fa" ? "fa-IR" : "en-US");
  const addNext = `/${lang}/words${ADD}`;

  const card = (e: DialectEntry) => (
    <li key={e.id} className="dl-card">
      {editing === e.id ? (
        <DialectForm lang={lang} entry={e} onCancel={() => closeEdit(e.id)} onSaved={() => { setMsg({ bad: false, text: T.saved[lang] }); closeEdit(e.id); reload(); }} />
      ) : (
        <>
          <p className="dl-meta">
            <span className="tag">{KIND_LABEL[e.kind][lang]}</span>
            <span className={`chip ${e.confirmed ? "chip-reported" : "chip-unverified"}`}>{e.confirmed ? T.confirmed[lang] : T.unconfirmed[lang]}</span>
          </p>
          <h3 id={`dl-${e.id}`} className="dl-soh" lang={textLang(e.soh)} dir="auto" tabIndex={-1}>{e.soh}</h3>
          <dl className="dl-meanings">
            {e.meaningFa && <div><dt>{T.fa[lang]}</dt><dd lang="fa" dir="auto">{e.meaningFa}</dd></div>}
            {e.meaningEn && <div><dt>{T.en[lang]}</dt><dd lang="en" dir="auto">{e.meaningEn}</dd></div>}
            {e.note && <div><dt>{T.note[lang]}</dt><dd className="dl-note" lang={textLang(e.note)} dir="auto">{e.note}</dd></div>}
          </dl>
          {(e.toldBy || e.authorName) && (
            <p className="dl-meta">
              {e.toldBy && <span>{T.toldBy[lang]}: <bdi lang={textLang(e.toldBy)}>{e.toldBy}</bdi></span>}
              {e.authorName && <span>{T.addedBy[lang]}: <bdi lang={textLang(e.authorName)}>{e.authorName}</bdi></span>}
            </p>
          )}
          {mine.includes(e.id) && (
            <p className="dl-row">
              <button type="button" className="dl-link" aria-describedby={`dl-${e.id}`} onClick={() => { setMsg(null); setEditing(e.id); setTimeout(() => document.querySelector<HTMLInputElement>(".dl-card input:checked")?.focus(), 0); }}>{T.edit[lang]}</button>
              <button type="button" className="dl-link" aria-describedby={`dl-${e.id}`} onClick={() => { setMsg(null); setAsk(e.id); }}>{T.del[lang]}</button>
            </p>
          )}
        </>
      )}
    </li>
  );

  return (
    <section className="dl" aria-labelledby="dl-title">
      <div className="dl-head">
        <h2 id="dl-title" className="pg-h dl-title" ref={listHead} tabIndex={-1}>{T.title[lang]}</h2>
        {!off && !adding && (member ? (
          <button type="button" className="btn btn--primary" onClick={() => setHash(ADD)}>{T.add[lang]}</button>
        ) : (
          <Link className="btn btn--primary" href={loginHref(lang, addNext)} onClick={() => rememberNext(addNext)}>{T.add[lang]}</Link>
        ))}
      </div>

      {adding && (
        <div id="add-word" className="dl-add">
          <h3 className="dl-h" ref={addHead} tabIndex={-1}>{T.add[lang]}</h3>
          <AuthGate lang={lang} reason="dialect" next={addNext} requireProfile={false}>
            <DialectForm lang={lang} onSaved={(id) => { if (id) addOwn(userId, [id]); reload(); }} onCancel={() => { setHash(""); setTimeout(() => listHead.current?.focus(), 0); }} />
          </AuthGate>
        </div>
      )}

      {list === null && <p className="adm-quiet" role="status">{T.loading[lang]}</p>}
      {off && <p className="notice" role="status">{T.off[lang]}</p>}
      {list?.status === "error" && (
        <div className="notice" role="alert"><p>{T.failed[lang]}</p><button type="button" className="btn btn--primary" onClick={() => { setList(null); reload(); }}>{T.retry[lang]}</button></div>
      )}
      {msg && <p className={`adm-msg${msg.bad ? " adm-msg--bad" : ""}`} role={msg.bad ? "alert" : "status"}>{msg.text}</p>}
      {!!userId && mineFailed === userId && !off && (
        <div className="notice" role="alert"><p>{T.mineFailed[lang]}</p><button type="button" className="btn btn--primary" onClick={() => { setMineFailed(""); setMineTry((n) => n + 1); }}>{T.retry[lang]}</button></div>
      )}
      {list?.status === "ready" && items.length === 0 && <p className="notice">{T.empty[lang]}</p>}

      {items.length > 0 && (
        <>
          <div className="field">
            <label className="label" htmlFor="dl-q">{T.search[lang]}</label>
            <input id="dl-q" className="input" type="search" lang={query ? textLang(query) : undefined} dir="auto" autoComplete="off" value={query} onChange={(e) => { setQuery(e.target.value); setShown(STEP); }} />
          </div>
          <div className="dl-chips" role="group" aria-label={T.show[lang]}>
            {(["all", "word", "sentence"] as const).map((f) => (
              <button key={f} type="button" className="tab" aria-pressed={filter === f} onClick={() => { setFilter(f); setShown(STEP); }}>
                {f === "all" ? T.all[lang] : f === "word" ? T.words[lang] : T.sentences[lang]}
              </button>
            ))}
          </div>
          <p className="adm-quiet" role="status">{num(found.length)} {(found.length === 1 ? T.count1 : T.count)[lang]}</p>
          {found.length === 0 ? <p className="notice">{T.none[lang]}</p> : <ul className="dl-list">{found.slice(0, shown).map(card)}</ul>}
          {found.length > shown && (
            <div className="dl-row">
              <button type="button" className="btn btn--ghost" onClick={() => setShown((n) => n + STEP)}>{T.more[lang]}</button>
            </div>
          )}
        </>
      )}
      <ConfirmDialog lang={lang} open={!!ask} title={T.delQ[lang]} text={T.delText[lang]} confirmLabel={T.delGo[lang]} busy={delBusy} onConfirm={() => void remove()} onCancel={() => setAsk(null)} />
    </section>
  );
}
