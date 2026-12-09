"use client";
// Admin: moderate the forum. Remove / restore, pin, lock or delete conversations; remove / restore / delete comments. Removed items are hidden from everyone but admins.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/i18n";
import { errorText } from "@/lib/api-errors";
import { CATEGORY_LABEL, type AdminForumComment, type AdminForumThread } from "@/lib/forum";
import { adminCall, fmtDate } from "./admin-api";
import { ConfirmDialog } from "./confirm-dialog";

const T = {
  intro: { fa: "گفت‌وگوها و نظرهای انجمن. برداشتن یعنی از چشم همه پنهان می‌شود؛ می‌توانید برگردانید.", en: "The forum's conversations and comments. Removing hides them from everyone; you can restore." },
  status: { fa: "وضعیت", en: "Status" },
  all: { fa: "همه", en: "All" },
  open: { fa: "نمایان", en: "Visible" },
  removed: { fa: "برداشته‌شده", en: "Removed" },
  search: { fa: "جستجو", en: "Search" },
  ph: { fa: "عنوان یا متن", en: "Title or text" },
  loading: { fa: "در حال بارگذاری...", en: "Loading..." },
  empty: { fa: "گفت‌وگویی پیدا نشد.", en: "No conversations found." },
  more: { fa: "نمایش بیشتر", en: "Load more" },
  retry: { fa: "تلاش دوباره", en: "Try again" },
  shown: { fa: "نمایش", en: "Showing" },
  of: { fa: "از", en: "of" },
  by: { fa: "نویسنده", en: "By" },
  unknown: { fa: "نامشخص", en: "Unknown" },
  comments: { fa: "نظر", en: "comments" },
  pinned: { fa: "سنجاق‌شده", en: "Pinned" },
  locked: { fa: "بسته", en: "Locked" },
  remove: { fa: "برداشتن", en: "Remove" },
  restore: { fa: "برگرداندن", en: "Restore" },
  pin: { fa: "سنجاق کردن", en: "Pin" },
  unpin: { fa: "برداشتن سنجاق", en: "Unpin" },
  lock: { fa: "بستن نظرها", en: "Lock comments" },
  unlock: { fa: "باز کردن نظرها", en: "Unlock comments" },
  del: { fa: "حذف کامل", en: "Delete for good" },
  showC: { fa: "دیدن نظرها", en: "Show comments" },
  hideC: { fa: "پنهان کردن نظرها", en: "Hide comments" },
  noC: { fa: "نظری نیست.", en: "No comments." },
  delTitle: { fa: "این گفت‌وگو برای همیشه حذف شود؟", en: "Delete this conversation for good?" },
  delText: { fa: "گفت‌وگو با همه‌ی نظرها و رأی‌هایش پاک می‌شود و برگشتی ندارد. اگر فقط می‌خواهید پنهان شود «برداشتن» را بزنید.", en: "The conversation with all its comments and votes is erased and cannot be brought back. To just hide it, use Remove." },
  delGo: { fa: "بله، حذف کن", en: "Yes, delete" },
  delC: { fa: "این نظر برای همیشه حذف شود؟", en: "Delete this comment for good?" },
};
type Filter = "all" | "open" | "removed";

