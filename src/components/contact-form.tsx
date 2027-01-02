"use client";
// The Contact us form. Anyone can send; a logged-in visitor's name and email are filled in (they can change them).
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import "@/styles/forms.css";
import "@/styles/admin.css"; // .adm-msg (the error line)
import type { Locale } from "@/lib/i18n";
import { errorText } from "@/lib/api-errors";
import { authToken } from "@/lib/auth";
import { CONTACT_LIMITS, CONTACT_TOPICS, TOPIC_LABEL, type ContactTopic } from "@/lib/contact";
import { useProfile } from "@/lib/use-profile";
import { useSession } from "@/components/use-session";
import { postJson } from "@/components/listing-api";

const T = {
  topic: { fa: "موضوع", en: "Topic" },
  name: { fa: "نام", en: "Your name" },
  email: { fa: "ایمیل", en: "Email" },
  phone: { fa: "تلفن", en: "Phone" },
  way: { fa: "دست‌کم یکی از ایمیل یا تلفن را بنویسید تا بتوانیم پاسخ بدهیم.", en: "Give at least one of email or phone so we can reply." },
  message: { fa: "پیام شما", en: "Your message" },
  count: { fa: "حرف", en: "characters" },
  privacy: { fa: "اطلاعاتی که اینجا می‌نویسید فقط برای پاسخ دادن به شماست و جایی منتشر نمی‌شود.", en: "What you write here is only used to reply to you. It is never published." },
  send: { fa: "فرستادن", en: "Send" },
  sending: { fa: "در حال فرستادن...", en: "Sending..." },
  thanksTitle: { fa: "پیام شما فرستاده شد", en: "Your message was sent" },
  thanks: { fa: "ممنون. پیام شما به دست ما رسید و با ایمیل یا تلفنی که نوشتید پاسخ می‌دهیم.", en: "Thank you. We received your message and will reply by the email or phone you gave." },
  again: { fa: "فرستادن پیام دیگر", en: "Send another message" },
};

export function ContactForm({ lang }: { lang: Locale }) {
  const uid = useId();
  const { session } = useSession();
  const profile = useProfile().profile;
  const [topic, setTopic] = useState<ContactTopic>("question");
  const [name, setName] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const hp = useRef<HTMLInputElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);

  // A link may preselect the topic (?topic=share, used by the Contribute page).
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("topic");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
    if (t && (CONTACT_TOPICS as readonly string[]).includes(t)) setTopic(t as ContactTopic);
  }, []);

  // Defaults from the account (used until the person types something).
  const nameVal = name ?? (profile ? `${profile.firstName} ${profile.familyName}`.trim() : "");
  const emailVal = email ?? session?.user.email ?? "";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    const token = await authToken();
    const r = await postJson("/api/contact", { topic, name: nameVal, email: emailVal, phone, message, lang, homepage: hp.current?.value ?? "" }, token ?? undefined);
    setBusy(false);
    if (r.ok) { setDone(true); setMessage(""); setTimeout(() => headRef.current?.focus(), 0); return; }
    setErr(errorText(typeof r.data.error === "string" ? r.data.error : "store_failed", lang));
  };

  if (done) {
    return (
      <div className="notice cf-done" role="status">
        <h2 className="cf-done__h" ref={headRef} tabIndex={-1}>{T.thanksTitle[lang]}</h2>
        <p>{T.thanks[lang]}</p>
        <button type="button" className="btn btn--ghost" onClick={() => setDone(false)}>{T.again[lang]}</button>
      </div>
    );
  }
  return (
    <form className="cf" onSubmit={submit} noValidate>
      <div className="field">
        <label className="label" htmlFor={`${uid}-t`}>{T.topic[lang]}</label>
        <select id={`${uid}-t`} className="select" value={topic} onChange={(e) => setTopic(e.target.value as ContactTopic)} disabled={busy}>
          {CONTACT_TOPICS.map((t) => <option key={t} value={t}>{TOPIC_LABEL[t][lang]}</option>)}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-n`}>{T.name[lang]}</label>
        <input id={`${uid}-n`} className="input" type="text" autoComplete="name" maxLength={CONTACT_LIMITS.name} value={nameVal} onChange={(e) => setName(e.target.value)} disabled={busy} />
      </div>
      <p id={`${uid}-w`} className="field-hint">{T.way[lang]}</p>
      <div className="field">
        <label className="label" htmlFor={`${uid}-e`}>{T.email[lang]}</label>
        <input id={`${uid}-e`} className="input" type="email" dir="ltr" autoComplete="email" maxLength={CONTACT_LIMITS.email} value={emailVal} onChange={(e) => setEmail(e.target.value)} disabled={busy} aria-describedby={`${uid}-w`} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-p`}>{T.phone[lang]}</label>
        <input id={`${uid}-p`} className="input" type="tel" dir="ltr" autoComplete="tel" maxLength={CONTACT_LIMITS.phone} value={phone} onChange={(e) => setPhone(e.target.value)} disabled={busy} aria-describedby={`${uid}-w`} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-m`}>{T.message[lang]}</label>
        <textarea id={`${uid}-m`} className="textarea" rows={7} maxLength={CONTACT_LIMITS.message} value={message} onChange={(e) => setMessage(e.target.value)} disabled={busy} dir="auto" />
        <span className="field-hint">{message.length} / {CONTACT_LIMITS.message} {T.count[lang]}</span>
      </div>
      {/* Honeypot: people never see or fill this; bots do. */}
      <div className="cf-hp" aria-hidden="true"><label>Homepage<input ref={hp} type="text" name="homepage" tabIndex={-1} autoComplete="off" /></label></div>
      <p className="field-hint">{T.privacy[lang]}</p>
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? T.sending[lang] : T.send[lang]}</button>
    </form>
  );
}
