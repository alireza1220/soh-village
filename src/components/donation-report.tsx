"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { errorText, postJson } from "@/components/listing-api";
import { useSession } from "@/components/use-session";
import { authToken, getSession } from "@/lib/auth";
import { CAUSE_LABEL, formatToman, PURPOSE_LABEL, type Cause, type ReportEntry } from "@/lib/donations";
import type { Locale } from "@/lib/i18n";
import { loginHref, rememberNext } from "@/lib/return-to";

function Login({ lang }: { lang: Locale }) {
  const next = `/${lang}/donate/report`;
  return (
    <div className="notice stack">
      <p>{lang === "fa" ? "برای دیدن گزارش مالی وارد حساب کاربری خود شوید." : "Sign in to see how donations are used."}</p>
      <Link className="btn btn--primary" href={loginHref(lang, next)} onClick={() => rememberNext(next)}>
        {lang === "fa" ? "ورود" : "Log in"}
      </Link>
    </div>
  );
}

export function DonationReport({ lang }: { lang: Locale }) {
  const { ready, session } = useSession();
  if (!ready) return <p role="status">{lang === "fa" ? "در حال بررسی حساب…" : "Checking account…"}</p>;
  if (!session) return <Login lang={lang} />;
  return <MemberReport key={session.user.id} userId={session.user.id} lang={lang} />;
}

function MemberReport({ userId, lang }: { userId: string; lang: Locale }) {
  const fa = lang === "fa";
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<ReportEntry[] | string | null>(null);
  useEffect(() => {
    let active = true;
    async function read() {
      const token = await authToken();
      if (!token || getSession()?.user.id !== userId) {
        if (active) setResult("unauthorized");
        return;
      }
      const r = await postJson("/api/donations/report", {}, token);
      if (!active || getSession()?.user.id !== userId) return;
      setResult(r.ok && Array.isArray(r.data.entries) ? r.data.entries : String(r.data.error || "store_failed"));
    }
    void read();
    return () => { active = false; };
  }, [version, userId]);
  if (result === "unauthorized") return <Login lang={lang} />;
  return (
    <div className="give-report stack">
      <div className="give-row">
        <h2>{fa ? "گردش کمک‌ها از آغاز" : "All-time balances"}</h2>
        <button type="button" className="btn btn--ghost" disabled={result === null}
          onClick={() => { setResult(null); setVersion(v => v + 1); }}>{fa ? "تازه‌سازی" : "Refresh"}</button>
      </div>
      {result === null && <p role="status">{fa ? "در حال دریافت گزارش…" : "Loading report…"}</p>}
      {typeof result === "string" && <p role="alert">{errorText(result, lang)}</p>}
      {Array.isArray(result) && <>
        <p className="reading">{fa ? "معتمد روستا دریافت و هزینه‌کرد را ثبت می‌کند. مانده نزد اوست. مبالغی که هنوز تحویل نشده‌اند در حساب نمی‌آیند."
          : "The village coordinator records each receipt and distribution and holds the remaining funds. Pending pledges are excluded."}</p>
        <div className="give-ledgers">
          {(["families", "village"] as const).map(cause => (
            <Ledger key={cause} entries={result.filter(e => e.cause === cause)} lang={lang} cause={cause} />
          ))}
        </div>
        <p className="give-hint">{fa ? "ماه‌ها میلادی و بر پایهٔ زمان ثبت در تهران هستند. این گزارش از ثبت‌های معتمد تهیه می‌شود و بانک آن را تأیید نکرده است. نام و اطلاعات تماس افراد در گزارش نمی‌آید."
          : "Months follow the Gregorian calendar in Tehran time. These are the coordinator’s records, without independent bank verification. Names and contact details stay private."}</p>
      </>}
    </div>
  );
}

function Ledger({ entries, lang, cause }: { entries: ReportEntry[]; lang: Locale; cause: Cause }) {
  const fa = lang === "fa";
  const received = fa ? "دریافتی" : "Received";
  const spent = fa ? "توزیع و هزینه" : "Distributed";
  const income = entries.filter(e => e.purpose === "received").reduce((n, e) => n + e.amountToman, 0);
  const out = entries.filter(e => e.purpose !== "received").reduce((n, e) => n + e.amountToman, 0);
  const monthFormat = new Intl.DateTimeFormat(fa ? "fa-IR-u-ca-gregory" : "en", { month: "long", year: "numeric", timeZone: "Asia/Tehran" });
  const months = [...new Set(entries.map(e => e.month))].sort().reverse();
  return (
    <section className="give-ledger">
      <header className="on-dark">
        <h3>{CAUSE_LABEL[cause][lang]}</h3>
        <dl>
          <div><dt>{received}</dt><dd>{formatToman(income, lang)}</dd></div>
          <div><dt>{spent}</dt><dd>{formatToman(out, lang)}</dd></div>
          <div><dt>{fa ? "مانده نزد معتمد" : "Remaining"}</dt><dd>{formatToman(income - out, lang)}</dd></div>
        </dl>
      </header>
      {months.length === 0 && <p className="muted">{fa ? "هنوز دریافتی ثبت نشده است." : "No receipts recorded yet."}</p>}
      {months.map(m => (
        <section key={m}>
          <h4><time dateTime={m}>{monthFormat.format(new Date(m + "-01T12:00:00Z"))}</time></h4>
          <dl>
            {entries.filter(e => e.month === m).sort((a,b) => Number(b.purpose === "received") - Number(a.purpose === "received")).map(e => (
              <div key={e.purpose}>
                <dt>{e.purpose === "received" ? received : PURPOSE_LABEL[e.purpose][lang]}</dt>
                <dd><bdi dir="ltr">{e.purpose === "received" ? "+" : "−"}</bdi> {formatToman(e.amountToman, lang)}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </section>
  );
}
