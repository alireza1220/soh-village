"use client";
// The Forum page. Everyone can read. Members (logged in) can start a conversation, comment and vote; others are asked to log in.
// Keep the legacy #t=<id> links and the #new form working alongside /forum/<id>.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AuthGate } from "@/components/auth-gate";
import { fmtPostDate } from "@/components/news/news-common";
import { useSession } from "@/components/use-session";
import type { Locale } from "@/lib/i18n";
import { CATEGORY_LABEL, FORUM_CATEGORIES, type ForumCategory, type ForumThread } from "@/lib/forum";
import { loginHref, rememberNext } from "@/lib/return-to";
import { publicSupabase } from "@/lib/supabase";
import { fetchThreads, myVotes, type ForumSort } from "@/lib/use-forum";
import Link from "next/link";
import { ForumNew } from "./forum-new";
import { ForumThreadView } from "./forum-thread";
import { ForumVotes, type VoteState } from "./forum-votes";

const T = {
  start: { fa: "شروع یک گفت‌وگو", en: "Start a conversation" },
  intro: { fa: "پرسش بپرسید، نظر بدهید، به گفت‌وگوها رأی بدهید. همه می‌توانند بخوانند؛ برای نوشتن و رأی دادن باید وارد شوید.", en: "Ask a question, comment, vote. Everyone can read; to write or vote you log in." },
  all: { fa: "همه", en: "All" },
  topics: { fa: "موضوع‌ها", en: "Topics" },
  sort: { fa: "ترتیب", en: "Sort" },
  latest: { fa: "تازه‌ترین گفت‌وگو", en: "Latest activity" },
  top: { fa: "بیشترین پسند", en: "Most liked" },
  empty: { fa: "هنوز گفت‌وگویی نیست. اولین نفر باشید.", en: "No conversations yet. Be the first." },
  loading: { fa: "در حال بارگذاری...", en: "Loading..." },
  failed: { fa: "انجمن بارگذاری نشد. کمی بعد دوباره امتحان کنید.", en: "Could not load the forum. Try again in a little while." },
  retry: { fa: "تلاش دوباره", en: "Try again" },
  more: { fa: "نمایش بیشتر", en: "Load more" },
  by: { fa: "از", en: "by" },
  member: { fa: "یکی از اعضا", en: "A member" },
  comments: { fa: "نظر", en: "comments" },
  pinned: { fa: "سنجاق‌شده", en: "Pinned" },
  closed: { fa: "بسته", en: "Closed" },
  off: { fa: "انجمن هنوز فعال نیست.", en: "The forum is not available yet." },
  topic: { fa: "موضوع", en: "Topic" },
  welcome: { fa: "به انجمن سُه خوش آمدید", en: "Welcome to the Soh forum" },
  welcomeText: { fa: "هنوز گفت‌وگویی نیست. اولین گفت‌وگو را شما شروع کنید.", en: "No conversations yet. Start the first one." },
  prompts: { fa: "چند پیشنهاد برای شروع (نمونه است، پیام کسی نیست):", en: "Ideas to start with (prompts, not posts):" },
};

const PROMPTS = [
  { fa: "خاطره‌ای از روستا", en: "A memory of the village" },
  { fa: "پرسشی درباره‌ی سفر به سُه", en: "A question about visiting Soh" },
  { fa: "پیشنهادی برای روستا", en: "A suggestion for the village" },
];

