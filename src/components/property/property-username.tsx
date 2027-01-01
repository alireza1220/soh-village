"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { Locale } from "@/lib/i18n";
import { normalizeUsername, propertyError } from "@/lib/my-property";
import { propertyCall } from "./property-api";
import "@/styles/my-property.css";

type Props = { lang: Locale; userId: string };
type ClaimProps = Props & { onClaim: (name: string) => void };

// Single-line inputs can silently join pasted lines into a different, valid username.
export function usernameInput(lang: Locale) {
  function check(event: React.ClipboardEvent<HTMLInputElement> | React.DragEvent<HTMLInputElement>) {
    const transfer = "clipboardData" in event ? event.clipboardData : event.dataTransfer;
    if (!/[\r\n]/.test(transfer.getData("text/plain").trim())) return;
    event.preventDefault();
    event.currentTarget.setCustomValidity(lang === "fa" ? "فقط یک نام کاربری وارد کنید." : "Enter one username.");
    event.currentTarget.reportValidity();
  }
  return {
    required: true, dir: "ltr", autoCorrect: "off", autoCapitalize: "none", spellCheck: false,
    onPaste: check, onDrop: check,
    onInput(event: React.FormEvent<HTMLInputElement>) { event.currentTarget.setCustomValidity(""); },
  };
}

export function ChooseUsername({ lang, userId, onClaim }: ClaimProps) {
  const fa = lang === "fa";
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function claim(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const username = normalizeUsername(new FormData(e.currentTarget).get("username"));
    if (!username) return setError("bad_username");
    setBusy(true);
    setError("");
    const result = await propertyCall(userId, { action: "claim", username });
    setBusy(false);
    if (result.ok) onClaim(String(result.data.username));
    else setError(String(result.data.error));
  }
  return (
    <form className="field" onSubmit={claim} autoComplete="off">
      <label className="label" htmlFor={id}>{fa ? "نام کاربری خود را انتخاب کنید" : "Choose your username"}</label>
      <p id={id + "-hint"} className="field-hint">
        {fa ? "۳ تا ۲۴ حرف انگلیسی، عدد یا زیرخط. با حرف شروع کنید. نام کاربری ثابت می‌ماند." : "3–24 letters, numbers or underscores. Start with a letter. You can’t change it later."}
      </p>
      <div className="mp-inline">
        <input className="input" id={id} name="username" {...usernameInput(lang)} readOnly={busy} aria-describedby={id + "-hint"} />
        <button className="btn btn--primary" type="submit" disabled={busy}>{fa ? "ثبت نام کاربری" : "Save username"}</button>
      </div>
      {error && <p className="mk-msg mk-msg--warn" role="alert">{propertyError(error, lang)}</p>}
    </form>
  );
}

export function Username({ username, ...props }: ClaimProps & { username: string | null }) {
  const fa = props.lang === "fa";
  if (username) return (
    <div className="mk-row">
      <span className="label">{fa ? "نام کاربری من" : "My username"}</span>
      <bdi className="mp-name" dir="ltr">@{username}</bdi>
    </div>
  );
  return (
    <details className="mp-choose">
      <summary className="link">{fa ? "برای دیدن ملک‌های اشتراکی، نام کاربری انتخاب کنید" : "Choose a username to receive shared properties"}</summary>
      <ChooseUsername {...props} />
    </details>
  );
}

// The ad profile and username can be completed independently.
export function ProfileUsername({ lang, userId }: Props) {
  const [name, setName] = useState<string | null>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void propertyCall(userId, { action: "username" }).then((result) => {
      if (!active) return;
      setError(result.ok ? "" : String(result.data.error));
      setName(result.ok ? result.data.username as string | null : undefined);
    });
    return () => { active = false; };
  }, [userId, attempt]);
  return (
    <section className="mp-profile">
      <Link className="btn btn--ghost" href={`/${lang}/my-property`}>{lang === "fa" ? "ملک من" : "My property"}</Link>
      {name !== undefined && <Username lang={lang} userId={userId} username={name} onClaim={setName} />}
      {error && <div className="mk-row">
        <p role="status" className="field-hint">{propertyError(error, lang)}</p>
        {error !== "not_configured" && <button type="button" className="mp-link" onClick={() => { setError(""); setAttempt(attempt + 1); }}>
          {lang === "fa" ? "تلاش دوباره" : "Try again"}
        </button>}
      </div>}
    </section>
  );
}
