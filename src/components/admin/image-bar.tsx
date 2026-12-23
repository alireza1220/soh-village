"use client";
// The picture tools under a Markdown box: add a picture, pick one, write its caption, insert it into the text.
import { useId, useState } from "react";
import type { Locale } from "@/lib/i18n";
import { errorText } from "@/lib/api-errors";
import { CAPTION_MAX } from "@/lib/md-images";
import type { ImageKit } from "@/lib/image-kit";

const T = {
  add: { fa: "افزودن عکس", en: "Add image" },
  adding: { fa: "در حال فرستادن عکس…", en: "Uploading the image…" },
  added: { fa: "عکس فرستاده شد. زیرنویس را بنویسید و «گذاشتن در متن» را بزنید.", en: "Image uploaded. Write its caption, then press “Put in text”." },
  yours: { fa: "عکس‌های این مطلب", en: "Images of this page" },
  pick: { fa: "یک عکس را انتخاب کنید", en: "Pick an image" },
  caption: { fa: "زیرنویس عکس", en: "Image caption" },
  captionHint: { fa: "این جمله زیر عکس دیده می‌شود. به زبان همین متن بنویسید؛ خالی هم می‌شود.", en: "Shown under the picture. Write it in this text's language; it can stay empty." },
  put: { fa: "گذاشتن در متن", en: "Put in text" },
  hint: { fa: "عکس در مرورگر کوچک می‌شود و مکان و مشخصات دوربین از آن پاک می‌شود.", en: "The image is shrunk in the browser, and location and camera details are removed." },
  inserted: { fa: "عکس در متن گذاشته شد.", en: "Image put in the text." },
  take: { fa: "برداشتن فقط این عکس از متن", en: "Remove only this image from the text" },
  removed: { fa: "فقط همین عکس از متن برداشته شد.", en: "Only that image was removed from the text." },
  both: { fa: "در متن زبان دیگر هم همین کار انجام شود", en: "Do the same in the other language's text" },
  tooLong: { fa: "با این عکس متن از حد مجاز بلندتر می‌شود.", en: "With this image the text would be longer than allowed." },
};

export function ImageBar({ lang, code, kit, onInsert, onRemove, inText }: {
  lang: Locale; code: "fa" | "en"; kit: ImageKit;
  /** puts the Markdown line into the text; returns false when it did not fit */
  onInsert: (caption: string, name: string) => boolean;
  /** takes one picture out of the text */
  onRemove: (name: string) => void;
  /** names the text refers to now */
  inText: string[];
}) {
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [say, setSay] = useState("");
  const [err, setErr] = useState("");
  const [both, setBoth] = useState(true);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setErr(""); setSay(T.adding[lang]); setBusy(true);
    const r = await kit.upload(file);
    setBusy(false);
    if (!r.ok) { setSay(""); setErr(errorText(r.error, lang)); return; }
    setSel(r.item.name); setCaption(""); setSay(T.added[lang]);
  };
  const put = () => {
    if (!sel) return;
    setErr("");
    if (onInsert(caption, sel)) { if (both) kit.mirror?.(code, "put", sel, caption); setSay(T.inserted[lang]); setCaption(""); }
    else { setSay(""); setErr(T.tooLong[lang]); }
  };
  const take = () => {
    if (!sel) return;
    setErr("");
    onRemove(sel);
    if (both) kit.mirror?.(code, "remove", sel, "");
    setSay(T.removed[lang]);
  };
  const off = !!kit.blocked || busy;

  return (
    <div className="adm-imgs">
      <div className="adm-row">
        <label className={`btn btn--ghost adm-cover__pick${off ? " is-off" : ""}`}>
          <input className="adm-cover__input" type="file" accept="image/*" aria-describedby={`${uid}-h`} disabled={off} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
          <span>{T.add[lang]}</span>
        </label>
        <span id={`${uid}-h`} className="field-hint">{kit.blocked ?? T.hint[lang]}</span>
      </div>
      {kit.items.length > 0 && (
        <div className="adm-imgs__set" role="group" aria-label={T.yours[lang]}>
          <span className="adm-quiet">{sel ? T.yours[lang] : T.pick[lang]}</span>
          <ul className="adm-imgs__list">
            {kit.items.map((it) => (
              <li key={it.name}>
                <button type="button" className="adm-imgs__thumb" aria-pressed={sel === it.name} aria-label={`${T.pick[lang]}: ${it.name}`} onClick={() => { setSel(it.name); setSay(""); }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- local blob or a public / signed storage image */}
                  <img src={it.url} alt="" loading="lazy" decoding="async" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {sel && (
        <div className="adm-imgs__cap">
          <div className="field">
            <label className="label" htmlFor={`${uid}-c`}>{T.caption[lang]}</label>
            <input id={`${uid}-c`} className="input" type="text" lang={code} dir={code === "fa" ? "rtl" : "ltr"} maxLength={CAPTION_MAX} value={caption} onChange={(e) => setCaption(e.target.value)} aria-describedby={`${uid}-ch`} />
            <span id={`${uid}-ch`} className="field-hint">{T.captionHint[lang]}</span>
          </div>
          <button type="button" className="btn btn--primary" onClick={put}>{T.put[lang]}</button>
          {inText.includes(sel) && <button type="button" className="btn btn--quiet-danger" onClick={take}>{T.take[lang]}</button>}
          {kit.mirror && <label className="adm-pg-check"><input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} /> <span>{T.both[lang]}</span></label>}
        </div>
      )}
      {err && <span className="adm-msg adm-msg--bad" role="alert">{err}</span>}
      <span className="sr-only" role="status" aria-live="polite">{say}</span>
      {say && <span className="adm-quiet" aria-hidden="true">{say}</span>}
    </div>
  );
}
