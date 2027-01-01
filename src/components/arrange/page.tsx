"use client";
// The arrangeable parts of a page: blocks (UnitList, PageBlock), cards (CardList) and "on this page" (PageToc).
// The server renders each piece; here they are put in the saved order, hidden ones left out (admins see them dimmed).
import { Chevron } from "@/components/icons";
import { createContext, Fragment, useContext, useId, type ReactNode } from "react";
import "@/styles/pages.css";
import { personKey } from "@/lib/people-cards";
import { PeopleTools, PlaceAdmin, PlaceBody } from "@/components/section-places";
import type { L, Locale } from "@/lib/i18n";
import { placeKeyOf } from "@/lib/place-keys";
import { anchorOf, applyOrder, arrangeCards, isHiddenOn, isOnPage, moveCard, swapped, type Layout } from "@/lib/site-layout";
import { placeTitle, type SitePlace } from "@/lib/site-places";
import type { SitePhoto } from "@/lib/site-photos";
import { usePhotoPlaces } from "@/lib/use-photo-places";
import { CardScope, LayoutSeed, useSiteLayout } from "@/lib/use-site-layout";
import { useSitePlaces } from "@/lib/use-site-places";
import { CategoryPhotos, useCategoryPhotos } from "@/components/category-photos";
import { CardDrafts, usePendingDrafts } from "./card-drafts";
import { PageEditor, usePageEditing } from "./page-editor";
import { CardPlaces, HiddenMark, HideButton, MoveButtons, ShareButton, useLayoutSave } from "./tools";

/** A card written in the code that belongs on this page or could: its own section's, or one ticked for this page. */
export type CodeCard = { key: string; home: string; native: string | null; title: L; plain: boolean; person?: SitePlace; node: ReactNode };
type AnyCard = { key: string; home: string; native: string | null; title: L; plain: boolean; node?: ReactNode; place?: SitePlace };
export type PageData = {
  page: string;
  /** block keys that hold cards, in the code's order; "<page>/_places" is added */
  containers: string[];
  cards: CodeCard[];
  places: SitePlace[];
  /** card key -> block, every code card of the site */
  blocks: Record<string, string>;
  /** block keys that are photo categories */
  categories?: string[];
  /** admin places of this section are not listed on this page (the boards), only ones ticked for it */
  noOwnPlaces?: boolean;
};
export type UnitItem = { key: string; name: L; node?: ReactNode; kind: "node" | "cards" | "places" | "media"; heading?: L; tocLabel?: L; /** a category of links with no link left to show */ empty?: boolean };

const Page = createContext<PageData | null>(null);
export function PageProvider({ lang, layout, uploaded, data, children }: { lang: Locale; layout: Layout; uploaded: SitePhoto[]; data: PageData; children: ReactNode }) {
  return (
    <LayoutSeed layout={layout} uploaded={uploaded}>
      <CardScope.Provider value={data}>
        <Page.Provider value={data}>
          <CardDrafts><PageEditor lang={lang}>{children}</PageEditor></CardDrafts>
        </Page.Provider>
      </CardScope.Provider>
    </LayoutSeed>
  );
}

