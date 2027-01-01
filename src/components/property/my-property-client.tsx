"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { AuthGate } from "@/components/auth-gate";
import { Arrow, ChevronEnd } from "@/components/icons";
import { CameraI, CatIcon, PlusI, RefreshI } from "@/components/market-icons";
import { PageLoginLink } from "@/components/page-login-link";
import { useSession } from "@/components/use-session";
import { forgetSession } from "@/lib/auth";
import type { Locale } from "@/lib/i18n";
import { PROPERTY_LIMITS, propertyError, type PropertyList, type PropertyRecord, type SharedSummary } from "@/lib/my-property";
import { propertyCall } from "./property-api";
import { PropertyEditor, Sharing } from "./property-forms";
import { PropertyExport } from "./property-export";
import { PropertyMap } from "./property-map";
import { PropertyPhotos } from "./property-photos";
import { Username } from "./property-username";
import "@/styles/admin.css";

type Props = { lang: Locale };
type View = { id?: string; editing?: boolean; shared?: boolean };

export function MyPropertyClient({ lang }: Props) {
  const { session } = useSession();
  return (
    <AuthGate lang={lang} reason="property" next={`/${lang}/my-property`} requireProfile={false}>
      {session && <Properties key={session.user.id} lang={lang} userId={session.user.id} />}
    </AuthGate>
  );
}

