"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { fmtDate } from "@/components/admin/admin-api";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DistributionForm } from "@/components/distribution-form";
import { errorText, postJson } from "@/components/listing-api";
import { useSession } from "@/components/use-session";
import { authToken, getSession } from "@/lib/auth";
import { CAUSE_LABEL, formatToman, pledgeRef, type Pledge } from "@/lib/donations";
import type { Locale } from "@/lib/i18n";
import { loginHref, rememberNext } from "@/lib/return-to";
import { publicSupabase } from "@/lib/supabase";
import "@/styles/admin.css";

const PAGE_SIZE = 25;
const STATUSES = ["pledged", "received", "closed"] as const;
const T = {
  pledged: { fa: "در انتظار بررسی", en: "Pending pledges" },
  received: { fa: "دریافت‌شده", en: "Received" },
  closed: { fa: "بسته‌شده بدون دریافت", en: "Closed without receipt" },
  loading: { fa: "در حال بارگذاری…", en: "Loading…" },
  denied: { fa: "به این صفحه دسترسی ندارید.", en: "You don’t have access to this page." },
  login: { fa: "برای بررسی قول‌های کمک وارد حساب خود شوید.", en: "Log in to review pledges." },
  filter: { fa: "وضعیت کمک", en: "Pledge status" },
  refresh: { fa: "تازه‌سازی", en: "Refresh" },
  empty: { fa: "در این فهرست موردی نیست.", en: "No pledges in this list." },
  reference: { fa: "کد پیگیری", en: "Reference" },
  created: { fa: "ثبت قول کمک", en: "Pledged" },
  show: { fa: "نمایش شماره", en: "Show phone" },
  hide: { fa: "پنهان کردن شماره", en: "Hide phone" },
  receive: { fa: "ثبت دریافت کامل", en: "Mark as received" },
  close: { fa: "بستن بدون دریافت", en: "Close without receipt" },
  confirmReceive: { fa: "دریافت کل مبلغ را تأیید می‌کنم", en: "I verified full receipt" },
  confirmClose: { fa: "بدون دریافت ببند", en: "Confirm closure" },
  saving: { fa: "در حال ثبت…", en: "Saving…" },
  changed: { fa: "وضعیت این مورد قبلاً تغییر کرده است. فهرست را تازه کنید.", en: "This pledge has already changed. Refresh the list." },
  uncertain: { fa: "نتیجه مشخص نیست. پیش از تلاش دوباره، فهرست را تازه کنید.", en: "We couldn’t confirm the result. Refresh the list before trying again." },
};

type Query = { status: Pledge["status"]; offset: number };
type Decision = { pledge: Pledge; status: "received" | "closed" };
type Result = { pledges: Pledge[]; hasMore: boolean } | { error: string };

// Only the server decides which account can review pledges. Never use the site's admin flag.
async function manage(userId: string, body: Record<string, unknown>) {
  const token = await authToken();
  if (!token || getSession()?.user.id !== userId) return { error: "unauthorized" };
  const { ok, status, data } = await postJson("/api/donations/manage", body, token);
  if (status === 401 || getSession()?.user.id !== userId) return { error: "unauthorized" };
  if (status === 403 || data?.error === "iran_only") return { error: "forbidden" };
  if (ok && data?.ok === true) return { data };
  return { error: typeof data?.error === "string" ? data.error : "unknown" };
}

function Login({ lang }: { lang: Locale }) {
  const next = `/${lang}/donate/manage`;
  return (
    <div className="notice stack">
      <p>{T.login[lang]}</p>
      <Link className="btn btn--primary" href={loginHref(lang, next)} onClick={() => rememberNext(next)}>
        {lang === "fa" ? "ورود" : "Log in"}
      </Link>
    </div>
  );
}

export function DonationReview({ lang }: { lang: Locale }) {
  const { session, ready } = useSession();
  if (!publicSupabase()) return <p className="notice" role="status">{errorText("not_configured", lang)}</p>;
  if (!ready) return <p role="status">{T.loading[lang]}</p>;
  if (!session) return <Login lang={lang} />;
  // Unmount all private data as soon as the viewer signs out or changes accounts.
  return <ReviewList key={session.user.id} userId={session.user.id} lang={lang} />;
}

