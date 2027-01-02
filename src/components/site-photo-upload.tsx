"use client";
// Admin-only form: upload one photo for a section (for a "photo needed" box, or as an extra photo). Shown only to admins.
import { useId, useRef, useState, type FormEvent } from "react";
import { useCardDraft } from "./arrange/card-drafts";
import type { Locale } from "@/lib/i18n";
import { adminCall } from "@/components/admin/admin-api";
import { errorText, photoErrorText } from "@/lib/api-errors";
import { PhotoError, processImage } from "@/lib/image-resize";
import { uploadBlob } from "@/lib/photo-upload";
import { DEFAULT_LICENSE, SITE_PHOTO_LIMITS, type SitePhoto } from "@/lib/site-photos";
import { reloadSitePhotos } from "@/lib/use-site-photos";
import { reloadSiteLayout } from "@/lib/use-site-layout";
import { CategoryChoice } from "./category-choice";
import "@/styles/admin.css";

const T = {
  open: { fa: "بارگذاری عکس (مدیر)", en: "Upload a photo (admin)" },
  file: { fa: "عکس", en: "Photo" },
  capFa: { fa: "زیرنویس (فارسی)", en: "Caption (Persian)" },
  capEn: { fa: "زیرنویس (انگلیسی)", en: "Caption (English)" },
  mdHint: { fa: "زیرنویس می‌تواند چند خط باشد و مارک‌داون بپذیرد: **پررنگ**، *مورب*، «- فهرست»، [پیوند](https://...). تا ۲۰٬۰۰۰ حرف.", en: "A caption can have several lines and use Markdown: **bold**, *italic*, “- list”, [link](https://...). Up to 20,000 characters." },
  credit: { fa: "عکاس / صاحب عکس", en: "Photographer / owner" },
  license: { fa: "مجوز", en: "Licence" },
  own: { fa: "این عکس مال خودم یا خانواده است، یا اجازه‌ی نشرش را دارم.", en: "This photo is mine or my family's, or I have permission to publish it." },
  sets: { fa: "می‌توانید چند عکس را با هم انتخاب کنید (زاویه‌های مختلف یک رویداد): در صفحه یک کارت با یک زیرنویس می‌شوند، ولی در گالری هر عکس جداگانه دیده می‌شود.", en: "You can pick several photos at once (different angles of one event): on the page they become one card with one caption, but the gallery shows each photo on its own." },
  hint: { fa: "عکس در مرورگر کوچک می‌شود و مکان و مشخصات دوربین از آن پاک می‌شود. اگر انسان‌ها، به‌ویژه کودکان، در عکس‌اند اول اجازه بگیرید.", en: "The photo is shrunk in the browser, and location and camera details are removed. Ask before showing people, especially children." },
  send: { fa: "بارگذاری", en: "Upload" },
  discard: { fa: "پاک کردن پیش‌نویس عکس", en: "Discard photo draft" },
  sending: { fa: "در حال بارگذاری…", en: "Uploading…" },
  done: { fa: "عکس بارگذاری شد و همین حالا دیده می‌شود.", en: "Photo uploaded. It shows now." },
  pick: { fa: "یک عکس انتخاب کنید.", en: "Choose a photo." },
  noCategory: { fa: "عکس بارگذاری شد ولی در دسته قرار نگرفت. از «ویرایش این عکس» دوباره دسته را تیک بزنید.", en: "The photo was uploaded but not put in the category. Tick it again under “Edit this photo”." },
  savedSoFar: { fa: "ذخیره شد؛ بقیه را دوباره بفرستید", en: "saved; send the rest again" },
  tick: { fa: "تأیید کنید که اجازه‌ی نشر عکس را دارید.", en: "Confirm that you may publish this photo." },
  required: { fa: "ضروری", en: "Required" },
};

type Signed = { name: string };
/** Server answers that concern one file only; anything else (limit, login, rate) would hit every following file too. */
const ONE_FILE = ["upload_failed", "bad_cover"];

