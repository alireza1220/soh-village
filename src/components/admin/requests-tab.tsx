"use client";
// Admin: the requests visitors sent from the Contact us page. Newest first; mark new / read / done, write a note, retry the email, delete.
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Locale } from "@/lib/i18n";
import { errorText } from "@/lib/api-errors";
import { CONTACT_LIMITS, CONTACT_STATUSES, TOPIC_LABEL, type ContactRequest, type ContactStatus } from "@/lib/contact";
import { adminCall, fmtDate } from "./admin-api";
import { ConfirmDialog } from "./confirm-dialog";

const T = {
  intro: { fa: "پیام‌هایی که بازدیدکنندگان از صفحه‌ی «تماس با ما» فرستاده‌اند. فقط مدیران می‌بینند.", en: "Messages visitors sent from the Contact us page. Only admins see them." },
  status: { fa: "وضعیت", en: "Status" },
  all: { fa: "همه", en: "All" },
  st: { new: { fa: "تازه", en: "New" }, read: { fa: "خوانده‌شده", en: "Read" }, done: { fa: "انجام‌شده", en: "Done" } },
  search: { fa: "جستجو", en: "Search" },
  ph: { fa: "نام، ایمیل، شماره یا متن", en: "Name, email, number or text" },
  loading: { fa: "در حال بارگذاری...", en: "Loading..." },
  empty: { fa: "درخواستی پیدا نشد.", en: "No requests found." },
  more: { fa: "نمایش بیشتر", en: "Load more" },
  retry: { fa: "تلاش دوباره", en: "Try again" },
  shown: { fa: "نمایش", en: "Showing" },
  of: { fa: "از", en: "of" },
  from: { fa: "از", en: "From" },
  email: { fa: "ایمیل", en: "Email" },
  phone: { fa: "تلفن", en: "Phone" },
  loggedIn: { fa: "با حساب کاربری", en: "Logged in" },
  mark: { fa: "علامت‌گذاری", en: "Mark as" },
  note: { fa: "یادداشت شما (فقط مدیران)", en: "Your note (admins only)" },
  saveNote: { fa: "ذخیره‌ی یادداشت", en: "Save note" },
  noteSaved: { fa: "یادداشت ذخیره شد.", en: "Note saved." },
  emailed: { fa: "ایمیل اطلاع‌رسانی فرستاده شد", en: "Notification email sent" },
  notEmailed: { fa: "ایمیل اطلاع‌رسانی فرستاده نشد", en: "Notification email not sent" },
  why: { fa: "دلیل", en: "Reason" },
  resend: { fa: "فرستادن دوباره‌ی ایمیل", en: "Send the email again" },
  resent: { fa: "ایمیل فرستاده شد.", en: "Email sent." },
  del: { fa: "حذف", en: "Delete" },
  delTitle: { fa: "این درخواست حذف شود؟", en: "Delete this request?" },
  delText: { fa: "درخواست برای همیشه حذف می‌شود و برگشتی ندارد.", en: "The request is deleted for good. It cannot be undone." },
  delGo: { fa: "بله، حذف کن", en: "Yes, delete" },
  page: { fa: { fa: "صفحه‌ی فارسی", en: "Persian page" }, en: { fa: "صفحه‌ی انگلیسی", en: "English page" } },
};
type Filter = ContactStatus | "all";

