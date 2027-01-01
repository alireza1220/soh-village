import { pageMetadata } from "@/lib/search-metadata";
import { notFound } from "next/navigation";
import { MsBanner } from "@/components/ms-banner";
import { ReferenceBrowser } from "@/components/reference-browser";
import { MediaList } from "@/components/media-block";
import { hasLocale, locales } from "@/lib/i18n";
import { loadResearchLinks } from "@/lib/reference-list";
import { allMedia } from "@/lib/media";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/references">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return pageMetadata(lang, "/references", lang === "fa" ? "راهنما و منابع" : "Guide and sources",
    lang === "fa" ? "راهنمای استفاده از سایت و پیوندهای منابع، ویدیوها و مطالب دربارهٔ روستای سُه." : "A guide to the site with research sources, videos and links about Soh village.");
}

const steps = [
  { fa: "راه رسیدن در بخش گردشگری است؛ نقشه صفحه‌ی خودش را دارد.", en: "The road is in Tourism; the map has its own page." },
  { fa: "منبع هر مطلب، هر جا داریم، کنارش آمده است.", en: "Where there is a source, it is shown beside the entry." },
  { fa: "آگهی را بدون حساب بفرستید. ورود، اگر فعال باشد، اختیاری است و فقط آگهی‌های خودتان را نشان می‌دهد.", en: "Post without an account. Login, if on, is optional and only shows your own listings." },
  { fa: "چیزی دارید؟ از مشارکت بفرستید؛ پیش از انتشار بررسی می‌شود.", en: "Something to add? Send it via Contribute; it is checked first." },
];

export default async function ReferencesPage({ params }: PageProps<"/[lang]/references">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const groups = loadResearchLinks();
  const media = allMedia(lang);
  const fa = lang === "fa";
  const sec = (id: string, eyebrow: string, title: string, text: string, body: React.ReactNode) => (
    <section className="ms-block" aria-labelledby={id}>
      <div className="ms-head">
        <p className="eyebrow">{eyebrow}</p>
        <h2 id={id}>{title}</h2>
        <p>{text}</p>
      </div>
      {body}
    </section>
  );
  // the first few previews, the rest behind "Show more" (a link to a hidden one still opens it)
  const previews = (platform: string) => {
    const all = media.filter((m) => m.platform === platform);
    const rest = all.slice(3);
    return (
      <>
        <MediaList items={all.slice(0, 3)} lang={lang} />
        {rest.length > 0 && (
          <details className="ms-details">
            <summary>{fa ? `نمایش بیشتر (${rest.length.toLocaleString("fa-IR")})` : `Show more (${rest.length})`}</summary>
            <div className="ms-details__body"><MediaList items={rest} lang={lang} /></div>
          </details>
        )}
      </>
    );
  };
  const jumps = [
    { id: "youtube", label: fa ? "یوتیوب" : "YouTube" },
    { id: "facebook", label: fa ? "فیسبوک" : "Facebook" },
    { id: "instagram", label: fa ? "اینستاگرام" : "Instagram" },
    { id: "links-all", label: fa ? "پیوندهای تحقیق" : "Research links" },
  ];
  return (
    <article className="ms-page">
      <MsBanner
        lang={lang}
        file="soh-caravanserai.jpg"
        title={fa ? "راهنما و منابع" : "Guide and sources"}
        intro={fa ? "روش خواندن سایت، و همه‌ی پیوندهای تحقیق." : "How to read this site, and every research link."}
      />
      <div className="wrap ms-body">
        <section className="ms-block" aria-labelledby="how">
          <div className="ms-head">
            <p className="eyebrow">{fa ? "شروع" : "Start here"}</p>
            <h2 id="how">{fa ? "چطور از سایت استفاده کنید" : "How to use the site"}</h2>
          </div>
          <ol className="ms-how">
            {steps.map((s) => <li key={s.en}>{s[lang]}</li>)}
          </ol>
        </section>
        {sec(
          "youtube", fa ? "ویدیو" : "Video", fa ? "یوتیوب" : "YouTube",
          fa
            ? "فقط فیلم‌های همین سُهِ میمه. SohiranTube همنام صفحه‌ی فیسبوک روستاست."
            : "Only this Soh, near Meymeh. SohiranTube shares the village Facebook page's name.",
          previews("youtube"),
        )}
        {sec(
          "facebook", fa ? "شبکه‌های اجتماعی" : "Social", fa ? "فیسبوک" : "Facebook",
          fa
            ? "صفحه‌ی «روستای تاریخی سُه» و ویدیوهای عنوان‌دار."
            : "The “historic village of Soh” page and its titled videos.",
          previews("facebook"),
        )}
        {sec(
          "instagram", fa ? "شبکه‌های اجتماعی" : "Social", fa ? "اینستاگرام" : "Instagram",
          fa
            ? "پست‌ها و ریل‌های \u2066@soh_village\u2069 درباره‌ی همین روستا. تصویر بازسازی‌شده یا ساخته‌ی هوش مصنوعی عکس تاریخی حساب نشده."
            : "Posts and reels from @soh_village about this village. Reconstructed or AI images are not treated as historical photos.",
          previews("instagram"),
        )}
        <section className="ms-block" aria-labelledby="links-all">
          <div className="ms-head">
            <p className="eyebrow">{fa ? "همه‌ی پیوندها" : "Every link"}</p>
            <h2 id="links-all">{fa ? "پیوندهای تحقیق" : "Research links"}</h2>
          </div>
          <ReferenceBrowser groups={groups} lang={lang} />
        </section>
        <nav aria-label={fa ? "در این صفحه" : "On this page"}>
          <ul className="ms-jump">
            {jumps.map((j) => <li key={j.id}><a href={`#${j.id}`}>{j.label}</a></li>)}
          </ul>
        </nav>
      </div>
    </article>
  );
}