function Properties({ lang, userId }: Props & { userId: string }) {
  const fa = lang === "fa";
  const container = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const request = useRef(0);
  const navigating = useRef(false);
  const viewRef = useRef<View>({});
  const [list, setList] = useState<PropertyList | null>(null);
  const [shared, setShared] = useState<PropertyRecord | null>(null);
  const [sharedPending, setSharedPending] = useState(false);
  const [photosBusy, setPhotosBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [view, setView] = useState<View>({});
  const mine = view.shared ? undefined : list?.mine.find((p) => p.id === view.id);
  const item = view.shared ? shared : mine;

  const photoActivity = useCallback((busy: boolean) => {
    // A file picker can trigger a focus refresh just before the upload starts.
    // Let the upload's own reconciliation replace that earlier read.
    if (busy) {
      request.current++;
      navigating.current = false;
    }
    setPhotosBusy(busy);
  }, []);

  const open = useCallback((next: View) => {
    if (!active.current) return;
    // Invalidate an earlier click or background refresh before showing a draft.
    request.current++;
    navigating.current = false;
    viewRef.current = next;
    setView(next);
    requestAnimationFrame(() => {
      const book = container.current;
      if (!book) return;
      book.focus({ preventScroll: true });
      if (book.getBoundingClientRect().top < 0) book.scrollIntoView({ block: "start" });
    });
  }, []);

  const load = useCallback(async (next?: View) => {
    if (!active.current || (!next && (viewRef.current.editing || navigating.current))) return;
    navigating.current = !!next;
    const seq = ++request.current;
    const target = next ?? viewRef.current;
    const result = await propertyCall(userId, target.shared ? { action: "shared", id: target.id } : { action: "list" });
    if (seq !== request.current) return;
    navigating.current = false;
    const hidden = document.hidden;
    setProblem(result.ok || (target.shared && result.status === 404) ? "" : String(result.data.error));
    setSharedPending(hidden);
    setShared(target.shared && result.ok && !hidden ? result.data.property as PropertyRecord : null);
    if (!target.shared) {
      const data = result.data as PropertyList;
      setList(result.ok ? (hidden ? { ...data, shared: [] } : data) : null);
    }
    if (next) open(next);
  }, [open, userId]);
  const reload = useCallback(() => load(), [load]);

  // Cache Components hides a route without unmounting it. Discard the data
  // and invalidate in-flight reads when this page leaves the screen.
  useLayoutEffect(() => {
    active.current = true;
    const clear = () => {
      active.current = false;
      request.current++;
      navigating.current = false;
      viewRef.current = {};
      setShared(null);
      setSharedPending(false);
      setPhotosBusy(false);
      setList(null);
      setProblem("");
      setView({});
    };
    const restore = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      active.current = true;
      void reload();
    };
    const timer = window.setTimeout(reload, 0);
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", restore);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", restore);
      clear();
    };
  }, [reload]);

  // Recheck grants on return to this tab and while shared items are visible.
  const watching = view.shared ? !!shared : !!list?.shared.length && !view.id && !view.editing;
  useEffect(() => {
    if (view.editing || photosBusy) return;
    function refresh() { if (document.visibilityState === "visible") void reload(); }
    function visibility() {
      if (document.hidden && !mine) {
        // Drop shared rows and photo blobs while away, including the list.
        request.current++;
        navigating.current = false;
        setSharedPending(true);
        setShared(null);
        setList((old) => old && { ...old, shared: [] });
      } else if (!document.hidden && !mine) void reload();
    }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visibility);
    // The tab may have become visible between dropping the data and subscribing.
    if (sharedPending && !mine) refresh();
    const timer = watching ? window.setInterval(refresh, view.id ? 15000 : 45000) : undefined;
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visibility);
      window.clearInterval(timer);
    };
  }, [watching, sharedPending, view.editing, view.id, mine, photosBusy, reload]);

  if (problem) return (
    <div className="mk-msg mk-msg--warn mk-row" role="alert">
      {propertyError(problem, lang)}
      <button className="btn btn--ghost" type="button" onClick={reload}><RefreshI />{fa ? "تلاش دوباره" : "Try again"}</button>
      {problem === "unauthorized" && (
        <PageLoginLink lang={lang} className="link mk-tap" onClick={forgetSession}>{fa ? "ورود دوباره" : "Log in again"}</PageLoginLink>
      )}
    </div>
  );
  const loading = <p role="status" className="muted">{fa ? "در حال بارگذاری…" : "Loading…"}</p>;
  if (!list) return loading;

  const onClaim = (username: string) => setList((old) => old && { ...old, username });
  const back = (
    <button type="button" className="link-arrow mp-back" disabled={photosBusy} onClick={() => load({})}>
      <Arrow />{fa ? "فهرست ملک‌ها" : "All properties"}
    </button>
  );
  return (
    <div className="mp-book mk-stack" tabIndex={-1} ref={container}>
      {view.id && !item ? (
        <>{back}{view.shared && sharedPending ? loading : <p role="status">{propertyError("not_found", lang)}</p>}</>
      ) : view.editing ? (
        <PropertyEditor lang={lang} userId={userId} item={mine}
          onCancel={() => { open({ id: view.id }); void reload(); }}
          onSave={(id) => load({ id })} />
      ) : item ? (
        <>
          {back}
          <section className="mk-panel">
            <div className="mp-bar">
              <h2 dir="auto">{item.title}</h2>
              {mine && <button className="btn btn--ghost" type="button" disabled={photosBusy} onClick={() => open({ id: item.id, editing: true })}>{fa ? "ویرایش" : "Edit"}</button>}
            </div>
            {!mine && <p className="muted"><bdi dir="ltr">@{item.owner}</bdi> · {fa ? "فقط برای دیدن" : "View only"}</p>}
            {item.specification && <div className="mp-note"><h3>{fa ? "مشخصات" : "Specifications"}</h3><p dir="auto">{item.specification}</p></div>}
            {item.details && <div className="mp-note"><h3>{fa ? "توضیحات" : "Details"}</h3><p dir="auto">{item.details}</p></div>}
            <PropertyPhotos lang={lang} userId={userId} property={item} editable={!!mine} onChange={reload} onBusyChange={photoActivity} />
            <PropertyMap lang={lang} lat={item.lat} lon={item.lon} />
            {mine && !photosBusy && <PropertyExport lang={lang} userId={userId} id={item.id} />}
          </section>
          {mine && <Sharing userId={userId} lang={lang} item={mine} username={list.username} onClaim={onClaim} refresh={reload} />}
          <RemoveProperty lang={lang} userId={userId} item={item} mine={!!mine} disabled={photosBusy} onRemoved={() => load({})} />
        </>
      ) : (
        <>
          <section className="mp-section">
            <div className="mp-bar">
              <h2>{fa ? "ملک‌های من" : "My properties"}</h2>
              {list.mine.length < PROPERTY_LIMITS.max && (
                <button type="button" className="btn btn--primary" onClick={() => open({ editing: true })}>
                  <PlusI />{fa ? "افزودن ملک" : "Add property"}
                </button>
              )}
            </div>
            {list.mine.length >= PROPERTY_LIMITS.max && <p className="muted">{propertyError("too_many", lang)}</p>}
            {list.mine.length ? (
              <>
                <Rows items={list.mine} lang={lang} select={(id) => open({ id })} />
                <PropertyExport lang={lang} userId={userId} />
              </>
            ) : <p className="mp-empty">{fa ? "هنوز ملکی اضافه نکرده‌اید." : "You haven’t added a property yet."}</p>}
          </section>
          <section className="mp-section">
            <div className="mp-bar">
              <h2>{fa ? "به اشتراک گذاشته شده با من" : "Shared with me"}</h2>
              <button type="button" className="mp-refresh" onClick={reload}>
                <RefreshI />{fa ? "تازه‌سازی" : "Refresh"}
              </button>
            </div>
            <Username lang={lang} userId={userId} username={list.username} onClaim={onClaim} />
            {sharedPending ? loading : list.shared.length
              ? <Rows items={list.shared} lang={lang} select={(id) => load({ id, shared: true })} />
              : <p className="mp-empty">{fa ? "هنوز کسی ملکی با شما به اشتراک نگذاشته است." : "No properties have been shared with you yet."}</p>}
          </section>
        </>
      )}
    </div>
  );
}

