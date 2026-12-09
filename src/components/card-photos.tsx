"use client";
// Photos with an explanation inside one place card (a card written in the code, or a place an admin added).
// Visitors see the photo sets of the card; admins also get "Add photos with an explanation".
import type { Locale } from "@/lib/i18n";
import { groupSitePhotos } from "@/lib/site-photos";
import { useProfile } from "@/lib/use-profile";
import { useSitePhotos } from "@/lib/use-site-photos";
import { PhotoSet } from "./photo-set";
import { SitePhotoUpload } from "./site-photo-upload";

const T = { add: { fa: "افزودن عکس و توضیح (مدیر)", en: "Add photos with an explanation (admin)" } };

export function CardPhotos({ section, placeKey, lang }: { section: string; placeKey: string; lang: Locale }) {
  const admin = useProfile().profile?.role === "admin";
  const sets = groupSitePhotos(useSitePhotos().filter((p) => p.placeKey === placeKey));
  if (sets.length === 0 && !admin) return null;
  return (
    <div className="pg-card__photos">
      {sets.map((set) => <PhotoSet key={set[0].groupId ?? set[0].id} set={set} lang={lang} admin={admin} section={section} />)}
      {admin && <SitePhotoUpload lang={lang} section={section} placeKey={placeKey} label={T.add[lang]} />}
    </div>
  );
}