function Row({ r, lang, onChange, onDelete, onForbidden }: { r: ContactRequest; lang: Locale; onChange: (r: ContactRequest) => void; onDelete: (r: ContactRequest) => void; onForbidden: () => void }) {
  const [note, setNote] = useState(r.note ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fail = (x: { status: number; error: string }) => { if (x.status === 403) onForbidden(); else setMsg({ ok: false, text: errorText(x.error, lang) }); };

  const setStatus = async (status: ContactStatus) => {
    setBusy(true); setMsg(null);
    const x = await adminCall("requests", { action: "set_status", id: r.id, status });
    setBusy(false);
    if (x.ok && x.data.request) onChange(x.data.request as ContactRequest); else if (!x.ok) fail(x);
  };
  const saveNote = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const x = await adminCall("requests", { action: "set_note", id: r.id, note });
    setBusy(false);
    if (x.ok && x.data.request) { onChange(x.data.request as ContactRequest); setMsg({ ok: true, text: T.noteSaved[lang] }); } else if (!x.ok) fail(x);
  };
  const resend = async () => {
    setBusy(true); setMsg(null);
    const x = await adminCall("requests", { action: "resend", id: r.id });
    setBusy(false);
    if (x.ok && x.data.request) { onChange(x.data.request as ContactRequest); setMsg({ ok: true, text: T.resent[lang] }); return; }
    if (!x.ok) { fail(x); void adminCall("requests", { action: "list", q: r.id }); }
  };

  return (
    <li className="adm-card adm-req" data-status={r.status}>
      <div className="adm-card__top">
        <span className={`adm-badge adm-badge--${r.status === "new" ? "approved" : "plain"}`}>{T.st[r.status][lang]}</span>
        <span className="chip">{TOPIC_LABEL[r.topic][lang]}</span>
        <span className="chip">{T.page[r.lang][lang]}</span>
        {r.loggedIn && <span className="chip">{T.loggedIn[lang]}</span>}
      </div>
      <h3 className="adm-card__title"><bdi>{r.name}</bdi></h3>
      <p className="adm-meta">
        {r.email && <span>{T.email[lang]}: <a href={`mailto:${r.email}`} dir="ltr">{r.email}</a></span>}
        {r.phone && <span>{T.phone[lang]}: <bdi dir="ltr" className="adm-phone">{r.phone}</bdi></span>}
        <span>{fmtDate(r.createdAt, lang, true)}</span>
      </p>
      <p className="adm-req__msg" dir="auto">{r.message}</p>
      {/* Email notifications are optional: while the mail settings do not exist ("not_configured") nothing is shown about email at all. */}
      {(r.emailed || (r.emailError && r.emailError !== "not_configured")) && (
        <p className="adm-quiet">
          {r.emailed ? T.emailed[lang] : `${T.notEmailed[lang]} · ${T.why[lang]}: ${r.emailError}`}
        </p>
      )}
      <div className="adm-row">
        <span className="adm-quiet">{T.mark[lang]}:</span>
        {CONTACT_STATUSES.filter((s) => s !== r.status).map((s) => (
          <button key={s} type="button" className="btn btn--ghost" disabled={busy} onClick={() => void setStatus(s)}>{T.st[s][lang]}</button>
        ))}
        {!r.emailed && r.emailError && r.emailError !== "not_configured" && <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void resend()}>{T.resend[lang]}</button>}
        <button type="button" className="btn btn--quiet-danger adm-end" disabled={busy} onClick={() => onDelete(r)}>{T.del[lang]}</button>
      </div>
      <form className="adm-req__note" onSubmit={saveNote} noValidate>
        <label className="label" htmlFor={`note-${r.id}`}>{T.note[lang]}</label>
        <textarea id={`note-${r.id}`} className="textarea" rows={2} maxLength={CONTACT_LIMITS.note} dir="auto" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="adm-row">
          <button type="submit" className="btn btn--ghost" disabled={busy || note.trim() === (r.note ?? "")}>{T.saveNote[lang]}</button>
          <p className={`adm-msg${msg && !msg.ok ? " adm-msg--bad" : ""}`} role="status" aria-live="polite">{msg?.text ?? ""}</p>
        </div>
      </form>
    </li>
  );
}

