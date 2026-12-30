import Image from "next/image";
import { notFound } from "next/navigation";
import { Credit } from "@/components/credit";
import { MsBanner } from "@/components/ms-banner";
import { hasLocale, locales } from "@/lib/i18n";
import { photos } from "@/lib/photos";
import { sectionBySlug } from "@/lib/site";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export default async function Credits({ params }: PageProps<"/[lang]/credits">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const fa = lang === "fa";
  // one entry per picture; a picture used in several places lists them
  const files = [...new Set(photos.map((p) => p.file))].map((file) => {
    const uses = photos.filter((p) => p.file === file);
    const where = [...new Set(uses.map((p) => (p.section === "village" ? (fa ? "روستا" : "The village") : sectionBySlug(p.section)?.title[lang] ?? p.section)))];
    return { p: uses[0], where };
  });
  return (
    <article className="ms-page">
      <MsBanner
        lang={lang}
        file="karkas-peak.jpg"
        title={fa ? "منبع عکس‌ها و مجوزها" : "Photo credits and licences"}
        intro={fa
          ? "عکس‌های سُه برای این سایت فرستاده شده‌اند یا با اجازه به کار رفته‌اند. عکس‌های منطقه، با برچسب «نه سُه»، از ویکی‌مدیا کامنز با مجوز آزادند. عکاس یا صاحب هر عکس و مجوز آن زیرش آمده است. عکس‌های دارای حق نشرِ کجارو و اینستاگرام بدون اجازه کپی نمی‌شوند."
          : "Photos of Soh were supplied for this site or are used with permission. Photos of the area, labelled “not Soh”, are from Wikimedia Commons under free licences. The author or owner and the licence are shown under each. Copyrighted Kojaro and Instagram photos are not copied without permission."
      }
      />
      <div className="wrap ms-body">
        <section className="ms-block" aria-labelledby="all-credits">
          <div className="ms-head">
            <p className="eyebrow">{fa ? "فهرست کامل" : "Full list"}</p>
            <h2 id="all-credits">{fa ? "عکس‌ها، عکاسان و مجوزها" : "Photos, authors and licences"}</h2>
          </div>
          <ul className="ms-credits">
            {files.map(({ p, where }) => (
              <li key={p.file} className="ms-credit">
                <span className="ms-credit__thumb">
                  <Image src={`/photos/${p.file}`} alt={p.alt[lang]} fill sizes="96px" />
                </span>
                <span className="ms-credit__body">
                  <b>{p.caption[lang]}</b>
                  <Credit p={p} lang={lang} />
                  {where.length > 1 && <span className="ms-sub">{fa ? "کاربرد: " : "Used in: "}{where.join(fa ? "، " : ", ")}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="ms-block ms-read" aria-labelledby="ill-credits">
          <div className="ms-head">
            <p className="eyebrow">{fa ? "تصویرسازی" : "Illustrations"}</p>
            <h2 id="ill-credits">{fa ? "تصویرسازی‌ها" : "Illustrations"}</h2>
          </div>
          <p>
            {fa
              ? "تصویرسازی‌های این سایت در ۲۵ نوامبر ۲۰۲۶ با یک ابزار تصویرسازی هوش مصنوعی ساخته شده‌اند. عکس نیستند و جای واقعی یا آدم واقعی را نشان نمی‌دهند."
              : "The illustrations on this site were made with an AI image tool on 25 Nov 2026. They are not photographs, and they do not show real places or people."}
          </p>
        </section>
      </div>
    </article>
  );
}
