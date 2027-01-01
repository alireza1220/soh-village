import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { CameraI } from "@/components/market-icons";
import { PhotoFrame } from "@/components/photo-frame";
import { PhotoZoom } from "@/components/photo-zoom";
import type { Locale } from "@/lib/i18n";
import { PhotoError } from "@/lib/image-resize";
import { PROPERTY_LIMITS, propertyError, type PropertyRecord } from "@/lib/my-property";
import { photoError, readPhoto, uploadPhoto } from "./private-photo";
import { propertyCall } from "./property-api";
import "@/styles/admin.css";
import "@/styles/property-media.css";

type Props = {
  lang: Locale;
  userId: string;
  property: PropertyRecord;
  editable: boolean;
  onChange: () => void | Promise<void>;
  onBusyChange?: (busy: boolean) => void;
};

function Photo({ lang, userId, id, name, alt, onChange }: Pick<Props, "lang" | "userId" | "onChange"> & { id: string; name: string; alt: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let src = "";
    readPhoto(userId, id, name, signal).then((blob) => {
      if (!signal.aborted) {
        src = URL.createObjectURL(blob);
        setUrl(src);
      }
    }).catch((e) => {
      if (signal.aborted) return;
      setError(photoError(e, lang));
      if (e instanceof Error && e.message === "not_found") onChange();
    });
    return () => {
      controller.abort();
      if (src) URL.revokeObjectURL(src);
      setUrl("");
    };
  }, [id, lang, name, retry, userId, onChange]);

  if (url && !error) return (
    <PhotoZoom lang={lang} src={url} alt={alt}>
      <PhotoFrame src={url} alt={alt} onError={() => { setUrl(""); setError(propertyError("photo_unavailable", lang)); }} />
    </PhotoZoom>
  );
  return (
    <div className="prop-media__placeholder" role="status">
      {error ? <>{error}<button type="button" className="link" onClick={() => { setError(""); setRetry(retry + 1); }}>{lang === "fa" ? "تلاش دوباره" : "Retry"}</button></>
        : lang === "fa" ? "در حال بارگیری…" : "Loading…"}
    </div>
  );
}

export function PropertyPhotos({ lang, userId, property, editable, onChange, onBusyChange }: Props) {
  const { id, title, images } = property;
  const fa = lang === "fa";
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [remove, setRemove] = useState("");
  const limit = PROPERTY_LIMITS.images;
  useEffect(() => () => {
    if (pending.current) {
      pending.current.abort();
      pending.current = null;
      onBusyChange?.(false);
    }
  }, [id, userId, onBusyChange]);

  // Keep the editor and delete action on the same revision as the photo list.
  async function mutate(run: (signal: AbortSignal) => Promise<boolean>) {
    if (pending.current || !editable) return;
    const controller = new AbortController();
    pending.current = controller;
    onBusyChange?.(true);
    setError("");
    try {
      const refresh = await run(controller.signal);
      if (refresh && !controller.signal.aborted) await onChange();
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setRemove("");
        setBusy("");
        onBusyChange?.(false);
      }
    }
  }

  async function addPhotos(files: File[]) {
    if (images.length + files.length > limit) {
      setError(propertyError("too_many_images", lang));
      return;
    }
    await mutate(async (signal) => {
      const errors = [];
      let refresh = false;
      for (const [i, file] of files.entries()) {
        if (signal.aborted) return false;
        const position = fa ? `عکس ${(i + 1).toLocaleString(lang)} از ${files.length.toLocaleString(lang)}` : `Photo ${i + 1} of ${files.length}`;
        setBusy(fa ? `در حال افزودن ${position}…` : `Adding photo ${i + 1} of ${files.length}…`);
        try {
          await uploadPhoto(userId, id, file, signal);
          refresh = true;
        } catch (e) {
          if (signal.aborted) return false;
          errors.push(`${position} — ${photoError(e, lang)}`);
          // Skip a bad local file. A failed request may already have saved
          // the photo, so stop and reconcile before the owner retries.
          if (!(e instanceof PhotoError)) {
            refresh = true;
            if (i + 1 < files.length) errors.push(fa ? "عکس‌های بعدی فرستاده نشدند." : "Later photos were not sent.");
            break;
          }
        }
      }
      if (errors.length) setError(errors.join(" "));
      return refresh;
    });
  }

  function removePhoto() {
    return mutate(async (signal) => {
      setBusy(fa ? "در حال حذف…" : "Removing…");
      const res = await propertyCall(userId, { action: "remove_image", id, name: remove });
      if (!signal.aborted && !res.ok && res.status !== 404) setError(propertyError(String(res.data.error), lang));
      return true;
    });
  }

  if (!editable && !images.length) return null;
  const del = fa ? "حذف عکس" : "Remove photo";
  return (
    <section className="prop-media">
      <div className="mk-row">
        <h3>{fa ? "عکس‌ها" : "Photos"}</h3>
        {editable && <>
          <span className="muted">{images.length.toLocaleString(lang)} {fa ? "از" : "of"} {limit.toLocaleString(lang)}</span>
          <input hidden type="file" disabled={!!busy} multiple accept="image/*" ref={input} onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (files.length) return addPhotos(files);
          }} />
          {images.length < limit && <button type="button" className="btn btn--ghost mk-end" disabled={!!busy} onClick={() => input.current?.click()}>
            <CameraI />{fa ? "افزودن عکس" : "Add photos"}
          </button>}
        </>}
      </div>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert" className="mk-msg mk-msg--warn">{error}</p>}
      {images.length > 0 && (
        <ul className="prop-media__grid">
          {images.map((name, i) => (
            <li key={name}>
              <Photo lang={lang} userId={userId} id={id} name={name} onChange={onChange} alt={`${title} · ${(i + 1).toLocaleString(lang)}`} />
              {editable && <button type="button" className="link" aria-label={`${del} ${(i + 1).toLocaleString(lang)}`} disabled={!!busy} onClick={() => setRemove(name)}>{del}</button>}
            </li>
          ))}
        </ul>
      )}
      {editable && <ConfirmDialog lang={lang} open={!!remove} busy={!!busy} title={fa ? "این عکس حذف شود؟" : "Remove this photo?"}
        text={`${title} · ${(images.indexOf(remove) + 1).toLocaleString(lang)}`} confirmLabel={del} onConfirm={removePhoto} onCancel={() => { if (!busy) setRemove(""); }} />}
    </section>
  );
}
