"use client";
// "Full screen" for the map: the whole map section covers the window (CSS, so it also works on iPhone, where
// Safari has no full-screen mode for page parts). Escape leaves it; the page behind cannot be scrolled or tabbed into.
import { useEffect, useState, type RefObject } from "react";

export function useFullScreen(box: RefObject<HTMLElement | null>) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!full || !el) return;
    const scrollY = window.scrollY;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    // Everything outside the map section is switched off while it is covered.
    const off: Element[] = [];
    for (let node: Element = el; node !== document.body && node.parentElement; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling !== node && !sibling.hasAttribute("inert")) { sibling.setAttribute("inert", ""); off.push(sibling); }
      }
    }
    const onKey = (e: KeyboardEvent) => {
      // An open popup or question takes its own Escape first.
      if (e.key === "Escape" && !e.defaultPrevented && !el.querySelector("dialog[open]")) setFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      off.forEach((n) => n.removeAttribute("inert"));
      root.style.overflow = overflow;
      window.scrollTo({ top: scrollY, behavior: "instant" });
    };
  }, [full, box]);
  return [full, setFull] as const;
}
