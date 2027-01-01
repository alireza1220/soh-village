import { pageMetadata } from "@/lib/search-metadata";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapFrame } from "@/components/map";
import { SohMap } from "@/components/soh-map/soh-map";
import { featureFromRow } from "@/lib/map-features";
import { publicRows } from "@/lib/public-rows";
import { pageReadSignal } from "@/lib/supabase";
import { MsBanner } from "@/components/ms-banner";
import { Arrow } from "@/components/icons";
import { MediaBlock } from "@/components/media-block";
import { hasLocale, locales } from "@/lib/i18n";
import { mapApproaches, mapInfo, mapRoad, mapServices } from "@/lib/site";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/map">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return pageMetadata(lang, "/map", lang === "fa" ? "نقشه" : "Map",
    lang === "fa" ? "موقعیت روستای سُه، راه‌های رسیدن به روستا، جاهای دیدنی و خدمات اطراف." : "Find Soh on the map, with routes to the village, landmarks and nearby services.");
}

export default async function MapPage({ params }: PageProps<"/[lang]/map">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const servicesLabel = lang === "fa" ? "خدمات" : "Services";
  const features = await publicRows("public_map_features?select=*&order=id.asc", { signal: pageReadSignal() }).catch(() => []);
  const fa = lang === "fa";
  return (
    <article className="ms-page">
      <MsBanner
        lang={lang}
        file="soh-panorama.jpg"
        title={fa ? "نقشه" : "Map"}
        intro={fa
          ? "جای روستا، راه رسیدن و خدمات."
          : "Where the village is, how to get there, and services."}
      >
        <div className="ms-maplinks">
          <a className="btn btn--ghost" href={mapInfo.google} target="_blank" rel="noopener noreferrer">{fa ? "نقشه‌ی گوگل" : "Google Maps"}</a>
          <a className="btn btn--ghost" href={mapInfo.osm} target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
        </div>
      </MsBanner>
      <div className="wrap ms-body ms-body--map">
        <SohMap lang={lang} initial={features.map(featureFromRow)} />

        <section className="ms-block" aria-labelledby="road">
          <div className="ms-head ms-read">
            <p className="eyebrow">{fa ? "شرح راه" : "The road"}</p>
            <h2 id="road">{mapRoad.title[lang]}</h2>
            <p>{mapRoad.lead[lang]}</p>
          </div>
          <ol className="ms-steps ms-read">
            {mapRoad.steps.map((step, i) => (
              <li key={step.en} className="navy-card">
                <span className="date-block"><span className="date-block__big">{i + 1}</span></span>
                <span className="navy-card__body"><p className="ms-step-text">{step[lang]}</p></span>
              </li>
            ))}
          </ol>
          <p className="ms-sub ms-read">{mapRoad.distances[lang]}</p>
        </section>

        <section className="ms-block" aria-labelledby="approaches">
          <div className="ms-head">
            <p className="eyebrow">{fa ? "مسیرها" : "Routes"}</p>
            <h2 id="approaches">{fa ? "دو سو تا سُه" : "Two ways in"}</h2>
          </div>
          <div className="ms-list">
            {mapApproaches.map((area) => (
              <details key={area.id} className="ms-details">
                <summary><h3 id={area.id} className="ms-h3">{area.title[lang]}</h3></summary>
                <div className="ms-details__body">
                  <MapFrame title={area.title[lang]} src={area.embed} href={area.href} caption={area.text[lang]} tall />
                </div>
              </details>
            ))}
          </div>
        </section>

        <section className="ms-block ms-read" aria-labelledby="services">
          <div className="ms-head">
            <p className="eyebrow">{fa ? "در راه و در روستا" : "On the way and in the village"}</p>
            <h2 id="services">{servicesLabel}</h2>
          </div>
          <div className="ms-list">
            {mapServices.map((service) => (
              <details key={service.slug} className="ms-details">
                <summary>{service.title[lang]}</summary>
                <div className="ms-details__body">
                  <p>{service.text[lang]}</p>
                  <Link className="link-arrow" href={`/${lang}/${service.slug}`}>
                    {fa ? `صفحه‌ی ${service.title.fa}` : `${service.title.en} page`} <Arrow />
                  </Link>
                </div>
              </details>
            ))}
          </div>
        </section>

        <MediaBlock section="map" lang={lang} />
      </div>
    </article>
  );
}
