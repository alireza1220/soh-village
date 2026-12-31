import "@/styles/chrome.css";
import Link from "next/link";
import { donationsEnabled } from "@/lib/donation-feature";
import { dirOf, type Locale } from "@/lib/i18n";
import { resolveNav, ui } from "@/lib/nav";
import { siteName } from "@/lib/site";
import { AccountControl } from "@/components/account-control";
import { CreateMenu } from "@/components/create-menu";
import { DonationBell } from "@/components/donation-notifications";
import { SocialLinks } from "@/components/social-links";
import { LangSwitch } from "@/components/lang-switch";
import { LogoBlock } from "@/components/logo-block";
import { MobileDrawer } from "@/components/mobile-drawer";
import { NavMenu } from "@/components/nav-menu";
import { SiteSearch } from "@/components/site-search";

/** Utility bar + header. Server component; interactive parts are client components. */
export function SiteHeader({ lang }: { lang: Locale }) {
  const groups = resolveNav(lang);
  const showDonations = donationsEnabled();
  return (
    <>
      <div className="ut-bar">
        <div className="wrap ut-bar__inner">
          <div className="ut-bar__group"><LangSwitch lang={lang} /></div>
          <div className="ut-bar__group">
            <span className="ut-bar__group ut-social" role="group" aria-label={ui.social[lang]}>
              <SocialLinks lang={lang} size={18} />
            </span>
            <CreateMenu lang={lang} />
            {showDonations && process.env.SOH_DONATION_COORDINATOR_ID && <DonationBell lang={lang} />}
            <AccountControl lang={lang} className="ut-link" />
          </div>
        </div>
      </div>
      <header className="site-header">
        <div className="wrap site-header__inner">
          <LogoBlock lang={lang} label={ui.logo[lang]} />
          <Link href={`/${lang}`} className="site-title">{siteName[lang]}</Link>
          <NavMenu groups={groups} label={ui.mainNav[lang]} dir={dirOf(lang)} />
          <div className="site-header__actions">
            <SiteSearch lang={lang} showDonations={showDonations} />
            <Link href={`/${lang}/contribute`} className="btn btn--primary hdr-contribute">{ui.contribute[lang]}</Link>
            <MobileDrawer
              lang={lang}
              groups={groups}
              labels={{ menu: ui.menu[lang], close: ui.closeMenu[lang], contribute: ui.contribute[lang], logo: ui.logo[lang], social: ui.social[lang] }}
            />
          </div>
        </div>
      </header>
    </>
  );
}
