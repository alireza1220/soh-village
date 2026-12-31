"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Chevron } from "@/components/icons";
import { errorText } from "@/lib/api-errors";
import { DIALECT_KINDS, DIALECT_LIMITS, KIND_LABEL, parseDialectInput, type DialectEntry, type DialectKind } from "@/lib/dialect";
import { dirOf, type Locale } from "@/lib/i18n";
import { loginHref, rememberNext } from "@/lib/return-to";
import { dialectPost, foldText } from "@/lib/use-dialect";
import "@/styles/dialect-marks.css";
import { addHash, KindIcon } from "./dialect-actions";
import { EntryCard, type EntryText } from "./dialect-entry";

export const dialectErrorText = (code: string, lang: Locale) =>
  code === "not_found" ? { fa: "این مورد پیدا نشد. شاید برداشته شده است.", en: "This entry may have been removed." }[lang] : errorText(code, lang);

// Only store a guest's draft when they choose to leave for login. Never publish on return.
const draftKey = (kind: DialectKind) => "soh.dialect.sign-in." + kind;
function writeDraft(fields: EntryText) {
  sessionStorage.setItem(draftKey(fields.kind), JSON.stringify({ ...fields, expires: Date.now() + 3600000 }));
}

function readDraft(kind: DialectKind): EntryText | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey(kind)) ?? "null");
    if (draft?.kind !== kind || !(draft.expires > Date.now())) return null;
    const parsed = parseDialectInput(draft);
    if (!parsed.ok) return null;
    const { soh, meaning_fa, meaning_en, note, told_by } = parsed.value;
    return { kind, soh, meaningFa: meaning_fa, meaningEn: meaning_en, note, toldBy: told_by };
  } catch { return null; }
}

const marks = [
  { value: "\u064e", fa: "زبر", en: "Zabar" },
  { value: "\u0650", fa: "زیر", en: "Zir" },
  { value: "\u064f", fa: "پیش", en: "Pish" },
  { value: "\u0652", fa: "سکون", en: "Sukun" },
  { value: "\u0651", fa: "تشدید", en: "Tashdid" },
];

// Only change the marks on the letter immediately before the caret. A vowel
// or sukun replaces the previous one, while tashdid can accompany it.
function markRange(value: string, caret: number, mark: string) {
  let start = caret, end = caret;
  while (start > 0 && /\p{M}/u.test(value[start - 1])) start--;
  if (!start || !/[\u0621-\u063a\u0641-\u064aپچژکگیۀ]/u.test(value[start - 1])) return null;
  while (end < value.length && /\p{M}/u.test(value[end])) end++;
  const previous = value.slice(start, end);
  const keep = mark === "\u0651" ? previous.replace(/\u0651/g, "") : previous.replace(/[\u064e-\u0650\u0652]/g, "");
  return { start, end, text: (keep + mark).normalize("NFD") };
}

const ideas = {
  word: [
    { fa: "در سُه به اولین برف زمستان چه می‌گویید؟", en: "What do you call the first snow of winter?" },
    { fa: "اسم یکی از ابزارهای باغبانی را به سُهی بنویسید.", en: "What do you call a tool you use in the orchard?" },
    { fa: "کدام واژه را فقط در آشپزخانهٔ خانه‌تان می‌شنیدید؟", en: "What word do you remember hearing in the kitchen?" },
  ],
  sentence: [
    { fa: "در سُه چطور به مهمان خوشامد می‌گویید؟", en: "How do you welcome a guest into your home?" },
    { fa: "وقتی چای آماده است، چطور بقیه را صدا می‌زنید؟", en: "How do you tell everyone the tea is ready?" },
    { fa: "وقتی کسی راهی سفر است، به او چه می‌گویید؟", en: "What do you say to someone leaving on a journey?" },
  ],
};

type Props = {
  lang: Locale;
  kind: DialectKind;
  user: string;
  offline: boolean;
  entry?: DialectEntry;
  items: DialectEntry[];
  onKind: (kind: DialectKind) => void;
  onSaved: (id: string, fields: EntryText) => void;
  onCancel: () => void;
};

