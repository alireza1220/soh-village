"use client";

import Link from "next/link";
import { useCallback, useState, useSyncExternalStore, type FormEvent } from "react";
import { fmtDate } from "@/components/admin/admin-api";
import { errorText, postJson } from "@/components/listing-api";
import { useSession } from "@/components/use-session";
import { authToken, getSession } from "@/lib/auth";
import { CAUSE_LABEL, PURPOSE_LABEL, formatToman, type Cause, type Purpose } from "@/lib/donations";
import type { Locale } from "@/lib/i18n";
import { normalizePhone, toAsciiDigits } from "@/lib/profile";
import { loginHref, rememberNext } from "@/lib/return-to";
import { publicSupabase } from "@/lib/supabase";
import "@/styles/donation-notifications.css";

type Notice = {
  id: string;
  kind: "pledge" | "receipt" | "distribution";
  cause: Cause;
  amountToman: number;
  createdAt: string;
  read: boolean;
  purpose: Purpose | null;
  reference: string | null;
};
type Feed = {
  notifications: Notice[];
  causeUpdates: boolean;
  smsEnabled: boolean;
  maskedPhone: string | null;
  smsAvailable: boolean;
};
type Change =
  | { action: "read" }
  | { action: "preferences"; causeUpdates: boolean }
  | { action: "preferences"; smsEnabled: false }
  | { action: "requestCode"; phone: string }
  | { action: "verifyCode"; code: string };
type Result = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };
type Snapshot = { feed: Feed | null; error: string };
type Props = { lang: Locale };
type SignedIn = { lang: Locale; userId: string };

const INITIAL: Snapshot = { feed: null, error: "" };
const initialSnapshot = () => INITIAL;
const path = (lang: Locale) => `/${lang}/donate/notifications`;
const unread = (feed: Feed) => feed.notifications.filter(n => !n.read).length;
const unavailable = (error: string) =>
  ["unauthorized", "forbidden", "not_found", "not_configured", "iran_only"].includes(error);

function explain(code: string, lang: Locale) {
  const fa = lang === "fa";
  if (code === "not_found") return fa ? "اعلان‌های همیاری در دسترس نیست." : "Donation notifications are unavailable.";
  if (code === "bad_code") return fa ? "کد درست نیست یا منقضی شده است. کد را بررسی کنید یا کد تازه بگیرید." : "That code is incorrect or expired. Check it or request a new one.";
  if (code === "iran_only") return fa ? "فعال‌سازی پیامک فقط از داخل ایران امکان‌پذیر است." : "You can only set up SMS from within Iran.";
  if (code === "forbidden") return fa ? "به این صفحه دسترسی ندارید." : "You don’t have access to this page.";
  return errorText(code, lang);
}

async function request(userId: string, body: Change | { action: "list" }): Promise<Result> {
  const token = await authToken();
  if (!token || getSession()?.user.id !== userId) return { ok: false, error: "unauthorized" };
  const { status, data, ok } = await postJson("/api/donations/notifications", body, token);
  if (status === 401 || getSession()?.user.id !== userId) return { ok: false, error: "unauthorized" };
  // A tab open across a deployment must clear its feed and stop polling on pause.
  if (status === 404) return { ok: false, error: "not_found" };
  if (ok && data?.ok === true) return { ok: true, data };
  return { ok: false, error: typeof data?.error === "string" ? data.error : "unknown" };
}

// The header and inbox share a single poll. Never persist a user's feed.
const channels = new Map<string, ReturnType<typeof createChannel>>();

