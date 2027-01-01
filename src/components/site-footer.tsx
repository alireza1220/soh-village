import "@/styles/chrome.css";
import Link from "next/link";
import type { Locale } from "@/lib/i18n";
import { resolveNav, ui } from "@/lib/nav";
import { SocialLinks } from "@/components/social-links";
import { LogoBlock } from "@/components/logo-block";
import { Chevron } from "@/components/icons";

/** Dark footer: emblem, description, social icons, four columns mirroring the nav groups, bottom bar. */
export function SiteFooter({ lang }: { lang: Locale }) {
  const groups = resolveNav(lang);
  return (
    <footer className="site-footer">
      <div className="wrap site-footer__top">
        <div className="site-footer__brand">
          <LogoBlock lang={lang} flat label={ui.logo[lang]} />
          <p>{ui.footerAbout[lang]}</p>
          <div className="site-footer__social" role="group" aria-label={ui.social[lang]}>
            <SocialLinks lang={lang} size={20} up />
          </div>
        </div>
        <nav className="site-footer__cols" aria-label={ui.footerNav[lang]}>
          {groups.map((g) => (
            <div key={g.id}>
              <h2 className="site-footer__heading">{g.label}</h2>
              <ul className="site-footer__links">
                {g.items.map((i) => <li key={i.href}><Link href={i.href}>{i.label}</Link></li>)}
              </ul>
            </div>
          ))}
        </nav>
        {/* Phones: the same groups, closed until tapped (native details). Only one of the two is ever displayed. */}
        <nav className="ft-acc" aria-label={ui.footerNav[lang]}>
          {groups.map((g) => (
            <details key={g.id}>
              <summary>{g.label}<Chevron /></summary>
              <ul className="site-footer__links">
                {g.items.map((i) => <li key={i.href}><Link href={i.href}>{i.label}</Link></li>)}
              </ul>
            </details>
          ))}
        </nav>
      </div>
      <div className="site-footer__bottom">
        <div className="wrap site-footer__bottom-inner">
          <p>{ui.draft[lang]} <span className="site-footer__by">{ui.builtBy[lang]} <span aria-hidden="true">💙</span></span></p>
          <ul>
            <li><Link href={`/${lang}/connect`}>{lang === "fa" ? "اتصال دستیار هوش مصنوعی" : "Connect your AI"}</Link></li>
            <li><Link href={`/${lang}/profile`}>{ui.profile[lang]}</Link></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
