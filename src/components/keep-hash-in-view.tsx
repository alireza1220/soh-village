"use client";

import { useEffect } from "react";

/** A link to #id can arrive before the content above the target has loaded: keep the target at the top until the page settles or the reader takes over. */
export function KeepHashInView() {
  useEffect(() => {
    // Only letters, digits, "-" and "_": the boards' "#ad=..." links are not element ids.
    const id = /^#([\w-]+)$/.exec(window.location.hash)?.[1];
    if (!id) return;
    const takeOver = ["wheel", "touchstart", "pointerdown", "keydown"];
    const observer = new ResizeObserver(() => document.getElementById(id)?.scrollIntoView({ behavior: "instant" }));
    const stop = () => {
      observer.disconnect();
      clearTimeout(timer);
      takeOver.forEach((e) => window.removeEventListener(e, stop));
    };
    const timer = setTimeout(stop, 3000);
    takeOver.forEach((e) => window.addEventListener(e, stop, { passive: true }));
    observer.observe(document.body);
    return stop;
  }, []);
  return null;
}