function createChannel(userId: string) {
  const listeners = new Set<() => void>();
  let snapshot = INITIAL;
  let revision = 0;
  let loading = false;
  let stopped = false;
  function publish(next: Snapshot) {
    snapshot = next;
    listeners.forEach(listener => listener());
  }
  function stop() {
    stopped = true;
    revision++;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", poll);
    window.removeEventListener("focus", poll);
  }
  async function refresh(force = false) {
    if (stopped || (!force && (loading || document.hidden))) return;
    const ticket = ++revision;
    loading = true;
    const r = await request(userId, { action: "list" });
    if (ticket !== revision) return;
    loading = false;
    if (r.ok && Array.isArray(r.data.notifications)) {
      publish({ feed: r.data as Feed, error: "" });
      return;
    }
    const error = r.ok ? "unknown" : r.error;
    if (unavailable(error)) stop();
    publish({ feed: stopped ? null : snapshot.feed, error });
  }
  function poll() { void refresh(); }
  const timer = window.setInterval(poll, 90_000);
  document.addEventListener("visibilitychange", poll);
  window.addEventListener("focus", poll);
  queueMicrotask(poll);

  async function change(body: Change): Promise<Result> {
    const r = await request(userId, body);
    if (stopped) return { ok: false, error: "unauthorized" };
    if (!r.ok && ["unauthorized", "forbidden", "not_found"].includes(r.error)) {
      stop();
      publish({ feed: null, error: r.error });
    } else if (r.ok && body.action !== "requestCode") {
      await refresh(true);
    }
    return r;
  }
  return { listeners, snapshot: () => snapshot, refresh, stop, change };
}

function useFeed(userId: string) {
  const subscribe = useCallback((listener: () => void) => {
    const channel = channels.get(userId) ?? createChannel(userId);
    channels.set(userId, channel);
    channel.listeners.add(listener);
    return () => {
      channel.listeners.delete(listener);
      if (!channel.listeners.size) {
        channel.stop();
        channels.delete(userId);
      }
    };
  }, [userId]);
  return useSyncExternalStore(subscribe, () => channels.get(userId)?.snapshot() ?? INITIAL, initialSnapshot);
}

export function DonationBell({ lang }: Props) {
  if (!publicSupabase()) return null;
  return <SessionBell lang={lang} />;
}

function SessionBell({ lang }: Props) {
  const { session, ready } = useSession();
  return ready && session && <Bell lang={lang} userId={session.user.id} />;
}

function Bell({ lang, userId }: SignedIn) {
  const { feed } = useFeed(userId);
  if (!feed) return null;
  const count = unread(feed);
  const title = lang === "fa" ? "اعلان‌های همیاری" : "Donation notifications";
  const number = count.toLocaleString(lang);
  const label = count ? `${title} · ${number} ${lang === "fa" ? "خوانده‌نشده" : "unread"}` : title;
  return (
    <Link href={path(lang)} prefetch={false} className="dn-bell" aria-label={label} title={label}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 2v2m6 6a6 6 0 0 0-12 0c0 5-2 6-2 7h16c0-1-2-2-2-7Zm-8.5 9a2.5 2.5 0 0 0 5 0" />
      </svg>
      {count > 0 && <span aria-hidden="true">{number}</span>}
    </Link>
  );
}

function Login({ lang }: Props) {
  const next = path(lang);
  return (
    <div className="notice stack">
      <p>{lang === "fa" ? "برای دیدن اعلان‌های همیاری و تنظیم پیامک وارد شوید." : "Log in to see your donation notifications and manage SMS."}</p>
      <Link className="btn btn--primary" href={loginHref(lang, next)} onClick={() => rememberNext(next)}>
        {lang === "fa" ? "ورود" : "Log in"}
      </Link>
    </div>
  );
}

export function DonationNotifications({ lang }: Props) {
  if (!publicSupabase()) return <p className="notice" role="status">{explain("not_configured", lang)}</p>;
  return <SessionInbox lang={lang} />;
}

function SessionInbox({ lang }: Props) {
  const { session, ready } = useSession();
  if (!ready) return <p role="status">{lang === "fa" ? "در حال بارگذاری…" : "Loading…"}</p>;
  if (!session) return <Login lang={lang} />;
  return <Inbox key={session.user.id} lang={lang} userId={session.user.id} />;
}

const titles = {
  pledge: { fa: "قول کمک تازه", en: "New pledge" },
  receipt: { fa: "کمک شما دریافت شد", en: "Your gift was received" },
  distribution: { fa: "هزینه ثبت شد", en: "Distribution recorded" },
};