const subscribe = (cb: () => void) => { window.addEventListener("hashchange", cb); return () => window.removeEventListener("hashchange", cb); };
const getHash = () => window.location.hash;
const setHash = (h: string) => { try { window.history.pushState(null, "", `${window.location.pathname}${window.location.search}${h}`); window.dispatchEvent(new HashChangeEvent("hashchange")); } catch { /* ignore */ } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Page = { key: string; items: ForumThread[]; more: boolean } | { key: string; error: true };

export function ForumClient({ lang, initial }: { lang: Locale; initial: Awaited<ReturnType<typeof fetchThreads>> }) {
  const hash = useSyncExternalStore(subscribe, getHash, () => "");
  const { session } = useSession();
  const member = !!session;
  const [category, setCategory] = useState<ForumCategory | "all">("all");
  const [sort, setSort] = useState<ForumSort>("latest");
  const [attempt, setAttempt] = useState(0);
  const [extra, setExtra] = useState<{ key: string; items: ForumThread[]; more: boolean } | null>(null);
  const [page, setPage] = useState<Page | null>(initial && { key: "all|latest|0", ...initial });
  const [votes, setVotes] = useState<Record<string, VoteState>>({});
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const lastHash = useRef<string | null>(null);
  const key = `${category}|${sort}|${attempt}`;

  const threadId = (/^#t=([0-9a-f-]{36})$/i.exec(hash) ?? [])[1];
  const showThread = threadId && UUID.test(threadId) ? threadId : null;
  const showNew = hash === "#new";

  // First page of the list (and again when the topic, the order or a retry changes). The result carries the key it was asked for.
  useEffect(() => {
    if (showThread || showNew) return;
    let live = true;
    void fetchThreads({ category, sort, offset: 0 }).then(async (r) => {
      if (!live) return;
      if (!r) { setPage({ key, error: true }); return; }
      setPage({ key, items: r.items, more: r.more });
      setExtra(null);
      const mv = member ? await myVotes(r.items.map((t) => t.id), []) : {};
      if (!live) return;
      setVotes(Object.fromEntries(r.items.map((t) => [t.id, { up: t.up, down: t.down, mine: mv[t.id] ?? 0 }])));
    });
    return () => { live = false; };
  }, [category, sort, key, showThread, showNew, member]);

  const loadMore = useCallback(async () => {
    if (!page || "error" in page || loadingMore) return;
    setLoadingMore(true); setMoreFailed(false);
    const have = page.items.length + (extra?.items.length ?? 0);
    const asked = key;
    const r = await fetchThreads({ category, sort, offset: have });
    setLoadingMore(false);
    if (!r) { setMoreFailed(true); return; }
    if (asked !== key) return; // the topic or order changed meanwhile: this page no longer belongs to the list
    setExtra({ key, items: [...(extra?.items ?? []), ...r.items], more: r.more });
    const mv = member ? await myVotes(r.items.map((t) => t.id), []) : {};
    setVotes((cur) => ({ ...cur, ...Object.fromEntries(r.items.map((t) => [t.id, { up: t.up, down: t.down, mine: mv[t.id] ?? 0 }])) }));
  }, [page, extra, category, sort, key, member, loadingMore]);

  // When the view changes (list, a conversation, the new form) the page goes back to the top and keyboard focus moves to it, not left on a link that is gone.
  useEffect(() => {
    if (lastHash.current !== null && lastHash.current !== hash) { top.current?.scrollIntoView({ block: "start" }); top.current?.focus({ preventScroll: true }); }
    lastHash.current = hash;
  }, [hash]);

  if (!publicSupabase()) return <p className="notice" role="status">{T.off[lang]}</p>;

  if (showThread) {
    return <div ref={top} tabIndex={-1} className="fo-focus"><ForumThreadView lang={lang} id={showThread} onBack={() => setHash("")} /></div>;
  }
  if (showNew) {
    return (
      <div ref={top} tabIndex={-1} className="fo-focus"><AuthGate lang={lang} reason="forum" next={`/${lang}/forum#new`} requireProfile={false}>
        <ForumNew lang={lang} onCreated={(id) => setHash(`#t=${id}`)} onCancel={() => setHash("")} />
      </AuthGate></div>
    );
  }

  const ready = page && page.key === key;
  const items = ready && !("error" in page) ? [...page.items, ...(extra?.key === key ? extra.items : [])] : [];
  const more = ready && !("error" in page) ? (extra?.key === key ? extra.more : page.more) : false;
  const st = (t: ForumThread): VoteState => votes[t.id] ?? { up: t.up, down: t.down, mine: 0 };
  // no conversations anywhere yet: welcome people instead of showing sorting and topic filters
  const noThreads = !!ready && !("error" in page) && items.length === 0 && category === "all";
  return (
    <div className="fo fo-focus" ref={top} tabIndex={-1}>
      <p className="fo-intro">{T.intro[lang]}</p>
      <div className="fo-bar">
        {member ? (
          <button type="button" className="btn btn--primary" onClick={() => setHash("#new")}>{T.start[lang]}</button>
        ) : (
          <Link className="btn btn--primary" href={loginHref(lang, `/${lang}/forum#new`)} onClick={() => rememberNext(`/${lang}/forum#new`)}>{T.start[lang]}</Link>
        )}
        {items.length > 0 && <div className="field fo-sort">
          <label className="label" htmlFor="fo-sort">{T.sort[lang]}</label>
          <select id="fo-sort" className="select" value={sort} onChange={(e) => setSort(e.target.value as ForumSort)}>
            <option value="latest">{T.latest[lang]}</option>
            <option value="top">{T.top[lang]}</option>
          </select>
        </div>}
      </div>
      {!noThreads && <div className="fo-chips" role="group" aria-label={T.topics[lang]}>
        {(["all", ...FORUM_CATEGORIES] as const).map((c) => (
          <button key={c} type="button" className="tab" aria-pressed={category === c} onClick={() => setCategory(c)}>{c === "all" ? T.all[lang] : CATEGORY_LABEL[c][lang]}</button>
        ))}
      </div>}
      {!ready && <p className="adm-quiet" role="status" aria-live="polite">{T.loading[lang]}</p>}
      {ready && "error" in page && <div className="notice" role="alert"><p>{T.failed[lang]}</p><button type="button" className="btn btn--primary" onClick={() => { setPage(null); setAttempt((n) => n + 1); }}>{T.retry[lang]}</button></div>}
      {noThreads && (
        <section className="fo-welcome" aria-labelledby="fo-welcome">
          <h2 id="fo-welcome" className="fo-h">{T.welcome[lang]}</h2>
          <p>{T.welcomeText[lang]}</p>
          <p className="fo-welcome__label">{T.prompts[lang]}</p>
          <ul>{PROMPTS.map((p) => <li key={p.en}>{p[lang]}</li>)}</ul>
        </section>
      )}
      {!noThreads && ready && !("error" in page) && items.length === 0 && <p className="notice">{T.empty[lang]}</p>}
      {items.length > 0 && (
        <ul className="fo-list">
          {items.map((t) => (
            <li key={t.id} className="fo-card" data-pinned={t.pinned}>
              <p className="fo-meta">
                {t.pinned && <span className="tag fo-pin">{T.pinned[lang]}</span>}
                <span className="tag">{CATEGORY_LABEL[t.category][lang]}</span>
                {t.locked && <span className="tag">{T.closed[lang]}</span>}
              </p>
              <h3 className="fo-card__title"><a href={`/${lang}/forum/${t.id}`} dir="auto">{t.title}</a></h3>
              <p className="fo-meta">
                <span>{T.by[lang]} <b>{t.authorName ?? T.member[lang]}</b></span>
                <span>{fmtPostDate(t.lastActivityAt, lang)}</span>
                <span>{t.comments} {T.comments[lang]}</span>
              </p>
              <ForumVotes lang={lang} target="thread" id={t.id} state={st(t)} member={member} next={`/${lang}/forum`} onChange={(s) => setVotes((cur) => ({ ...cur, [t.id]: s }))} />
            </li>
          ))}
        </ul>
      )}
      {more && (
        <div className="fo-row">
          <button type="button" className="btn btn--ghost" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? T.loading[lang] : T.more[lang]}</button>
          {moreFailed && <span className="adm-msg adm-msg--bad" role="alert">{T.failed[lang]}</span>}
        </div>
      )}
    </div>
  );
}
