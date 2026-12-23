"use client";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { Locale } from "@/lib/i18n";
import { Markdown } from "@/components/markdown";
import type { ImageKit } from "@/lib/image-kit";
import { imageMarkdown, imageNamesIn, removeImageFrom } from "@/lib/md-images";
import { ImageBar } from "./image-bar";

const T = {
  write: { fa: "نوشتن", en: "Write" },
  preview: { fa: "پیش‌نمایش", en: "Preview" },
  empty: { fa: "هنوز متنی ننوشته‌اید.", en: "Nothing written yet." },
};

/** A Markdown textarea with Write | Preview tabs. `code` is the language of the TEXT (not of the admin screen). `images` adds the picture tools and shows pictures in the preview. `rows`: height of the box. */
export function MarkdownField({ lang, code, id, label, value, onChange, maxLength, images, rows = 10 }: {
  lang: Locale; code: "fa" | "en"; id: string; label: string; value: string; onChange: (v: string) => void; maxLength: number; images?: ImageKit; rows?: number;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<number | null>(null); // where the cursor was when the box lost focus (the picture tools take the focus)
  /** Puts ![caption](img:name) on its own paragraph at the cursor (or at the end). false when the text would get too long. */
  const insert = (caption: string, name: string): boolean => {
    const at = Math.min(caret.current ?? value.length, value.length);
    const line = imageMarkdown(caption, name);
    const before = value.slice(0, at).replace(/[ \t]+$/, "");
    const after = value.slice(at).replace(/^[ \t]+/, "");
    const pre = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
    const post = after && !after.startsWith("\n\n") ? (after.startsWith("\n") ? "\n" : "\n\n") : "";
    const next = `${before}${pre}${line}${post}${after}`;
    if (next.length > maxLength) return false;
    onChange(next);
    caret.current = before.length + pre.length + line.length;
    return true;
  };
  const [tab, setTab] = useState<"write" | "preview">("write");
  const uid = useId();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const go = (t: "write" | "preview") => { setTab(t); refs.current[t]?.focus(); };
  const key = (e: KeyboardEvent) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) { e.preventDefault(); go(tab === "write" ? "preview" : "write"); }
  };
  return (
    <div className="field adm-md">
      <div className="adm-md__bar">
        <label className="label" htmlFor={id}>{label}</label>
        <div className="adm-md__tabs" role="tablist" aria-label={label} onKeyDown={key}>
          {(["write", "preview"] as const).map((t) => (
            <button
              key={t}
              ref={(el) => { refs.current[t] = el; }}
              type="button"
              role="tab"
              id={`${uid}-${t}`}
              aria-selected={tab === t}
              aria-controls={`${uid}-panel`}
              tabIndex={tab === t ? 0 : -1}
              className="adm-md__tab"
              onClick={() => setTab(t)}
            >{T[t][lang]}</button>
          ))}
        </div>
      </div>
      <div id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-${tab}`}>
        {tab === "write" ? (
          <textarea ref={area} id={id} className="textarea" lang={code} dir={code === "fa" ? "rtl" : "ltr"} rows={rows} maxLength={maxLength} value={value} onChange={(e) => onChange(e.target.value)} onBlur={(e) => { caret.current = e.target.selectionStart; }} />
        ) : (
          <div className="adm-md__preview" tabIndex={0}>
            {value.trim() ? <Markdown text={value} lang={code} images={images?.urlOf} /> : <p className="adm-quiet">{T.empty[lang]}</p>}
          </div>
        )}
      </div>
      {images && tab === "write" && <ImageBar lang={lang} code={code} kit={images} onInsert={insert} onRemove={(name) => { caret.current = null; onChange(removeImageFrom(value, name)); }} inText={imageNamesIn(value)} />}
    </div>
  );
}

const HELP = {
  title: { fa: "راهنمای مارک‌داون", en: "Markdown help" },
  note: { fa: "در متن HTML نمی‌شود. عکس را با دکمه‌ی «افزودن عکس» زیر جعبه‌ی متن بفرستید؛ زیرنویسش را همان‌جا بنویسید.", en: "No HTML in the text. Send a picture with the “Add image” button under the text box and write its caption there." },
  rows: [
    ["# Heading", { fa: "تیتر", en: "Heading" }],
    ["**bold**", { fa: "پررنگ", en: "Bold" }],
    ["*italic*", { fa: "مورب", en: "Italic" }],
    ["[text](https://link)", { fa: "پیوند", en: "Link" }],
    ["- item", { fa: "فهرست نقطه‌ای", en: "Bullet list" }],
    ["1. item", { fa: "فهرست شماره‌دار", en: "Numbered list" }],
    ["> quote", { fa: "نقل‌قول", en: "Quote" }],
    ["![caption](img:name.webp)", { fa: "عکس با زیرنویس (دکمه‌ی افزودن عکس آن را می‌نویسد)", en: "Image with caption (the Add image button writes it)" }],
  ] as const,
};

export function MarkdownHelp({ lang }: { lang: Locale }) {
  return (
    <details className="adm-help">
      <summary>{HELP.title[lang]}</summary>
      <table className="adm-help__table">
        <tbody>
          {HELP.rows.map(([syntax, what]) => (
            <tr key={syntax}><th scope="row"><code dir="ltr">{syntax}</code></th><td>{what[lang]}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="field-hint">{HELP.note[lang]}</p>
    </details>
  );
}
