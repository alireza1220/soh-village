"use client";
// Add or edit one word or sentence (members only; the caller makes sure of the login).
import { useId, useState, type FormEvent } from "react";
import "@/styles/forms.css";
import type { Locale } from "@/lib/i18n";
import { errorText } from "@/lib/api-errors";
import { DIALECT_KINDS, DIALECT_LIMITS, KIND_LABEL, parseDialectInput, type DialectEntry, type DialectKind } from "@/lib/dialect";
import { textLang } from "@/lib/forum";
import { dialectPost } from "@/lib/use-dialect";

const T = {
  kind: { fa: "چه چیزی می‌نویسید؟", en: "What are you adding?" },
  soh: { fa: "به گویش سُهی", en: "In Sohi" },
  sohHint: { fa: "همان‌طور که در سُه گفته می‌شود، ترجیحاً با خط فارسی.", en: "As it is said in Soh, preferably in Persian script." },
  meaningFa: { fa: "معنی به فارسی", en: "Meaning in Persian" },
  meaningEn: { fa: "معنی به انگلیسی", en: "Meaning in English" },
  one: { fa: "دست‌کم یکی از دو معنی (فارسی یا انگلیسی) لازم است.", en: "At least one of the two meanings (Persian or English) is needed." },
  note: { fa: "توضیح (اختیاری)", en: "Note (optional)" },
  noteHint: { fa: "مثال، تلفظ، یا این‌که کی گفته می‌شود.", en: "An example, how to say it, or when it is used." },
  toldBy: { fa: "چه کسی گفته (اختیاری)", en: "Told by (optional)" },
  toldHint: { fa: "نام کسی را فقط با اجازه‌ی خودش بنویسید. این نام را همه می‌بینند.", en: "Name someone only with their permission. Everyone can see this name." },
  add: { fa: "افزودن", en: "Add it" },
  save: { fa: "ذخیره‌ی تغییرات", en: "Save changes" },
  sending: { fa: "در حال فرستادن...", en: "Sending..." },
  close: { fa: "بستن", en: "Close" },
  cancel: { fa: "انصراف", en: "Cancel" },
  added: { fa: "اضافه شد. تا وقتی مدیر تأییدش نکند «تأییدنشده» نشان داده می‌شود. می‌توانید بعدی را بنویسید.", en: "Added. It shows “not confirmed” until an admin confirms it. You can add the next one." },
  editNote: { fa: "بعد از ویرایش، دوباره «تأییدنشده» می‌شود تا مدیر تأییدش کند.", en: "After an edit it shows “not confirmed” again until an admin confirms it." },
};

/** The shared messages, except "not found", whose shared wording is about ads. */
export const dialectErrorText = (code: string, lang: Locale) =>
  code === "not_found" ? { fa: "این مورد پیدا نشد؛ شاید برداشته شده است.", en: "This entry was not found; it may have been removed." }[lang] : errorText(code, lang);