export function DialectForm({ lang, kind, user, offline, entry, items, onKind, onSaved, onCancel }: Props) {
  const fa = lang === "fa";
  const member = !!user;
  const word = kind === "word";
  const router = useRouter();
  const uid = useId();
  const form = useRef<HTMLFormElement>(null);
  const [initialKind] = useState(kind);
  const [initial] = useState(() => entry ?? readDraft(initialKind));
  const [soh, setSoh] = useState(initial?.soh ?? "");
  const [showMarks, setShowMarks] = useState(false);
  const [markHint, setMarkHint] = useState("");
  const [meaningFa, setFa] = useState(initial?.meaningFa ?? "");
  const [meaningEn, setEn] = useState(initial?.meaningEn ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [toldBy, setToldBy] = useState(initial?.toldBy ?? "");
  const [idea, setIdea] = useState(0);
  const [peek, setPeek] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fields = { kind, soh, meaningFa, meaningEn, note, toldBy };
  const normalized = foldText(soh);
  const duplicate = normalized && items.find(e => e.id !== entry?.id && e.kind === kind && foldText(e.soh) === normalized);

  useEffect(() => {
    if (!entry) {
      try { sessionStorage.removeItem(draftKey(initialKind)); } catch { /* Storage is optional. */ }
    }
  }, [entry, initialKind]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || offline) return;
    const parsed = parseDialectInput(fields);
    if (!parsed.ok) {
      setErr(parsed.error);
      const name = parsed.error === "dialect_soh_required" ? "soh" : fa ? "fa" : "en";
      form.current?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();
      return;
    }
    if (!member) {
      try {
        writeDraft(fields);
      } catch {
        setErr("draft");
        return;
      }
      const next = `/${lang}/words${addHash(kind)}`;
      rememberNext(next);
      router.push(loginHref(lang, next));
      return;
    }
    setErr("");
    setBusy(true);
    const result = await dialectPost(entry ? { action: "update", id: entry.id, ...fields } : { action: "create", ...fields }, user);
    if (!form.current) return;
    setBusy(false);
    if (!result.ok) { setErr(result.error); return; }
    const { soh: original, meaning_fa, meaning_en, note: usage, told_by } = parsed.value;
    onSaved(entry?.id ?? String(result.data.id), { kind, soh: original, meaningFa: meaning_fa, meaningEn: meaning_en, note: usage, toldBy: told_by });
  };

  const sohError = err === "dialect_soh_required";
  const meaningError = err === "dialect_meaning_required";
  const marksTitle = fa ? "اعراب‌گذاری" : "Vowel marks";
  function applyMark(mark: string) {
    const input = form.current?.elements.namedItem("soh") as HTMLInputElement | HTMLTextAreaElement | null;
    if (!input || busy) return;
    const caret = input.selectionDirection === "backward" ? input.selectionStart : input.selectionEnd;
    const range = markRange(input.value, caret ?? 0, mark);
    input.focus();
    if (!range) return setMarkHint(fa ? "ابتدا نشانگر را درست بعد از یک حرف فارسی بگذارید." : "First place the cursor just after a Persian letter.");
    if (input.value.length - (range.end - range.start) + range.text.length > DIALECT_LIMITS.soh) {
      return setMarkHint(errorText("too_long", lang));
    }
    input.setRangeText(range.text, range.start, range.end, "end");
    setSoh(input.value);
    setMarkHint("");
  }
  const sohProps = {
    id: uid + "-soh", name: "soh", dir: soh ? "auto" : dirOf(lang), value: soh, maxLength: DIALECT_LIMITS.soh, required: true, readOnly: busy,
    onChange: (e: FormEvent<HTMLInputElement | HTMLTextAreaElement>) => { setSoh(e.currentTarget.value); setMarkHint(""); },
    "aria-invalid": sohError, "aria-describedby": sohError ? uid + "-soh-error" : undefined,
    placeholder: word ? (fa ? "واژه را همان‌طور که می‌شنوید بنویسید" : "Write it as it sounds in Soh")
      : (fa ? "جمله را همان‌طور که در سُه می‌گویید بنویسید" : "Write the full sentence as you say it in Soh"),
  };
  const prompt = ideas[kind];
  return (
    <form className="dl-editor" ref={form} onSubmit={submit} noValidate onChange={() => setErr("")}>
      <div className="dl-fields">
        <fieldset className="dl-kinds" disabled={busy}>
          <legend className="sr-only">{fa ? "نوع نوشته" : "Entry type"}</legend>
          {DIALECT_KINDS.map(k => (
            <label key={k} className="dl-kind">
              <input type="radio" className="sr-only" name="kind" value={k} checked={kind === k} onChange={() => onKind(k)} />
              <span><KindIcon kind={k} size={18}/>{KIND_LABEL[k][lang]}</span>
            </label>
          ))}
        </fieldset>
        <div className="field">
          <div className="dl-mark-label">
            <label className="label" htmlFor={sohProps.id}>
              {word ? (fa ? "واژه به سُهی" : "Word in Sohi") : (fa ? "جمله به سُهی" : "Sentence in Sohi")}
            </label>
            <button className="dl-link" type="button" aria-expanded={showMarks} aria-controls={uid + "-marks"}
              disabled={busy} onClick={() => { setShowMarks(!showMarks); setMarkHint(""); }}>
              {marksTitle} <Chevron />
            </button>
          </div>
          {word ? <input {...sohProps} className="input" autoComplete="off" />
            : <textarea {...sohProps} className="textarea" rows={2} />}
          <div id={uid + "-marks"} hidden={!showMarks} role="group" aria-label={marksTitle} aria-describedby={uid + "-mark-hint"}>
            <div className="dl-mark-buttons">
              {marks.map(mark => (
                <button key={mark.value} type="button" disabled={busy} aria-label={mark[lang]} title={mark[lang]}
                  onMouseDown={e => e.preventDefault()} onClick={() => applyMark(mark.value)}>
                  <span aria-hidden="true" lang="fa">ب{mark.value}</span>
                </button>
              ))}
            </div>
            <p id={uid + "-mark-hint"} className="field-hint" role="status">{markHint ||
              (fa ? "نشانگر را بعد از حرف بگذارید و علامت را انتخاب کنید." : "Place the cursor after a Persian letter and choose a mark.")}</p>
          </div>
          {sohError && <p className="dl-error" id={uid + "-soh-error"} role="alert">{dialectErrorText(err, lang)}</p>}
          {duplicate && <p className="dl-match" role="status">
            {fa ? "مدخل مشابه" : "Similar entry"} — <bdi>{(fa ? duplicate.meaningFa : duplicate.meaningEn) || duplicate.meaningFa || duplicate.meaningEn}</bdi>.
            {" "}{fa ? "اگر معنی دیگری دارد، آن را اضافه کنید." : "You can still add another meaning."}
          </p>}
        </div>
        <fieldset className="dl-translations">
          <legend className="label">{fa ? "معنی" : "Meaning"}</legend>
          <p className="field-hint" id={uid + "-hint"}>{fa ? "فارسی، انگلیسی یا هر دو را بنویسید." : "Use Persian, English or both."}</p>
          <div className="dl-pair">
            {(["fa", "en"] as const).map(key => (
              <div className="field" key={key}>
                <label className="label" htmlFor={uid + key}>{key === "fa" ? (fa ? "فارسی" : "Persian") : (fa ? "انگلیسی" : "English")}</label>
                <textarea id={uid + key} className="textarea" name={key} rows={2} lang={key} dir={key === "fa" ? "rtl" : "ltr"}
                  value={key === "fa" ? meaningFa : meaningEn} onChange={e => (key === "fa" ? setFa : setEn)(e.target.value)}
                  readOnly={busy} maxLength={DIALECT_LIMITS.meaning} aria-invalid={meaningError}
                  aria-describedby={uid + (meaningError ? "-meaning-error" : "-hint")} />
              </div>
            ))}
          </div>
          {meaningError && <p className="dl-error" role="alert" id={uid + "-meaning-error"}>{fa ? "دست‌کم یک معنی بنویسید." : "Add a meaning in at least one language."}</p>}
        </fieldset>
        <details className="dl-extra" open={!!(initial?.note || initial?.toldBy)}>
          <summary>{fa ? "تلفظ، مثال و گوینده (اختیاری)" : "Pronunciation, example & speaker (optional)"}<Chevron /></summary>
          <div className="field">
            <label className="label" htmlFor={uid + "-note"}>{fa ? "تلفظ یا نمونهٔ کاربرد" : "Pronunciation or example"}</label>
            <textarea className="textarea" id={uid + "-note"} dir="auto" value={note} rows={3} maxLength={DIALECT_LIMITS.note} readOnly={busy}
              placeholder={fa ? "چطور تلفظ می‌شود؟ کِی به کار می‌رود؟" : "How do you pronounce it? When would you use it?"} onChange={e => setNote(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor={uid + "-speaker"}>{fa ? "از چه کسی شنیدید؟" : "Who did you hear it from?"}</label>
            <input className="input" id={uid + "-speaker"} dir="auto" autoComplete="off" value={toldBy} maxLength={DIALECT_LIMITS.toldBy} readOnly={busy}
              onChange={e => setToldBy(e.target.value)} aria-describedby={uid + "-permission"} />
            <p id={uid + "-permission"} className="field-hint">{fa ? "نام گوینده عمومی است. فقط با اجازه‌اش بنویسید." : "This name will be public. Ask the speaker’s permission first."}</p>
          </div>
        </details>
      </div>
      <aside className="dl-preview" data-open={peek}>
        <button type="button" className="dl-preview-toggle" aria-expanded={peek} onClick={() => setPeek(!peek)}>
          {entry ? (fa ? "پیش‌نمایش" : "Preview") : (fa ? "پیش‌نمایش و پیشنهاد نوشتن" : "Preview & writing prompt")} <Chevron />
        </button>
        <h3>{fa ? "پیش‌نمایش" : "Live preview"}</h3>
        <EntryCard lang={lang} entry={fields} preview />
        {!entry && <div className="dl-prompt">
          <p>{prompt[idea][lang]}</p>
          <button type="button" className="dl-link" onClick={() => setIdea(i => (i + 1) % prompt.length)}>{fa ? "پرسش بعدی" : "Another prompt"}</button>
        </div>}
      </aside>
      <div className="dl-submit">
        {err && !sohError && !meaningError && <p className="dl-error" role="alert">
          {err === "draft" ? (fa ? "مرورگر نمی‌تواند پیش‌نویس را نگه دارد. متن را کپی کنید و سپس وارد شوید." : "Your browser could not keep the draft. Copy your text before signing in.") : dialectErrorText(err, lang)}
        </p>}
        <p className="field-hint">{offline
          ? (fa ? "انتشار فعلاً در دسترس نیست. می‌توانید متن را بنویسید و پیش‌نمایش را ببینید." : "Publishing is unavailable. You can still write and preview an entry.")
          : member ? (fa ? "با انتشار، نوشتهٔ شما بلافاصله برای همه قابل دیدن است." : "Once published, your entry is public immediately.")
            : (fa ? "برای انتشار وارد شوید. نوشته‌تان تا بازگشت در همین برگه می‌ماند." : "Sign in to publish. This tab will keep your draft while you log in.")}</p>
        <div className="dl-row">
          <button type="submit" className="btn btn--primary" disabled={busy || offline}>
            {busy ? (fa ? "در حال ذخیره…" : "Saving…") : !member ? (fa ? "ورود برای انتشار" : "Log in to publish") :
              entry ? (fa ? "ذخیرهٔ تغییرات" : "Save changes") : word ? (fa ? "انتشار واژه" : "Publish word") : (fa ? "انتشار جمله" : "Publish sentence")}
          </button>
          <button type="button" className="dl-link" onClick={onCancel} disabled={busy}>{fa ? "انصراف" : "Cancel"}</button>
        </div>
      </div>
    </form>
  );
}
