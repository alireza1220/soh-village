"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Arrow } from "@/components/icons";
import { Markdown } from "@/components/markdown";
import { coverUrls } from "@/components/news/news-common";
import { PhotoFrame } from "@/components/photo-frame";
import { PhotoZoom } from "@/components/photo-zoom";
import { useSession } from "@/components/use-session";
import type { L, Locale } from "@/lib/i18n";
import { coverCaptionOf, postBodyImageUrl, postText, type PublicPost } from "@/lib/posts";
import { publicSupabase } from "@/lib/supabase";
import { fetchChapters } from "@/lib/use-live-posts";
import { useProfile } from "@/lib/use-profile";

const T = {
  contents: { fa: "فهرست", en: "Contents" },
  chapter: { fa: "فصل", en: "Chapter" },
  prev: { fa: "فصل پیشین", en: "Previous chapter" },
  next: { fa: "فصل بعد", en: "Next chapter" },
  turn: { fa: "ورق زدن فصل‌ها", en: "Turn chapters" },
  toTop: { fa: "بازگشت به فهرست", en: "Back to contents" },
  loading: { fa: "در حال بارگذاری…", en: "Loading…" },
  empty: { fa: "فصل‌های این کتاب هنوز اینجا گذاشته نشده‌اند. به‌زودی دوباره سر بزنید.", en: "The chapters of this book are not here yet. Please come back soon." },
  error: { fa: "بارگذاری نشد. دوباره تلاش کنید.", en: "Could not load. Please try again." },
  retry: { fa: "تلاش دوباره", en: "Try again" },
  // Shown in the reader's language when the text is only there in the other one.
  otherOnly: { fa: "این فصل هنوز فقط به انگلیسی نوشته شده است.", en: "This chapter is in Persian; there is no English version yet." },
  write: { fa: "نوشتن فصل در بخش مدیریت", en: "Write a chapter in the admin panel" },
} satisfies Record<string, L>;

const hashId = () => /^#chapter=([0-9a-f-]{36})$/i.exec(window.location.hash)?.[1].toLowerCase() ?? null;

