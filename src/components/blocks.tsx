import "@/styles/pages.css";
import Link from "next/link";
import { sectionBySlug, type Block, type Status } from "@/lib/site";
import { sourceLabel } from "@/lib/source-label";
import type { L, Locale } from "@/lib/i18n";
import { staticCardKey } from "@/lib/place-keys";
import { CARD_PLACES } from "@/lib/map-links";
import { CardPhotos } from "./card-photos";
import { ShowOnMap } from "./show-on-map";
import { Arrow } from "./icons";

type Cards = Extract<Block, { t: "cards" }>;
type CardItem = Cards["items"][number];
type Links = Extract<Block, { t: "links" }>;
/** A card list made mostly of short texts (English length) is drawn without boxes, the whole list alike. */
const SHORT = 170;

function slug(en: string) {
  return en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "item";
}

/** Stable ids for the card titles, shared by the "on this page" links. */
export function cardAnchors(blocks: Block[]): { id: string; title: L }[] {
  const anchors: { id: string; title: L }[] = [];
  for (const b of blocks) {
    if (b.t !== "cards") continue;
    for (const c of b.items) anchors.push({ id: `card-${anchors.length}-${slug(c.title.en)}`, title: c.label ?? c.title });
  }
  return anchors;
}

const statusText: Record<Status, { fa: string; en: string }> = {
  reported: { fa: "گزارش‌شده", en: "reported" },
  unverified: { fa: "تأییدنشده", en: "unverified" },
  family: { fa: "از خانواده", en: "from family" },
};

/** The "on this page" list in the order the cards are shown, split under the group headings. */
export function tocGroups(blocks: Block[]): { label?: L; items: { id: string; title: L }[] }[] {
  const anchors = cardAnchors(blocks);
  const out: { label?: L; items: { id: string; title: L }[] }[] = [];
  let n = 0;
  for (const b of blocks) {
    if (b.t !== "cards") continue;
    const own = b.items.map((c) => ({ c, a: anchors[n++] }));
    for (const g of grouped(own, b, (x) => x.c.title.en)) {
      const label = g.title ?? b.tocLabel;
      const items = g.items.map((x) => x.a);
      const last = out[out.length - 1];
      if (last && !last.label && !label) last.items.push(...items);
      else out.push({ label, items });
    }
  }
  return out;
}

/** Splits card entries by the block's `groups` (English titles); anything not named stays at the end. */
function grouped<T>(entries: T[], block: Cards, titleOf: (e: T) => string): { title?: L; items: T[] }[] {
  if (!block.groups) return [{ items: entries }];
  const out: { title?: L; items: T[] }[] = block.groups.map((g) => ({
    title: g.title,
    items: g.items.flatMap((t) => entries.filter((e) => titleOf(e) === t)),
  }));
  const named = new Set(block.groups.flatMap((g) => g.items));
  const rest = entries.filter((e) => !named.has(titleOf(e)));
  if (rest.length) out.push({ items: rest });
  return out.filter((g) => g.items.length > 0);
}

/** Splits a link list by the block's `groups` (host names); the group with no hosts takes the rest. */
function linkGroups(block: Links): { title?: L; items: Links["items"] }[] {
  const groups = block.groups;
  if (!groups) return [{ items: block.items }];
  const match = (url: string, hosts: string[]) => hosts.some((h) => hostOf(url) === h || hostOf(url).endsWith(`.${h}`));
  return groups
    .map((g) => ({
      title: g.title,
      items: block.items.filter((l) => (g.hosts.length ? match(l.url, g.hosts) : !groups.some((o) => match(l.url, o.hosts)))),
    }))
    .filter((g) => g.items.length > 0);
}

function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// Small decorative glyph (the shared icon set has no external-link icon).
function ExternalGlyph() {
  return (
    <svg className="pg-ext" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true" focusable="false">
      <path d="M8 16 17 7M9 7h8v8" />
    </svg>
  );
}

