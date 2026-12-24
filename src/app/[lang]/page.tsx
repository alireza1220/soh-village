import Link from "next/link";
import { notFound } from "next/navigation";
import "@/styles/home.css";
import "@/styles/news.css";
import { Credit } from "@/components/credit";
import { Arrow } from "@/components/icons";
import { VillageMap } from "@/components/map";
import { PhotoFrame } from "@/components/photo-frame";
import { LatestAds } from "@/components/home/latest-ads";
import { HomeFeatured } from "@/components/news/home-featured";
import { HomeLatest } from "@/components/news/home-latest";
import { HomeNews } from "@/components/news/home-news";
import { HomeUrgent } from "@/components/news/home-urgent";
import { SectionMark } from "@/components/section-mark";
import {
  entriesLabel, entryCount, findCard, hc, photoOf, planCards, statusLabel, yearRows,
} from "@/lib/home-content";
import { hasLocale, type L } from "@/lib/i18n";
import { illustrationFor, illustrationSrc } from "@/lib/illustrations";
import { resolveNav } from "@/lib/nav";
import { population, sectionBySlug, sections, siteName, stats } from "@/lib/site";
import { sourceLabel } from "@/lib/source-label";

const T = {
  headline: { fa: "سُه؛ روستای ما، پیوند ما", en: "Soh: our village, our connection" },
  lead: { fa: "سایت جامعه‌ی روستای سُه، اصفهان؛ برای اهالی، سُهی‌های دور از روستا و مسافران.", en: "The community website of Soh village, Isfahan: for residents, people from Soh elsewhere, and visitors." },
  news: { fa: "خبرهای روستا", en: "Village news" },
  visit: { fa: "راهنمای سفر", en: "Plan a visit" },
  share: { fa: "عکس یا خاطره‌ای دارید؟ مشارکت کنید", en: "Share a photo or memory" },
  quick: { fa: "دسترسی سریع", en: "Quick links" },
  illustration: { fa: "تصویرسازی", en: "Illustration" },
} satisfies Record<string, L>;

