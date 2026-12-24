import type { Locale } from "./i18n";

// The `source` lines of the cards are written once, in English. On Persian pages they are shown with these names.
// A source that is not listed (a web address, or one added by an admin) is shown as written.
const FA: Record<string, string> = {
  "FA Wikipedia, EN Wikipedia, Kojaro": "ویکی‌پدیای فارسی، ویکی‌پدیای انگلیسی، کجارو",
  "Kojaro": "کجارو",
  "FA Wikipedia, Kojaro": "ویکی‌پدیای فارسی، کجارو",
  "Qatar Digital Library": "کتابخانه‌ی دیجیتال قطر",
  "A 2021 blog and a 2022 travel report (Beinabein)": "یک وبلاگ (۲۰۲۱) و یک سفرنامه (۲۰۲۲، بین‌آبین)",
  "Facebook group post (Feb 2025)": "پست گروه فیسبوکی (فوریه ۲۰۲۵)",
  "Facebook group post (Sep 2014)": "پست گروه فیسبوکی (سپتامبر ۲۰۱۴)",
  "FA Wikipedia": "ویکی‌پدیای فارسی",
  "FA Wikipedia, Khabar Foori (Mar 2021)": "ویکی‌پدیای فارسی، خبر فوری (مارس ۲۰۲۱)",
  "Gardeshnama": "گردشنامه",
  "Mehr News (2023), Kojaro": "خبرگزاری مهر (۲۰۲۳)، کجارو",
  "Mehr News (2023), single source": "خبرگزاری مهر (۲۰۲۳)، فقط یک منبع",
  "Kojaro, a 2021 blog": "کجارو، یک وبلاگ (۲۰۲۱)",
  "Kojaro; IRIB News, 14 Shahrivar 1397; Hamaseh Sazan": "کجارو؛ خبر صدا و سیما، ۱۴ شهریور ۱۳۹۷؛ حماسه‌سازان",
  "Kojaro; IRIB News, 14 Shahrivar 1397": "کجارو؛ خبر صدا و سیما، ۱۴ شهریور ۱۳۹۷",
  "IRIB News, 14 Shahrivar 1397": "خبر صدا و سیما، ۱۴ شهریور ۱۳۹۷",
  "Kojaro; Hamaseh Sazan; Saed News, Feb 2026": "کجارو؛ حماسه‌سازان؛ ساعدنیوز، فوریه ۲۰۲۶",
  "Site notes checked against Kojaro and IRIB News": "یادداشت‌های سایت، سنجیده با کجارو و خبر صدا و سیما",
  "Kojaro; Saed News, Feb 2026": "کجارو؛ ساعدنیوز، فوریه ۲۰۲۶",
  "Hamaseh Sazan; Saed News, Feb 2026": "حماسه‌سازان؛ ساعدنیوز، فوریه ۲۰۲۶",
  "Saed News, Feb 2026, quoting IRNA": "ساعدنیوز، فوریه ۲۰۲۶، به نقل از ایرنا",
  "Persian Wikipedia": "ویکی‌پدیای فارسی",
  "Persian Wikipedia; Kojaro": "ویکی‌پدیای فارسی؛ کجارو",
  "Kojaro; Persian Wikipedia": "کجارو؛ ویکی‌پدیای فارسی",
  "Kojaro news, 7 Dec 2022": "خبر کجارو، ۷ دسامبر ۲۰۲۲",
  "Kojaro news (Dec 2022)": "خبر کجارو (دسامبر ۲۰۲۲)",
  "Balad": "بلد",
  "Kojaro; site search, 24 Nov 2026": "کجارو؛ جستجوی سایت، ۳ آذر ۱۴۰۵",
  "Site search, 24 Nov 2026": "جستجوی سایت، ۳ آذر ۱۴۰۵",
};

export const sourceLabel = (source: string, lang: Locale): string => (lang === "fa" ? FA[source] ?? source : source);
