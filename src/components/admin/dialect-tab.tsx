"use client";
// Admin: the Soh dialect words and sentences. Confirm / un-confirm, remove / restore, or delete for good. Removed entries are hidden from everyone but admins.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Locale } from "@/lib/i18n";
import { errorText } from "@/lib/api-errors";
import { KIND_LABEL, type AdminDialectEntry } from "@/lib/dialect";
import { textLang } from "@/lib/forum";
import { adminCall, fmtDate } from "./admin-api";
import { ConfirmDialog } from "./confirm-dialog";

const T = {
  intro: { fa: "واژه‌ها و جمله‌های گویش سُهی که اعضا فرستاده‌اند. هر کدام بی‌درنگ دیده می‌شود و تا وقتی تأییدش نکنید «تأییدنشده» است. برداشتن یعنی از چشم همه پنهان می‌شود؛ می‌توانید برگردانید.", en: "Words and sentences of the Soh dialect sent by members. Each one is visible at once and shows as not confirmed until you confirm it. Removing hides it from everyone; you can restore." },
  status: { fa: "وضعیت", en: "Status" },
  all: { fa: "همه", en: "All" },
  ok: { fa: "نمایان", en: "Visible" },
  removed: { fa: "برداشته‌شده", en: "Removed" },
  search: { fa: "جستجو", en: "Search" },
  ph: { fa: "واژه، جمله یا معنی", en: "Word, sentence or meaning" },
  loading: { fa: "در حال بارگذاری...", en: "Loading..." },
  empty: { fa: "چیزی پیدا نشد.", en: "Nothing found." },
  more: { fa: "نمایش بیشتر", en: "Load more" },
  retry: { fa: "تلاش دوباره", en: "Try again" },
  shown: { fa: "نمایش", en: "Showing" },
  of: { fa: "از", en: "of" },
  by: { fa: "فرستنده", en: "Added by" },
  unknown: { fa: "نامشخص", en: "Unknown" },
  toldBy: { fa: "به گفته‌ی", en: "As said by" },
  faM: { fa: "معنی فارسی", en: "Persian meaning" },
  enM: { fa: "معنی انگلیسی", en: "English meaning" },
  note: { fa: "توضیح", en: "Note" },
  confirmed: { fa: "تأییدشده", en: "Confirmed" },
  unconfirmed: { fa: "تأییدنشده", en: "Not confirmed" },
  confirm: { fa: "تأیید", en: "Confirm" },
  unconfirm: { fa: "برداشتن تأیید", en: "Un-confirm" },
  remove: { fa: "برداشتن", en: "Remove" },
  restore: { fa: "برگرداندن", en: "Restore" },
  changed: { fa: "این مورد بعد از باز کردن صفحه تغییر کرده و تأیید نشد. متن تازه را بخوانید و دوباره تأیید کنید.", en: "This entry changed after you opened it, so it was not confirmed. Read the new text and confirm again." },
  del: { fa: "حذف کامل", en: "Delete for good" },
  delTitle: { fa: "برای همیشه حذف شود؟", en: "Delete this entry for good?" },
  delText: { fa: "پاک می‌شود و برگشتی ندارد. اگر فقط می‌خواهید پنهان شود «برداشتن» را بزنید.", en: "It is erased and cannot be brought back. To just hide it, use Remove." },
  delGo: { fa: "بله، حذف کن", en: "Yes, delete" },
};
type Filter = "all" | "ok" | "removed";
type Entry = AdminDialectEntry & { updatedAt?: string }; // updatedAt: which version of the text is on screen

