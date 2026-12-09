"use client";
// Admin-only form: upload one photo for a section (for a "photo needed" box, or as an extra photo). Shown only to admins.
import { useId, useRef, useState, type FormEvent } from "react";
import type { Locale } from "@/lib/i18n";
import { adminCall } from "@/components/admin/admin-api";
import { errorText } from "@/lib/api-errors";
import { PhotoError, processImage } from "@/lib/image-resize";
import { uploadBlob } from "@/lib/photo-upload";
import { DEFAULT_LICENSE, SITE_PHOTO_LIMITS, type SitePhoto } from "@/lib/site-photos";
import { reloadSitePhotos } from "@/lib/use-site-photos";
import "@/styles/admin.css";

const T = {
  open: { fa: "بارگذاری عکس (مدیر)", en: "Upload a photo (admin)" },
  file: { fa: "عکس", en: "Photo" },
  capFa: { fa: "زیرنویس (فارسی)", en: "Caption (Persian)" },
  capEn: { fa: "زیرنویس (انگلیسی)", en: "Caption (English)" },
  mdHint: { fa: "زیرنویس می‌تواند چند خط باشد و مارک‌داون بپذیرد: **پررنگ**، *مورب*، «- فهرست»، [پیوند](https://...). تا ۱۰۰۰ حرف.", en: "A caption can have several lines and use Markdown: **bold**, *italic*, “- list”, [link](https://...). Up to 1000 characters." },
  credit: { fa: "عکاس / صاحب عکس", en: "Photographer / owner" },
  license: { fa: "مجوز", en: "Licence" },
  own: { fa: "این عکس مال خودم یا خانواده است، یا اجازه‌ی نشرش را دارم.", en: "This photo is mine or my family's, or I have permission to publish it." },
  hint: { fa: "عکس در مرورگر کوچک می‌شود و مکان و مشخصات دوربین از آن پاک می‌شود. اگر انسان‌ها، به‌ویژه کودکان، در عکس‌اند اول اجازه بگیرید.", en: "The photo is shrunk in the browser, and location and camera details are removed. Ask before showing people, especially children." },
  send: { fa: "بارگذاری", en: "Upload" },
  sending: { fa: "در حال بارگذاری…", en: "Uploading…" },
  done: { fa: "عکس بارگذاری شد و همین حالا دیده می‌شود.", en: "Photo uploaded. It shows now." },
  pick: { fa: "یک عکس انتخاب کنید.", en: "Choose a photo." },
  tick: { fa: "تأیید کنید که اجازه‌ی نشر عکس را دارید.", en: "Confirm that you may publish this photo." },
};

type Signed = { name: string };

export function SitePhotoUpload({ lang, section, shotId, label }: { lang: Locale; section: string; shotId?: string; label?: string }) {
  const uid = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [credit, setCredit] = useState(() => { try { return localStorage.getItem("soh.photoCredit") ?? ""; } catch { return ""; } });
  const [license, setLicense] = useState(DEFAULT_LICENSE);
  const [capFa, setCapFa] = useState("");
  const [capEn, setCapEn] = useState("");
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    setErr(""); setOk("");
    if (!file) { setErr(T.pick[lang]); return; }
    if (!own) { setErr(T.tick[lang]); return; }
    setBusy(true);
    let img;
    try {
      img = await processImage(file);
      URL.revokeObjectURL(img.previewUrl);
      const sg = await adminCall("site-photos", { action: "sign", section, ext: img.ext });
      if (!sg.ok) { setErr(errorText(sg.error, lang)); return; }
      const name = (sg.data as unknown as Signed).name;
      const up = sg.data.upload as { url?: string } | undefined;
      if (!up?.url || !name) { setErr(errorText("upload_failed", lang)); return; }
      const ue = await uploadBlob(up.url, img.full, () => {});
      if (ue) { setErr(errorText(ue, lang)); return; }
      const r = await adminCall("site-photos", {
        action: "create", section, shotId: shotId ?? null,
        fields: { file: name, width: img.width, height: img.height, captionFa: capFa, captionEn: capEn, credit, license },
      });
      if (!r.ok) { setErr(errorText(r.error, lang)); return; }
      void (r.data.photo as SitePhoto);
      try { localStorage.setItem("soh.photoCredit", credit); } catch { /* ignore */ }
      setOk(T.done[lang]); setCapFa(""); setCapEn(""); setOwn(false);
      if (fileRef.current) fileRef.current.value = "";
      reloadSitePhotos();
    } catch (x) {
      setErr(errorText(x instanceof PhotoError ? x.code : "unreadable", lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="pg-add">
      <summary>{label ?? T.open[lang]}</summary>
      <form className="pg-add__form adm" onSubmit={submit} noValidate>
        <div className="field">
          <label className="label" htmlFor={`${uid}-f`}>{T.file[lang]}</label>
          <input id={`${uid}-f`} ref={fileRef} className="input" type="file" accept="image/*" disabled={busy} aria-describedby={`${uid}-h`} />
          <span id={`${uid}-h`} className="field-hint">{T.hint[lang]}</span>
        </div>
        <div className="field">
          <label className="label" htmlFor={`${uid}-cf`}>{T.capFa[lang]}</label>
          <textarea id={`${uid}-cf`} className="textarea" rows={4} lang="fa" dir="rtl" maxLength={SITE_PHOTO_LIMITS.caption} aria-describedby={`${uid}-md`} value={capFa} onChange={(e) => setCapFa(e.target.value)} disabled={busy} />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${uid}-ce`}>{T.capEn[lang]}</label>
          <textarea id={`${uid}-ce`} className="textarea" rows={4} lang="en" dir="ltr" maxLength={SITE_PHOTO_LIMITS.caption} aria-describedby={`${uid}-md`} value={capEn} onChange={(e) => setCapEn(e.target.value)} disabled={busy} />
        </div>
        <p id={`${uid}-md`} className="field-hint">{T.mdHint[lang]}</p>
        <div className="field">
          <label className="label" htmlFor={`${uid}-cr`}>{T.credit[lang]}</label>
          <input id={`${uid}-cr`} className="input" type="text" dir="auto" maxLength={SITE_PHOTO_LIMITS.credit} value={credit} onChange={(e) => setCredit(e.target.value)} disabled={busy} />
        </div>
        <div className="field">
          <label className="label" htmlFor={`${uid}-li`}>{T.license[lang]}</label>
          <input id={`${uid}-li`} className="input" type="text" dir="auto" maxLength={SITE_PHOTO_LIMITS.license} value={license} onChange={(e) => setLicense(e.target.value)} disabled={busy} />
        </div>
        <label className="pg-add__own"><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} disabled={busy} /> <span>{T.own[lang]}</span></label>
        <button type="submit" className="btn btn--primary" disabled={busy || !credit.trim()}>{busy ? T.sending[lang] : T.send[lang]}</button>
        {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
        <p className="adm-msg" role="status" aria-live="polite">{ok}</p>
      </form>
    </details>
  );
}
