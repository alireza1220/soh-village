"use client";
// Instagram-like slider: swipe (native scroll snap), arrows, keyboard arrows, dots and an "n / total" counter.
// Controlled: the parent owns `index`, so captions, edit forms and remove buttons always belong to the photo on screen.
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import "@/styles/photo-frame.css";
import type { Locale } from "@/lib/i18n";

const T = {
  prev: { fa: "عکس قبلی", en: "Previous photo" },
  next: { fa: "عکس بعدی", en: "Next photo" },
  photo: { fa: "عکس", en: "Photo" },
  of: { fa: "از", en: "of" },
};

type Props = {
  lang: Locale;
  /** one stable key per photo, in order */
  keys: string[];
  index: number;
  onIndex: (i: number) => void;
  /** `near` is false for slides far from the visible one: render an empty frame there, so they are not downloaded yet */
  render: (i: number, near: boolean) => ReactNode;
  /** accessible name of the slider */
  label: string;
  /** the scrolling area itself takes keyboard focus (off where it sits inside a card that already has buttons) */
  focusable?: boolean;
  className?: string;
};

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function PhotoSlider({ lang, keys, index, onIndex, render, label, focusable = true, className }: Props) {
  const n = keys.length;
  const rtl = lang === "fa";
  const track = useRef<HTMLDivElement>(null);
  const shown = useRef(index); // the slide the track is on, or is scrolling to
  const moving = useRef(false); // a scroll we started: the positions passed on the way are not the visitor's choice
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const align = useCallback((i: number, smooth: boolean) => {
    const t = track.current;
    const slide = t?.children[i] as HTMLElement | undefined;
    shown.current = i;
    if (!t || !slide || !t.clientWidth) return;
    // measured, so the same code works for right-to-left and left-to-right
    const dx = slide.getBoundingClientRect().left - t.getBoundingClientRect().left;
    if (timer.current) clearTimeout(timer.current);
    moving.current = Math.abs(dx) >= 1;
    if (!moving.current) return;
    // scrollTo, not scrollBy: a relative scroll would stop at the next snap point, short of the target
    t.scrollTo({ left: t.scrollLeft + dx, behavior: smooth && !reducedMotion() ? "smooth" : "instant" });
    timer.current = setTimeout(() => { moving.current = false; }, 800);
  }, []);

  // Photos added or removed: stay on the parent's index, without animation. (Declared before the index effect on purpose.)
  const all = keys.join("|");
  useLayoutEffect(() => {
    align(index, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the list of photos changes
  }, [all, align]);
  useLayoutEffect(() => {
    if (shown.current !== index) align(index, Math.abs(index - shown.current) === 1);
  }, [index, align]);
  // A new width (rotation, a slider that was hidden) must not leave it between two photos.
  useEffect(() => {
    const t = track.current;
    if (!t) return;
    const ro = new ResizeObserver(() => align(shown.current, false));
    ro.observe(t);
    return () => { ro.disconnect(); if (timer.current) clearTimeout(timer.current); };
  }, [align, n]);

  const onScroll = () => {
    const t = track.current;
    if (!t || !t.clientWidth) return;
    const at = Math.abs(t.scrollLeft) / t.clientWidth; // scrollLeft is negative in right-to-left
    const i = Math.max(0, Math.min(n - 1, Math.round(at)));
    if (moving.current) {
      if (i === shown.current && Math.abs(at - i) < 0.01) moving.current = false;
      return;
    }
    if (i !== shown.current) { shown.current = i; onIndex(i); }
  };
  const takeOver = () => { moving.current = false; };

  const go = (d: -1 | 1) => { const i = index + d; if (i >= 0 && i < n) onIndex(i); };
  const num = (v: number) => (rtl ? v.toLocaleString("fa-IR") : String(v));

  if (n < 2) return <div className={className}>{render(0, true)}</div>;
  return (
    <div
      className={`ps${className ? ` ${className}` : ""}`}
      dir={rtl ? "rtl" : "ltr"}
      role="group"
      aria-roledescription={rtl ? "اسلایدر" : "carousel"}
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        e.stopPropagation();
        go((e.key === "ArrowRight") !== rtl ? 1 : -1);
      }}
    >
      <div className="ps__stage">
        <div
          ref={track}
          className="ps__track"
          tabIndex={focusable ? 0 : -1}
          onScroll={onScroll}
          onPointerDown={takeOver}
          onTouchStart={takeOver}
          onWheel={takeOver}
        >
          {keys.map((k, i) => (
            <div key={k} className="ps__slide" aria-hidden={i !== index}>{render(i, Math.abs(i - index) <= 1)}</div>
          ))}
        </div>
        {([-1, 1] as const).map((d) => (
          <button key={d} type="button" className={`ps__arrow ps__arrow--${d < 0 ? "prev" : "next"}`} aria-label={d < 0 ? T.prev[lang] : T.next[lang]} aria-disabled={d < 0 ? index <= 0 : index >= n - 1} onClick={() => go(d)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={d < 0 ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} /></svg>
          </button>
        ))}
        <p className="ps__count" aria-hidden="true">{num(index + 1)} / {num(n)}</p>
        <div className="ps__dots" aria-hidden="true">{keys.map((k, i) => <span key={k} className={i === index ? "is-on" : undefined} />)}</div>
      </div>
      <span className="sr-only" aria-live="polite">{T.photo[lang]} {num(index + 1)} {T.of[lang]} {num(n)}</span>
    </div>
  );
}
