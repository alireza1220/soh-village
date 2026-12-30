"use client";
import Link from "next/link";
import { Arrow } from "@/components/icons";
import { BOARD_IDS, BOARDS, categoryLabel, typeLabel, type BoardId } from "@/lib/boards";
import type { L, Locale } from "@/lib/i18n";
import { PhotoFrame } from "@/components/photo-frame";
import { SellerRibbon } from "@/components/seller-ribbon";
import { useFormHidden } from "@/lib/use-site-layout";
import { useLatestListings } from "@/lib/use-latest-listings";

const T = {
  eyebrow: { fa: "آگهی‌ها", en: "Ads" },
  title: { fa: "آگهی‌های روستا", en: "Village ads" },
  intro: { fa: "تازه‌ترین آگهی‌های بازارچه، نیازمندی‌ها، فرصت‌های شغلی و ملک. روی هر آگهی بزنید تا کامل ببینید.", en: "The newest ads from the market, needs, careers and property boards. Open one to see it in full." },
  loading: { fa: "در حال بارگذاری آگهی‌ها…", en: "Loading ads…" },
  none: { fa: "هنوز آگهی‌ای نیست. اولین نفر باشید.", en: "No ads yet. Be the first to post." },
  all: { fa: "همه‌ی آگهی‌ها در", en: "See all in" },
  post: { fa: "آگهی بگذارید", en: "Post an ad" },
  strip: { fa: "تازه‌ترین آگهی‌های", en: "Newest ads in" },
} satisfies Record<string, L>;

const ORDER: BoardId[] = ["market", "needs", "careers", "property"];

/** Home preview of the newest ads of the four boards. With no ads to show (or none loaded), one panel offers the four boards and a way to post to each. */
export function LatestAds({ lang }: { lang: Locale }) {
  const { ads, status } = useLatestListings();
  const formHidden = useFormHidden();
  const loading = status === "loading";
  const boards = ORDER.filter((b) => BOARD_IDS.includes(b));
  const hasAds = status === "ready" && boards.some((b) => ads[b].length > 0);
  return (
    <section className="section hm-ads" aria-labelledby="hm-ads-title">
      <div className="wrap">
        <div className="hm-head">
          <p className="eyebrow">{T.eyebrow[lang]}</p>
          <h2 id="hm-ads-title" className="hm-display hm-section-h">{T.title[lang]}</h2>
          {hasAds && <p className="muted hm-head__intro">{T.intro[lang]}</p>}
          {status === "ready" && !hasAds && <p className="muted hm-head__intro">{T.none[lang]}</p>}
        </div>
        {loading && <p className="sr-only" role="status">{T.loading[lang]}</p>}
        {loading && <div className="hm-boards hm-boards--wait" aria-hidden="true" />}
        {!loading && !hasAds && (
          <ul className="hm-boards">
            {boards.map((b) => (
              <li key={b}>
                <Link href={`/${lang}/${b}`} className="hm-boards__name">{BOARDS[b].title[lang]} <Arrow /></Link>
                {!formHidden(b) && <Link href={`/${lang}/${b}#pg-form-title`} className="link-arrow">{T.post[lang]}<span className="sr-only"> {BOARDS[b].title[lang]}</span> <Arrow /></Link>}
              </li>
            ))}
          </ul>
        )}
        {hasAds && boards.map((b) => {
          const cfg = BOARDS[b];
          const list = ads[b];
          const hid = `hm-latest-${b}`;
          const base = `/${lang}/${b}`;
          return (
            <div key={b} className="hm-lb">
              <div className="hm-lb__head">
                <h3 id={hid} className="hm-panel-h">{cfg.title[lang]}</h3>
                <Link href={base} className="link-arrow">{T.all[lang]} {cfg.title[lang]} <Arrow /></Link>
              </div>
              {list.length === 0 ? (
                <p className="hm-lb__none">
                  {T.none[lang]}{" "}
                  {!formHidden(b) && <Link href={`${base}#pg-form-title`} className="link-arrow">{T.post[lang]}<span className="sr-only"> {cfg.title[lang]}</span> <Arrow /></Link>}
                </p>
              ) : (
                <>
                  <ul className="hm-lb__strip" aria-labelledby={hid}>
                    {list.map((a) => {
                      const meta = [a.price, a.area].filter(Boolean).join(" · ");
                      return (
                        <li key={a.id} className="hm-ad">
                          <Link href={`${base}#ad=${a.id}`} className="hm-ad__link">
                            <SellerRibbon verified={a.verified} lang={lang} className="hm-ad__ribbon" />
                            {a.thumb ? (
                              <PhotoFrame className="hm-ad__img" src={a.thumb} alt="" />
                            ) : (
                              <span className="hm-ad__ph" aria-hidden="true">
                                <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12.5V4h8.5L21 13.5 13.5 21z" /><circle cx="7.5" cy="8.5" r="1.2" /></svg>
                              </span>
                            )}
                            <span className="hm-ad__body">
                              <span className="hm-ad__chips">
                                <span className="chip">{typeLabel(b, a.type, lang)}</span>
                                <span className="chip">{categoryLabel(b, a.category, lang, true)}</span>
                              </span>
                              <bdi dir="auto" className="hm-ad__title">{a.title}</bdi>
                              {meta && <bdi dir="auto" className="muted hm-ad__meta">{meta}</bdi>}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                  {!formHidden(b) && <p className="hm-lb__more">
                    <Link href={`${base}#pg-form-title`} className="link-arrow">{T.post[lang]}<span className="sr-only"> {cfg.title[lang]}</span> <Arrow /></Link>
                  </p>}
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