/** The cards of every block of this page, in order; hidden ones only for admins. */
function usePageCards(units: string[] = []) {
  const data = useContext(Page)!;
  const layout = useSiteLayout();
  const admin = usePageEditing();
  const all = useSitePlaces(data.places);
  const { page } = data;
  const fallback = `${page}/_places`;
  const titles = (p: SitePlace) => ({ fa: placeTitle(p, "fa"), en: placeTitle(p, "en") });
  const own: AnyCard[] = data.cards.filter(c => isOnPage(layout, c.key, c.home, page)).map(c => {
    const original = c.person;
    if (!original) return c;
    const place = all.find(p => p.id === original.id) ?? original;
    return { ...c, title: titles(place), place };
  });
  const places: AnyCard[] = all
    .filter(p => !personKey(p.id))
    .filter((p) => (p.section === page ? !data.noOwnPlaces : isOnPage(layout, placeKeyOf(p.id), p.section, page)))
    .map((p) => ({ key: placeKeyOf(p.id), home: p.section, native: null, title: titles(p), plain: false, place: p }));
  const shown = [...own, ...places].filter((c) => admin || !isHiddenOn(layout, c.key, page));
  const containers = data.containers.includes(fallback) ? data.containers : [...data.containers, fallback];
  return {
    page, admin, layout, fallback,
    lists: arrangeCards<AnyCard>(layout, containers, fallback, shown),
    /** blocks in the order they are on screen, for moving a card from one into the next */
    order: applyOrder(containers, (c) => c, layout.orders[`main|${page}`] ?? units),
  };
}

type CardMove = ReturnType<typeof moveCard>;

/** Moving between lists remounts the card, including closed editors and selected files.
 * A move within one list keeps the same keyed component and its drafts. */
function CardMoves({ lang, name, up, down, save }: {
  lang: Locale; name: string; up: CardMove; down: CardMove; save: ReturnType<typeof useLayoutSave>;
}) {
  const hint = useId();
  const pending = usePendingDrafts();
  // A cross-group move writes both the source and the destination list.
  const blocked = (move: CardMove) => pending && !!move && Object.keys(move).length > 1;
  const action = (move: CardMove) => !move || blocked(move) ? null : () => void save.order(move);
  const showHint = blocked(up) || blocked(down);
  return (
    <div className="pg-tools" role="group" aria-label={lang === "fa" ? `جابه‌جایی ${name}` : `Move ${name}`} aria-describedby={showHint ? hint : undefined}>
      <MoveButtons lang={lang} saving={save.saving} name={name} up={action(up)} down={action(down)} />
      {showHint && <span id={hint} className="field-hint" role="status">{lang === "fa"
        ? "برای جابه‌جایی کارت به گروه دیگر، ابتدا تغییرات را ذخیره یا پاک کنید و تا پایان بارگذاری عکس‌ها صبر کنید."
        : "To move this card to another group, save or discard its drafts and wait for any uploads to finish."}</span>}
    </div>
  );
}

function CardList({ lang, block, units }: { lang: Locale; block: string; units?: string[] }) {
  const { page, admin, layout, lists, order } = usePageCards(units);
  const save = useLayoutSave(lang);
  const { nameOf } = usePhotoPlaces();
  const list = lists.get(block) ?? [];
  return (
    <>
      {save.err && <p className="adm-msg adm-msg--bad" role="alert">{save.err}</p>}
      <div className="pg-cards" aria-busy={save.saving}>
        {list.map((c) => {
          const hidden = isHiddenOn(layout, c.key, page);
          const name = c.title[lang];
          const up = moveCard(lists, order, block, c.key, -1);
          const down = moveCard(lists, order, block, c.key, 1);
          const card = (
            <article id={anchorOf(c.key)} className={`pg-card${c.plain ? " pg-card--plain" : ""}`}>
              {admin && (hidden || c.home !== page) && (
                <p className="pg-marks">
                  {hidden && <HiddenMark lang={lang} />}
                  {c.home !== page && <span className="chip">{lang === "fa" ? "از صفحه‌ی " : "From "}{nameOf(c.home)[lang]}</span>}
                </p>
              )}
              <div className={hidden ? "pg-dim" : undefined}>{c.place ? <PlaceBody place={c.place} lang={lang} cardKey={c.key} /> : c.node}</div>
              {admin && c.place && c.home === "people" && <PeopleTools place={c.place} lang={lang} cardKey={c.key} />}
              <ShareButton lang={lang} anchor={anchorOf(c.key)} title={name} />
              {admin && (
                <div className="pg-tools">
                  <HideButton of="card" saving={save.saving} lang={lang} name={name} hidden={hidden} onClick={() => void save.show(c.key, c.home, { [page]: hidden })} />
                </div>
              )}
              {admin && (
                // one closed row per card; opening it also shows the card's photo tools (pages.css)
                <details className="pg-add pg-manage">
                  <summary>{lang === "fa" ? "مدیریت کارت (مدیر)" : "Manage card (admin)"}<span className="sr-only">: {name}</span></summary>
                  <CardMoves lang={lang} name={name} up={up} down={down} save={save} />
                  <CardPlaces lang={lang} cardKey={c.key} home={c.home} />
                  {c.place && !personKey(c.place.id) && <PlaceAdmin place={c.place} lang={lang} />}
                </details>
              )}
            </article>
          );
          return <CardDrafts key={c.key}>{card}</CardDrafts>;
        })}
      </div>
    </>
  );
}

