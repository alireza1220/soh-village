import { personKey } from "@/lib/people-cards";
import "@/styles/pages.css";
import { notFound } from "next/navigation";
import Link from "next/link";
import { BlockBody, pageCard } from "@/components/blocks";
import { PageBlock, PageProvider, PageToc, UnitList, type CodeCard, type UnitItem } from "@/components/arrange/page";
import { PageBanner, bannerPhoto } from "@/components/page-banner";
import { PhotoStrip } from "@/components/photo-strip";
import { AddPlace } from "@/components/section-places";
import { MarketBoard } from "@/components/market-board";
import { AuthGate } from "@/components/auth-gate";
import { DialectActions } from "@/components/dialect/dialect-actions";
import { DialectClient } from "@/components/dialect/dialect-client";
import { getDialectPage } from "@/lib/dialect-list-server";
import { pageMetadata, sectionDescriptions } from "@/lib/search-metadata";
import { KeepHashInView } from "@/components/keep-hash-in-view";
import { ListingForm } from "@/components/listing-form";
import { MediaBlock } from "@/components/media-block";
import { RelatedPages } from "@/components/related-pages";
import { Arrow } from "@/components/icons";
import { illustrationFor } from "@/lib/illustrations";
import { photos } from "@/lib/photos";
import { BOARDS, isBoard } from "@/lib/boards";
import { hasLocale, locales } from "@/lib/i18n";
import { mediaFor, withoutPreviewed } from "@/lib/media";
import { sectionBySlug, sections, type Section } from "@/lib/site";
import { categoriesOf, codeCards, sectionUnits, type Layout, type Unit } from "@/lib/site-layout";
import { getPageSnapshot } from "@/lib/page-snapshot";
import { readBoard } from "@/lib/public-listings";

/** Services, boards and the short food page open with a short header, so the useful part is on the first screen. */
const COMPACT = new Set(["stay", "shop", "stores", "hospital", "banks", "market", "needs", "careers", "property", "food"]);
/** Long reading pages: the text opens the page and the photo band follows it. */
const PHOTOS_AFTER = new Set(["history", "traditions", "tourism"]);

const PART = {
  places: { fa: "جاهای دیگر", en: "More places" },
  media: { fa: "ویدیوها و پست‌ها", en: "Videos and posts" },
  dialect: { fa: "واژه‌ها و جمله‌ها", en: "Words and sentences" },
  book: { fa: "پیوند کتاب", en: "Book link" },
  board: { fa: "آگهی‌ها", en: "Ads" },
  form: { fa: "فرم آگهی", en: "Posting form" },
  related: { fa: "صفحه‌های مرتبط", en: "Related pages" },
};

/** The code cards this page needs: its own, and those admins ticked for it from other sections. */
function pageCards(s: Section, layout: Layout, lang: "fa" | "en"): CodeCard[] {
  return sections.flatMap((from) => codeCards(from.slug, from.blocks)
    .filter((c) => from.slug === s.slug || layout.placements[c.key]?.alsoIn.includes(s.slug))
    .map(c => pageCard(from.slug, s.slug, c, lang)));
}

export function generateStaticParams() {
  return locales.flatMap((lang) => sections.map((s) => ({ lang, section: s.slug })));
}

type SectionProps = PageProps<"/[lang]/[section]">;

async function dictionaryPage(searchParams: SectionProps["searchParams"]) {
  const { page } = await searchParams;
  if (page === undefined) return 1;
  if (typeof page !== "string" || !/^[1-9]\d{0,7}$/.test(page)) notFound();
  return Number(page);
}

export async function generateMetadata({ params, searchParams }: SectionProps) {
  const { lang, section } = await params;
  const s = sectionBySlug(section);
  if (!hasLocale(lang) || !s) return {};
  if (section !== "words") return pageMetadata(lang, `/${section}`, s.title[lang], (sectionDescriptions[section] ?? s.intro)[lang]);
  const page = await dictionaryPage(searchParams);
  const suffix = page === 1 ? "" : lang === "fa" ? `، صفحهٔ ${page.toLocaleString("fa-IR")}` : `, page ${page}`;
  return pageMetadata(lang, page === 1 ? "/words" : `/words?page=${page}`,
    (lang === "fa" ? "واژه‌نامهٔ سُهی" : "The Sohi dictionary") + suffix,
    lang === "fa" ? "واژه‌ها و جمله‌های گویش سُهی را با معنی فارسی یا انگلیسی بخوانید و جست‌وجو کنید."
      : "Look up Sohi words and sentences contributed by the Soh community, with meanings in Persian or English.");
}