function Comments({ lang, thread, onForbidden }: { lang: Locale; thread: AdminForumThread; onForbidden: () => void }) {
  const [items, setItems] = useState<AdminForumComment[] | null>(null);
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState<AdminForumComment | null>(null);
  useEffect(() => {
    let live = true;
    void adminCall("forum", { action: "list_comments", threadId: thread.id }).then((r) => {
      if (!live) return;
      if (r.ok && Array.isArray(r.data.comments)) setItems(r.data.comments as AdminForumComment[]);
      else if (!r.ok && r.status === 403) onForbidden();
      else setErr(errorText(r.ok ? "store_failed" : r.error, lang));
    });
    return () => { live = false; };
  }, [thread.id, lang, onForbidden]);
  const setStatus = async (c: AdminForumComment, status: "ok" | "removed") => {
    const r = await adminCall("forum", { action: "set_comment", id: c.id, status });
    if (r.ok && r.data.comment) setItems((cur) => (cur ?? []).map((x) => (x.id === c.id ? (r.data.comment as AdminForumComment) : x)));
    else if (!r.ok) { if (r.status === 403) onForbidden(); else setErr(errorText(r.error, lang)); }
  };
  const del = async () => {
    if (!ask) return;
    const c = ask; setAsk(null);
    const r = await adminCall("forum", { action: "delete_comment", id: c.id });
    if (r.ok || r.error === "not_found") setItems((cur) => (cur ?? []).filter((x) => x.id !== c.id));
    else if (r.status === 403) onForbidden(); else setErr(errorText(r.error, lang));
  };
  if (err) return <p className="adm-msg adm-msg--bad" role="alert">{err}</p>;
  if (!items) return <p className="adm-quiet">{T.loading[lang]}</p>;
  if (items.length === 0) return <p className="adm-quiet">{T.noC[lang]}</p>;
  return (
    <ul className="adm-list adm-list--one">
      {items.map((c) => (
        <li key={c.id} className="adm-card" data-status={c.status === "removed" ? "removed" : "approved"}>
          <p className="adm-meta"><span>{T.by[lang]}: <b><bdi>{c.authorName || T.unknown[lang]}</bdi></b></span><span>{fmtDate(c.createdAt, lang, true)}</span>{c.status === "removed" && <span className="adm-badge adm-badge--removed">{T.removed[lang]}</span>}</p>
          <p className="adm-req__msg" dir="auto">{c.body}</p>
          <div className="adm-row">
            <button type="button" className="btn btn--ghost" onClick={() => void setStatus(c, c.status === "ok" ? "removed" : "ok")}>{c.status === "ok" ? T.remove[lang] : T.restore[lang]}</button>
            <button type="button" className="btn btn--quiet-danger adm-end" onClick={() => setAsk(c)}>{T.del[lang]}</button>
          </div>
        </li>
      ))}
      <ConfirmDialog lang={lang} open={!!ask} title={T.delC[lang]} text={ask?.body.slice(0, 120) ?? ""} confirmLabel={T.delGo[lang]} busy={false} onConfirm={() => void del()} onCancel={() => setAsk(null)} />
    </ul>
  );
}