/** One block with its admin bar. Visitors get the bare content (nothing when hidden). */
function Arranged({ lang, hidden, name, children, move, onHide }: { lang: Locale; hidden: boolean; name: string; children: ReactNode; move?: { up: (() => void) | null; down: (() => void) | null }; onHide: () => void }) {
  const admin = usePageEditing();
  if (!admin && hidden) return null;
  return (
    <div className={admin ? "pg-unit" : "contents"}>
      {admin && <div className="pg-tools pg-unit__bar">
        <span className="pg-unit__name">{name}</span>
        {hidden && <HiddenMark lang={lang} />}
        {move && <MoveButtons lang={lang} name={name} up={move.up} down={move.down} />}
        <HideButton of="unit" lang={lang} name={name} hidden={hidden} onClick={onHide} />
      </div>}
      <div className={hidden ? "pg-dim" : "contents"}>{children}</div>
    </div>
  );
}

/** A part of the page that can be hidden but has a fixed spot. */
export function PageBlock({ lang, block, name, children }: { lang: Locale; /** "<page>/_..." */ block: string; name: L; children: ReactNode }) {
  const save = useLayoutSave(lang);
  const page = block.split("/")[0];
  const hidden = isHiddenOn(save.layout, block, page);
  return <Arranged lang={lang} hidden={hidden} name={name[lang]} onHide={() => void save.show(block, page, { [page]: hidden })}>{children}</Arranged>;
}

/** Blocks that can be hidden and moved, saved as the list "<list>|<page>". */
export function UnitList({ lang, list, units, addPlace }: { lang: Locale; list: "lead" | "main"; units: UnitItem[]; /** the admin's "Add a place" form */ addPlace?: ReactNode }) {
  const keys = units.map((u) => u.key);
  const save = useLayoutSave(lang);
  const cards = usePageCards(list === "main" ? keys : []);
  const { page, admin } = cards;
  const photos = useCategoryPhotos();
  const ordered = applyOrder(units, (u) => u.key, save.layout.orders[`${list}|${page}`]);
  // Move past only what this viewer sees: an empty "More places" part renders nothing.
  const renders = (u: UnitItem) => {
    const count = cards.lists.get(u.key)?.length ?? 0;
    const pictures = photos.sets.get(u.key)?.length ?? 0;
    if (u.kind === "cards") return count > 0 || pictures > 0 || admin;
    if (u.empty) return pictures > 0 || admin;
    if (u.kind === "places") return count > 0 || (admin && !!addPlace);
    return true;
  };
  const visible = ordered.filter(renders);
  const move = (key: string, dir: -1 | 1) => {
    const other = visible[visible.findIndex((u) => u.key === key) + dir];
    if (!other) return null;
    const all = ordered.map((u) => u.key);
    return () => void save.order({ [`${list}|${page}`]: swapped(all, all.indexOf(key), all.indexOf(other.key)) });
  };
  return (
    <>
      {save.err && <p className="adm-msg adm-msg--bad" role="alert">{save.err}</p>}
      {visible.map((u) => {
        const hidden = isHiddenOn(save.layout, u.key, page);
        const count = cards.lists.get(u.key)?.length ?? 0;
        const sets = photos.sets.get(u.key);
        const pictures = sets?.length ? <CategoryPhotos lang={lang} category={u.key} sets={sets} all={photos.all} page={page} admin={admin} /> : null;
        let body: ReactNode = u.node;
        if (sets && u.kind === "node") {
          body = (
            <div className="pg-group">
              {u.heading && <h2 className="pg-h">{u.heading[lang]}</h2>}
              {pictures}
              {u.node}
            </div>
          );
        } else if (u.kind === "cards") {
          body = (
            <div className="pg-group">
              {u.heading && <h2 className="pg-h">{u.heading[lang]}</h2>}
              {pictures}
              <CardList lang={lang} block={u.key} units={keys} />
            </div>
          );
        } else if (u.kind === "places") {
          body = (
            <section className="pg-places" aria-label={u.name[lang]}>
              {count > 0 && <p className="eyebrow pg-eyebrow">{u.name[lang]}</p>}
              <CardList lang={lang} block={u.key} units={keys} />
              {admin && addPlace}
            </section>
          );
        }
        return (
          <Arranged key={u.key} lang={lang} hidden={hidden} name={u.name[lang]} move={{ up: move(u.key, -1), down: move(u.key, 1) }} onHide={() => void save.show(u.key, page, { [page]: hidden })}>
            {body}
          </Arranged>
        );
      })}
    </>
  );
}

