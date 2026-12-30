"use client";
// Admin-only, in the upload form: the categories a new photo goes under (optional, one or several, of any section page).
import type { Locale } from "@/lib/i18n";
import { usePhotoPlaces } from "@/lib/use-photo-places";

const T = {
  title: { fa: "دسته (اختیاری)", en: "Category (optional)" },
  hint: { fa: "عکس در صفحه‌ی آن دسته زیر همان عنوان نشان داده می‌شود، نه در عکس‌های بالا یا داخل جعبه. اگر فقط دسته‌ی صفحه‌ی دیگری را انتخاب کنید، در این صفحه هم سر جای همیشگی‌اش می‌ماند. می‌توانید چند دسته را انتخاب کنید.", en: "On the page that has the category, the photo shows under that heading, not in the top photos or inside a card. If you pick only categories of other pages, it also stays in its usual place on this page. You can pick several." },
};

export function CategoryChoice({ lang, value, onChange, disabled }: { lang: Locale; value: string[]; onChange: (next: string[]) => void; disabled?: boolean }) {
  const { places } = usePhotoPlaces();
  const pages = (places ?? []).filter((p) => p.categories?.length);
  if (!pages.length) return null;
  return (
    <details className="pg-add">
      <summary>{T.title[lang]}{value.length > 0 ? ` (${value.length.toLocaleString(lang === "fa" ? "fa-IR" : "en-GB")})` : ""}</summary>
      <fieldset className="pg-places-pick pg-cat-choice" disabled={disabled}>
        <legend className="sr-only">{T.title[lang]}</legend>
        <p className="field-hint">{T.hint[lang]}</p>
        <div className="pg-places-pick__list">
          {pages.map((p) => (
            <div key={p.slug} role="group" aria-label={p.name[lang]}>
              <b>{p.name[lang]}</b>
              <div className="pg-places-pick__cats">
                {p.categories!.map((c) => (
                  <label key={c.key}>
                    <input type="checkbox" checked={value.includes(c.key)} onChange={(e) => onChange(e.target.checked ? [...value, c.key] : value.filter((k) => k !== c.key))} />
                    <span>{c.name[lang]}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </fieldset>
    </details>
  );
}