function RemoveProperty({ lang, userId, item, mine, disabled, onRemoved }: Props & {
  userId: string; item: PropertyRecord; mine: boolean; disabled: boolean; onRemoved: () => Promise<void>;
}) {
  const fa = lang === "fa";
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<PropertyRecord | null>(null);
  const [error, setError] = useState("");
  const label = mine ? (fa ? "حذف ملک" : "Delete property") : (fa ? "برداشتن از فهرست من" : "Remove from my list");
  const prompt = mine
    ? (fa ? "ملک، همهٔ عکس‌ها و دسترسی‌ها حذف شوند؟" : "Delete this property, all its photos and shared access?")
    : (fa ? "این ملک از فهرست شما برداشته شود؟" : "Remove this property from your list?");

  async function remove() {
    if (!confirm || busy) return;
    setBusy(true);
    const result = await propertyCall(userId, { action: mine ? "delete" : "leave", id: confirm.id, revision: confirm.revision });
    if (result.ok || result.status === 404) await onRemoved();
    else setError(String(result.data.error));
    setConfirm(null);
    setBusy(false);
  }

  return (
    <div>
      <button type="button" className="btn btn--quiet-danger" disabled={busy || disabled} onClick={() => setConfirm(item)}>{label}</button>
      <ConfirmDialog lang={lang} open={!!confirm} busy={busy} title={prompt} text={confirm?.title ?? ""}
        confirmLabel={label} onConfirm={remove} onCancel={() => { if (!busy) setConfirm(null); }} />
      {error && <p role="alert" className="mk-msg mk-msg--warn">{propertyError(error, lang)}</p>}
    </div>
  );
}

function Rows({ lang, items, select }: Props & { items: (PropertyRecord | SharedSummary)[]; select: (id: string) => void }) {
  return (
    <ul className="mp-list">
      {items.map((item) => {
        const shared = "photoCount" in item;
        const count = shared ? item.photoCount : item.images.length;
        const pinned = shared ? item.pinned : item.lat !== null;
        return (
          <li key={item.id}>
            <button className="mp-row" type="button" onClick={() => select(item.id)}>
              <span className="mp-icon"><CatIcon cat={pinned ? "tourism" : "house"} size={24} /></span>
              <span className="mp-summary">
                <strong><bdi>{item.title}</bdi></strong>
                {shared && <bdi dir="ltr">@{item.owner}</bdi>}
                {!shared && !!item.sharedWith.length && <span>{lang === "fa" ? "به اشتراک گذاشته‌ام" : "Shared"}</span>}
              </span>
              {!!count && <span className="mp-count"><CameraI /><span className="sr-only">{lang === "fa" ? "تعداد عکس" : "Photos"}</span>{count.toLocaleString(lang)}</span>}
              <ChevronEnd />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