export function DialectTab({ lang, onForbidden }: { lang: Locale; onForbidden: () => void }) {
  const [status, setStatus] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState("");
  const [items, setItems] = useState<Entry[]>([]);
  const [total, setTotal] = useState(0);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [err, setErr] = useState("");
  const [actErr, setActErr] = useState("");
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [ask, setAsk] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const fetchPage = useCallback(async (offset: number) => {
    const my = ++seq.current;
    const r = await adminCall("dialect", { action: "list", status, q: applied || undefined, offset });
    if (my !== seq.current) return;
    if (r.ok && Array.isArray(r.data.entries)) {
      const rows = r.data.entries as Entry[];
      setItems((cur) => (offset === 0 ? rows : [...cur, ...rows.filter((x) => !cur.some((c) => c.id === x.id))]));
      setTotal(typeof r.data.total === "number" ? r.data.total : rows.length);
      setActErr("");
      setPhase("ready");
    } else if (!r.ok && r.status === 403) onForbidden();
    else if (offset === 0) { setErr(errorText(r.ok ? "store_failed" : r.error, lang)); setPhase("error"); }
    else setActErr(errorText(r.ok ? "store_failed" : r.error, lang)); // a failed "load more" keeps what is shown
    setMore(false);
  }, [status, applied, lang, onForbidden]);
  useEffect(() => {
    const t = setTimeout(() => { setPhase("loading"); setMore(false); void fetchPage(0); }, 0);
    return () => clearTimeout(t);
  }, [fetchPage]);

  // An entry changed here stays on screen even when it no longer matches the filter, so the count and the next page's offset skip it.
  const matches = (x: Entry) => status === "all" || x.status === status;
  const matching = items.filter(matches).length;

  const patch = async (e: Entry, fields: { status?: "ok" | "removed"; confirmed?: boolean }) => {
    setSaving(e.id); setActErr("");
    const r = await adminCall("dialect", { action: "set", id: e.id, fields, seenUpdatedAt: fields.confirmed ? e.updatedAt : undefined });
    setSaving(null);
    if (r.ok && r.data.entry) {
      const next = r.data.entry as Entry;
      setItems((cur) => cur.map((x) => (x.id === e.id ? next : x)));
      setTotal((n) => Math.max(0, n + Number(matches(next)) - Number(matches(e))));
    } else if (!r.ok && r.status === 403) onForbidden();
    else if (!r.ok && r.error === "entry_changed" && r.data?.entry) {
      const next = r.data.entry as Entry;
      setItems((cur) => cur.map((x) => (x.id === e.id ? next : x)));
      setTotal((n) => Math.max(0, n + Number(matches(next)) - Number(matches(e))));
      setActErr(T.changed[lang]);
    } else setActErr(errorText(r.ok ? "store_failed" : r.error, lang));
  };
  const del = async () => {
    if (!ask) return;
    const gone = ask;
    setBusy(true); setActErr("");
    const r = await adminCall("dialect", { action: "delete", id: gone.id });
    setBusy(false); setAsk(null);
    if (r.ok || r.error === "not_found") {
      setItems((cur) => cur.filter((x) => x.id !== gone.id));
      if (matches(gone)) setTotal((n) => Math.max(0, n - 1));
    } else if (r.status === 403) onForbidden();
    else setActErr(errorText(r.error, lang));
  };
  const n = new Intl.NumberFormat(lang === "fa" ? "fa-IR" : "en-US");

  return (
    <div className="adm-stack">
      <p className="adm-quiet">{T.intro[lang]}</p>
      <form className="adm-filters adm-filters--one" onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()); }} role="search">
        <div className="field">
          <label className="label" htmlFor="adm-di-st">{T.status[lang]}</label>
          <select id="adm-di-st" className="select" value={status} onChange={(e) => setStatus(e.target.value as Filter)}>
            <option value="all">{T.all[lang]}</option><option value="ok">{T.ok[lang]}</option><option value="removed">{T.removed[lang]}</option>
          </select>
        </div>
        <div className="field adm-filters__q">
          <label className="label" htmlFor="adm-di-q">{T.search[lang]}</label>
          <div className="adm-inline">
            <input id="adm-di-q" className="input" type="search" value={q} placeholder={T.ph[lang]} onChange={(e) => setQ(e.target.value)} maxLength={80} />
            <button type="submit" className="btn btn--primary">{T.search[lang]}</button>
          </div>
        </div>
      </form>
      <p className="adm-quiet" role="status" aria-live="polite">{phase === "ready" ? `${T.shown[lang]} ${n.format(matching)} ${T.of[lang]} ${n.format(total)}` : ""}</p>
      {actErr && <p className="adm-msg adm-msg--bad" role="alert">{actErr}</p>}
      {phase === "loading" && <p className="adm-quiet">{T.loading[lang]}</p>}
      {phase === "error" && <div className="notice" role="alert"><p>{err}</p><button type="button" className="btn btn--primary" onClick={() => { setPhase("loading"); void fetchPage(0); }}>{T.retry[lang]}</button></div>}
      {phase === "ready" && items.length === 0 && total === 0 && <p className="notice">{T.empty[lang]}</p>}
      {phase === "ready" && items.length > 0 && (
        <ul className="adm-list adm-list--one">
          {items.map((e) => (
            <li key={e.id} className="adm-card" data-status={e.status === "removed" ? "removed" : e.confirmed ? "approved" : "pending"}>
              <div className="adm-card__top">
                {e.status === "removed" && <span className="adm-badge adm-badge--removed">{T.removed[lang]}</span>}
                <span className={`adm-badge adm-badge--${e.confirmed ? "approved" : "pending"}`}>{e.confirmed ? T.confirmed[lang] : T.unconfirmed[lang]}</span>
                <span className="chip">{KIND_LABEL[e.kind][lang]}</span>
              </div>
              <h3 className="adm-card__title" lang={textLang(e.soh)} dir="auto">{e.soh}</h3>
              {e.meaningFa && <p className="adm-req__msg">{T.faM[lang]}: <bdi lang="fa" dir="rtl">{e.meaningFa}</bdi></p>}
              {e.meaningEn && <p className="adm-req__msg">{T.enM[lang]}: <bdi lang="en" dir="ltr">{e.meaningEn}</bdi></p>}
              {e.note && <p className="adm-req__msg">{T.note[lang]}: <bdi lang={textLang(e.note)}>{e.note}</bdi></p>}
              <p className="adm-meta">
                <span>{T.by[lang]}: <b><bdi lang={e.authorName ? textLang(e.authorName) : undefined}>{e.authorName || T.unknown[lang]}</bdi></b></span>
                {e.toldBy && <span>{T.toldBy[lang]}: <bdi lang={textLang(e.toldBy)}>{e.toldBy}</bdi></span>}
                <span>{fmtDate(e.createdAt, lang, true)}</span>
              </p>
              <div className="adm-row">
                <button type="button" className={`btn ${e.confirmed ? "btn--ghost" : "btn--primary"}`} disabled={saving === e.id} onClick={() => void patch(e, { confirmed: !e.confirmed })}>{e.confirmed ? T.unconfirm[lang] : T.confirm[lang]}</button>
                <button type="button" className="btn btn--ghost" disabled={saving === e.id} onClick={() => void patch(e, { status: e.status === "ok" ? "removed" : "ok" })}>{e.status === "ok" ? T.remove[lang] : T.restore[lang]}</button>
                <button type="button" className="btn btn--quiet-danger adm-end" disabled={saving === e.id} onClick={() => setAsk(e)}>{T.del[lang]}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {phase === "ready" && matching < total && (
        <div><button type="button" className="btn btn--ghost" disabled={more} onClick={() => { setMore(true); void fetchPage(matching); }}>{T.more[lang]}</button></div>
      )}
      <ConfirmDialog lang={lang} open={!!ask} title={T.delTitle[lang]} text={`${ask ? `«${ask.soh.slice(0, 120)}»: ` : ""}${T.delText[lang]}`} confirmLabel={T.delGo[lang]} busy={busy} onConfirm={() => void del()} onCancel={() => setAsk(null)} />
    </div>
  );
}
