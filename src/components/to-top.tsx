"use client";
// "Back to top": appears after about two screens, and steps aside as soon as the footer is on screen so it never covers it.
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { Locale } from "@/lib/i18n";
import "@/styles/chrome.css";

export function ToTop({ lang }: { lang: Locale }) {
  const [show, setShow] = useState(false);
  const pathname = usePathname();
  useEffect(() => {
    const check = () => {
      const footer = document.querySelector(".site-footer");
      setShow(window.scrollY > window.innerHeight * 2 && (!footer || footer.getBoundingClientRect().top > window.innerHeight));
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, [pathname]);
  if (!show) return null;
  const toTop = () => {
    // the focus goes along, so keyboard and screen-reader users are at the top too
    document.getElementById("main")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };
  return (
    <button type="button" className="to-top" onClick={toTop} aria-label={lang === "fa" ? "بازگشت به بالای صفحه" : "Back to top"}>
      <span aria-hidden="true">↑</span>
      <span aria-hidden="true">{lang === "fa" ? "اول صفحه" : "Top"}</span>
    </button>
  );
}