export function DialectForm({ lang, entry, onSaved, onCancel }: { lang: Locale; entry?: DialectEntry; onSaved: (id?: string) => void; onCancel: () => void }) {
  const uid = useId();
  const [kind, setKind] = useState<DialectKind>(entry?.kind ?? "word");
  const [soh, setSoh] = useState(entry?.soh ?? "");
  const [meaningFa, setMeaningFa] = useState(entry?.meaningFa ?? "");
  const [meaningEn, setMeaningEn] = useState(entry?.meaningEn ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [toldBy, setToldBy] = useState(entry?.toldBy ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(""); // an error code, or ""
  const [done, setDone] = useState(false);
  const focus = (name: string) => document.getElementById(`${uid}-${name}`)?.focus();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setDone(false);
    const fields = { kind, soh, meaningFa, meaningEn, note, toldBy };
    const parsed = parseDialectInput(fields);
    if (!parsed.ok) {
      setErr(parsed.error);
      if (parsed.error === "dialect_soh_required") focus("soh");
      if (parsed.error === "dialect_meaning_required") focus("fa");
      return;
    }
    setErr(""); setBusy(true);
    const r = await dialectPost(entry ? { action: "update", id: entry.id, ...fields } : { action: "create", ...fields });
    setBusy(false);
    if (!r.ok) { setErr(r.error); return; }
    if (!entry) {
      setSoh(""); setMeaningFa(""); setMeaningEn(""); setNote(""); setDone(true); // "told by" stays: often one person tells many
      focus("soh");
    }
    onSaved(entry ? entry.id : typeof r.data.id === "string" ? r.data.id : undefined);
  };

  const bad = (code: string) => (err === code ? true : undefined);
  const sohProps = {
    id: `${uid}-soh`, dir: "auto" as const, lang: soh ? textLang(soh) : undefined, value: soh, maxLength: DIALECT_LIMITS.soh, readOnly: busy, required: true,
    "aria-invalid": bad("dialect_soh_required"), "aria-describedby": `${uid}-soh-h`,
  };
  return (
    <form className="dl-form" onSubmit={submit} noValidate>
      <fieldset className="dl-kinds">
        <legend className="label">{T.kind[lang]}</legend>
        {DIALECT_KINDS.map((k) => (
          <label key={k} className="dl-kind">
            <input type="radio" name={`${uid}-kind`} value={k} checked={kind === k} onChange={() => setKind(k)} disabled={busy} />
            <span>{KIND_LABEL[k][lang]}</span>
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label className="label" htmlFor={`${uid}-soh`}>{T.soh[lang]}</label>
        {kind === "word"
          ? <input {...sohProps} className="input" type="text" autoComplete="off" onChange={(e) => setSoh(e.target.value)} />
          : <textarea {...sohProps} className="textarea dl-short" rows={2} onChange={(e) => setSoh(e.target.value)} />}
        <span id={`${uid}-soh-h`} className="field-hint">{T.sohHint[lang]}</span>
      </div>
      <div className="dl-pair">
        <div className="field">
          <label className="label" htmlFor={`${uid}-fa`}>{T.meaningFa[lang]}</label>
          <textarea id={`${uid}-fa`} className="textarea dl-short" rows={2} dir="auto" lang="fa" maxLength={DIALECT_LIMITS.meaning} value={meaningFa} onChange={(e) => setMeaningFa(e.target.value)} readOnly={busy} aria-invalid={bad("dialect_meaning_required")} aria-describedby={`${uid}-one`} />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${uid}-en`}>{T.meaningEn[lang]}</label>
          <textarea id={`${uid}-en`} className="textarea dl-short" rows={2} dir="auto" lang="en" maxLength={DIALECT_LIMITS.meaning} value={meaningEn} onChange={(e) => setMeaningEn(e.target.value)} readOnly={busy} aria-invalid={bad("dialect_meaning_required")} aria-describedby={`${uid}-one`} />
        </div>
      </div>
      <p id={`${uid}-one`} className="field-hint dl-one">{T.one[lang]}</p>
      <div className="field">
        <label className="label" htmlFor={`${uid}-note`}>{T.note[lang]}</label>
        <textarea id={`${uid}-note`} className="textarea dl-short" rows={3} lang={note ? textLang(note) : undefined} dir="auto" maxLength={DIALECT_LIMITS.note} value={note} onChange={(e) => setNote(e.target.value)} readOnly={busy} aria-describedby={`${uid}-note-h`} />
        <span id={`${uid}-note-h`} className="field-hint">{T.noteHint[lang]}</span>
      </div>
      <div className="field">
        <label className="label" htmlFor={`${uid}-who`}>{T.toldBy[lang]}</label>
        <input id={`${uid}-who`} className="input" type="text" lang={toldBy ? textLang(toldBy) : undefined} dir="auto" maxLength={DIALECT_LIMITS.toldBy} value={toldBy} onChange={(e) => setToldBy(e.target.value)} readOnly={busy} aria-describedby={`${uid}-who-h`} />
        <span id={`${uid}-who-h`} className="field-hint">{T.toldHint[lang]}</span>
      </div>
      {entry && <p className="field-hint dl-one">{T.editNote[lang]}</p>}
      {err && <p className="adm-msg adm-msg--bad" role="alert">{dialectErrorText(err, lang)}</p>}
      <p className="dl-done" role="status">{done ? T.added[lang] : ""}</p>
      <div className="dl-row">
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? T.sending[lang] : entry ? T.save[lang] : T.add[lang]}</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>{entry ? T.cancel[lang] : T.close[lang]}</button>
      </div>
    </form>
  );
}
