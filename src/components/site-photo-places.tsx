"use client";
// Admin-only: "Show this picture in". One checkbox per place, ticked = visible there. It changes the same single row everywhere.
import { useState } from "react";
import type { Locale } from "@/lib/i18n";
import { adminCall } from "@/components/admin/admin-api";
import { errorText } from "@/lib/api-errors";
import { groupKey, placementsFromTicks, showsIn, showsOnCard, type SitePhoto } from "@/lib/site-photos";
import { categoryList } from "@/lib/site-layout";
import { reloadSiteLayout, useCardScope, useSiteLayout } from "@/lib/use-site-layout";
import { usePhotoPlaces } from "@/lib/use-photo-places";
import { reloadSitePhotos } from "@/lib/use-site-photos";
import { useCardDraft, usePendingDrafts } from "./arrange/card-drafts";

const T = {
  title: { fa: "نمایش این عکس در", en: "Show this picture in" },
  own: { fa: "(صفحه‌ی خودش)", en: "(its own page)" },
  hint: { fa: "تیک‌خورده یعنی در آن‌جا دیده می‌شود. برداشتن تیک عکس را حذف نمی‌کند. عکسی که از صفحه‌ی خودش پنهان شده، همان‌جا فقط برای مدیر دیده می‌شود تا دوباره آن را برگرداند. اگر تیک همین صفحه‌ای را که در آن هستید بردارید، دوباره از صفحه‌ی خودِ عکس تیک بزنید. برداشتن تیک فقط عکس را از صفحه‌ها برمی‌دارد و آن را خصوصی نمی‌کند (فایل با نشانی‌اش هنوز در دسترس است). برای برداشتن کامل عکس از سایت، آن را حذف کنید.", en: "Ticked = visible there. Unticking does not delete the photo. A photo hidden from its own page stays visible there to admins only, so it can be brought back. If you untick the page you are on, tick it again from the photo's own page. Unticking only removes the photo from pages, it does not make it private (the file can still be reached by its address). To take a photo offline, delete it." },
  catHint: { fa: "زیر نام هر صفحه دسته‌های آن است. عکسِ دسته‌دار روی آن صفحه زیر همان عنوان نشان داده می‌شود (نه در عکس‌های بالای صفحه و نه داخل جعبه). برداشتن تیک صفحه عکس را آن‌جا پنهان می‌کند ولی دسته‌ها می‌مانند. دسته برای همه‌ی عکس‌های این رویداد است.", en: "Under a page are its categories. On that page, a picture with a category shows under that heading (no longer in the top photos or inside its card). Unticking a page hides it there but keeps its categories. A category holds all photos of the event." },
  all: { fa: "همین جاها برای همه‌ی عکس‌های این رویداد", en: "Apply these places to all photos of this event" },
  save: { fa: "ذخیره‌ی جاهای نمایش", en: "Save places" },
  saving: { fa: "در حال ذخیره…", en: "Saving…" },
  saved: { fa: "ذخیره شد.", en: "Saved." },
  discard: { fa: "کنار گذاشتن تغییرات", en: "Discard changes" },
  pending: { fa: "پیش از جابه‌جایی عکس، تغییرات دیگر این مجموعه را ذخیره کنید یا کنار بگذارید.", en: "Save or discard the other edits to this photo set before moving it." },
};