function Inbox({ lang, userId }: SignedIn) {
  const fa = lang === "fa";
  const { feed, error } = useFeed(userId);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  if (error === "unauthorized") return <Login lang={lang} />;
  const problem = error && (
    <div className="notice stack" role="alert">
      <p>{explain(error, lang)}</p>
      {!unavailable(error) &&
        <button type="button" className="btn btn--ghost" onClick={() => void channels.get(userId)?.refresh()}>
          {fa ? "تلاش دوباره" : "Try again"}
        </button>}
    </div>
  );
  if (!feed) return problem || <p role="status">{fa ? "در حال بارگذاری…" : "Loading…"}</p>;

  async function change(body: Change) {
    const channel = channels.get(userId);
    if (!channel || busy) return;
    setBusy(true);
    setActionError("");
    const r = await channel.change(body);
    setBusy(false);
    if (!r.ok) { setActionError(explain(r.error, lang)); return; }
    return r.data;
  }

  return (
    <div className="dn stack">
      <p className="reading">
        {fa ? "اگر هنگام ثبت قول کمک وارد حساب خود باشید، پس از تأیید دریافت، رسید را اینجا می‌بینید. می‌توانید خبر هزینه‌های همان بخش را هم بگیرید. معتمد روستا از هر قول کمک تازه باخبر می‌شود."
          : "Sign in when you pledge to get a receipt here once the coordinator confirms your gift. You can also follow spending on the causes you supported. The coordinator gets an alert for each new pledge."}
      </p>
      {problem}
      <div className="dn-grid">
        <section className="stack">
          <div className="dn-row">
            <h2>{fa ? "اعلان‌های اخیر" : "Recent notifications"}</h2>
            {unread(feed) > 0 &&
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void change({ action: "read" })}>
                {fa ? "همه را خواندم" : "Mark all as read"}
              </button>}
          </div>
          {feed.notifications.length === 0 && <p className="notice">{fa ? "هنوز اعلانی ندارید." : "No notifications yet."}</p>}
          <ul className="dn-list">
            {feed.notifications.map(n => (
              <li key={n.id} className="dn-item" data-unread={!n.read}>
                <div className="dn-row">
                  <h3>{titles[n.kind][lang]}</h3>
                  {!n.read && <strong className="dn-new">{fa ? "تازه" : "New"}</strong>}
                </div>
                <p>{CAUSE_LABEL[n.cause][lang]}{n.purpose && ` · ${PURPOSE_LABEL[n.purpose][lang]}`} · <b>{formatToman(n.amountToman, lang)}</b></p>
                <p className="dn-meta">
                  <time dateTime={n.createdAt}>{fmtDate(n.createdAt, lang, true)}</time>
                  {n.reference && <> · {fa ? "کد پیگیری" : "Reference"} <bdi dir="ltr">{n.reference}</bdi></>}
                </p>
                {n.kind === "pledge" &&
                  <Link className="link-arrow" prefetch={false} href={`/${lang}/donate/manage`}>{fa ? "بررسی قول‌های کمک" : "Review pledges"}</Link>}
                {n.kind === "distribution" &&
                  <Link className="link-arrow" href={`/${lang}/donate/report`}>{fa ? "مشاهده‌ی گزارش" : "View report"}</Link>}
              </li>
            ))}
          </ul>
        </section>
        <aside className="dn-settings stack">
          <h2>{fa ? "تنظیمات" : "Preferences"}</h2>
          <label className="dn-check">
            <input type="checkbox" checked={feed.causeUpdates} disabled={busy}
              onChange={e => void change({ action: "preferences", causeUpdates: e.target.checked })} />
            {fa ? "از هزینه‌های بخش‌هایی که به آن‌ها کمک کرده‌ام باخبر شوم." : "Notify me about spending on causes I supported."}
          </label>
          <h3>{fa ? "یادآوری پیامکی" : "SMS reminders"}</h3>
          <p>{fa ? "برای هر اعلان تازه یک پیامک فارسی می‌گیرید که فقط یادآوری می‌کند سایت را ببینید. نام و مبلغ در پیامک نمی‌آید."
            : "For each new notification, a short text in Persian reminds you to check the site. Messages omit names and amounts."}</p>
          {feed.smsEnabled ? <>
            <p role="status">{fa ? "پیامک فعال است" : "SMS is on"} {feed.maskedPhone && <bdi dir="ltr">{feed.maskedPhone}</bdi>}</p>
            <button className="btn btn--ghost" type="button" disabled={busy} onClick={() => void change({ action: "preferences", smsEnabled: false })}>
              {fa ? "غیرفعال کردن پیامک" : "Turn off SMS"}
            </button>
          </> : feed.smsAvailable
            ? <SmsOptIn lang={lang} busy={busy} change={change} clearError={() => setActionError("")} />
            : <p className="dn-meta">{fa ? "فعال‌سازی پیامک فعلاً امکان‌پذیر نیست." : "SMS setup is currently unavailable."}</p>}
          {actionError && <p className="notice" role="alert">{actionError}</p>}
        </aside>
      </div>
    </div>
  );
}