export function SitePhotoUpload({ lang, section, shotId, placeKey, groupId, label, onProblems }: { lang: Locale; section: string; shotId?: string; /** the card the photos belong to (see place-keys.ts) */ placeKey?: string; /** add angles to this existing photo's set: no captions or credit are asked (the set's are used) */ groupId?: string; label?: string; /** for a form that disappears once its first photo is in: the parent keeps showing what did not get in */ onProblems?: (text: string) => void }) {
  const uid = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [credit, setCredit] = useState(() => { try { return localStorage.getItem("soh.photoCredit") ?? ""; } catch { return ""; } });
  const [license, setLicense] = useState(DEFAULT_LICENSE);
  const [defaults, setDefaults] = useState({ credit, license });
  const [hasFiles, setHasFiles] = useState(false);
  const [capFa, setCapFa] = useState("");
  const [capEn, setCapEn] = useState("");
  const [own, setOwn] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [progress, setProgress] = useState("");
  const setRef = useRef<string | null>(null); // the set a partly failed upload already started, so a retry joins it instead of starting another
  const dirty = hasFiles || own || !!capFa || !!capEn || categories.length > 0 || credit !== defaults.credit || license !== defaults.license;

  useCardDraft(dirty, busy);

  const discard = () => {
    if (fileRef.current) fileRef.current.value = "";
    setRef.current = null;
    setHasFiles(false); setCapFa(""); setCapEn(""); setOwn(false); setCategories([]);
    setCredit(defaults.credit); setLicense(defaults.license);
    setErr(""); setOk("");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const files = Array.from(fileRef.current?.files ?? []);
    setErr(""); setOk("");
    if (!files.length) { setErr(T.pick[lang]); return; }
    if (!own) { setErr(T.tick[lang]); return; }
    setBusy(true);
    // Several files = several angles of one event: the first starts the set (or joins `groupId`), the rest join it.
    let setId = groupId ?? setRef.current ?? null;
    let saved = 0;
    let firstKey = setId; // the set the saved photos are in
    const problems: string[] = []; // one line per photo that did not get in
    const kept: File[] = []; // worth sending again: these stay in the file box, so saved ones are not repeated
    const finish = () => {
      const note = saved > 0 && kept.length ? `(${saved} / ${files.length} ${T.savedSoFar[lang]})` : "";
      const text = [...problems, note].filter(Boolean).join("\n");
      setErr(text);
      onProblems?.(text);
      if (fileRef.current) {
        if (!kept.length) fileRef.current.value = "";
        else if (kept.length < files.length) {
          const dt = new DataTransfer();
          kept.forEach((f) => dt.items.add(f));
          fileRef.current.files = dt.files;
        }
      }
      setHasFiles(kept.length > 0);
      if (kept.length) return;
      setRef.current = null;
      if (saved > 0) { setDefaults({ credit, license }); setOk(T.done[lang]); setCapFa(""); setCapEn(""); setOwn(false); setCategories([]); }
    };
    // The chosen categories hold the set, so one call once its first photo is in.
    const categorise = async () => {
      if (groupId || !firstKey || saved === 0 || categories.length === 0) return;
      const r = await adminCall("layout", { action: "category", set: firstKey, changes: Object.fromEntries(categories.map((c) => [c, true])) });
      if (!r.ok) problems.push(`${T.noCategory[lang]} ${errorText(r.error, lang)}`);
      await reloadSiteLayout();
    };
    let at = 0;
    try {
      for (; at < files.length; at++) {
        const file = files[at];
        setProgress(files.length > 1 ? `${at + 1} / ${files.length}` : "");
        let img;
        try {
          img = await processImage(file);
        } catch (x) {
          problems.push(photoErrorText(file.name, x instanceof PhotoError ? x.code : "unreadable", lang));
          continue; // a bad file never stops the others
        }
        URL.revokeObjectURL(img.previewUrl);
        let code = "";
        let made: SitePhoto | null = null;
        const sg = await adminCall("site-photos", { action: "sign", section, ext: img.ext });
        if (!sg.ok) code = sg.error;
        else {
          const name = (sg.data as unknown as Signed).name;
          const up = sg.data.upload as { url?: string } | undefined;
          code = !up?.url || !name ? "upload_failed" : (await uploadBlob(up.url, img.full, () => {})) || "";
          if (!code) {
            const body: Record<string, unknown> = setId
              ? { action: "create", section, groupId: setId, fields: { file: name, width: img.width, height: img.height } }
              : { action: "create", section, shotId: shotId ?? null, placeKey: placeKey ?? null, fields: { file: name, width: img.width, height: img.height, captionFa: capFa, captionEn: capEn, credit, license } };
            const r = await adminCall("site-photos", body);
            if (!r.ok) code = r.error;
            else made = r.data.photo as SitePhoto;
          }
        }
        if (!made) {
          problems.push(photoErrorText(file.name, code || "upload_failed", lang));
          kept.push(file);
          if (ONE_FILE.includes(code)) continue;
          kept.push(...files.slice(at + 1));
          break;
        }
        if (!setId && files.length > 1) { setId = made.id; setRef.current = made.id; }
        if (saved === 0 && !groupId) { try { localStorage.setItem("soh.photoCredit", credit); } catch { /* ignore */ } }
        firstKey ??= made.id;
        saved++;
      }
      await categorise();
      finish();
    } catch {
      problems.push(errorText("upload_failed", lang));
      kept.push(...files.slice(at));
      await categorise().catch(() => {});
      finish();
    } finally {
      setBusy(false); setProgress("");
      if (saved > 0) reloadSitePhotos();
    }
  };

  return (
    <details className="pg-add">
      <summary>{label ?? T.open[lang]}</summary>
      <form className="pg-add__form adm" onSubmit={submit} onChange={() => setOk("")} noValidate>
        <div className="field">
          <label className="label" htmlFor={`${uid}-f`}>{T.file[lang]}</label>
          <input id={`${uid}-f`} ref={fileRef} className="input" type="file" accept="image/*" multiple disabled={busy} aria-describedby={`${uid}-h`} onChange={(e) => setHasFiles(!!e.target.files?.length)} />
          <span id={`${uid}-h`} className="field-hint">{T.hint[lang]} {!groupId && T.sets[lang]}</span>
        </div>
        {!groupId && <>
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
          <input id={`${uid}-cr`} className="input" type="text" dir="auto" maxLength={SITE_PHOTO_LIMITS.credit} value={credit} onChange={(e) => setCredit(e.target.value)} disabled={busy} required aria-describedby={credit.trim() ? undefined : `${uid}-crh`} />
          {!credit.trim() && <span id={`${uid}-crh`} className="field-hint">{T.required[lang]}</span>}
        </div>
        <div className="field">
          <label className="label" htmlFor={`${uid}-li`}>{T.license[lang]}</label>
          <input id={`${uid}-li`} className="input" type="text" dir="auto" maxLength={SITE_PHOTO_LIMITS.license} value={license} onChange={(e) => setLicense(e.target.value)} disabled={busy} />
        </div>
        <CategoryChoice lang={lang} value={categories} onChange={setCategories} disabled={busy} />
        </>}
        <label className="pg-add__own"><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} disabled={busy} /> <span>{T.own[lang]}</span></label>
        <button type="submit" className="btn btn--primary" disabled={busy || (!groupId && !credit.trim())}>{busy ? `${T.sending[lang]} ${progress}` : T.send[lang]}</button>
        {dirty && !busy && <button type="button" className="btn btn--ghost" onClick={discard}>{T.discard[lang]}</button>}
        {err && <p className="adm-msg adm-msg--bad adm-msg--lines" role="alert">{err}</p>}
        <p className="adm-msg" role="status" aria-live="polite">{ok}</p>
      </form>
    </details>
  );
}
