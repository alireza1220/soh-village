"use client";
// An "Enlarge" button on a framed photo (pictures in texts, news covers): tall or wide pictures are small inside the 4:3
// frame, so this shows the whole picture as large as the screen allows. The frame itself stays as it is.
import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "@/styles/photo-frame.css";
import { CloseI, ZoomI } from "./market-icons";

const T = {
  zoom: { fa: "بزرگ‌نمایی عکس", en: "Enlarge photo" },
  close: { fa: "بستن", en: "Close" },
};

export function PhotoZoom({ lang, src, alt, children }: { lang: "fa" | "en"; src: string; alt: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement | null>(null);
  const show = (d: HTMLDialogElement | null) => {
    ref.current = d;
    if (d && !d.open) d.showModal();
  };
  return (
    <span className="pz">
      {children}
      {/* preventDefault: a picture may sit inside a link */}
      <button type="button" className="pz__btn" aria-label={alt ? `${T.zoom[lang]}: ${alt}` : T.zoom[lang]} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}>
        <ZoomI size={20} />
      </button>
      {open && createPortal(
        <dialog
          ref={show}
          className="pz-dlg"
          dir={lang === "fa" ? "rtl" : "ltr"}
          aria-label={alt || T.zoom[lang]}
          onClose={() => setOpen(false)}
          // events from a portal still bubble to the slider or link around the button: stop them here
          onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) ref.current?.close(); }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a public storage image */}
          <img src={src} alt={alt} decoding="async" />
          <button type="button" className="pz__close" aria-label={T.close[lang]} onClick={() => ref.current?.close()}><CloseI size={22} /></button>
        </dialog>,
        document.body,
      )}
    </span>
  );
}