export function RequestsTab({ lang, initialStatus = "new", onForbidden }: { lang: Locale; initialStatus?: Filter; onForbidden: () => void }) {
  const [status, setStatus] = useState<Filter>(initialStatus);
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState("");
  const [items, setItems] = useState<ContactRequest[]>([]);
  const [total, setTotal] = useState(0);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [err, setErr] = useState("");
  const [more, setMore] = useState(false);
  const [ask, setAsk] = useState<ContactRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const fetchPage = useCallback(async (offset: number) => {
    const my = ++seq.current;
    const r = await adminCall("requests", { action: "list", status, q: applied || undefined, offset });
    if (my !== seq.current) return;
    if (r.ok && Array.isArray(r.data.requests)) {
      const rows = r.data.requests as ContactRequest[];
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

  const changed = (r: ContactRequest) => {
    if (status !== "all" && r.status !== status) { // it left the filtered list, so the total drops with it
      setItems((cur) => cur.filter((x) => x.id !== r.id));
      setTotal((t) => Math.max(0, t - 1));
    } else setItems((cur) => cur.map((x) => (x.id === r.id ? r : x)));
  };
  const remove = async () => {
    if (!ask) return;
    setBusy(true);
    const x = await adminCall("requests", { action: "delete", id: ask.id });
    setBusy(false);
    const gone = ask.id;
    setAsk(null);
    if (x.ok || x.error === "not_found") { setItems((cur) => cur.filter((r) => r.id !== gone)); setTotal((t) => Math.max(0, t - 1)); } else if (x.status === 403) onForbidden();
  };
  const n = new Intl.NumberFormat(lang === "fa" ? "fa-IR" : "en-US");

  return (
    <div className="adm-stack">
      <p className="adm-quiet">{T.intro[lang]}</p>
      <form className="adm-filters" onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()); }} role="search">
        <div className="field">
          <label className="label" htmlFor="adm-r-st">{T.status[lang]}</label>
          <select id="adm-r-st" className="select" value={status} onChange={(e) => setStatus(e.target.value as Filter)}>
            {CONTACT_STATUSES.map((s) => <option key={s} value={s}>{T.st[s][lang]}</option>)}
            <option value="all">{T.all[lang]}</option>
          </select>
        </div>
        <div className="field adm-filters__q">
          <label className="label" htmlFor="adm-r-q">{T.search[lang]}</label>
          <div className="adm-inline">
            <input id="adm-r-q" className="input" type="search" value={q} placeholder={T.ph[lang]} onChange={(e) => setQ(e.target.value)} maxLength={80} />
            <button type="submit" className="btn btn--primary">{T.search[lang]}</button>
          </div>
        </div>
      </form>
      <p className="adm-quiet" role="status" aria-live="polite">{phase === "ready" ? `${T.shown[lang]} ${n.format(items.length)} ${T.of[lang]} ${n.format(total)}` : ""}</p>
      {phase === "loading" && <p className="adm-quiet">{T.loading[lang]}</p>}
      {phase === "error" && <div className="notice" role="alert"><p>{err}</p><button type="button" className="btn btn--primary" onClick={() => { setPhase("loading"); void fetchPage(0); }}>{T.retry[lang]}</button></div>}
      {phase === "ready" && items.length === 0 && total === 0 && <p className="notice">{T.empty[lang]}</p>}
      {phase !== "loading" && items.length > 0 && (
        <ul className="adm-list adm-list--one">
          {items.map((r) => <Row key={r.id} r={r} lang={lang} onChange={changed} onDelete={setAsk} onForbidden={onForbidden} />)}
        </ul>
      )}
      {phase === "ready" && items.length < total && (
        <div><button type="button" className="btn btn--ghost" disabled={more} onClick={() => { setMore(true); void fetchPage(items.length); }}>{T.more[lang]}</button></div>
      )}
      <ConfirmDialog lang={lang} open={!!ask} title={T.delTitle[lang]} text={`${ask ? ask.name + ": " : ""}${T.delText[lang]}`} confirmLabel={T.delGo[lang]} busy={busy} onConfirm={() => void remove()} onCancel={() => setAsk(null)} />
    </div>
  );
}