function SmsOptIn({ lang, busy, change, clearError }: {
  lang: Locale;
  busy: boolean;
  change: (body: Change) => Promise<Record<string, unknown> | undefined>;
  clearError: () => void;
}) {
  const fa = lang === "fa";
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [demo, setDemo] = useState("");
  const [error, setError] = useState("");
  function clear() { clearError(); setError(""); }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!consent || busy) return;
    clear();
    if (!sent) {
      const number = normalizePhone(phone);
      if (!number) return setError("bad_phone");
      const result = await change({ action: "requestCode", phone: number });
      if (result) {
        setSent(true);
        setPhone("");
        setDemo(typeof result.demoCode === "string" ? result.demoCode : "");
      }
    } else {
      const digits = toAsciiDigits(code.trim());
      if (!/^\d{6}$/.test(digits)) return setError("bad_code");
      await change({ action: "verifyCode", code: digits });
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      {!sent ? <>
        <label className="field">
          <span className="label">{fa ? "شماره‌ی موبایل ایران" : "Iranian mobile number"}</span>
          <input type="tel" className="input" dir="ltr" autoComplete="tel" required maxLength={24}
            value={phone} disabled={busy} onChange={e => { clear(); setPhone(e.target.value); }} />
        </label>
        <label className="dn-check">
          <input type="checkbox" required checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)} />
          {fa ? "با دریافت کد تأیید و سپس یادآوری‌های پیامکی موافقم. هر زمان بخواهم می‌توانم آن را غیرفعال کنم."
            : "I agree to receive a verification code and, after verification, SMS reminders. I can turn them off at any time."}
        </label>
      </> : <>
        <p role="status">{demo
          ? <>{fa ? "کد آزمایشی محلی" : "Local demo code"} <bdi dir="ltr">{demo}</bdi></>
          : (fa ? "کد پیامک‌شده را وارد کنید." : "Enter the code sent by text.")}</p>
        <label className="field">
          <span className="label">{fa ? "کد شش‌رقمی" : "Six-digit code"}</span>
          <input className="input" inputMode="numeric" dir="ltr" autoComplete="one-time-code" required maxLength={6}
            value={code} disabled={busy} onChange={e => { clear(); setCode(e.target.value); }} />
        </label>
      </>}
      {error && <p className="notice" role="alert">{explain(error, lang)}</p>}
      <button type="submit" disabled={!consent || busy} className="btn btn--primary">
        {sent ? (fa ? "تأیید و فعال‌سازی پیامک" : "Verify and enable SMS") : (fa ? "دریافت کد تأیید" : "Send verification code")}
      </button>
      {sent && <button className="btn btn--ghost" type="button" disabled={busy} onClick={() => {
        clear(); setSent(false); setConsent(false); setDemo(""); setCode("");
      }}>{fa ? "شروع دوباره" : "Start over"}</button>}
    </form>
  );
}