/** `section`: the section these blocks belong to. With it every card can show photos (with explanations) that admins attached to it. */
export function Blocks({ blocks, lang, section }: { blocks: Block[]; lang: Locale; section?: string }) {
  const anchors = cardAnchors(blocks);
  let card = 0;
  const renderCard = (c: CardItem, id: string, plain: boolean) => {
    const mapPlace = section ? CARD_PLACES[staticCardKey(section, c.title.en)] : undefined;
    return (
      <article key={id} id={id} className={`pg-card${plain ? " pg-card--plain" : ""}`}>
        <h3 className="pg-card__title">
          {(c.label ?? c.title)[lang]}
          {c.fa && lang === "en" && <span lang="fa" dir="rtl" className="pg-card__fa">{c.fa}</span>}
        </h3>
        <p className="pg-card__text">{c.text[lang]}</p>
        {mapPlace && <p className="pg-card__map"><ShowOnMap lang={lang} placeId={mapPlace} name={(c.label ?? c.title)[lang]} /></p>}
        {(c.status || c.source || c.href) && (
          <p className="pg-card__foot">
            {c.status && <span className={`chip chip-${c.status}`}>{statusText[c.status][lang]}</span>}
            {c.href ? (
              <a className="link" href={c.href} target="_blank" rel="noopener noreferrer">
                {c.source ? sourceLabel(c.source, lang) : c.href}
                <span className="sr-only">{lang === "fa" ? " (در زبانه‌ی جدید باز می‌شود)" : " (opens in a new tab)"}</span>
              </a>
            ) : c.source && sourceLabel(c.source, lang)}
          </p>
        )}
        {section && <CardPhotos section={section} placeKey={staticCardKey(section, c.title.en)} lang={lang} />}
      </article>
    );
  };
  return (
    <div className="pg-blocks">
      {blocks.map((b, i) => {
        switch (b.t) {
          case "p":
            return (
              <div key={i} className="pg-text">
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
            return <h2 key={i} className="pg-h">{b.text[lang]}</h2>;
          case "cards": {
            const own = b.items.map((c) => ({ c, id: anchors[card++]?.id ?? `card-${i}-${slug(c.title.en)}` }));
            const plain = b.items.filter((c) => c.text.en.length <= SHORT).length * 2 > b.items.length;
            return grouped(own, b, (x) => x.c.title.en).map((g, gi) => (
              <div key={`${i}-${gi}`} className="pg-group">
                {g.title && <h2 className="pg-h">{g.title[lang]}</h2>}
                <div className="pg-cards">{g.items.map((x) => renderCard(x.c, x.id, plain))}</div>
              </div>
            ));
          }
          case "tags":
            return (
              <div key={i} className="pg-tags">
                {b.label && <p className="pg-tags__label">{b.label[lang]}</p>}
                <ul className="pg-tags__list">
                  {b.items.map((t) => <li key={t.en} className="tag">{t[lang]}</li>)}
                </ul>
              </div>
            );
          case "links":
            return linkGroups(b).map((g, gi) => (
              <div key={`${i}-${gi}`} className="pg-group">
                {g.title && <h2 className="pg-h">{g.title[lang]}</h2>}
                <ul className="pg-links">
                  {g.items.map((l) => (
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
            ));
          case "dl":
            return (
              <dl key={i} className="pg-facts">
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
                <div key={i} className="pg-empty">
                  {b.empty && <p className="pg-p">{b.empty[lang]}</p>}
                  <Link className="btn btn--primary" href={`/${lang}/contribute`}>{lang === "fa" ? "کمک به افزودن واژه" : "Help add a word"}</Link>
                </div>
              );
            }
            return (
              <div key={i} className="pg-table" role="region" tabIndex={0} aria-label={lang === "fa" ? "جدول (به کنار بکشید)" : "Table (scrolls sideways)"}>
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
              <div key={i} className="notice pg-notice" role="note">
                <h3 className="pg-notice__title">{b.title[lang]}</h3>
                <ul className="pg-notice__list">
                  {b.items.map((it) => <li key={it.en}>{it[lang]}</li>)}
                </ul>
                {b.action && <p className="pg-notice__action"><Link className="btn btn--primary" href={`/${lang}/contact?topic=share`}>{b.action[lang]}</Link></p>}
              </div>
            );
        }
      })}
    </div>
  );
}
