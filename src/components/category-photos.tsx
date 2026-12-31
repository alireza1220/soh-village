"use client";
// The photo sets under a category heading of a section page, in the saved order. Admins move them or take them out here.
// Which sets are in a category is the list "photos|<block key>" (src/lib/site-layout.ts); the photos stay one row, one file.
import { useState } from "react";
import "@/styles/pages.css";
import { adminCall } from "@/components/admin/admin-api";
import { errorText } from "@/lib/api-errors";
import type { Locale } from "@/lib/i18n";
import { cardPhotoAllowed, categoryList } from "@/lib/site-layout";
import { eventPhotos, groupKey, groupSitePhotos, type SitePhoto } from "@/lib/site-photos";
import { usePageEditing } from "@/components/arrange/page-editor";
import { reloadSiteLayout, useCardScope, useSiteLayout } from "@/lib/use-site-layout";
import { useSitePhotos } from "@/lib/use-site-photos";
import { useCardDraft, usePendingDrafts } from "./arrange/card-drafts";
import { MoveButtons } from "./arrange/tools";
import { PhotoSet } from "./photo-set";

const T = {
  photo: { fa: "عکس", en: "Photo" },
  out: { fa: "برداشتن از این دسته", en: "Remove from this category" },
  pending: { fa: "پیش از برداشتن عکس از این دسته، تغییرات این مجموعه را ذخیره کنید یا کنار بگذارید.", en: "Save or discard edits to this photo set before removing it from the category." },
};

function RemoveFromCategory({ lang, name, busy, remove }: { lang: Locale; name: string; busy: boolean; remove: () => Promise<void> }) {
  const [removing, setRemoving] = useState(false);
  useCardDraft(false, removing);
  const pending = usePendingDrafts(removing);
  return (
    <>
      <button type="button" className="btn btn--ghost pg-tool" aria-label={`${T.out[lang]}: ${name}`} disabled={busy || pending}
        onClick={() => { setRemoving(true); void remove().finally(() => setRemoving(false)); }}>{T.out[lang]}</button>
      {pending && <span role="status" className="field-hint">{T.pending[lang]}</span>}
    </>
  );
}

/** Category key -> its photo sets on this page. Hidden ones only for admins; a deleted photo's key matches nothing. */
export function useCategoryPhotos(): { all: SitePhoto[]; sets: Map<string, SitePhoto[][]> } {
  const all = useSitePhotos();
  const layout = useSiteLayout();
  const admin = usePageEditing();
  const scope = useCardScope();
  const page = scope?.page ?? "";
  const by = new Map(groupSitePhotos(all).map((set) => [groupKey(set[0]), set]));
  const visible = (p: SitePhoto) => admin || (!p.hiddenIn.includes(page) && (!p.placeKey || cardPhotoAllowed(layout, p.placeKey, p.section, page, scope?.blocks[p.placeKey])));
  const sets = new Map((scope?.categories ?? []).map((c) => [c, (layout.orders[categoryList(c)] ?? []).map((k) => (by.get(k) ?? []).filter(visible)).filter((s) => s.length > 0)]));
  return { all, sets };
}

export function CategoryPhotos({ lang, category, sets, all, page, admin }: { lang: Locale; category: string; sets: SitePhoto[][]; all: SitePhoto[]; page: string; admin: boolean }) {
  const [busy, setBusy] = useState(false);
  useCardDraft(false, busy);
  const [err, setErr] = useState("");
  const send = async (body: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true); setErr("");
    const r = await adminCall("layout", body);
    await reloadSiteLayout();
    setBusy(false);
    if (!r.ok) setErr(errorText(r.error, lang));
  };
  const move = (i: number, j: number) => (j < 0 || j >= sets.length ? null : () => void send({ action: "category-move", category, key: groupKey(sets[i][0]), other: groupKey(sets[j][0]) }));
  return (
    <div className="pg-cat">
      <ul className="pg-photos__grid">
        {sets.map((set, i) => {
          const name = `${T.photo[lang]} ${i + 1}`;
          return (
            <li key={groupKey(set[0])} className="pg-up-li">
              <PhotoSet set={set} event={eventPhotos(all, set[0])} lang={lang} admin={admin} place={page} category>
                {admin && (
                  <div className="pg-tools">
                    <MoveButtons photo lang={lang} name={name} saving={busy} up={move(i, i - 1)} down={move(i, i + 1)} />
                    <RemoveFromCategory lang={lang} name={name} busy={busy} remove={() => send({ action: "category", set: groupKey(set[0]), changes: { [category]: false } })} />
                  </div>
                )}
              </PhotoSet>
            </li>
          );
        })}
      </ul>
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
    </div>
  );
}
