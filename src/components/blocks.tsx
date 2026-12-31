// The content of the blocks and cards written in site.ts. Order, hiding and the card frame: src/components/arrange/page.tsx.
import "@/styles/pages.css";
import Link from "next/link";
import { sectionBySlug, type Block } from "@/lib/site";
import { sourceLabel } from "@/lib/source-label";
import type { Locale } from "@/lib/i18n";
import type { CodeCard } from "./arrange/page";
import { personId } from "@/lib/people-cards";
import type { codeCards } from "@/lib/site-layout";
import { staticCardKey } from "@/lib/place-keys";
import { CARD_PLACES } from "@/lib/map-links";
import { hostOf } from "@/lib/site-layout";
import { CardPhotos } from "./card-photos";
import { ShowOnMap } from "./show-on-map";
import { Arrow } from "./icons";

type Cards = Extract<Block, { t: "cards" }>;
type CardItem = Cards["items"][number];
/** A card list made mostly of short texts (English length) is drawn without boxes, the whole list alike. */
const SHORT = 170;
export const isPlainList = (b: Cards) => b.items.filter((c) => c.text.en.length <= SHORT).length * 2 > b.items.length;

// Small decorative glyph (the shared icon set has no external-link icon).
function ExternalGlyph() {
  return (
    <svg className="pg-ext" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true" focusable="false">
      <path d="M8 16 17 7M9 7h8v8" />
    </svg>
  );
}

/** A built-in biography uses the same editor and photo set as new People cards.
 * The original English title determines its key only once, before any edits. */
export function pageCard(home: string, page: string, { key, unit, card }: ReturnType<typeof codeCards>[number], lang: Locale): CodeCard {
  const title = card.label ?? card.title;
  const base = { key, home, native: home === page ? unit.key : null, title };
  const id = personId(key);
  if (id) {
    return { ...base, plain: false, node: null, person: {
      id, section: home, titleFa: title.fa, titleEn: title.en, textFa: card.text.fa, textEn: card.text.en,
      source: card.source ?? null, status: null, createdAt: "",
    } };
  }
  return { ...base, plain: unit.source.t === "cards" && isPlainList(unit.source), node: <CardBody section={home} card={card} lang={lang} /> };
}

/** `section`: the card's own section; its photos (with explanations) are attached there, wherever the card is shown. */
export function CardBody({ section, card: c, lang }: { section: string; card: CardItem; lang: Locale }) {
  const mapPlace = CARD_PLACES[staticCardKey(section, c.title.en)];
  return (
    <>
      <h3 className="pg-card__title">
        {(c.label ?? c.title)[lang]}
        {c.fa && lang === "en" && <span lang="fa" dir="rtl" className="pg-card__fa">{c.fa}</span>}
      </h3>
      {c.text[lang] && <p className="pg-card__text">{c.text[lang]}</p>}
      {mapPlace && <p className="pg-card__map"><ShowOnMap lang={lang} placeId={mapPlace} name={(c.label ?? c.title)[lang]} /></p>}
      {(c.source || c.href) && (
        <p className="pg-card__foot">
          {c.href ? (
            <a className="link" href={c.href} target="_blank" rel="noopener noreferrer">
              {c.source ? sourceLabel(c.source, lang) : c.href}
              <span className="sr-only">{lang === "fa" ? " (در زبانه‌ی جدید باز می‌شود)" : " (opens in a new tab)"}</span>
            </a>
          ) : c.source && sourceLabel(c.source, lang)}
        </p>
      )}
      <CardPhotos section={section} placeKey={staticCardKey(section, c.title.en)} lang={lang} />
    </>
  );
}

/** One block that is not a card list. `heading`: the group title of a grouped link list. */
export function BlockBody({ block: b, heading, lang }: { block: Exclude<Block, Cards>; heading?: { fa: string; en: string }; lang: Locale }) {
  switch (b.t) {
    case "p":
      return (
        <div className="pg-text">
          <p className="pg-p">{b.text[lang]}</p>
          {b.more && (
            <p className="pg-more">
              {b.more.map((slug) => (
                <Link key={slug} className="link-arrow" href={`/${lang}/${slug}`}>{sectionBySlug(slug)?.title[lang]} <Arrow /></Link>
              ))}
            </p>
          )}
        </div>
      );
    case "h":
      return <h2 className="pg-h">{b.text[lang]}</h2>;
    case "tags":
      return (
        <div className="pg-tags">
          {b.label && <p className="pg-tags__label">{b.label[lang]}</p>}
          <ul className="pg-tags__list">
            {b.items.map((t) => <li key={t.en} className="tag">{t[lang]}</li>)}
          </ul>
        </div>
      );
    case "links":
      return (
        <div className="pg-group">
          {heading && <h2 className="pg-h">{heading[lang]}</h2>}
          <ul className="pg-links">
            {b.items.map((l) => (
              <li key={l.url}>
                <a className="pg-link" href={l.url} target="_blank" rel="noopener noreferrer">
                  <span className="pg-link__body">
                    <span className="pg-link__name">{l.name[lang]}</span>
                    <span className="pg-link__note">{l.note[lang]}</span>
                    <span className="pg-link__host" dir="ltr">{hostOf(l.url)}</span>
                  </span>
                  <ExternalGlyph />
                  <span className="sr-only">{lang === "fa" ? "(در زبانه‌ی جدید باز می‌شود)" : "(opens in a new tab)"}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      );
    case "dl":
      return (
        <dl className="pg-facts">
          {b.items.map((d) => (
            <div key={d.k.en} className="navy-card pg-fact">
              <dt className="pg-fact__k">{d.k[lang]}</dt>
              <dd className="pg-fact__v">{d.v[lang]}</dd>
            </div>
          ))}
        </dl>
      );
    case "table":
      // An empty table (the dictionary before its first word) is a short note with a way to help.
      if (b.rows.length === 0) {
        return (
          <div className="pg-empty">
            {b.empty && <p className="pg-p">{b.empty[lang]}</p>}
            <Link className="btn btn--primary" href={`/${lang}/contribute`}>{lang === "fa" ? "کمک به افزودن واژه" : "Help add a word"}</Link>
          </div>
        );
      }
      return (
        <div className="pg-table" role="region" tabIndex={0} aria-label={lang === "fa" ? "جدول (به کنار بکشید)" : "Table (scrolls sideways)"}>
          <table className="table">
            <thead>
              <tr>{b.head.map((h) => <th key={h.en} scope="col">{h[lang]}</th>)}</tr>
            </thead>
            <tbody>
              {b.rows.map((r, ri) => (
                <tr key={ri}>{r.map((c, ci) => <td key={ci}>{c[lang]}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "notice":
      return (
        <div className="notice pg-notice" role="note">
          <h3 className="pg-notice__title">{b.title[lang]}</h3>
          <ul className="pg-notice__list">
            {b.items.map((it) => <li key={it.en}>{it[lang]}</li>)}
          </ul>
          {b.action && <p className="pg-notice__action"><Link className="btn btn--primary" href={`/${lang}/contact?topic=share`}>{b.action[lang]}</Link></p>}
        </div>
      );
  }
}