export function SitePhotoPlaces({ lang, photo, count }: { lang: Locale; photo: SitePhoto; count: number }) {
  const { places } = usePhotoPlaces();
  const layout = useSiteLayout();
  const page = useCardScope()?.page;
  const [draft, setDraft] = useState<Record<string, boolean>>({}); // pages clicked; the rest follow what is saved
  const [catDraft, setCatDraft] = useState<Record<string, boolean>>({});
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  // pages that show the photo's card: the photo is on the card there without a tick of its own
  const cardPages = photo.placeKey ? [photo.section, ...(layout.placements[photo.placeKey]?.alsoIn ?? [])] : [];
  const setKey = groupKey(photo);
  const saved = (category: string) => !!layout.orders[categoryList(category)]?.includes(setKey);
  const inCategory = (category: string) => catDraft[category] ?? saved(category);
  const pageCats = (slug: string) => places?.find((p) => p.slug === slug)?.categories ?? [];
  const visible = (slug: string, inGroup: boolean) => !photo.hiddenIn.includes(slug) &&
    (inGroup || (cardPages.includes(slug) ? showsOnCard(photo, slug) : showsIn(photo, slug)));
  const dirty = (count > 1 && all) || Object.entries(catDraft).some(([key, on]) => on !== saved(key)) ||
    Object.entries(draft).some(([slug, on]) => on !== visible(slug, pageCats(slug).some(c => saved(c.key))));
  useCardDraft(dirty, busy);
  const otherEdits = usePendingDrafts(dirty || busy);
  const relocating = page && (pageCats(page).some(c => inCategory(c.key) !== saved(c.key)) ||
    (page !== photo.section && draft[page] === false));
  const blocked = !!relocating && otherEdits;
  if (!places) return null;
  const offered = places.map((p) => p.slug);
  // Unticking a page hides the photo there but keeps its categories, so ticking it again puts it back under the same headings.
  const ticked = new Set(offered.filter((x) => {
    if (draft[x] !== undefined) return draft[x];
    const cats = pageCats(x).filter((c) => inCategory(c.key));
    // a category just ticked shows the photo there, even where it was hidden
    if (cats.some((c) => !saved(c.key))) return true;
    return visible(x, cats.length > 0);
  }));

  const toggle = (slug: string, on: boolean) => { setDraft((d) => ({ ...d, [slug]: on })); setOk(""); };
  const toggleCategory = (slug: string, category: string, on: boolean) => {
    // the page box follows its categories again
    setDraft((d) => Object.fromEntries(Object.entries(d).filter(([x]) => x !== slug)));
    setCatDraft((d) => ({ ...d, [category]: on })); setOk("");
  };
  const reset = () => {
    setDraft({}); setCatDraft({}); setAll(false); setErr(""); setOk("");
  };
  const save = async () => {
    if (blocked || busy) return;
    setErr(""); setOk(""); setBusy(true);
    const wanted = places.flatMap((p) => (p.categories ?? []).map((c) => ({ page: p.slug, key: c.key, on: inCategory(c.key) })));
    // a page with a category shows the photo without a tick of its own, like a page that shows its card
    const there = [...cardPages, ...wanted.filter((w) => w.on).map((w) => w.page)];
    const changes = Object.fromEntries(wanted.filter((w) => w.on !== saved(w.key)).map((w) => [w.key, w.on]));
    let r = await adminCall("site-photos", { action: "update", id: photo.id, ...(all ? { scope: "set" } : {}), fields: placementsFromTicks(photo, offered, ticked, there) });
    if (r.ok && Object.keys(changes).length) r = await adminCall("layout", { action: "category", set: setKey, changes });
    await reloadSiteLayout();
    reloadSitePhotos();
    setBusy(false);
    if (!r.ok) { setErr(errorText(r.error, lang)); return; }
    reset(); setOk(T.saved[lang]);
  };

  return (
    <div className="pg-add__form adm">
      <fieldset className="pg-places-pick" disabled={busy}>
        <legend className="label">{T.title[lang]}</legend>
        <p className="field-hint">{T.hint[lang]}</p>
        <p className="field-hint">{T.catHint[lang]}</p>
        <div className="pg-places-pick__list">
          {places.map((p) => (
            <div key={p.slug}>
              <label>
                <input type="checkbox" checked={ticked.has(p.slug)} onChange={(e) => toggle(p.slug, e.target.checked)} />
                <span>{p.name[lang]}{p.slug === photo.section ? ` ${T.own[lang]}` : ""}</span>
              </label>
              {!!p.categories?.length && (
                <div className="pg-places-pick__cats" role="group" aria-label={p.name[lang]}>
                  {p.categories.map((c) => (
                    <label key={c.key}>
                      <input type="checkbox" checked={inCategory(c.key)} onChange={(e) => toggleCategory(p.slug, c.key, e.target.checked)} />
                      <span>{c.name[lang]}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        {count > 1 && <label className="pg-add__own"><input type="checkbox" checked={all} onChange={(e) => { setAll(e.target.checked); setOk(""); }} /> <span>{T.all[lang]}</span></label>}
        <button type="button" className="btn btn--primary" disabled={blocked} onClick={() => void save()}>{busy ? T.saving[lang] : T.save[lang]}</button>
        {blocked && <p className="field-hint" role="status">{T.pending[lang]}</p>}
        {dirty && <button type="button" className="btn" onClick={reset}>{T.discard[lang]}</button>}
      </fieldset>
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      <p className="adm-msg" role="status" aria-live="polite">{ok}</p>
    </div>
  );
}
