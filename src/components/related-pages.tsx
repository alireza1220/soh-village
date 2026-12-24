import "@/styles/chrome.css";
import "@/styles/pages.css";
import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import { resolveNav } from "@/lib/nav";
import { Arrow } from "@/components/icons";

// Where a reader of a section is likely to go next (by slug). Labels come from the navigation.
const RELATED: Record<string, string[]> = {
  history: ["people", "traditions", "tourism"],
  tourism: ["map", "stay", "history"],
  people: ["history", "traditions", "words"],
  traditions: ["food", "words", "history"],
  food: ["shop", "traditions", "contribute"],
  market: ["needs", "property", "shop"],
  stay: ["tourism", "map", "shop"],
  shop: ["market", "stores", "food"],
  stores: ["shop", "market", "banks"],
  hospital: ["stores", "banks", "map"],
  words: ["traditions", "people", "contribute"],
  resources: ["references", "history", "contact"],
  banks: ["stores", "hospital", "map"],
  property: ["market", "needs", "stay"],
  needs: ["market", "careers", "property"],
  careers: ["needs", "market", "contribute"],
};

/** "Related pages" band at the foot of a section page. */
export function RelatedPages({ lang, section }: { lang: Locale; section: string }) {
  const items = resolveNav(lang).flatMap((g) => g.items);
  const links = (RELATED[section] ?? []).flatMap((slug) => items.find((i) => i.slug === slug) ?? []);
  if (!links.length) return null;
  const title = lang === "fa" ? "صفحه‌های مرتبط" : "Related pages";
  return (
    <section className="section section--mist section--tight pg-pager-band">
      <div className="wrap">
        <nav aria-label={title}>
          <p className="eyebrow pg-eyebrow">{title}</p>
          <ul className="rel-pages">
            {links.map((l) => (
              <li key={l.slug}>
                <Link href={l.href} className="pg-pager__link rel-pages__link">
                  <span className="pg-pager__title">{l.label}</span>
                  <Arrow />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}
