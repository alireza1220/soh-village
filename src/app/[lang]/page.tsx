import { personKey } from "@/lib/people-cards";
import Link from "next/link";
import { notFound } from "next/navigation";
import "@/styles/home.css";
import "@/styles/news.css";
import { Credit } from "@/components/credit";
import { PageProvider, UnitList, type CodeCard, type UnitItem } from "@/components/arrange/page";
import { pageCard } from "@/components/blocks";
import { KeepHashInView } from "@/components/keep-hash-in-view";
import { Arrow } from "@/components/icons";
import { VillageMap } from "@/components/map";
import { PhotoFrame } from "@/components/photo-frame";
import { HeroSlides } from "@/components/home/hero-slides";
import { HomeHighlights } from "@/components/home/highlights";
import { LatestAds } from "@/components/home/latest-ads";
import { HomeFeatured } from "@/components/news/home-featured";
import { HomeLatest } from "@/components/news/home-latest";
import { HomeNews } from "@/components/news/home-news";
import { HomePostsProvider } from "@/components/news/home-posts";
import { HomeUrgent } from "@/components/news/home-urgent";
import { homePosts } from "@/components/news/news-common";
import { SectionMark } from "@/components/section-mark";
import {
  entriesLabel, entryCount, findCard, hc, heroFiles, photoOf, planCards, yearRows,
} from "@/lib/home-content";
import { hasLocale, type L } from "@/lib/i18n";
import { illustrationFor, illustrationSrc } from "@/lib/illustrations";
import { resolveNav } from "@/lib/nav";
import { pageMetadata } from "@/lib/search-metadata";
import { population, sectionBySlug, sections, siteName, stats } from "@/lib/site";
import { sourceLabel } from "@/lib/source-label";
import { codeCards, HOME_PAGE, visiblePages } from "@/lib/site-layout";
import { getNews } from "@/lib/posts-server";
import { getPageSnapshot } from "@/lib/page-snapshot";
import { readLatestListings } from "@/lib/public-listings";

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
const PART = {
  intro: { fa: "معرفی", en: "Introduction" },
  highlights: { fa: "برگزیده‌ها", en: "Highlights" },
  news: { fa: "تازه‌ترین خبرها", en: "Latest news" },
  featured: { fa: "مطالب ویژه", en: "Featured posts" },
  events: { fa: "رویدادها", en: "Events" },
  ads: { fa: "آگهی‌ها", en: "Latest ads" },
  glance: { fa: "نقشه و جمعیت", en: "Map and population" },
  guide: { fa: "بیشتر بخوانید", en: "Keep reading" },
} satisfies Record<string, L>;

