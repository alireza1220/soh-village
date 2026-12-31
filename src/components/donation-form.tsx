"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Arrow } from "@/components/icons";
import { errorText, postJson } from "@/components/listing-api";
import { useSession } from "@/components/use-session";
import { authToken, getSession } from "@/lib/auth";
import { CAUSE_LABEL, formatAmount, formatToman, parseToman, pledgeRef, type Cause } from "@/lib/donations";
import type { Locale } from "@/lib/i18n";
import { normalizePhone } from "@/lib/profile";
import { loginHref, rememberNext } from "@/lib/return-to";

const CAUSES = ["families", "village"] as const;
const options = [100000, 250000, 500000, 1000000];
const examples = {
  families: { fa: "خوراک، درمان و لوازم مدرسه", en: "Groceries, care and school supplies" },
  village: { fa: "آب‌رسانی، تعمیرات و فضاهای عمومی", en: "Water, repairs and shared spaces" },
};

function CauseIcon({ cause }: { cause: Cause }) {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      {cause === "families" ? <>
        <path d="m3 18 17-14 17 14M7 15v20h26V15"/>
        <path d="M20 29s-7-4.2-7-8.5a4 4 0 0 1 7-2.6 4 4 0 0 1 7 2.6c0 4.3-7 8.5-7 8.5Z"/>
      </> : <>
        <path d="M2 35h36M4 35V19h6v-6h14v6h5v16M10 19v16m14-16v16m-10 0v-9q0-3 3-5 3 2 3 5v9M33 35V20M33 4C28 13 27 24 33 24s5-11 0-20Z"/>
      </>}
    </svg>
  );
}

