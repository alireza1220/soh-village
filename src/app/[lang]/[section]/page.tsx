import "@/styles/pages.css";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Blocks, cardAnchors, tocGroups } from "@/components/blocks";
import { PageBanner, bannerPhoto } from "@/components/page-banner";
import { PhotoStrip } from "@/components/photo-strip";
import { SectionPlaces } from "@/components/section-places";
import { MarketBoard } from "@/components/market-board";
import { AuthGate } from "@/components/auth-gate";
import { DialectClient } from "@/components/dialect/dialect-client";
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
import { sectionBySlug, sections } from "@/lib/site";

/** Services, boards and the short food page open with a short header, so the useful part is on the first screen. */
const COMPACT = new Set(["stay", "shop", "stores", "hospital", "banks", "market", "needs", "careers", "property", "food"]);
/** Long reading pages: the text opens the page and the photo band follows it. */
const PHOTOS_AFTER = new Set(["history", "traditions"]);

export function generateStaticParams() {
  return locales.flatMap((lang) => sections.map((s) => ({ lang, section: s.slug })));
}

async function Content({ params }: { params: PageProps<"/[lang]/[section]">["params"] }) {
  const { lang, section } = await params;
  if (!hasLocale(lang)) notFound();
  const s = sectionBySlug(section);
  if (!s) notFound();
  // Videos and posts as previews; a link in this section's own link list that is now a preview is not shown twice.
  const media = mediaFor(s.slug, lang, s.blocks);
  const blocks = withoutPreviewed(s.blocks, media);
  const anchors = cardAnchors(s.blocks);
  const board = isBoard(s.slug) ? s.slug : null;
  const hasToc = anchors.length >= 4;
  const toc = [...tocGroups(s.blocks), ...(media.length > 0 ? [{ label: undefined, items: [{ id: `media-${s.slug}`, title: { fa: "ویدیوها و پست‌ها", en: "Videos and posts" } }] }] : [])];
  const tocTitle = lang === "fa" ? "در این صفحه" : "On this page";
  const tocList = (
    <ul className="pg-toc__list">
      {toc.flatMap((group, i) => [
        ...(group.label ? [<li key={`g${i}`} className="pg-toc__group">{group.label[lang]}</li>] : []),
        ...group.items.map((a) => <li key={a.id}><a href={`#${a.id}`}>{a.title[lang]}</a></li>),
      ])}
    </ul>
  );
  // Read before the photos: tourism's short orientation; the dialect page's introduction and way to help.
  const lead = s.slug === "tourism" ? blocks.slice(0, 2) : s.slug === "words" ? blocks.filter((b) => b.t !== "links") : [];
  // The requests board shows its examples itself: inside the invitation while it is empty, under the ads after that.
  const examples = s.slug === "needs" ? blocks.find((b) => b.t === "tags") : undefined;
  const rest = blocks.filter((b) => !lead.includes(b) && b !== examples);
  const compact = COMPACT.has(s.slug);
  // A real photo of the section wins; else its illustration (labelled); else the region fallback photo.
  const hasOwnPhoto = photos.some((p) => p.section === s.slug);
  const illustration = hasOwnPhoto ? undefined : illustrationFor(s.slug);
  const photo = illustration || compact ? undefined : bannerPhoto(s.slug);
  // The banner uses the section's own first photo; PhotoStrip then skips it so it is not shown twice.
  const bannerIsSectionPhoto = !!photo && photo.section === s.slug;
  return (
    <article>
      <PageBanner
        lang={lang}
        title={s.title[lang]}
        intro={s.intro[lang]}
        photo={photo}
        illustration={compact ? undefined : illustration}
        compact={compact}
        crumbs={[{ label: lang === "fa" ? "خانه" : "Home", href: `/${lang}` }, { label: s.title[lang] }]}
      />
      {lead.length > 0 && (
        <div className="section section--tight pg-lead-band">
          <div className="wrap pg-lead"><Blocks blocks={lead} lang={lang} /></div>
        </div>
      )}
      {/* The words and sentences residents have added: near the top, before the photos and links. */}
      {s.slug === "words" && (
        <div className="section section--tight dl-band">
          <div className="wrap"><DialectClient lang={lang} /></div>
        </div>
      )}
      <PhotoStrip section={s.slug} lang={lang} skipFirst={bannerIsSectionPhoto} after={PHOTOS_AFTER.has(s.slug)}>
      <div className="section pg-content">
        <div className="wrap pg-layout">
          <div className="pg-main">
            {s.slug === "traditions" && (
              <p>
                <Link className="link-arrow" href={`/${lang}/book`}>
                  {lang === "fa" ? "کتاب «فرهنگ عامیانه مردم روستای سُه»" : "The book “Folk culture of the people of Soh”"} <Arrow />
                </Link>
              </p>
            )}
            {board && <MarketBoard lang={lang} board={board} examples={examples} />}
            {board && (
              <p className="brd-myads">
                <Link className="link-arrow" href={`/${lang}/my`}>
                  {lang === "fa" ? "آگهی‌های من" : "My ads"} <Arrow />
                </Link>
              </p>
            )}
            {board && hasToc && <h2 className="pg-h pg-h--guide">{lang === "fa" ? "راهنمای کارها در سُه" : "Guide to work in Soh"}</h2>}
            <Blocks blocks={rest} lang={lang} section={s.slug} />
            {!board && <SectionPlaces section={s.slug} lang={lang} />}
            <MediaBlock section={s.slug} lang={lang} items={media} />
            {board && (
              <section className="pg-form" aria-labelledby="pg-form-title">
                <h2 id="pg-form-title" className="pg-form__title">{BOARDS[board].formTitle[lang]}</h2>
                <AuthGate lang={lang} reason="post" next={`/${lang}/${board}#pg-form-title`}>
                  <ListingForm board={board} lang={lang} />
                </AuthGate>
              </section>
            )}
          </div>
        </div>
      </div>
      </PhotoStrip>
      {/* The contents list closes the page, as tags: readers get the content first. */}
      {hasToc && (
        <nav className="wrap pg-toc" aria-labelledby="pg-toc-title">
          <p id="pg-toc-title" className="eyebrow pg-eyebrow">{tocTitle}</p>
          {tocList}
        </nav>
      )}
      <RelatedPages lang={lang} section={s.slug} />
      <KeepHashInView />
    </article>
  );
}

export default function SectionPage({ params }: PageProps<"/[lang]/[section]">) {
  return (
    <Suspense fallback={<div className="pg-skeleton" aria-hidden="true" />}>
      <Content params={params} />
    </Suspense>
  );
}
