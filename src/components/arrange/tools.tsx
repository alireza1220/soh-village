"use client";
// Admin controls (move up / down, hide / show again, "show in") and the Share button everyone gets.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import "@/styles/pages.css";
import { adminCall } from "@/components/admin/admin-api";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { errorText } from "@/lib/api-errors";
import type { Locale } from "@/lib/i18n";
import { applyShow, isOnPage, isVisible, type Layout } from "@/lib/site-layout";
import { usePhotoPlaces } from "@/lib/use-photo-places";
import { patchLayout, reloadSiteLayout, restoreLayout, useSiteLayout } from "@/lib/use-site-layout";
import { GALLERY_PLACE } from "@/lib/site-photos";
import { useCardDraft } from "./card-drafts";

const T = {
  up: { fa: "بالا", en: "Move up" },
  down: { fa: "پایین", en: "Move down" },
  earlier: { fa: "عکس جلوتر", en: "Photo earlier" },
  later: { fa: "عکس عقب‌تر", en: "Photo later" },
  hide: { fa: "پنهان کردن", en: "Hide" },
  show: { fa: "دوباره نشان بده", en: "Show again" },
  hideCard: { fa: "پنهان کردن همین کارت", en: "Hide this card" },
  showCard: { fa: "دوباره این کارت را نشان بده", en: "Show this card again" },
  hideUnit: { fa: "پنهان کردن کل این بخش", en: "Hide the whole section" },
  showUnit: { fa: "دوباره کل بخش را نشان بده", en: "Show the whole section again" },
  askTitle: { fa: "کل این بخش پنهان شود؟", en: "Hide the whole section?" },
  askText: { fa: "همه‌ی آنچه در این بخش است، از جمله عکس‌هایی که زیر این عنوان گذاشته شده‌اند، از دید بازدیدکنندگان برداشته می‌شود. برای پنهان کردن فقط یک کارت، دکمه‌ی زیر همان کارت را بزنید.", en: "Everything in this section, including photos placed under this heading, disappears for visitors. To hide just one card, use the button under that card." },
  askGo: { fa: "بله، کل بخش", en: "Yes, the whole section" },
  hidden: { fa: "پنهان؛ فقط مدیر می‌بیند", en: "Hidden; only admins see this" },
  share: { fa: "هم‌رسانی", en: "Share" },
  copied: { fa: "پیوند کپی شد.", en: "Link copied." },
  copyThis: { fa: "این پیوند را کپی کنید", en: "Copy this link" },
  showIn: { fa: "نمایش این کارت در (مدیر)", en: "Show this card in (admin)" },
  hint: { fa: "تیک‌خورده یعنی در آن‌جا دیده می‌شود. متن و عکس‌ها یکی است و کپی نمی‌شود. پنهان کردن فقط آن را از صفحه‌ها برمی‌دارد و خصوصی نمی‌کند.", en: "Ticked = visible there. The text and photos stay one copy. Hiding takes it off the pages; it does not make it private." },
  own: { fa: "(صفحه‌ی خودش)", en: "(its own page)" },
  save: { fa: "ذخیره‌ی جاهای نمایش", en: "Save places" },
  saved: { fa: "ذخیره شد.", en: "Saved." },
  discard: { fa: "کنار گذاشتن تغییرات", en: "Discard changes" },
};

/** Saves a change: shown at once, then read back. `router.refresh` re-renders the server's cards for newly ticked pages. */
export function useLayoutSave(lang: Locale) {
  const layout = useSiteLayout();
  const router = useRouter();
  const [err, setErr] = useState("");
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  useCardDraft(false, saving);
  const run = async (body: Record<string, unknown>, patch: Partial<Layout>) => {
    if (busy.current) return false;
    busy.current = true;
    setSaving(true);
    setErr("");
    patchLayout(layout, patch);
    const r = await adminCall("layout", body);
    if (!r.ok) { setErr(errorText(r.error, lang)); restoreLayout(layout); }
    await reloadSiteLayout();
    if (r.ok) router.refresh();
    busy.current = false;
    setSaving(false);
    return r.ok;
  };
  return {
    layout, err, saving,
    order: (lists: Record<string, string[]>) => run({ action: "order", lists }, { orders: lists }),
    show: (key: string, home: string, changes: Record<string, boolean>) =>
      run({ action: "show", key, changes }, { placements: { [key]: applyShow(layout.placements[key], home, changes) } }),
  };
}

/**
 * After a move the button stays where it was on screen (the page scrolls with it) and keeps the keyboard focus.
 * A card moved into another block is a new element: its button is found again by its label.
 */
function follow(button: HTMLButtonElement) {
  const top = button.getBoundingClientRect().top;
  const label = button.getAttribute("aria-label") ?? "";
  setTimeout(() => {
    const now = button.isConnected ? button : document.querySelector<HTMLButtonElement>(`button[aria-label="${CSS.escape(label)}"]`);
    if (!now) return;
    const fold = now.closest("details");
    if (fold) fold.open = true;
    now.focus({ preventScroll: true });
    window.scrollBy({ top: now.getBoundingClientRect().top - top, behavior: "instant" });
  }, 0);
}

