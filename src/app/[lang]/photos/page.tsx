import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Gallery, type GalleryGroup } from "@/components/gallery";
import { cardBlocks } from "@/lib/site-layout";
import { getSiteSnapshot } from "@/lib/site-layout-server";
import { LayoutSeed } from "@/lib/use-site-layout";
import { Arrow } from "@/components/icons";
import { MissingShots } from "@/components/missing-shots";
import { MsBanner } from "@/components/ms-banner";
import { hasLocale, locales } from "@/lib/i18n";
import { allMedia, mediaSectionTitle } from "@/lib/media";
import { photos, shots } from "@/lib/photos";
import { freeAreaPhotoLinks, ownedPhotoLinks, possiblySohLinks } from "@/lib/photo-links";
import { sectionBySlug, sections } from "@/lib/site";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/photos">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: lang === "fa" ? "عکس‌ها و ویدیوها · روستای سُه" : "Photos and videos · Soh Village" };
}

export default async function Photos({ params }: PageProps<"/[lang]/photos">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const fa = lang === "fa";
  const { layout } = await getSiteSnapshot();
  const blocks = cardBlocks(sections);
  const photoGroups = [...new Set(photos.map((p) => p.section))];
  const name = (slug: string) => (slug === "village" ? (fa ? "روستا" : "The village") : sectionBySlug(slug)?.title[lang] ?? mediaSectionTitle(slug)[lang]);
  // Each video or post joins the first of its sections that already has photos; if none has, a group named by its first section is added.
  const media = allMedia(lang);
  const ids = [...photoGroups];
  const mediaOf = new Map<string, typeof media>();
  for (const m of media) {
    const g = m.sections.find((slug) => photoGroups.includes(slug)) ?? m.sections[0];
    if (!ids.includes(g)) ids.push(g);
    mediaOf.set(g, [...(mediaOf.get(g) ?? []), m]);
  }
  const kindOrder = (m: (typeof media)[number]) => (m.kind === "video" ? 0 : 1);
  const groups: GalleryGroup[] = ids.map((g) => ({
    id: g,
    title: name(g),
    photos: photos.filter((p) => p.section === g),
    media: [...(mediaOf.get(g) ?? [])].sort((a, b) => kindOrder(a) - kindOrder(b)),
  }));
  // Pages shown as previews above are not listed again as plain links.
  const previewed = new Set(media.map((m) => m.href.replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "").toLowerCase()));
  const notPreviewed = <T extends { url: string }>(ls: T[]) => ls.filter((l) => !previewed.has(l.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "").toLowerCase()));
  const missing = shots.filter((s) => !photos.some((p) => p.section === s.section && p.file.startsWith(s.id))).sort((a, b) => a.priority - b.priority);
  const newTab = fa ? "(در زبانه‌ی جدید باز می‌شود)" : "(opens in a new tab)";
  return (
    <article className="ms-page">
      <MsBanner
        lang={lang}
        file="opening.jpg"
        title={fa ? "عکس‌ها و ویدیوها" : "Photos and videos"}
        intro={fa
          ? "عکس‌های سُه برای این سایت فرستاده شده‌اند یا با اجازه به کار رفته‌اند (نام زیر هر عکس). عکس‌های منطقه از ویکی‌مدیا کامنز برچسب «نه سُه» دارند. ویدیوها و پست‌ها از دیگران است؛ فقط نمایش داده می‌شود، نه کپی."
          : "Photos of Soh were supplied for this site or are used with permission (credit under each). Wikimedia Commons photos of the area are labelled “not Soh”. Videos and posts are by others; shown, not copied."}
      />
      <div className="wrap ms-body">
        {/* the sections below the gallery are its children, so its topic tags close the page */}
        <LayoutSeed layout={layout}><Gallery blocks={blocks} groups={groups} lang={lang} titles={Object.fromEntries(["village", ...sections.map((x) => x.slug)].map((slug) => [slug, name(slug)]))}>

          <section className="ms-block" aria-labelledby="owned">
            <div className="ms-head">
              <p className="eyebrow">{fa ? "پیوند" : "Links"}</p>
              <h2 id="owned">{fa ? "عکس‌های دیگرِ سُه در اینترنت" : "More photos of Soh online"}</h2>
              <p>{fa ? "فقط پیوند است؛ عکس‌ها مال صاحبانشان است. برای استفاده اجازه بگیرید." : "Linked only; the photos belong to their owners. Ask before using one."}</p>
            </div>
            <ul className="ms-links">
              {notPreviewed(ownedPhotoLinks).map((l) => (
                <li key={l.url + l.label.en}>
                  <a className="navy-card" href={l.url} target="_blank" rel="noopener noreferrer">
                    <span className="navy-card__body"><span className="navy-card__title">{l.label[lang]}<span className="sr-only"> {newTab}</span></span></span>
                    <span className="ms-ext"><Arrow /></span>
                  </a>
                </li>
              ))}
            </ul>
          </section>

          <section className="ms-block" aria-labelledby="possibly">
            <div className="ms-head">
              <p className="eyebrow">{fa ? "نامطمئن" : "Unconfirmed"}</p>
              <h2 id="possibly">{fa ? "شاید از سُه باشد" : "Possibly Soh"}</h2>
            </div>
            <ul className="ms-links">
              {notPreviewed(possiblySohLinks).map((l) => (
                <li key={l.url}>
                  <a className="navy-card" href={l.url} target="_blank" rel="noopener noreferrer">
                    <span className="navy-card__body">
                      <span className="navy-card__title">{l.label[lang]}<span className="sr-only"> {newTab}</span></span>
                      {l.note && <span className="navy-card__meta">{l.note[lang]}</span>}
                    </span>
                    <span className="ms-ext"><Arrow /></span>
                  </a>
                </li>
              ))}
            </ul>
          </section>

          <section className="ms-block" aria-labelledby="free">
            <div className="ms-head">
              <p className="eyebrow">Wikimedia Commons</p>
              <h2 id="free">{fa ? "عکس‌های آزاد از منطقه (در سایت نیست)" : "Free-licence photos of the area (not on the site)"}</h2>
              <p>{fa ? "مجوز آزاد؛ هیچ‌کدام سُه نیست." : "Free licence; none shows Soh."}</p>
            </div>
            <details className="ms-details">
              <summary>{fa ? `نمایش ${freeAreaPhotoLinks.length} پیوند` : `Show ${freeAreaPhotoLinks.length} links`}</summary>
              <div className="ms-details__body">
                <div className="ms-tablewrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">{fa ? "عنوان" : "Title"}</th>
                        <th scope="col">{fa ? "عکاس" : "Author"}</th>
                        <th scope="col">{fa ? "مجوز" : "Licence"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {freeAreaPhotoLinks.map((l) => (
                        <tr key={l.url}>
                          <td><a className="link" href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a></td>
                          <td>{l.author}</td>
                          <td>{l.license}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>
          </section>

          <section className="ms-block" aria-labelledby="need">
            <div className="ms-head">
              <p className="eyebrow">{fa ? "کمک کنید" : "Help us"}</p>
              <h2 id="need">{fa ? "عکس‌هایی که لازم داریم" : "Photos we need"}</h2>
            </div>
            <MissingShots shots={missing} lang={lang} />
            <p className="ms-read">
              {fa ? "با نام عکاس و اجازه‌ی انتشار بفرستید. " : "Send with photographer's name and permission. "}
              <Link className="link-arrow" href={`/${lang}/contribute`}>{fa ? "راه ارسال" : "How to send"} <Arrow /></Link>
            </p>
          </section>
        </Gallery></LayoutSeed>
      </div>
    </article>
  );
}
