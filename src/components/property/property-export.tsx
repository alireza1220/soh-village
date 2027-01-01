import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Locale } from "@/lib/i18n";
import { propertyError, type PropertyRecord } from "@/lib/my-property";
import { prepareExport, printProgress, type Format } from "./export-data";
import { photoError, readPhoto } from "./private-photo";
import { propertyCall } from "./property-api";
import "@/styles/property-media.css";

type Props = { lang: Locale; userId: string; id?: string };

function download(data: object, type: string) {
  const link = document.createElement("a");
  link.download = type === "application/json" ? "soh-properties.json" : "soh-properties.geojson";
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type }));
  try {
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}

export function PropertyExport({ lang, userId, id }: Props) {
  const fa = lang === "fa";
  const panel = useRef<HTMLDetailsElement>(null);
  const request = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<PropertyRecord[] | null>(null);

  async function prepare(format: Format) {
    const current = ++request.current;
    setBusy(true);
    setError("");
    try {
      const result = await propertyCall(userId, { action: "export", id });
      if (current !== request.current || !panel.current?.open) return;
      if (!result.ok) return setError(propertyError(String(result.data.error), lang));
      const output = prepareExport(result.data.properties as PropertyRecord[], format);
      if (output.kind === "empty") return setError(propertyError("not_found", lang));
      if (output.kind === "no-pins") return setError(fa ? "هنوز نشانی روی نقشه نگذاشته‌اید." : "No pins to download.");
      if (output.kind === "paper") setSheet(output.properties);
      else download(output.data, output.type);
    } catch {
      if (current === request.current) setError(fa ? "خروجی آماده نشد. دوباره امتحان کنید." : "Could not export. Try again.");
    } finally {
      if (current === request.current) setBusy(false);
    }
  }

  return (
    <details ref={panel} className="prop-export" onToggle={(event) => {
      if (event.currentTarget.open) return;
      // Reopening the panel must not resume a cancelled download or preview.
      request.current++;
      setBusy(false);
      setError("");
      setSheet(null);
    }}>
      <summary>{id ? (fa ? "خروجی این ملک" : "Export property") : (fa ? "خروجی همهٔ ملک‌ها" : "Export all properties")}</summary>
      <div className="mk-row">
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => prepare("print")}>
          {fa ? "چاپ یا ذخیرهٔ PDF" : "Print or save PDF"}
        </button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => prepare("json")}>
          {fa ? "دریافت JSON" : "Download JSON"}
        </button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => prepare("geojson")}>
          {fa ? "نشان‌ها (GeoJSON)" : "Pins (GeoJSON)"}
        </button>
      </div>
      {error && <p role="alert" className="mk-msg mk-msg--warn">{error}</p>}
      {sheet && createPortal(<PrintSheet lang={lang} userId={userId} rows={sheet} close={() => setSheet(null)} />, document.body)}
    </details>
  );
}

// Isolate the paper from the site header, navigation, forms and other records.
function PrintSheet({ lang, userId, rows, close }: Omit<Props, "id"> & { rows: PropertyRecord[]; close: () => void }) {
  const fa = lang === "fa";
  const back = useRef<HTMLButtonElement>(null);
  const loading = useRef<AbortController | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState("");
  const { done, total, ready } = printProgress(rows, urls, loaded, error);

  useLayoutEffect(() => {
    const previous = document.activeElement;
    const y = window.scrollY;
    document.body.classList.add("prop-preview");
    back.current?.focus();
    window.scrollTo({ top: 0, behavior: "instant" });
    return () => {
      document.body.classList.remove("prop-preview");
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
      window.scrollTo({ top: y, behavior: "instant" });
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loading.current = controller;
    const { signal } = controller;
    const pending = rows.flatMap(({ id, images }) => images.map((name) => ({ id, name })));
    const sources: string[] = [];
    // Bound concurrent server and browser work even for a full account export.
    async function worker() {
      while (pending.length && !signal.aborted) {
        const { id, name } = pending.shift()!;
        const blob = await readPhoto(userId, id, name, signal);
        if (signal.aborted) return;
        const url = URL.createObjectURL(blob);
        sources.push(url);
        setUrls((prev) => ({ ...prev, [`${id}/${name}`]: url }));
      }
    }
    Promise.all([worker(), worker(), worker()]).catch((e) => {
      if (!signal.aborted) setError(photoError(e, lang));
      controller.abort();
    });
    return () => {
      controller.abort();
      sources.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [rows, lang, userId]);

  return (
    <section className="prop-paper" data-ready={ready} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <div className="prop-paper__actions mk-row">
        <button type="button" ref={back} className="btn btn--ghost" onClick={close}>{fa ? "بازگشت" : "Back"}</button>
        <button type="button" className="btn btn--primary" disabled={!ready} onClick={() => window.print()}>
          {fa ? "چاپ یا ذخیرهٔ PDF" : "Print or save PDF"}
        </button>
        {error ? <p role="alert">{error}</p> : !ready &&
          <span role="status">{fa ? "در حال بارگیری عکس‌ها…" : "Loading photos…"} <bdi dir="ltr">{done} / {total}</bdi></span>}
      </div>
      {rows.map((row) => (
        <article key={row.id}>
          <p className="eyebrow">{fa ? "سُه · ملک من" : "Soh · My property"}</p>
          <h1 dir="auto">{row.title}</h1>
          {row.specification && <><h2>{fa ? "مشخصات" : "Specifications"}</h2><p dir="auto">{row.specification}</p></>}
          {row.details && <><h2>{fa ? "توضیحات" : "Details"}</h2><p dir="auto">{row.details}</p></>}
          {row.lat !== null && row.lon !== null && <>
            <h2>{fa ? "موقعیت ملک" : "Location"}</h2>
            <p>{fa ? "عرض و طول جغرافیایی" : "Latitude, longitude"} · <bdi dir="ltr">{row.lat}, {row.lon}</bdi></p>
          </>}
          {row.images.map((name, i) => {
            const url = urls[`${row.id}/${name}`];
            // eslint-disable-next-line @next/next/no-img-element -- a private blob URL, loaded in full before printing
            return url && <img key={name} src={url} alt={`${row.title} · ${i + 1}`} onLoad={() => setLoaded((prev) => new Set(prev).add(url))}
              onError={() => {
                loading.current?.abort();
                setError(fa ? "عکس باز نشد. برگردید و دوباره امتحان کنید." : "A photo did not load. Go back and try again.");
              }} />;
          })}
        </article>
      ))}
    </section>
  );
}