/** aria-disabled (not disabled) so focus is never dropped. */
function ToolButton({ label, name, off, onClick, children }: { label: string; name: string; off?: boolean; onClick: () => void; children?: string }) {
  return (
    <button
      type="button"
      className="btn btn--ghost pg-tool"
      aria-label={`${label}: ${name}`}
      aria-disabled={off || undefined}
      onClick={(e) => {
        if (off) return;
        follow(e.currentTarget);
        onClick();
      }}
    >
      {children ?? label}
    </button>
  );
}

export function MoveButtons({ lang, name, up, down, photo, saving }: { saving?: boolean; lang: Locale; name: string; /** null = cannot move that way */ up: (() => void) | null; down: (() => void) | null; /** orders pictures, so the words say so */ photo?: boolean }) {
  const [first, last] = photo ? [T.earlier[lang], T.later[lang]] : [T.up[lang], T.down[lang]];
  return (
    <>
      <ToolButton label={first} name={name} off={saving || !up} onClick={() => up?.()}>{`↑ ${first}`}</ToolButton>
      <ToolButton label={last} name={name} off={saving || !down} onClick={() => down?.()}>{`↓ ${last}`}</ToolButton>
    </>
  );
}

/** `of` says what the button acts on. A whole section asks first: it is easy to mistake for the one card under it. */
export function HideButton({ lang, name, hidden, onClick, of, saving }: { saving?: boolean; lang: Locale; name: string; hidden: boolean; onClick: () => void; of?: "card" | "unit" }) {
  const [ask, setAsk] = useState(false);
  const label = hidden
    ? of === "card" ? T.showCard[lang] : of === "unit" ? T.showUnit[lang] : T.show[lang]
    : of === "card" ? T.hideCard[lang] : of === "unit" ? T.hideUnit[lang] : T.hide[lang];
  if (of !== "unit") return <ToolButton label={label} name={name} off={saving} onClick={onClick} />;
  return (
    <>
      <ToolButton label={label} name={name} off={saving} onClick={hidden ? onClick : () => setAsk(true)} />
      <ConfirmDialog lang={lang} open={ask} title={T.askTitle[lang]} text={T.askText[lang]} confirmLabel={T.askGo[lang]} busy={false} onConfirm={() => { setAsk(false); onClick(); }} onCancel={() => setAsk(false)} />
    </>
  );
}

export const HiddenMark = ({ lang }: { lang: Locale }) => <span className="chip chip-unverified">{T.hidden[lang]}</span>;

/** For everyone: the device's share sheet, else copy the link (same language, scrolls to this card). */
export function ShareButton({ lang, anchor, title }: { lang: Locale; anchor: string; title: string }) {
  const [note, setNote] = useState<"copied" | { url: string } | null>(null);
  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}#${anchor}`;
    setNote(null);
    if (navigator.share) {
      try { await navigator.share({ title, url }); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); setNote("copied"); } catch { setNote({ url }); }
  };
  return (
    <p className="pg-share">
      <button type="button" className="lt__btn" aria-label={`${T.share[lang]}: ${title}`} onClick={() => void share()}>{T.share[lang]}</button>
      <span role="status" aria-live="polite">{note === "copied" ? T.copied[lang] : ""}</span>
      {note && note !== "copied" && <input className="input" dir="ltr" readOnly aria-label={T.copyThis[lang]} value={note.url} onFocus={(e) => e.currentTarget.select()} />}
    </p>
  );
}

/** The same "Show in" checklist photos have, for one card: its own page, the home page and every section page. */
export function CardPlaces({ lang, cardKey, home }: { lang: Locale; cardKey: string; home: string }) {
  const save = useLayoutSave(lang);
  const { places } = usePhotoPlaces();
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [ok, setOk] = useState("");
  const saved = (slug: string) => isOnPage(save.layout, cardKey, home, slug) && isVisible(save.layout, cardKey, home, slug);
  const changes = Object.fromEntries(Object.entries(draft).filter(([slug, on]) => on !== saved(slug)));
  const dirty = Object.keys(changes).length > 0;
  useCardDraft(dirty);
  if (!places) return null;
  const offered = places.filter((p) => p.slug !== GALLERY_PLACE);
  const submit = async () => {
    if (dirty && !(await save.show(cardKey, home, changes))) return;
    setDraft({}); setOk(T.saved[lang]);
  };
  return (
    <details className="pg-add">
      <summary>{T.showIn[lang]}</summary>
      <div className="pg-add__form adm">
        <fieldset className="pg-places-pick" disabled={save.saving}>
          <legend className="sr-only">{T.showIn[lang]}</legend>
          <p className="field-hint">{T.hint[lang]}</p>
          <div className="pg-places-pick__list">
            {offered.map((p) => (
              <label key={p.slug}>
                <input type="checkbox" checked={draft[p.slug] ?? saved(p.slug)} onChange={(e) => { setDraft((d) => ({ ...d, [p.slug]: e.target.checked })); setOk(""); }} />
                <span>{p.name[lang]}{p.slug === home ? ` ${T.own[lang]}` : ""}</span>
              </label>
            ))}
          </div>
          <button type="button" className="btn btn--primary" onClick={() => void submit()}>{T.save[lang]}</button>
          {dirty && <button type="button" className="btn" onClick={() => { setDraft({}); setOk(""); }}>{T.discard[lang]}</button>}
        </fieldset>
        {save.err && <p className="adm-msg adm-msg--bad" role="alert">{save.err}</p>}
        <p className="adm-msg" role="status" aria-live="polite">{ok}</p>
      </div>
    </details>
  );
}
