"use client";
// The "start a conversation" form (members only; the caller wraps it in AuthGate).
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import "@/styles/forms.css";
import type { Locale } from "@/lib/i18n";
import { errorText } from "@/lib/api-errors";
import { CATEGORY_LABEL, FORUM_CATEGORIES, FORUM_LIMITS, type ForumCategory } from "@/lib/forum";
import { forumPost } from "@/lib/use-forum";

const T = {
  title: { fa: "شروع یک گفت‌وگو", en: "Start a conversation" },
  category: { fa: "موضوع", en: "Topic" },
  ttl: { fa: "عنوان", en: "Title" },
  body: { fa: "متن", en: "Your text" },
  md: { fa: "می‌توانید چند خط بنویسید و از مارک‌داون استفاده کنید: **پررنگ**، «- فهرست»، [پیوند](https://...). عکس و کد HTML پذیرفته نمی‌شود.", en: "You can write several lines and use Markdown: **bold**, “- list”, [link](https://...). Pictures and HTML are not allowed." },
  rules: { fa: "مؤدب باشید. شماره‌ی تلفن و نشانی خود یا دیگران را ننویسید. مدیران می‌توانند نوشته‌ها را بردارند.", en: "Be polite. Do not post your own or anyone's phone number or address. Admins can remove posts." },
  send: { fa: "گذاشتن گفت‌وگو", en: "Post it" },
  sending: { fa: "در حال فرستادن...", en: "Posting..." },
  cancel: { fa: "بازگشت", en: "Back" },
};

export function ForumNew({ lang, onCreated, onCancel }: { lang: Locale; onCreated: (id: string) => void; onCancel: () => void }) {
  const uid = useId();
  const [category, setCategory] = useState<ForumCategory>("question");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus(); }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    const r = await forumPost({ action: "thread_create", category, title, body });
    setBusy(false);
    if (r.ok && typeof r.data.id === "string") { onCreated(r.data.id); return; }
    setErr(errorText(r.ok ? "store_failed" : r.error, lang));
  };

  return (
    <form className="fo-form" onSubmit={submit} noValidate>
      <h2 className="fo-h" ref={head} tabIndex={-1}>{T.title[lang]}</h2>
      <div className="field">
        <label className="label" htmlFor={`${uid}-c`}>{T.category[lang]}</label>
        <select id={`${uid}-c`} className="select" value={category} onChange={(e) => setCategory(e.target.value as ForumCategory)} disabled={busy}>
          {FORUM_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c][lang]}</option>)}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-t`}>{T.ttl[lang]}</label>
        <input id={`${uid}-t`} className="input" type="text" dir="auto" maxLength={FORUM_LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-b`}>{T.body[lang]}</label>
        <textarea id={`${uid}-b`} className="textarea" rows={9} dir="auto" maxLength={FORUM_LIMITS.body} value={body} onChange={(e) => setBody(e.target.value)} disabled={busy} aria-describedby={`${uid}-h`} />
        <span id={`${uid}-h`} className="field-hint">{T.md[lang]} {body.length} / {FORUM_LIMITS.body}</span>
      </div>
      <p className="field-hint">{T.rules[lang]}</p>
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      <div className="fo-row">
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? T.sending[lang] : T.send[lang]}</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>{T.cancel[lang]}</button>
      </div>
    </form>
  );
}
