"use client";
// Admin photo tools for one ad: add photos (resized in the browser, sent with signed links) and remove photos.
// The server's answer replaces the row; nothing is guessed.
import { useId, useState } from "react";
import type { Locale } from "@/lib/i18n";
import type { AdminListing } from "@/lib/admin-types";
import { errorText, photoErrorText } from "@/lib/api-errors";
import { MAX_IMAGES, imageUrl } from "@/lib/listing-images";
import { PhotoError, processImage, type ProcessedImage } from "@/lib/image-resize";
import { uploadBlob } from "@/lib/photo-upload";
import { publicSupabase } from "@/lib/supabase";
import { PhotoFrame } from "@/components/photo-frame";
import { adminCall } from "./admin-api";
import { ConfirmDialog } from "./confirm-dialog";

const T = {
  title: { fa: "عکس‌های آگهی", en: "Ad photos" },
  add: { fa: "افزودن عکس", en: "Add photos" },
  hint: { fa: "عکس در مرورگر کوچک می‌شود و مکان و مشخصات دوربین از آن پاک می‌شود. تا ۲۰ عکس.", en: "Photos are shrunk in the browser, and location and camera details are removed. Up to 20." },
  full: { fa: "این آگهی ۲۰ عکس دارد؛ اول یکی را بردارید.", en: "This ad has 20 photos; remove one first." },
  sending: { fa: "در حال فرستادن عکس‌ها…", en: "Sending photos…" },
  done: { fa: "عکس‌ها ذخیره شد.", en: "Photos saved." },
  removed: { fa: "عکس برداشته شد.", en: "Photo removed." },
  remove: { fa: "برداشتن عکس", en: "Remove photo" },
  rmTitle: { fa: "این عکس برداشته شود؟", en: "Remove this photo?" },
  rmText: { fa: "عکس از آگهی و از فضای ذخیره پاک می‌شود و برگشتی ندارد.", en: "The photo is deleted from the ad and from storage. It cannot be undone." },
  rmGo: { fa: "بله، بردار", en: "Yes, remove" },
  photo: { fa: "عکس", en: "Photo" },
  left: { fa: "این‌ها جا نشدند (حداکثر ۲۰ عکس): ", en: "No room for these (20 photos at most): " },
};

type Signed = { name: string; full: { url: string }; thumb: { url: string } };

export function AdPhotos({ lang, ad, onChanged, onForbidden }: { lang: Locale; ad: AdminListing; onChanged: (a: AdminListing) => void; onForbidden: () => void }) {
  const uid = useId();
  const sb = publicSupabase();
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState("");
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState<string | null>(null);
  if (!sb || ad.status === "removed") return null;
  const room = MAX_IMAGES - ad.images.length;

  const fail = (r: { ok: false; status: number; error: string }) => {
    if (r.status === 403) { onForbidden(); return; }
    setErr(errorText(r.error, lang));
  };

  const save = async (names: string[]) => {
    const r = await adminCall("listings", { action: "update", id: ad.id, fields: { images: names } });
    if (r.ok && r.data.listing) { onChanged(r.data.listing as AdminListing); return true; }
    if (!r.ok) fail(r);
    return false;
  };

  const add = async (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    const files = picked.slice(0, room);
    if (!files.length) return;
    setErr(""); setSay(T.sending[lang]); setBusy(true);
    const problems: string[] = []; // one line per photo that did not get in; the others still go
    if (picked.length > files.length) problems.push(T.left[lang] + picked.slice(room).map((f) => f.name).join(", "));
    const ready: { file: File; img: ProcessedImage }[] = [];
    try {
      for (const file of files) {
        try {
          ready.push({ file, img: await processImage(file) });
        } catch (e) {
          problems.push(photoErrorText(file.name, e instanceof PhotoError ? e.code : "unreadable", lang));
        }
      }
      if (!ready.length) return;
      const sg = await adminCall("listings", { action: "image_sign", id: ad.id, items: ready.map((r) => ({ ext: r.img.ext })) });
      if (!sg.ok) { fail(sg); return; }
      const signed = (sg.data.files as Signed[] | undefined) ?? [];
      if (signed.length !== ready.length) { problems.push(errorText("upload_failed", lang)); return; }
      const sent: string[] = [];
      for (let i = 0; i < ready.length; i++) {
        const e = (await uploadBlob(signed[i].thumb.url, ready[i].img.thumb, () => {})) || (await uploadBlob(signed[i].full.url, ready[i].img.full, () => {}));
        if (e) problems.push(photoErrorText(ready[i].file.name, e, lang));
        else sent.push(signed[i].name);
      }
      if (sent.length && (await save([...ad.images, ...sent]))) setSay(T.done[lang]);
    } catch {
      problems.push(errorText("upload_failed", lang));
    } finally {
      ready.forEach((r) => URL.revokeObjectURL(r.img.previewUrl));
      if (problems.length) setErr((prev) => [prev, ...problems].filter(Boolean).join("\n"));
      setBusy(false);
      setTimeout(() => setSay((s) => (s === T.sending[lang] ? "" : s)), 0);
    }
  };

  const remove = async () => {
    const name = ask;
    setAsk(null);
    if (!name) return;
    setErr(""); setBusy(true);
    const ok = await save(ad.images.filter((n) => n !== name));
    setBusy(false);
    if (ok) setSay(T.removed[lang]);
  };

  const off = busy || room <= 0;
  return (
    <div className="adm-photos" role="group" aria-label={T.title[lang]}>
      {ad.images.length > 0 && (
        <ul className="adm-thumbs">
          {ad.images.map((name, i) => (
            <li key={name} className="adm-photos__item">
              <a href={imageUrl(sb.url, ad.id, name)} target="_blank" rel="noopener noreferrer" aria-label={`${T.photo[lang]} ${i + 1}`}>
                <PhotoFrame src={imageUrl(sb.url, ad.id, name, "thumb")} alt="" small />
              </a>
              <button type="button" className="adm-photos__x" disabled={busy} aria-label={`${T.remove[lang]} ${i + 1}`} onClick={() => setAsk(name)}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="adm-row">
        <label className={`btn btn--ghost adm-cover__pick${off ? " is-off" : ""}`}>
          <input className="adm-cover__input" type="file" accept="image/*" multiple disabled={off} aria-describedby={`${uid}-h`} onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
          <span>{T.add[lang]}</span>
        </label>
        <span id={`${uid}-h`} className="field-hint">{room <= 0 ? T.full[lang] : T.hint[lang]}</span>
      </div>
      {err && <span className="adm-msg adm-msg--bad adm-msg--lines" role="alert">{err}</span>}
      <span className="adm-quiet" role="status" aria-live="polite">{say}</span>
      <ConfirmDialog lang={lang} open={!!ask} title={T.rmTitle[lang]} text={T.rmText[lang]} confirmLabel={T.rmGo[lang]} busy={busy} onConfirm={() => void remove()} onCancel={() => setAsk(null)} />
    </div>
  );
}