export default async function SectionPage({ params, searchParams }: SectionProps) {
  const { lang, section } = await params;
  if (!hasLocale(lang)) notFound();
  const s = sectionBySlug(section);
  if (!s) notFound();
  const page = section === "words" ? await dictionaryPage(searchParams) : 1;
  const categories = categoriesOf(s.slug, s.blocks).map((c) => c.key);
  const board = isBoard(s.slug) ? s.slug : null;
  const [{ layout, places, blocks, uploaded }, initial, ads] = await Promise.all([
    getPageSnapshot(section, categories),
    section === "words" ? getDialectPage(page) : null,
    board ? readBoard(board) : null,
  ]);
  if (page > 1 && (initial?.status === "off" || (initial?.status === "ready" && !initial.items.length))) notFound();
  // Videos and posts as previews; a link in this section's own link list that is now a preview is not shown twice.
  const media = mediaFor(s.slug, lang, s.blocks);
  const kept = new Set(withoutPreviewed(s.blocks, media).flatMap((b) => (b.t === "links" ? b.items.map((l) => l.url) : [])));
  // Block keys come from the text in site.ts, before previewed links are taken out.
  const units: Unit[] = sectionUnits(s.slug, s.blocks).flatMap((u) => {
    if (u.block.t !== "links") return [u];
    const items = u.block.items.filter((l) => kept.has(l.url));
    // A headed group stays even when all its links became previews: it is also a photo category.
    return items.length || u.heading ? [{ ...u, block: { ...u.block, items } }] : [];
  });
  // Read before the photos: tourism's short orientation; the dialect page's introduction and way to help.
  const lead = s.slug === "tourism" ? units.filter((u) => s.blocks.indexOf(u.source) < 2) : s.slug === "words" ? units.filter((u) => u.source.t !== "links") : [];
  // The requests board shows its examples itself: inside the invitation while it is empty, under the ads after that.
  const examples = s.slug === "needs" ? s.blocks.find((b) => b.t === "tags") : undefined;
  const toItem = (u: Unit): UnitItem => u.block.t === "cards"
    ? { key: u.key, name: s.slug === "people" ? s.title : u.name, kind: "cards", heading: u.heading, tocLabel: u.source.t === "cards" ? u.source.tocLabel : undefined }
    : u.block.t === "links" && categories.includes(u.key)
      // the heading is drawn by UnitList, so the category's photos can sit under it
      ? { key: u.key, name: u.name, kind: "node", heading: u.heading, empty: u.block.items.length === 0, node: u.block.items.length > 0 && <BlockBody block={u.block} lang={lang} /> }
      : { key: u.key, name: u.name, kind: "node", node: <BlockBody block={u.block} heading={u.heading} lang={lang} /> };
  const main: UnitItem[] = [
    ...units.filter((u) => !lead.includes(u) && u.source !== examples).map(toItem),
    { key: `${s.slug}/_places`, name: s.slug === "people" ? { fa: "چهره‌های دیگر", en: "More people" } : PART.places, kind: "places" },
    ...(media.length > 0 ? [{ key: `${s.slug}/_media`, name: PART.media, kind: "media" as const, node: <MediaBlock section={s.slug} lang={lang} items={media} /> }] : []),
  ];
  const data = {
    page: s.slug,
    categories,
    containers: main.filter((u) => u.kind === "cards").map((u) => u.key),
    cards: pageCards(s, layout, lang),
    blocks,
    places: places.filter((p) => p.section === s.slug || layout.placements[personKey(p.id) ?? `p:${p.id}`]?.alsoIn.includes(s.slug)),
    noOwnPlaces: !!board,
  };
  const compact = COMPACT.has(s.slug);
  const words = s.slug === "words";
  const fa = lang === "fa";
  // A real photo of the section wins; else its illustration (labelled); else the region fallback photo.
  const hasOwnPhoto = photos.some((p) => p.section === s.slug);
  const illustration = hasOwnPhoto ? undefined : illustrationFor(s.slug);
  const photo = illustration || compact ? undefined : bannerPhoto(s.slug);
  // The banner uses the section's own first photo; PhotoStrip then skips it so it is not shown twice.
  const bannerIsSectionPhoto = !!photo && photo.section === s.slug;
  return (
    <PageProvider lang={lang} layout={layout} uploaded={uploaded} data={data}>
    <article className={words ? "dl-page" : undefined}>
      <PageBanner
        lang={lang}
        title={words ? (fa ? "واژه‌نامهٔ سُهی" : "The Sohi dictionary") : s.title[lang]}
        intro={words
          ? (fa ? "شما در سُه چه می‌گویید؟ واژه یا جمله‌ای را که از بزرگ‌ترها شنیده‌اید به یادگار بگذارید."
            : "How do you say it in Soh? Share a word or a sentence you grew up hearing.")
          : s.intro[lang]}
        photo={photo}
        illustration={compact ? undefined : illustration}
        compact={compact}
        crumbs={[{ label: lang === "fa" ? "خانه" : "Home", href: `/${lang}` }, { label: s.title[lang] }]}
      >
        {words && <DialectActions lang={lang} />}
      </PageBanner>
      {/* The words and sentences residents have added: near the top, before the photos and links. */}
      {words && initial && (
        <PageBlock lang={lang} block="words/_dialect" name={PART.dialect}>
          <div className="section section--tight dl-band">
            <div className="wrap"><DialectClient lang={lang} initial={initial} /></div>
          </div>
        </PageBlock>
      )}
      {/* Keep supporting references after the dictionary. */}
      <PageToc lang={lang} units={main.map((u) => ({ ...u, node: undefined }))} media={{ id: `media-${s.slug}`, title: PART.media }} />
      {lead.length > 0 && (
        <div className="section section--tight pg-lead-band">
          <div className="wrap pg-lead"><UnitList lang={lang} list="lead" units={lead.map(toItem)} /></div>
        </div>
      )}
      <PhotoStrip section={s.slug} lang={lang} skipFirst={bannerIsSectionPhoto} after={PHOTOS_AFTER.has(s.slug)}>
      <div className="section pg-content">
        <div className="wrap pg-layout">
          <div className="pg-main">
            {s.slug === "traditions" && (
              <PageBlock lang={lang} block="traditions/_book" name={PART.book}>
                <p>
                  <Link className="link-arrow" href={`/${lang}/book`}>
                    {lang === "fa" ? "کتاب «فرهنگ عامیانه مردم روستای سُه»" : "The book “Folk culture of the people of Soh”"} <Arrow />
                  </Link>
                </p>
              </PageBlock>
            )}
            {board && (
              <PageBlock lang={lang} block={`${s.slug}/_board`} name={PART.board}>
                <div className="pg-blocks">
                  {ads && <MarketBoard lang={lang} board={board} initial={ads} examples={examples} />}
                  <p className="brd-myads">
                    <Link className="link-arrow" href={`/${lang}/my`}>
                      {lang === "fa" ? "آگهی‌های من" : "My ads"} <Arrow />
                    </Link>
                  </p>
                  {main.some((u) => u.kind === "cards") && <h2 className="pg-h pg-h--guide">{lang === "fa" ? "راهنمای کارها در سُه" : "Guide to work in Soh"}</h2>}
                </div>
              </PageBlock>
            )}
            <div className="pg-blocks">
              <UnitList lang={lang} list="main" units={main} addPlace={board ? undefined : <AddPlace key="add-place" section={s.slug} lang={lang} />} />
            </div>
            {board && (
              <PageBlock lang={lang} block={`${s.slug}/_form`} name={PART.form}>
                <section className="pg-form" aria-labelledby="pg-form-title">
                  <h2 id="pg-form-title" className="pg-form__title">{BOARDS[board].formTitle[lang]}</h2>
                  <AuthGate lang={lang} reason="post" next={`/${lang}/${board}#pg-form-title`}>
                    <ListingForm board={board} lang={lang} />
                  </AuthGate>
                </section>
              </PageBlock>
            )}
          </div>
        </div>
      </div>
      </PhotoStrip>
      <PageBlock lang={lang} block={`${s.slug}/_related`} name={PART.related}>
        <RelatedPages lang={lang} section={s.slug} />
      </PageBlock>
      <KeepHashInView />
    </article>
    </PageProvider>
  );
}
