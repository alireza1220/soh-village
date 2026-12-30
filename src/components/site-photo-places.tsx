"use client";
// Admin-only: "Show this picture in". One checkbox per place, ticked = visible there. It changes the same single row everywhere.
import { useState } from "react";
import type { Locale } from "@/lib/i18n";
import { adminCall } from "@/components/admin/admin-api";
import { errorText } from "@/lib/api-errors";
import { placementsFromTicks, showsIn, showsOnCard, type SitePhoto } from "@/lib/site-photos";
import { useSiteLayout } from "@/lib/use-site-layout";
import { usePhotoPlaces } from "@/lib/use-photo-places";
import { reloadSitePhotos } from "@/lib/use-site-photos";

const T = {
  title: { fa: "نمایش این عکس در", en: "Show this picture in" },
  own: { fa: "(صفحه‌ی خودش)", en: "(its own page)" },
  hint: { fa: "تیک‌خورده یعنی در آن‌جا دیده می‌شود. برداشتن تیک عکس را حذف نمی‌کند. عکسی که از صفحه‌ی خودش پنهان شده، همان‌جا فقط برای مدیر دیده می‌شود تا دوباره آن را برگرداند. اگر تیک همین صفحه‌ای را که در آن هستید بردارید، دوباره از صفحه‌ی خودِ عکس تیک بزنید. برداشتن تیک فقط عکس را از صفحه‌ها برمی‌دارد و آن را خصوصی نمی‌کند (فایل با نشانی‌اش هنوز در دسترس است). برای برداشتن کامل عکس از سایت، آن را حذف کنید.", en: "Ticked = visible there. Unticking does not delete the photo. A photo hidden from its own page stays visible there to admins only, so it can be brought back. If you untick the page you are on, tick it again from the photo's own page. Unticking only removes the photo from pages, it does not make it private (the file can still be reached by its address). To take a photo offline, delete it." },
  all: { fa: "همین جاها برای همه‌ی عکس‌های این رویداد", en: "Apply these places to all photos of this event" },
  save: { fa: "ذخیره‌ی جاهای نمایش", en: "Save places" },
  saving: { fa: "در حال ذخیره…", en: "Saving…" },
  saved: { fa: "ذخیره شد.", en: "Saved." },
};

export function SitePhotoPlaces({ lang, photo, count }: { lang: Locale; photo: SitePhoto; count: number }) {
  const { places } = usePhotoPlaces();
  const layout = useSiteLayout();
  const [draft, setDraft] = useState<Set<string> | null>(null); // null = follow what is saved
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  if (!places) return null;
  const offered = places.map((p) => p.slug);
  // pages that show the photo's card: the photo is on the card there without a tick of its own
  const cardPages = photo.placeKey ? [photo.section, ...(layout.placements[photo.placeKey]?.alsoIn ?? [])] : [];
  const ticked = draft ?? new Set(offered.filter((x) => (cardPages.includes(x) ? showsOnCard(photo, x) : showsIn(photo, x))));

  const toggle = (slug: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(slug); else next.delete(slug);
    setDraft(next); setOk("");
  };
  const save = async () => {
    setErr(""); setOk(""); setBusy(true);
    const r = await adminCall("site-photos", { action: "update", id: photo.id, ...(all ? { scope: "set" } : {}), fields: placementsFromTicks(photo, offered, ticked, cardPages) });
    setBusy(false);
    if (!r.ok) { setErr(errorText(r.error, lang)); return; }
    setDraft(null); setOk(T.saved[lang]);
    reloadSitePhotos();
  };

  return (
    <div className="pg-add__form adm">
      <fieldset className="pg-places-pick" disabled={busy}>
        <legend className="label">{T.title[lang]}</legend>
        <p className="field-hint">{T.hint[lang]}</p>
        <div className="pg-places-pick__list">
          {places.map((p) => (
            <label key={p.slug}>
              <input type="checkbox" checked={ticked.has(p.slug)} onChange={(e) => toggle(p.slug, e.target.checked)} />
              <span>{p.name[lang]}{p.slug === photo.section ? ` ${T.own[lang]}` : ""}</span>
            </label>
          ))}
        </div>
        {count > 1 && <label className="pg-add__own"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> <span>{T.all[lang]}</span></label>}
        <button type="button" className="btn btn--primary" onClick={() => void save()}>{busy ? T.saving[lang] : T.save[lang]}</button>
      </fieldset>
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      <p className="adm-msg" role="status" aria-live="polite">{ok}</p>
    </div>
  );
}