export function ForumTab({ lang, onForbidden }: { lang: Locale; onForbidden: () => void }) {
  const [status, setStatus] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState("");
  const [items, setItems] = useState<AdminForumThread[]>([]);
  const [total, setTotal] = useState(0);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [err, setErr] = useState("");
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [ask, setAsk] = useState<AdminForumThread | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const fetchPage = useCallback(async (offset: number) => {
    const my = ++seq.current;
    const r = await adminCall("forum", { action: "list", status, q: applied || undefined, offset });
    if (my !== seq.current) return;
    if (r.ok && Array.isArray(r.data.threads)) {
      const rows = r.data.threads as AdminForumThread[];
      setItems((cur) => (offset === 0 ? rows : [...cur, ...rows.filter((x) => !cur.some((c) => c.id === x.id))]));
      setTotal(typeof r.data.total === "number" ? r.data.total : rows.length);
      setPhase("ready");
    } else if (!r.ok && r.status === 403) onForbidden();
    else { setErr(errorText(r.ok ? "store_failed" : r.error, lang)); setPhase("error"); }
    setMore(false);
  }, [status, applied, lang, onForbidden]);
  useEffect(() => {
    const t = setTimeout(() => { setPhase("loading"); void fetchPage(0); }, 0);
    return () => clearTimeout(t);
  }, [fetchPage]);

  const patch = async (t: AdminForumThread, fields: Record<string, unknown>) => {
    const r = await adminCall("forum", { action: "set_thread", id: t.id, fields });
    if (r.ok && r.data.thread) { const n = r.data.thread as AdminForumThread; setItems((cur) => cur.map((x) => (x.id === t.id ? { ...n, comments: x.comments } : x))); }
    else if (!r.ok) { if (r.status === 403) onForbidden(); else { setErr(errorText(r.error, lang)); setPhase("error"); } }
  };
  const del = async () => {
    if (!ask) return;
    setBusy(true);
    const r = await adminCall("forum", { action: "delete_thread", id: ask.id });
    setBusy(false);
    const gone = ask.id; setAsk(null);
    if (r.ok || r.error === "not_found") { setItems((cur) => cur.filter((x) => x.id !== gone)); setTotal((n) => Math.max(0, n - 1)); }
    else if (r.status === 403) onForbidden();
  };
  const n = new Intl.NumberFormat(lang === "fa" ? "fa-IR" : "en-US");

  return (
    <div className="adm-stack">
      <p className="adm-quiet">{T.intro[lang]}</p>
      <form className="adm-filters" onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()); }} role="search">
        <div className="field">
          <label className="label" htmlFor="adm-fo-st">{T.status[lang]}</label>
          <select id="adm-fo-st" className="select" value={status} onChange={(e) => setStatus(e.target.value as Filter)}>
            <option value="all">{T.all[lang]}</option><option value="open">{T.open[lang]}</option><option value="removed">{T.removed[lang]}</option>
          </select>
        </div>
        <div className="field adm-filters__q">
          <label className="label" htmlFor="adm-fo-q">{T.search[lang]}</label>
          <div className="adm-inline">
            <input id="adm-fo-q" className="input" type="search" value={q} placeholder={T.ph[lang]} onChange={(e) => setQ(e.target.value)} maxLength={80} />
            <button type="submit" className="btn btn--primary">{T.search[lang]}</button>
          </div>
        </div>
      </form>
      <p className="adm-quiet" role="status" aria-live="polite">{phase === "ready" ? `${T.shown[lang]} ${n.format(items.length)} ${T.of[lang]} ${n.format(total)}` : ""}</p>
      {phase === "loading" && <p className="adm-quiet">{T.loading[lang]}</p>}
      {phase === "error" && <div className="notice" role="alert"><p>{err}</p><button type="button" className="btn btn--primary" onClick={() => { setPhase("loading"); void fetchPage(0); }}>{T.retry[lang]}</button></div>}
      {phase === "ready" && items.length === 0 && <p className="notice">{T.empty[lang]}</p>}
      {phase !== "loading" && items.length > 0 && (
        <ul className="adm-list adm-list--one">
          {items.map((t) => (
            <li key={t.id} className="adm-card" data-status={t.status === "removed" ? "removed" : "approved"}>
              <div className="adm-card__top">
                {t.status === "removed" && <span className="adm-badge adm-badge--removed">{T.removed[lang]}</span>}
                {t.pinned && <span className="chip">{T.pinned[lang]}</span>}
                {t.locked && <span className="chip">{T.locked[lang]}</span>}
                <span className="chip">{CATEGORY_LABEL[t.category][lang]}</span>
              </div>
              <h3 className="adm-card__title" dir="auto">{t.title}</h3>
              <p className="adm-meta"><span>{T.by[lang]}: <b><bdi>{t.authorName || T.unknown[lang]}</bdi></b></span><span>{fmtDate(t.lastActivityAt, lang, true)}</span><span>{n.format(t.comments)} {T.comments[lang]}</span></p>
              <p className="adm-req__msg" dir="auto">{t.body.length > 400 ? `${t.body.slice(0, 400)}…` : t.body}</p>
              <div className="adm-row">
                <button type="button" className="btn btn--ghost" onClick={() => void patch(t, { status: t.status === "open" ? "removed" : "open" })}>{t.status === "open" ? T.remove[lang] : T.restore[lang]}</button>
                <button type="button" className="btn btn--ghost" onClick={() => void patch(t, { pinned: !t.pinned })}>{t.pinned ? T.unpin[lang] : T.pin[lang]}</button>
                <button type="button" className="btn btn--ghost" onClick={() => void patch(t, { locked: !t.locked })}>{t.locked ? T.unlock[lang] : T.lock[lang]}</button>
                <button type="button" className="btn btn--ghost" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? T.hideC[lang] : T.showC[lang]}</button>
                <button type="button" className="btn btn--quiet-danger adm-end" onClick={() => setAsk(t)}>{T.del[lang]}</button>
              </div>
              {open === t.id && <Comments lang={lang} thread={t} onForbidden={onForbidden} />}
            </li>
          ))}
        </ul>
      )}
      {phase === "ready" && items.length < total && (
        <div><button type="button" className="btn btn--ghost" disabled={more} onClick={() => { setMore(true); void fetchPage(items.length); }}>{T.more[lang]}</button></div>
      )}
      <ConfirmDialog lang={lang} open={!!ask} title={T.delTitle[lang]} text={`${ask ? ask.title + ": " : ""}${T.delText[lang]}`} confirmLabel={T.delGo[lang]} busy={busy} onConfirm={() => void del()} onCancel={() => setAsk(null)} />
    </div>
  );
}