type Draft = { id: string; cause: Cause; amount: number; phone: string; account: string | null };
export function DonationForm({ lang }: { lang: Locale }) {
  const fa = lang === "fa";
  const { session, ready } = useSession();
  const [cause, setCause] = useState<Cause | null>(null);
  const [amount, setAmount] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const focus = () => requestAnimationFrame(() => top.current?.focus());
  const next = `/${lang}/donate`;
  const parsed = parseToman(amount);

  function review(e: FormEvent) {
    e.preventDefault();
    if (!cause) return setError(fa ? "هدف کمک را انتخاب کنید." : "Choose a cause.");
    if (!parsed) return setError(fa ? "مبلغی بین ۱ و ۹٬۹۹۹٬۹۹۹٬۹۹۹ تومان و بدون اعشار بنویسید." : "Enter a whole amount from 1 to 9,999,999,999 tomans.");
    const mobile = normalizePhone(phone);
    if (!mobile) return setError(fa ? "شماره موبایل ایران را درست وارد کنید." : "Enter a valid Iranian mobile number.");
    if (!consent) return setError(fa ? "برای ادامه، حضور در ایران و اجازهٔ تماس را تأیید کنید." : "Confirm you’re in Iran and agree to a call.");
    if (!globalThis.crypto?.randomUUID) return setError(fa ? "برای ثبت کمک از مرورگر به‌روز و اتصال امن استفاده کنید." : "Use a current browser and a secure connection to pledge.");
    setDraft({ id: crypto.randomUUID(), cause, amount: parsed, phone: mobile, account: session?.user.id ?? null });
    setError("");
    focus();
  }

  async function submit() {
    if (busy || !draft) return;
    setBusy(true);
    setError("");
    const token = draft.account ? await authToken() : undefined;
    if ((draft.account && !token) || (getSession()?.user.id ?? null) !== draft.account) {
      setBusy(false);
      setError(errorText("unauthorized", lang));
      return;
    }
    const { ok, data, status } = await postJson("/api/donations", {
      id: draft.id, cause: draft.cause, amountToman: String(draft.amount), phone: draft.phone, inIran: true,
    }, token ?? undefined);
    setBusy(false);
    if (ok && data.ok === true && data.id === draft.id) {
      setDone(true);
      setPhone("");
      setDraft({ ...draft, phone: "" });
      focus();
    } else if (status === 503 && data.error === "not_configured") {
      setError(errorText("not_configured", lang));
    } else if (!status || status >= 500 || ok) {
      setUncertain(true);
      setError(fa ? "نتیجه روشن نیست. برای پیگیری، همین درخواست را دوباره بفرستید." : "We couldn’t confirm the result. Retry this same pledge to check it.");
    } else if (status === 403) {
      setError(fa ? "ثبت کمک فقط از داخل ایران ممکن است." : "You can only pledge from within Iran.");
    } else if (status === 409) {
      setError(fa ? "این کد قبلاً ثبت شده است." : "That reference is already in use.");
    } else setError(errorText(String(data.error), lang));
  }

  return (
    <div className="give-main" tabIndex={-1} ref={top}>
      {!draft ? (
        <form onSubmit={review} method="post" className="give-form" noValidate onChange={() => setError("")}>
          <fieldset>
            <legend>{fa ? "برای چه هدفی کمک می‌کنید؟" : "Choose a cause"}</legend>
            <div className="give-options">
              {CAUSES.map(c => (
                <label key={c} className="give-cause">
                  <input type="radio" name="cause" value={c} checked={cause === c} onChange={() => setCause(c)} required />
                  <CauseIcon cause={c} />
                  <strong>{CAUSE_LABEL[c][lang]}</strong>
                  <span>{examples[c][lang]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label className="label" htmlFor="give-amount">{fa ? "مبلغ کمک (تومان)" : "Pledge amount (tomans)"}</label>
            <div className="give-presets">
              {options.map(n => <button key={n} type="button" aria-pressed={parsed === n}
                onClick={() => { setAmount(formatAmount(n, lang)); setError(""); }}><bdi>{formatAmount(n, lang)}</bdi></button>)}
            </div>
            <input id="give-amount" dir="ltr" inputMode="numeric" className="input" maxLength={24} required value={amount}
              placeholder={fa ? "یا مبلغ دلخواه را وارد کنید" : "Or enter your own amount"} onChange={e => setAmount(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor="give-phone">{fa ? "شماره موبایل ایران" : "Iranian mobile number"}</label>
            <input id="give-phone" className="input" type="tel" dir="ltr" autoComplete="tel" placeholder="09•• ••• ••••" required maxLength={24}
              value={phone} onChange={e => setPhone(e.target.value)} aria-describedby="give-private" />
            <p className="field-hint" id="give-private">{fa ? "فقط معتمد روستا برای هماهنگی کمک به شمارهٔ شما دسترسی دارد." : "Only the village coordinator can see this number to arrange your gift."}</p>
          </div>
          <label className="give-consent">
            <input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} />
            <span>{fa ? "در ایران هستم و با تماس معتمد روستا برای هماهنگی تحویل حضوری موافقم." : "I’m in Iran and agree to a call from the coordinator to arrange an in-person handoff."}</span>
          </label>
          {ready && (!session ?
            <p className="give-hint"><Link className="link" onClick={() => rememberNext(next)} href={loginHref(lang, next)}>{fa ? "وارد شوید" : "Sign in"}</Link>
              {fa ? " تا پس از دریافت کمک، رسید و گزارش مصرف را در حساب خود ببینید. ثبت بدون حساب هم ممکن است." : " before pledging for a receipt and updates in your account. You can also continue as a guest."}</p>
            : <p className="give-hint">{fa ? "رسید و گزارش هزینه‌ها را در اعلان‌های حساب خود می‌بینید." : "Your account will receive a confirmation and updates when funds are used."}</p>
          )}
          {error && <p role="alert" className="give-error">{error}</p>}
          <button type="submit" className="btn btn--primary" disabled={!ready}>{fa ? "بررسی اطلاعات" : "Review pledge"} <Arrow /></button>
        </form>
      ) : (
        <section className="give-check stack">
          <p className="eyebrow">{CAUSE_LABEL[draft.cause][lang]}</p>
          <h2>{done ? (fa ? "اعلام آمادگی شما ثبت شد" : "Pledge recorded") : (fa ? "بررسی اطلاعات" : "Review your pledge")}</h2>
          <strong>{formatToman(draft.amount, lang)}</strong>
          {done ? <>
            <p>{fa ? "کد پیگیری" : "Reference"} <bdi dir="ltr">{pledgeRef(draft.id)}</bdi></p>
            <p>{fa ? "سپاسگزاریم. پولی پرداخت نشده است. لطفاً کد را تا زمان تماس معتمد روستا نگه دارید." : "Thank you. No payment has been taken. Keep this reference for the coordinator’s call."}</p>
            {draft.account && <Link className="link-arrow" href={next + "/notifications"}>{fa ? "اعلان‌ها و تنظیم پیامک" : "Notifications and SMS settings"} <Arrow /></Link>}
          </> : <>
            <p>{fa ? "شماره تماس" : "Call me at"} <bdi dir="ltr">{draft.phone}</bdi></p>
            <p>{fa ? "فقط آمادگی شما برای کمک ثبت می‌شود. پرداخت در سایت انجام نمی‌شود." : "This saves your pledge. No payment is taken online."}</p>
            {error && <p role="alert" className="give-error">{error}</p>}
            <div className="give-row">
              <button type="button" className="btn btn--primary" disabled={busy} onClick={submit}>
                {busy ? (fa ? "در حال ثبت…" : "Saving…") : uncertain ? (fa ? "تلاش دوباره" : "Retry pledge") : (fa ? "ثبت اعلام آمادگی" : "Confirm pledge")}
              </button>
              {!uncertain && <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => { setDraft(null); setError(""); focus(); }}>
                {fa ? "ویرایش" : "Edit details"}</button>}
            </div>
          </>}
        </section>
      )}
    </div>
  );
}
