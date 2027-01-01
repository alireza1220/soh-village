"use client";
import Link from "next/link";
import "@/styles/forms.css";
import type { Locale } from "@/lib/i18n";
import { publicSupabase } from "@/lib/supabase";
import { avatarUrl } from "@/lib/profile";
import { signOut } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { PageLoginLink } from "@/components/page-login-link";
import { useSession } from "@/components/use-session";
import { useProfile } from "@/lib/use-profile";

const T = {
  login: { fa: "ورود", en: "Log in" },
  my: { fa: "آگهی‌های من", en: "My ads" },
  property: { fa: "ملک من", en: "My property" },
  profile: { fa: "مشخصات من", en: "My profile" },
  out: { fa: "خروج", en: "Log out" },
  admin: { fa: "پیشخوان", en: "Dashboard" },
};

/** Header and drawer share the same signed-in account links. */
export function AccountControl({ lang, className = "ut-link", variant = "bar" }: { lang: Locale; className?: string; variant?: "bar" | "drawer" }) {
  const { session, ready } = useSession();
  const { profile } = useProfile();
  const sb = publicSupabase();
  if (!sb || !ready || !session) {
    return <PageLoginLink lang={lang} className={`${className} acct__login`}>{T.login[lang]}</PageLoginLink>;
  }
  const name = profile?.firstName || session.user.email.split("@")[0] || "?";
  const src = profile?.avatar ? avatarUrl(sb.url, `${session.user.id}/${profile.avatar}`) : null;
  return (
    <span className={`acct${variant === "drawer" ? " acct--drawer" : ""}`}>
      <Link href={`/${lang}/profile`} className={`${className} acct__who`} aria-label={`${T.profile[lang]}: ${name}`}>
        <Avatar name={name} src={src} size={variant === "drawer" ? 32 : 26} />
        <bdi className="acct__name">{name}</bdi>
      </Link>
      <Link href={`/${lang}/my`} className={`${className} acct__my`}>{T.my[lang]}</Link>
      <Link href={`/${lang}/my-property`} className={`${className} acct__my`}>{T.property[lang]}</Link>
      {profile?.role === "admin" && <Link href={`/${lang}/admin`} className={`${className} acct__admin`}>{T.admin[lang]}</Link>}
      {variant === "drawer" && <button type="button" className={`${className} acct__out`} onClick={() => void signOut()}>{T.out[lang]}</button>}
    </span>
  );
}
