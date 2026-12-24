"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Arrow } from "@/components/icons";
import type { L, Locale } from "@/lib/i18n";
import { isUpcoming, postText, type PublicPost } from "@/lib/posts";
import { useLivePosts } from "@/lib/use-live-posts";
import { dateBlock, fmtPostDate, fmtPostTime, sortUpcoming } from "./news-common";

const T = {
  eyebrow: { fa: "تقویم", en: "Calendar" },
  title: { fa: "رویدادهای پیش رو", en: "Upcoming events" },
  all: { fa: "همه‌ی رویدادها و خبرها", en: "All events and news" },
} satisfies Record<string, L>;

/** Home section: the next 2 events (the newest news and blog posts have their own section, HomeLatest, below the hero). Renders nothing when no event is coming. */
export function HomeNews({ lang }: { lang: Locale }) {
  const { posts } = useLivePosts();
  const [now, setNow] = useState<number | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock is only known in the browser
  useEffect(() => { setNow(Date.now()); }, []);
  const upcoming = useMemo(
    () => (now === null ? [] : posts.filter((p) => isUpcoming(p, now)).sort(sortUpcoming).slice(0, 2)),
    [posts, now],
  );

  if (upcoming.length === 0) return null;
  const href = `/${lang}/news`;
  const link = (p: PublicPost) => `${href}#post=${p.id}`;
  return (
    <section className="section section--mist" aria-labelledby="hm-news-title">
      <div className="wrap">
        <div className="hm-head">
          <p className="eyebrow">{T.eyebrow[lang]}</p>
          <h2 id="hm-news-title" className="hm-display hm-section-h">{T.title[lang]}</h2>
        </div>
        <ul className="nw-list hm-news">
          {upcoming.map((p) => {
            const t = postText(p, lang);
            const d = dateBlock(p.eventAt!, lang);
            return (
              <li key={p.id}>
                <Link href={link(p)} className="nw-mini">
                  <span className="nw-date" aria-hidden="true"><b>{d.day}</b><span>{d.month}</span></span>
                  <span className="nw-mini__text">
                    <span className="nw-mini__title" dir="auto" lang={t.titleLang !== lang ? t.titleLang : undefined}>{t.title}</span>
                    <span className="muted">{fmtPostDate(p.eventAt!, lang)} · {fmtPostTime(p.eventAt!, lang)}{t.place ? <> · <span dir="auto" lang={t.placeLang !== lang ? t.placeLang : undefined}>{t.place}</span></> : null}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="hm-actions">
          <Link href={href} className="link-arrow">{T.all[lang]} <Arrow /></Link>
        </div>
      </div>
    </section>
  );
}