export async function generateMetadata({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return pageMetadata(lang, "", siteName[lang], lang === "fa"
    ? "روستای سُه در استان اصفهان، تاریخ و دیدنی‌ها، چهره‌ها، خبرهای روستا و واژه‌نامهٔ گویش سُهی."
    : "Explore Soh village in Isfahan, Iran. Read about its history, landmarks, people and news, and look up words in the Sohi dictionary.");
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const href = (slug: string) => `/${lang}/${slug}`;
  const sec = (slug: string) => sectionBySlug(slug);
  const navItems = resolveNav(lang).flatMap((g) => g.items);
  const quick = QUICK.flatMap((slug) => navItems.find((i) => i.slug === slug) ?? []);

  // Shown in the big picture when no uploaded photo can be: photos registered in photos.ts, so credit and licence are always known.
  const heroFallback = heroFiles.flatMap((f) => photoOf(f) ?? []);

  // Discover cards: History, Sights, Traditions. History and Traditions use illustrations, so the hero photo is not repeated.
  const exploreCards = [
    { slug: "history", photo: undefined, ill: illustrationFor("history") },
    { slug: "tourism", photo: photoOf("soh-panorama.jpg"), ill: undefined },
    { slug: "traditions", photo: undefined, ill: illustrationFor("tasua") },
  ].flatMap((d) => {
    const s = sec(d.slug);
    const src = d.photo ? `/photos/${d.photo.file}` : d.ill ? illustrationSrc(d.ill) : undefined;
    const alt = d.photo?.alt[lang] ?? d.ill?.alt[lang] ?? "";
    if (!s || !src) return [];
    return [{ slug: d.slug, title: s.title[lang], count: entriesLabel(entryCount(d.slug), lang), photo: d.photo, src, alt }];
  });

  const [{ layout, places, blocks, uploaded }, ads, { posts, now }] = await Promise.all([
    getPageSnapshot(HOME_PAGE), readLatestListings(), getNews(),
  ]);
  // Names for the big picture, when a photo's caption has no short first line.
  const sectionTitles: Record<string, string> = { village: lang === "fa" ? "روستا" : "The village", ...Object.fromEntries(sections.map((s) => [s.slug, s.title[lang]])) };
  const cardTitles = Object.fromEntries([
    ...sections.flatMap((s) => codeCards(s.slug, s.blocks).map((c) => [c.key, (c.card.label ?? c.card.title)[lang]] as const)),
    ...places.map((p) => [personKey(p.id) ?? `p:${p.id}`, (lang === "fa" ? p.titleFa || p.titleEn : p.titleEn || p.titleFa)] as const),
  ]);
  // Cards an admin ticked for the home page.
  const cards: CodeCard[] = sections.flatMap((from) => codeCards(from.slug, from.blocks)
    .filter((c) => layout.placements[c.key]?.alsoIn.includes(HOME_PAGE))
    .map(c => pageCard(from.slug, HOME_PAGE, c, lang)));
  // Traditions block: the Tasua account plus three rows (text restated from existing sourced entries in site.ts).
  const tasua = findCard("traditions", "Tasua palm carrying");
  const tasuaCard = codeCards("traditions", sec("traditions")?.blocks ?? []).find((c) => c.card === tasua);
  // Hidden from the traditions page: its text is not repeated here either.
  const showTasua = !tasuaCard || visiblePages(layout, tasuaCard.key, "traditions", tasuaCard.unit.key).includes("traditions");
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

  // Every part below can be hidden and moved by admins (saved as "main|home"). The urgent banner stays on top.
  const units: UnitItem[] = [
    { key: "home/_intro", name: PART.intro, kind: "node", node: (
      <section className="on-dark hm-intro" aria-labelledby="hm-intro-title">
        <div className="wrap hm-intro__grid">
          <HeroSlides lang={lang} cardTitles={cardTitles} sectionTitles={sectionTitles} fallback={heroFallback} />
          <div className="hm-intro__text">
            <h1 id="hm-intro-title">{T.headline[lang]}</h1>
            <p>{T.lead[lang]}</p>
            <div className="hm-intro__buttons">
              <Link href={href("news")} className="btn btn--light">{T.news[lang]}</Link>
              <Link href={href("tourism")} className="btn btn--ghost">{T.visit[lang]}</Link>
            </div>
            <Link href={href("contribute")} className="hm-intro__share">{T.share[lang]} <Arrow /></Link>
          </div>
        </div>
      </section>
    ) },
    { key: "home/_quick", name: T.quick, kind: "node", node: (
      <nav className="wrap hm-quick" aria-label={T.quick[lang]}>
        <ul>
          {quick.map((q) => (
            <li key={q.slug}><Link href={q.href}>{q.label} <Arrow /></Link></li>
          ))}
        </ul>
      </nav>
    ) },
    { key: "home/_highlights", name: PART.highlights, kind: "node", node: (
      <HomeHighlights lang={lang} />
    ) },
    { key: "home/_news", name: PART.news, kind: "node", node: (
      <HomeLatest lang={lang} />
    ) },
    { key: "home/_featured", name: PART.featured, kind: "node", node: (
      <HomeFeatured lang={lang} />
    ) },
    { key: "home/_events", name: PART.events, kind: "node", node: (
      <HomeNews lang={lang} />
    ) },
    { key: "home/_ads", name: PART.ads, kind: "node", node: (
      <LatestAds lang={lang} initial={ads} />
    ) },
    { key: "home/_plan", name: hc.planEyebrow, kind: "node", node: (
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
    ) },
    { key: "home/_explore", name: hc.exploreEyebrow, kind: "node", node: (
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
    ) },
    { key: "home/_traditions", name: hc.yearTitle, kind: "node", node: (
      <section className="section section--mist" aria-labelledby="hm-year-title">
        <div className="wrap">
          <div className="hm-head">
            <p className="eyebrow">{hc.yearEyebrow[lang]}</p>
            <h2 id="hm-year-title" className="hm-display hm-section-h">{hc.yearTitle[lang]}</h2>
            <p className="muted hm-head__intro">{hc.yearIntro[lang]}</p>
          </div>
          {showTasua && (
          <article className="hm-tasua">
            <h3>{tasua?.title[lang] ?? sec("traditions")?.title[lang]}</h3>
            <p>{tasua?.text[lang] ?? sec("traditions")?.intro[lang]}</p>
            {tasua?.source && (
              <p className="hm-source">
                {tasua.source && <span> {hc.sourceLabel[lang]}: {sourceLabel(tasua.source, lang)}</span>}
              </p>
            )}
            <Link href={href("traditions")} className="link-arrow">{hc.cardTraditions[lang]} <Arrow /></Link>
          </article>
          )}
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
    ) },
    { key: "home/_glance", name: PART.glance, kind: "node", node: (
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
    ) },
    { key: "home/_guide", name: PART.guide, kind: "node", node: (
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
    ) },
    { key: "home/_cta", name: hc.ctaTitle, kind: "node", node: (
      <section className="section section--action hm-cta" aria-labelledby="hm-cta-title">
        <div className="wrap hm-cta__inner">
          <div>
            <h2 id="hm-cta-title" className="hm-display">{hc.ctaTitle[lang]}</h2>
            <p>{hc.ctaText[lang]}</p>
          </div>
          <Link href={href("contribute")} className="btn btn--light">{hc.ctaButton[lang]}</Link>
        </div>
      </section>
    ) },
  ];

  return (
    <PageProvider lang={lang} layout={layout} uploaded={uploaded} data={{ page: HOME_PAGE, containers: [], cards, blocks, places: places.filter((p) => layout.placements[personKey(p.id) ?? `p:${p.id}`]?.alsoIn.includes(HOME_PAGE)) }}>
      <HomePostsProvider initial={homePosts(posts ?? [], now)}>
        {/* URGENT NEWS: main priority, very top (renders nothing when none) */}
        <HomeUrgent lang={lang} />
        <UnitList lang={lang} list="main" units={units} />
      </HomePostsProvider>
      <KeepHashInView />
    </PageProvider>
  );
}