const QUICK = ["forum", "market", "map", "stores"];

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const href = (slug: string) => `/${lang}/${slug}`;
  const sec = (slug: string) => sectionBySlug(slug);
  const navItems = resolveNav(lang).flatMap((g) => g.items);
  const quick = QUICK.flatMap((slug) => navItems.find((i) => i.slug === slug) ?? []);

  // Only photos registered in photos.ts, so credit and licence are always known.
  const opening = photoOf("opening.jpg");

  // Discover cards: History, Sights, Traditions. History and Traditions use illustrations, so the hero photo is not repeated.
  const exploreCards = [
    { slug: "history", photo: undefined, ill: illustrationFor("history") },
    { slug: "tourism", photo: photoOf("karkas-mountain.jpg"), ill: undefined },
    { slug: "traditions", photo: undefined, ill: illustrationFor("tasua") },
  ].flatMap((d) => {
    const s = sec(d.slug);
    const src = d.photo ? `/photos/${d.photo.file}` : d.ill ? illustrationSrc(d.ill) : undefined;
    const alt = d.photo?.alt[lang] ?? d.ill?.alt[lang] ?? "";
    if (!s || !src) return [];
    return [{ slug: d.slug, title: s.title[lang], count: entriesLabel(entryCount(d.slug), lang), photo: d.photo, src, alt }];
  });

  // Traditions block: the Tasua account plus three rows (text restated from existing sourced entries in site.ts).
  const tasua = findCard("traditions", "Tasua palm carrying");
  const yearItems = yearRows.map((r) => ({
    id: r.id, big: r.big[lang], small: r.small[lang], title: r.title[lang], text: r.text[lang],
    source: r.source[lang], wordy: r.wordy,
    href: r.section === "population" ? "#population" : href(r.section),
  }));

  // Read-more cards: History, Words and dialect, Resources.
  const guide = [
    { slug: "history", chip: { fa: "تاریخ", en: "History" } },
    { slug: "words", chip: { fa: "زبان", en: "Language" } },
    { slug: "resources", chip: { fa: "منابع", en: "Sources" } },
  ];

  const max = Math.max(...population.map((p) => p.people));

  return (
    <>
      {/* URGENT NEWS: main priority, very top (renders nothing when none) */}
      <HomeUrgent lang={lang} />

      {/* OPENING: who the site is for, and the next step */}
      <section className="on-dark hm-intro" aria-labelledby="hm-intro-title">
        <div className="wrap hm-intro__grid">
          <div className="hm-intro__text">
            <h1 id="hm-intro-title">{T.headline[lang]}</h1>
            <p>{T.lead[lang]}</p>
            <div className="hm-intro__buttons">
              <Link href={href("news")} className="btn btn--light">{T.news[lang]}</Link>
              <Link href={href("tourism")} className="btn btn--ghost">{T.visit[lang]}</Link>
            </div>
            <Link href={href("contribute")} className="hm-intro__share">{T.share[lang]} <Arrow /></Link>
          </div>
          {opening && (
            <div className="hm-intro__photo">
              <PhotoFrame src={`/photos/${opening.file}`} optimize alt={opening.alt[lang]} sizes="(max-width: 899px) 100vw, 560px" lazy={false} />
              <p className="hm-intro__credit"><Credit p={opening} lang={lang} light /></p>
            </div>
          )}
        </div>
      </section>

      {/* QUICK LINKS */}
      <nav className="wrap hm-quick" aria-label={T.quick[lang]}>
        <ul>
          {quick.map((q) => (
            <li key={q.slug}><Link href={q.href}>{q.label} <Arrow /></Link></li>
          ))}
        </ul>
      </nav>

      {/* NEWS: the 3 newest posts, featured posts, upcoming events (each renders nothing when empty) */}
      <HomeLatest lang={lang} />
      <HomeFeatured lang={lang} />
      <HomeNews lang={lang} />

      {/* COMMUNITY: newest ads of the four boards, or one panel to post the first */}
      <LatestAds lang={lang} />

      {/* PLAN A VISIT */}
      <section className="section section--mist" aria-labelledby="hm-plan-title">
        <div className="wrap">
          <div className="hm-head">
            <h2 id="hm-plan-title" className="hm-display">{hc.planEyebrow[lang]}</h2>
          </div>
          <ul className="hm-plan">
            {planCards.map((c) => {
              const ill = c.ill ? illustrationFor(c.ill) : undefined;
              return (
                <li key={c.slug}>
                  <Link href={href(c.slug)} className="hm-row">
                    {ill ? (
                      <PhotoFrame className="hm-row__img" src={illustrationSrc(ill)} optimize alt="" sizes="(max-width: 1099px) 96px, 230px" />
                    ) : (
                      <span className="hm-row__img hm-row__mark" aria-hidden="true"><SectionMark slug={c.mark ?? c.slug} /></span>
                    )}
                    <span className="hm-row__text">
                      <span className="hm-row__title">{c.title[lang]}</span>
                      <span className="muted">{c.text[lang]}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="hm-actions">
            <Link href={href("tourism")} className="link-arrow">{hc.planViewAll[lang]} <Arrow /></Link>
          </div>
        </div>
      </section>

      {/* DISCOVER */}
      <section className="section" aria-labelledby="hm-explore-title">
        <div className="wrap">
          <div className="hm-head">
            <h2 id="hm-explore-title" className="hm-display">{hc.exploreEyebrow[lang]}</h2>
          </div>
          <ul className="hm-discover">
            {exploreCards.map((c) => (
              <li key={c.slug}>
                <Link href={href(c.slug)} className="hm-row">
                  <PhotoFrame className="hm-row__img" src={c.src} optimize alt={c.alt} sizes="(max-width: 767px) 130px, 400px" />
                  <span className="hm-row__text">
                    <span className="hm-row__title">{c.title}</span>
                    <span className="muted">{c.count}</span>
                  </span>
                </Link>
                <p className="hm-credit">{c.photo ? <Credit p={c.photo} lang={lang} /> : T.illustration[lang]}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* TRADITIONS AND SEASONS */}
      <section className="section section--mist" aria-labelledby="hm-year-title">
        <div className="wrap">
          <div className="hm-head">
            <p className="eyebrow">{hc.yearEyebrow[lang]}</p>
            <h2 id="hm-year-title" className="hm-display hm-section-h">{hc.yearTitle[lang]}</h2>
            <p className="muted hm-head__intro">{hc.yearIntro[lang]}</p>
          </div>
          <article className="hm-tasua">
            <h3>{tasua?.title[lang] ?? sec("traditions")?.title[lang]}</h3>
            <p>{tasua?.text[lang] ?? sec("traditions")?.intro[lang]}</p>
            {(tasua?.status || tasua?.source) && (
              <p className="hm-source">
                {statusLabel(tasua.status, lang) && <span className="tag">{statusLabel(tasua.status, lang)}</span>}
                {tasua.source && <span> {hc.sourceLabel[lang]}: {sourceLabel(tasua.source, lang)}</span>}
              </p>
            )}
            <Link href={href("traditions")} className="link-arrow">{hc.cardTraditions[lang]} <Arrow /></Link>
          </article>
          <ul className="hm-year__rows">
            {yearItems.map((r) => (
              <li key={r.id}>
                <Link href={r.href} className="navy-card hm-year__row">
                  <span className={`date-block${r.wordy ? " hm-date--word" : ""}`}>
                    <span className="date-block__big">{r.big}</span>
                    <span className="date-block__small">{r.small}</span>
                  </span>
                  <span className="navy-card__body">
                    <span className="navy-card__title">{r.title}</span>
                    <span className="navy-card__meta">{r.text}</span>
                    <span className="navy-card__source">{hc.sourceLabel[lang]}: {r.source}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* MAP + POPULATION */}
      <section className="section" aria-labelledby="hm-glance-title">
        <div className="wrap">
          <div className="hm-head">
            <p className="eyebrow">{hc.glanceEyebrow[lang]}</p>
            <h2 id="hm-glance-title" className="hm-display hm-section-h">{siteName[lang]}</h2>
          </div>
          <ul className="hm-stats">
            {stats.map((s) => (
              <li key={s.k.en}>
                <b>{s.v[lang]}</b>
                <span className="muted">{s.k[lang]}</span>
              </li>
            ))}
          </ul>
          <div className="split hm-glance">
            <div className="panel hm-glance__panel">
              <h3 className="hm-panel-h">{hc.mapTitle[lang]}</h3>
              <VillageMap lang={lang} />
            </div>
            <div className="panel hm-glance__panel" id="population">
              <h3 className="hm-panel-h">{hc.popTitle[lang]}</h3>
              <div className="hm-bars" role="img" aria-label={population.map((p) => `${p.year}: ${p.people}`).join(", ")}>
                {population.map((p) => (
                  <div key={p.year} className="hm-bar">
                    <div className="hm-bar__row"><b dir="ltr">{p.year}</b><span>{p.people} · {p.households} {hc.households[lang]}</span></div>
                    <div className="hm-bar__track"><div className="hm-bar__fill" style={{ width: `${Math.round((p.people / max) * 100)}%` }} /></div>
                  </div>
                ))}
              </div>
              <p className="hm-panel-note">{hc.popNote[lang]}</p>
            </div>
          </div>
        </div>
      </section>

      {/* READ MORE */}
      <section className="section section--mist" aria-labelledby="hm-guide-title">
        <div className="wrap">
          <div className="hm-head">
            <p className="eyebrow">{hc.guideEyebrow[lang]}</p>
            <h2 id="hm-guide-title" className="hm-display hm-section-h">{hc.guideTitle[lang]}</h2>
          </div>
          <ul className="hm-cards">
            {guide.map((g) => {
              const s = sec(g.slug);
              if (!s) return null;
              return (
                <li key={g.slug}>
                  <article className="post-card hm-card">
                    <div className="post-card__body">
                      <p className="post-card__meta"><span className="tag">{g.chip[lang]}</span></p>
                      <h3>{s.title[lang]}</h3>
                      <p>{s.intro[lang]}</p>
                      <Link href={href(g.slug)} className="link-arrow hm-card__more">{hc.readMore[lang]} <Arrow /></Link>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
          <div className="hm-actions">
            <Link href={href("references")} className="btn btn--dark">{hc.guideAll[lang]}</Link>
          </div>
          <nav aria-label={hc.allSections[lang]} className="hm-allsections">
            <p className="eyebrow">{hc.allSections[lang]}</p>
            <ul>
              {sections.map((s) => (
                <li key={s.slug}><Link href={href(s.slug)} className="chip hm-chip">{s.title[lang]}</Link></li>
              ))}
            </ul>
          </nav>
        </div>
      </section>

      {/* CTA BAND */}
      <section className="section section--action hm-cta" aria-labelledby="hm-cta-title">
        <div className="wrap hm-cta__inner">
          <div>
            <h2 id="hm-cta-title" className="hm-display">{hc.ctaTitle[lang]}</h2>
            <p>{hc.ctaText[lang]}</p>
          </div>
          <Link href={href("contribute")} className="btn btn--light">{hc.ctaButton[lang]}</Link>
        </div>
      </section>
    </>
  );
}