function ReviewList({ userId, lang }: { userId: string; lang: Locale }) {
  const fa = lang === "fa";
  const [query, setQuery] = useState<Query>({ status: "pledged", offset: 0 });
  const [result, setResult] = useState<Result | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    void manage(userId, { action: "list", ...query }).then(({ data, error }) => {
      if (!active) return;
      if (!data || !Array.isArray(data.pledges)) setResult({ error: error ?? "unknown" });
      else setResult({ pledges: data.pledges as Pledge[], hasMore: data.hasMore === true });
    });
    return () => { active = false; };
  }, [userId, query]);

  useEffect(() => {
    const hide = () => { if (document.hidden) setRevealed(null); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  function load(status: Query["status"], offset: number, message = "") {
    setNotice(message);
    setRevealed(null);
    setResult(null);
    setQuery({ status, offset });
    top.current?.focus();
  }

  async function resolve() {
    if (!decision || busy) return;
    setBusy(true);
    const { pledge, status } = decision;
    const { data, error } = await manage(userId, { action: "resolve", id: pledge.id, status, confirmed: true });
    setBusy(false);
    setDecision(null);
    if (!data) {
      setResult({ error: error === "network" || error === "unknown" ? "uncertain" : error });
      setNotice("");
      top.current?.focus();
      return;
    }
    const last = result && "pledges" in result && result.pledges.length === 1 && !result.hasMore;
    const offset = last ? Math.max(0, query.offset - PAGE_SIZE) : query.offset;
    load("pledged", offset, `${T[status][lang]} · ${pledgeRef(pledge.id)}`);
  }

  const error = result && "error" in result ? result.error : null;
  if (error === "unauthorized") return <Login lang={lang} />;
  if (error === "forbidden") return <p className="notice" role="alert">{T.denied[lang]}</p>;
  if (error === "not_configured") return <p className="notice" role="status">{errorText(error, lang)}</p>;
  const { status, offset } = query;
  // Only enter this view after the server has accepted a coordinator list request.
  // Replace the list so pledges and contact details stay out of the distribution form.
  if (recording && result && "pledges" in result) {
    return (
      <DistributionForm
        lang={lang}
        onBack={() => { setRecording(false); load(status, offset); }}
        onSave={async entry => {
          const { error } = await manage(userId, { action: "distribute", ...entry, confirmed: true });
          if (error === "forbidden" || error === "unauthorized" || error === "not_configured") {
            setRecording(false);
            setResult({ error });
          }
          return error;
        }}
      />
    );
  }
  const receive = decision?.status === "received";
  const amount = decision && formatToman(decision.pledge.amountToman, lang);
  const cause = decision && CAUSE_LABEL[decision.pledge.cause][lang];
  return (
    <div className="adm" ref={top} tabIndex={-1}>
      <div className="adm-row" role="group" aria-label={T.filter[lang]}>
        {STATUSES.map(s => (
          <button key={s} type="button" className={s === status ? "btn btn--dark" : "btn btn--ghost"}
            aria-pressed={s === status} disabled={busy} onClick={() => load(s, 0)}>{T[s][lang]}</button>
        ))}
        <button type="button" className="btn btn--ghost adm-end" disabled={busy || !result} onClick={() => load(status, offset)}>{T.refresh[lang]}</button>
      </div>
      {notice && <p className="notice" role="status">{notice}</p>}
      {!result && <p role="status">{T.loading[lang]}</p>}
      {error && <p className="notice" role="alert">{error === "conflict" || error === "not_found" ? T.changed[lang] : error === "uncertain" ? T.uncertain[lang] : errorText(error, lang)}</p>}
      {result && "pledges" in result && <>
        <div className="adm-row">
          <button type="button" className="btn btn--primary" onClick={() => { setRevealed(null); setRecording(true); }}>
            {fa ? "ثبت هزینه" : "Record a distribution"}
          </button>
        </div>
        {result.pledges.length === 0 && <p role="status">{T.empty[lang]}</p>}
        <ul className="adm-list" aria-label={T[status][lang]}>
          {result.pledges.map(p => (
            <li className="adm-card" key={p.id}>
              <div className="adm-card__top">
                <span className="adm-badge">{CAUSE_LABEL[p.cause][lang]}</span>
                <span className="adm-quiet adm-end">{T.reference[lang]} <bdi dir="ltr">{pledgeRef(p.id)}</bdi></span>
              </div>
              <h2 className="adm-card__title">{formatToman(p.amountToman, lang)}</h2>
              <p className="adm-meta">
                <span>{T.created[lang]} · <time dateTime={p.createdAt}>{fmtDate(p.createdAt, lang, true)}</time></span>
                {p.resolvedAt && <span>{T[p.status][lang]} · <time dateTime={p.resolvedAt}>{fmtDate(p.resolvedAt, lang, true)}</time></span>}
              </p>
              {p.phone && <div className="adm-row">
                <bdi dir="ltr">{revealed === p.id ? p.phone : `•••••••${p.phone.slice(-4)}`}</bdi>
                <button type="button" className="btn btn--ghost" aria-expanded={revealed === p.id}
                  onClick={() => setRevealed(revealed === p.id ? null : p.id)}>
                  {revealed === p.id ? T.hide[lang] : T.show[lang]}
                </button>
              </div>}
              {p.status === "pledged" && <div className="adm-row">
                <button type="button" className="btn btn--primary" onClick={() => setDecision({ pledge: p, status: "received" })}>{T.receive[lang]}</button>
                <button type="button" className="btn btn--ghost" onClick={() => setDecision({ pledge: p, status: "closed" })}>{T.close[lang]}</button>
              </div>}
            </li>
          ))}
        </ul>
        {(offset > 0 || result.hasMore) && <div className="adm-row">
          <button type="button" className="btn btn--ghost" disabled={offset === 0} onClick={() => load(status, offset - PAGE_SIZE)}>{fa ? "صفحه‌ی قبل" : "Previous page"}</button>
          <span>{(1 + offset / PAGE_SIZE).toLocaleString(lang)}</span>
          <button type="button" className="btn btn--ghost" disabled={!result.hasMore} onClick={() => load(status, offset + PAGE_SIZE)}>{fa ? "صفحه‌ی بعد" : "Next page"}</button>
        </div>}
      </>}
      {decision && <ConfirmDialog
        lang={lang} open busy={busy}
        title={`${receive ? T.receive[lang] : T.close[lang]} · ${pledgeRef(decision.pledge.id)}`}
        text={receive
          ? fa ? `آیا شخصاً بررسی کرده‌اید که کل مبلغ ${amount} برای «${cause}» در ایران دریافت شده است؟ این ثبت برگشت‌پذیر نیست.`
            : `Have you personally verified that the full ${amount} for “${cause}” was received in Iran? You cannot undo this.`
          : fa ? `این قول کمک به مبلغ ${amount} برای «${cause}» بدون ثبت دریافت بسته شود؟ این کار برگشت‌پذیر نیست.`
            : `Close the ${amount} pledge for “${cause}” without recording any money received? You cannot undo this.`}
        confirmLabel={busy ? T.saving[lang] : receive ? T.confirmReceive[lang] : T.confirmClose[lang]}
        onConfirm={resolve} onCancel={() => { if (!busy) setDecision(null); }}
      />}
    </div>
  );
}
