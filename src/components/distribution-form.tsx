"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { errorText } from "@/lib/api-errors";
import {
  CAUSE_LABEL, PURPOSE_LABEL, PURPOSES, formatToman, isPurpose, parseToman, type Cause, type Purpose,
} from "@/lib/donations";
import type { Locale } from "@/lib/i18n";

type Entry = { id: string; cause: Cause; purpose: Purpose; amountToman: string };
type Props = {
  lang: Locale;
  onBack: () => void;
  onSave: (entry: Entry) => Promise<string | undefined>;
};

function message(error: string, lang: Locale) {
  const fa = lang === "fa";
  switch (error) {
    case "bad_amount":
      return fa ? "مبلغ را از ۱ تا ۹٬۹۹۹٬۹۹۹٬۹۹۹ تومان و بدون اعشار وارد کنید." : "Enter 1 to 9,999,999,999 whole tomans.";
    case "insufficient_funds":
      return fa ? "موجودی این بخش کافی نیست. مانده را در گزارش بررسی کنید." : "This exceeds the available balance for this cause. Check the report.";
    case "conflict":
      return fa ? "این شناسه قبلاً برای هزینه‌ی دیگری ثبت شده است. ابتدا گزارش را بررسی کنید." : "This reference belongs to another distribution. Check the report first.";
    case "unsupported":
      return fa ? "برای ثبت هزینه از یک مرورگر به‌روز و اتصال امن استفاده کنید." : "Use a current browser and a secure connection to record this distribution.";
    case "uncertain":
      return fa ? "نتیجه مشخص نیست. برای جلوگیری از ثبت تکراری، همین مورد را با همان شناسه دوباره امتحان کنید." : "We couldn’t confirm the result. Retry this entry with the same reference to avoid a duplicate.";
    default:
      return errorText(error, lang);
  }
}

export function DistributionForm({ lang, onBack, onSave }: Props) {
  const fa = lang === "fa";
  const [cause, setCause] = useState<Cause | "">("");
  const [purpose, setPurpose] = useState<Purpose | "">("");
  const [amount, setAmount] = useState("");
  const [confirmation, setConfirmation] = useState<Entry | null>(null);
  const [retry, setRetry] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  const purposes: readonly Purpose[] = cause ? PURPOSES[cause] : [];

  useEffect(() => { title.current?.focus(); }, [saved]);

  function review(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || confirmation || saved) return;
    if (retry) return setConfirmation(retry);
    if (!cause || !isPurpose(cause, purpose)) return setError("bad_fields");
    const n = parseToman(amount);
    if (n === null) {
      setError("bad_amount");
      amountInput.current?.focus();
      return;
    }
    if (!globalThis.crypto?.randomUUID) return setError("unsupported");
    setError("");
    setConfirmation({ id: crypto.randomUUID(), cause, purpose, amountToman: String(n) });
  }

  async function confirm() {
    if (!confirmation || busy) return;
    setBusy(true);
    const code = await onSave(confirmation).catch(() => "network");
    setBusy(false);
    setConfirmation(null);
    if (code === undefined) {
      setSaved(true);
      return;
    }
    // A lost response may follow a committed write. Retry the exact same entry and ID.
    if (code === "network" || code === "unknown" || code === "store_failed") {
      setRetry(confirmation);
      setError("uncertain");
    } else {
      if (code === "insufficient_funds" || code === "bad_amount" || code === "conflict") setRetry(null);
      setError(code);
    }
  }

  const report = (
    <Link className="link-arrow" href={`/${lang}/donate/report`} prefetch={false}
      target={saved ? undefined : "_blank"} rel="noopener noreferrer">
      {fa ? "مشاهده‌ی گزارش کمک‌ها" : "View donation report"}
    </Link>
  );
  const back = (
    <button type="button" className="btn btn--ghost" disabled={busy} onClick={onBack}>
      {fa ? "بازگشت به فهرست کمک‌ها" : "Back to pledges"}
    </button>
  );

  if (saved) return (
    <section className="notice stack">
      <h2 ref={title} tabIndex={-1} className="adm-h">{fa ? "هزینه ثبت شد." : "Distribution recorded."}</h2>
      <div className="adm-row">{report}{back}</div>
    </section>
  );

  return (
    <form className="adm adm-card reading" onSubmit={review} autoComplete="off">
      <h2 ref={title} tabIndex={-1} className="adm-h">{fa ? "ثبت هزینه" : "Record a distribution"}</h2>
      <p className="adm-details">
        {fa
          ? "فقط کمک‌های «دریافت‌شده» به موجودی اضافه می‌شوند. هزینه نباید از مانده‌ی همان بخش بیشتر باشد. این فرم فقط هزینه‌های انجام‌شده را ثبت می‌کند و پولی جابه‌جا نمی‌کند."
          : "Only pledges marked “Received” add to the balance. Spending cannot exceed the balance for that cause. This form records a distribution you already made. It transfers no money."}
      </p>
      <fieldset className="adm-editor" disabled={busy || !!retry}>
        <div className="adm-editor__meta">
          <label className="field">
            <span className="label">{fa ? "بخش" : "Cause"}</span>
            <select className="select" required value={cause} onChange={e => {
              setCause(e.target.value as Cause | ""); setPurpose(""); setError("");
            }}>
              <option value="">{fa ? "بخش را انتخاب کنید" : "Choose a cause"}</option>
              {(["families", "village"] as const).map(c => <option key={c} value={c}>{CAUSE_LABEL[c][lang]}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="label">{fa ? "محل هزینه" : "Purpose"}</span>
            <select className="select" required value={purpose} disabled={!cause}
              onChange={e => { setPurpose(e.target.value as Purpose | ""); setError(""); }}>
              <option value="">{fa ? "محل هزینه را انتخاب کنید" : "Choose a purpose"}</option>
              {purposes.map(p => <option key={p} value={p}>{PURPOSE_LABEL[p][lang]}</option>)}
            </select>
          </label>
        </div>
        <label className="field">
          <span className="label">{fa ? "مبلغ هزینه (تومان)" : "Amount distributed (tomans)"}</span>
          <input ref={amountInput} className="input" inputMode="numeric" dir="ltr" required maxLength={24}
            value={amount} aria-invalid={error === "bad_amount" || error === "insufficient_funds"}
            onChange={e => { setAmount(e.target.value); setError(""); }} />
        </label>
      </fieldset>
      {error && <p className="notice" role="alert">{message(error, lang)}</p>}
      <div className="adm-row">
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {retry ? (fa ? "تلاش دوباره با همین شناسه" : "Retry this entry") : (fa ? "بررسی هزینه" : "Review distribution")}
        </button>
        {back}
        {report}
      </div>
      {confirmation && <ConfirmDialog
        lang={lang} open busy={busy}
        title={`${CAUSE_LABEL[confirmation.cause][lang]} · ${PURPOSE_LABEL[confirmation.purpose][lang]}`}
        text={fa
          ? `آیا مبلغ ${formatToman(Number(confirmation.amountToman), lang)} را قبلاً برای این مورد در ایران پرداخت کرده‌اید؟ پس از ثبت، امکان ویرایش یا حذف وجود ندارد.`
          : `Have you already distributed ${formatToman(Number(confirmation.amountToman), lang)} for this purpose in Iran? You cannot edit or undo this entry.`}
        confirmLabel={busy ? (fa ? "در حال ثبت…" : "Saving…") : (fa ? "تأیید می‌کنم که پرداخت شده" : "I confirm distribution")}
        onConfirm={confirm} onCancel={() => { if (!busy) setConfirmation(null); }}
      />}
    </form>
  );
}