/** "On this page", in the order and with the visibility the page has. Shown from four entries on. */
export function PageToc({ lang, units, media }: { lang: Locale; units: UnitItem[]; media: { id: string; title: L } }) {
  const { page, layout, lists } = usePageCards(units.map((u) => u.key));
  const groups: { label?: L; items: { id: string; title: L }[] }[] = [];
  let cards = 0;
  for (const u of applyOrder(units, (x) => x.key, layout.orders[`main|${page}`])) {
    if (isHiddenOn(layout, u.key, page)) continue;
    if (u.kind === "media") { groups.push({ items: [media] }); continue; }
    if (u.kind !== "cards" && u.kind !== "places") continue;
    const items = (lists.get(u.key) ?? [])
      .filter((c) => !isHiddenOn(layout, c.key, page) && !(u.kind === "places" && c.place && c.home !== "people"))
      .map((c) => ({ id: anchorOf(c.key), title: c.title }));
    if (!items.length) continue;
    cards += items.length;
    const label = u.heading ?? u.tocLabel;
    const last = groups[groups.length - 1];
    if (last && !last.label && !label) last.items.push(...items);
    else groups.push({ label, items });
  }
  if (cards < 4) return null;
  return (
    <nav className="wrap pg-toc" aria-labelledby="pg-toc-title">
      <details className="pg-toc__box">
      <summary id="pg-toc-title" className="pg-toc__summary">{lang === "fa" ? "در این صفحه" : "On this page"}<Chevron /></summary>
      {/* closed again before the jump, so the target does not move after it */}
      <ul className="pg-toc__list" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) e.currentTarget.closest("details")?.removeAttribute("open"); }}>
        {groups.map((g, i) => (
          <Fragment key={i}>
            {g.label && <li className="pg-toc__group">{g.label[lang]}</li>}
            {g.items.map((a) => <li key={a.id}><a href={`#${a.id}`}>{a.title[lang]}</a></li>)}
          </Fragment>
        ))}
      </ul>
      </details>
    </nav>
  );
}

/** The cards ticked for the home page (highlights): how many show, and the list. */
export function useHomeCards(lang: Locale) {
  const { lists, fallback } = usePageCards();
  const count = lists.get(fallback)?.length ?? 0;
  return { count, node: count > 0 ? <CardList lang={lang} block={fallback} /> : null };
}