export function BookClient({ lang }: { lang: Locale }) {
  const [chapters, setChapters] = useState<PublicPost[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  // Which chapter the address asks for; `turn` counts address changes so the same one can be scrolled to again.
  const [at, setAt] = useState<{ id: string | null; turn: number }>({ id: null, turn: 0 });
  const { session } = useSession();
  const { profile } = useProfile();
  const retry = useCallback(() => { setStatus("loading"); setAttempt((n) => n + 1); }, []);

  useEffect(() => {
    const sb = publicSupabase();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- env is only known in the browser
    if (!sb) { setStatus("ready"); return; }
    let live = true;
    fetchChapters(sb)
      .then((rows) => { if (live) { setChapters(rows); setStatus("ready"); } })
      // 400: the database has no chapters yet (before migration 020), which is simply an empty book.
      .catch((e: Error) => { if (live) setStatus(e.message === "400" ? "ready" : "error"); });
    return () => { live = false; };
  }, [attempt]);

  useEffect(() => {
    const read = () => {
      const id = hashId();
      // Another anchor on the page ("Back to contents", the skip link) keeps the open chapter.
      if (id || !window.location.hash) setAt((a) => ({ id, turn: a.turn + 1 }));
    };
    read();
    window.addEventListener("hashchange", read);
    window.addEventListener("popstate", read);
    return () => {
      window.removeEventListener("hashchange", read);
      window.removeEventListener("popstate", read);
    };
  }, []);

  const found = chapters.findIndex((c) => c.id === at.id);
  const index = found < 0 ? 0 : found;
  const shown = chapters[index];
  const shownId = shown?.id;

  // A chapter named in the address is brought to the top (also on arrival, once it has loaded).
  useEffect(() => {
    if (status !== "ready" || !at.id || at.id !== shownId) return;
    const raf = requestAnimationFrame(() => document.getElementById(`chapter=${shownId}`)?.scrollIntoView({ block: "start", behavior: "instant" }));
    return () => cancelAnimationFrame(raf);
  }, [status, at, shownId]);

  const num = (n: number | null) => (n === null ? "" : n.toLocaleString(lang === "fa" ? "fa-IR" : "en-US", { useGrouping: false }));
  const titleOf = (c: PublicPost) => {
    const t = postText(c, lang);
    return <span lang={t.titleLang} dir={t.titleLang === "fa" ? "rtl" : "ltr"}>{t.title}</span>;
  };

  const admin = !!session && profile?.role === "admin" && (
    <p className="bk-admin">
      <Link className="link-arrow" href={`/${lang}/admin#posts`}>{T.write[lang]} <Arrow /></Link>
    </p>
  );

  if (status === "loading") return <p className="nw-state" role="status">{T.loading[lang]}</p>;
  if (status === "error") {
    return (
      <div className="nw-state" role="alert">
        <p>{T.error[lang]}</p>
        <button type="button" className="btn btn--primary" onClick={retry}>{T.retry[lang]}</button>
      </div>
    );
  }
  if (!shown) return <div className="bk-empty"><p className="nw-state">{T.empty[lang]}</p>{admin}</div>;

  const t = postText(shown, lang);
  const cover = coverUrls(shown);
  const caption = coverCaptionOf(shown, lang);
  const sb = publicSupabase();
  const prev = chapters[index - 1];
  const next = chapters[index + 1];
  const turnLink = (c: PublicPost, label: string, side: "prev" | "next") => (
    <a className={`bk-turn__link bk-turn__link--${side}`} href={`#chapter=${c.id}`} rel={side}>
      <span className="bk-turn__label">{label}</span>
      <span className="bk-turn__title">{titleOf(c)}</span>
    </a>
  );

  return (
    <>
      {admin}
      <nav className="bk-toc" id="contents" aria-labelledby="bk-toc-title">
        <h2 id="bk-toc-title" className="bk-toc__title">{T.contents[lang]}</h2>
        <ol className="bk-toc__list">
          {chapters.map((c) => (
            <li key={c.id}>
              <a href={`#chapter=${c.id}`} aria-current={c.id === shown.id ? "true" : undefined}>
                <span className="bk-toc__no">{num(c.chapterNo)}</span>
                {titleOf(c)}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <article key={shown.id} className="bk-chapter" id={`chapter=${shown.id}`} aria-labelledby="bk-chapter-title">
        {shown.chapterNo !== null && <p className="bk-chapter__no">{T.chapter[lang]} {num(shown.chapterNo)}</p>}
        <h2 id="bk-chapter-title" className="bk-chapter__title" lang={t.titleLang} dir={t.titleLang === "fa" ? "rtl" : "ltr"}>{t.title}</h2>
        {t.fellBack && <p className="nw-hint bk-chapter__hint">{T.otherOnly[lang]}</p>}
        {cover && (
          <figure className="nw-figure">
            <PhotoZoom lang={lang} src={cover.full} alt={caption}><PhotoFrame className="nw-cover" src={cover.full} alt="" /></PhotoZoom>
            {caption && <figcaption className="nw-cap" dir="auto">{caption}</figcaption>}
          </figure>
        )}
        {t.body && <Markdown className="bk-text" text={t.body} lang={t.bodyLang} images={sb ? (name) => postBodyImageUrl(sb.url, shown.id, name) : undefined} />}
      </article>

      <nav className="bk-turn" aria-label={T.turn[lang]}>
        {prev && turnLink(prev, T.prev[lang], "prev")}
        {next && turnLink(next, T.next[lang], "next")}
      </nav>
      <p className="bk-back"><a className="link-arrow" href="#contents">{T.toTop[lang]}</a></p>
    </>
  );
}
