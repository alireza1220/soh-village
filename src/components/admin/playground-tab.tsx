"use client";
// Admin playground: whole pages written in Markdown (with pictures and captions) that only admins can read and comment on.
// Nothing here is ever published. List -> open a page -> Review (rendered page + comments) or Edit (title, language, text).
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import type { Locale } from "@/lib/i18n";
import { Markdown } from "@/components/markdown";
import { errorText } from "@/lib/api-errors";
import { uploadTextImage, type ImageKit, type ImgItem } from "@/lib/image-kit";
import { PLAYGROUND_LIMITS, type PlaygroundComment, type PlaygroundLang, type PlaygroundListItem, type PlaygroundPage } from "@/lib/playground";
import { adminCall, fmtDate } from "./admin-api";
import { ConfirmDialog, DiscardDialog, useLeaveWarning } from "./confirm-dialog";
import { MarkdownField, MarkdownHelp } from "./markdown-field";

const T = {
  intro: { fa: "اینجا صفحه‌ی کامل می‌نویسید و فقط مدیران می‌توانند بخوانند و نظر بدهند. چیزی منتشر نمی‌شود.", en: "Write whole pages here. Only admins can read and comment on them. Nothing is published." },
  newTitle: { fa: "صفحه‌ی تازه", en: "New page" },
  title: { fa: "عنوان", en: "Title" },
  lang: { fa: "زبان متن", en: "Text language" },
  create: { fa: "ساختن صفحه", en: "Create page" },
  creating: { fa: "در حال ساختن...", en: "Creating..." },
  loading: { fa: "در حال بارگذاری...", en: "Loading..." },
  empty: { fa: "هنوز صفحه‌ای نیست.", en: "No pages yet." },
  retry: { fa: "تلاش دوباره", en: "Try again" },
  untitled: { fa: "بدون عنوان", en: "Untitled" },
  open: { fa: "باز کردن", en: "Open" },
  by: { fa: "نویسنده", en: "By" },
  edited: { fa: "آخرین ویرایش", en: "Last edited" },
  comments: { fa: "نظر", en: "comments" },
  openN: { fa: "باز", en: "open" },
  back: { fa: "بازگشت به فهرست", en: "Back to the list" },
  review: { fa: "بازبینی", en: "Review" },
  edit: { fa: "ویرایش", en: "Edit" },
  modes: { fa: "حالت صفحه", en: "Page mode" },
  refresh: { fa: "تازه کردن", en: "Refresh" },
  save: { fa: "ذخیره", en: "Save" },
  saving: { fa: "در حال ذخیره...", en: "Saving..." },
  saved: { fa: "ذخیره شد.", en: "Saved." },
  dirty: { fa: "تغییرات ذخیره‌نشده دارید؛ بازبینی همین نسخه را نشان می‌دهد.", en: "You have unsaved changes; the review shows this version." },
  emptyPage: { fa: "این صفحه هنوز متنی ندارد. به حالت ویرایش بروید.", en: "This page has no text yet. Switch to Edit." },
  hint: { fa: "عکس با دکمه‌ی «افزودن عکس» می‌آید و زیرنویس دارد. عکس‌های زمین بازی خصوصی‌اند و فقط مدیران می‌بینند.", en: "Add pictures with “Add image”; each can have a caption. Playground pictures are private: only admins see them." },
  del: { fa: "حذف صفحه", en: "Delete page" },
  dTitle: { fa: "این صفحه حذف شود؟", en: "Delete this page?" },
  dText: { fa: "صفحه با نظرها و عکس‌هایش برای همیشه حذف می‌شود و برگشتی ندارد.", en: "The page, its comments and its images are deleted for good. It cannot be undone." },
  dGo: { fa: "بله، حذف کن", en: "Yes, delete" },
  cTitle: { fa: "نظرها", en: "Comments" },
  cNone: { fa: "هنوز نظری نیست.", en: "No comments yet." },
  cLabel: { fa: "نظر شما", en: "Your comment" },
  cAdd: { fa: "فرستادن نظر", en: "Post comment" },
  cQuote: { fa: "نقل بخش انتخاب‌شده", en: "Quote the selected text" },
  cQuoteNone: { fa: "اول بخشی از صفحه را انتخاب کنید.", en: "Select some text on the page first." },
  cQuoteDrop: { fa: "برداشتن نقل", en: "Remove the quote" },
  cResolve: { fa: "حل شد", en: "Resolve" },
  cReopen: { fa: "باز کردن دوباره", en: "Reopen" },
  cDelete: { fa: "حذف نظر", en: "Delete comment" },
  cResolved: { fa: "حل‌شده", en: "Resolved" },
  hideResolved: { fa: "پنهان کردن نظرهای حل‌شده", en: "Hide resolved comments" },
  cDelTitle: { fa: "این نظر حذف شود؟", en: "Delete this comment?" },
  cDelText: { fa: "نظر برای همیشه حذف می‌شود.", en: "The comment is deleted for good." },
  fa: { fa: "فارسی", en: "Persian" },
  en: { fa: "انگلیسی", en: "English" },
  page: { fa: "صفحه‌ی بازبینی", en: "Page under review" },
};
const LANGS: PlaygroundLang[] = ["fa", "en"];

export function PlaygroundTab({ lang, onForbidden }: { lang: Locale; onForbidden: () => void }) {
  const [items, setItems] = useState<PlaygroundListItem[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [err, setErr] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [nt, setNt] = useState("");
  const [nl, setNl] = useState<PlaygroundLang>("fa");
  const [making, setMaking] = useState(false);
  const [createErr, setCreateErr] = useState("");

  const load = useCallback(async () => {
    setPhase("loading");
    const r = await adminCall("playground", { action: "list" });
    if (r.ok && Array.isArray(r.data.pages)) { setItems(r.data.pages as PlaygroundListItem[]); setPhase("ready"); return; }
    if (!r.ok && r.status === 403) { onForbidden(); return; }
    setErr(errorText(r.ok ? "store_failed" : r.error, lang));
    setPhase("error");
  }, [lang, onForbidden]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- first load of the list
  useEffect(() => { void load(); }, [load]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setMaking(true); setCreateErr("");
    const r = await adminCall("playground", { action: "create", fields: { title: nt, body: "", lang: nl } });
    setMaking(false);
    if (r.ok && r.data.page) { setNt(""); setOpenId((r.data.page as PlaygroundPage).id); return; }
    if (!r.ok && r.status === 403) { onForbidden(); return; }
    setCreateErr(errorText(r.ok ? "store_failed" : r.error, lang));
  };

  if (openId) return <PageView key={openId} lang={lang} id={openId} onForbidden={onForbidden} onClose={() => { setOpenId(null); void load(); }} />;

  return (
    <div className="adm-stack">
      <p className="adm-quiet">{T.intro[lang]}</p>
      <form className="adm-pg-new" onSubmit={create} noValidate>
        <h2 className="adm-h">{T.newTitle[lang]}</h2>
        <div className="adm-pg-new__row">
          <div className="field">
            <label className="label" htmlFor="pg-new-t">{T.title[lang]}</label>
            <input id="pg-new-t" className="input" type="text" maxLength={PLAYGROUND_LIMITS.title} value={nt} onChange={(e) => setNt(e.target.value)} />
          </div>
          <div className="field">
            <label className="label" htmlFor="pg-new-l">{T.lang[lang]}</label>
            <select id="pg-new-l" className="select" value={nl} onChange={(e) => setNl(e.target.value as PlaygroundLang)}>
              {LANGS.map((l) => <option key={l} value={l}>{T[l][lang]}</option>)}
            </select>
          </div>
          <button type="submit" className="btn btn--primary" disabled={making}>{making ? T.creating[lang] : T.create[lang]}</button>
        </div>
        {createErr && <p className="adm-msg adm-msg--bad" role="alert">{createErr}</p>}
      </form>
      {phase === "loading" && <p className="adm-quiet" role="status" aria-live="polite">{T.loading[lang]}</p>}
      {phase === "error" && (
        <div className="notice" role="alert"><p>{err}</p><button type="button" className="btn btn--primary" onClick={() => void load()}>{T.retry[lang]}</button></div>
      )}
      {phase === "ready" && items.length === 0 && <p className="adm-quiet">{T.empty[lang]}</p>}
      {phase === "ready" && items.length > 0 && (
        <ul className="adm-list">
          {items.map((p) => (
            <li key={p.id} className="adm-pg-item">
              <h3 className="adm-pg-item__title" dir="auto">{p.title || T.untitled[lang]}</h3>
              <p className="adm-quiet">{T.by[lang]} {p.authorName || "—"} · {T.edited[lang]} {fmtDate(p.updatedAt, lang, true)}</p>
              <p className="adm-quiet">
                <span className="tag">{T[p.lang][lang]}</span>{" "}
                {p.comments} {T.comments[lang]}{p.open > 0 ? ` (${p.open} ${T.openN[lang]})` : ""}
              </p>
              <button type="button" className="btn btn--ghost" onClick={() => setOpenId(p.id)}>{T.open[lang]}<span className="sr-only"> : {p.title || T.untitled[lang]}</span></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PageView({ lang, id, onForbidden, onClose }: { lang: Locale; id: string; onForbidden: () => void; onClose: () => void }) {
  const [page, setPage] = useState<PlaygroundPage | null>(null);
  const [comments, setComments] = useState<PlaygroundComment[]>([]);
  const [imgs, setImgs] = useState<ImgItem[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [err, setErr] = useState("");
  const [mode, setMode] = useState<"review" | "edit">("review");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pl, setPl] = useState<PlaygroundLang>("fa");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState(false);
  const [leaving, setLeaving] = useState(false); // "Back to the list" was pressed with unsaved changes
  const headRef = useRef<HTMLHeadingElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const loaded = useRef(false);

  const load = useCallback(async () => {
    const r = await adminCall("playground", { action: "get", id });
    if (r.ok && r.data.page) {
      const p = r.data.page as PlaygroundPage;
      setComments((r.data.comments as PlaygroundComment[]) ?? []);
      // Signed addresses are renewed on every load; pictures added in this session keep their local copy until then.
      setImgs((have) => {
        const fresh = (r.data.images as ImgItem[]) ?? [];
        return [...fresh, ...have.filter((h) => !fresh.some((f) => f.name === h.name))];
      });
      if (!loaded.current) { loaded.current = true; setPage(p); setTitle(p.title); setBody(p.body); setPl(p.lang); if (!p.body) setMode("edit"); }
      setPhase("ready");
      return;
    }
    if (!r.ok && r.status === 403) { onForbidden(); return; }
    setErr(errorText(r.ok ? "store_failed" : r.error, lang));
    setPhase("error");
  }, [id, lang, onForbidden]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- first load of the page
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (phase === "ready") headRef.current?.focus(); }, [phase]);

  const dirty = !!page && (title !== page.title || body !== page.body || pl !== page.lang);
  useLeaveWarning(dirty);

  const kit = useMemo<ImageKit>(() => ({
    items: imgs,
    urlOf: (name) => imgs.find((i) => i.name === name)?.url ?? null,
    blocked: null,
    upload: async (file) => {
      const r = await uploadTextImage(file, async (ext) => {
        const sg = await adminCall("playground", { action: "image_sign", id, ext });
        if (!sg.ok) { if (sg.status === 403) onForbidden(); return { ok: false, error: sg.error }; }
        const up = sg.data.upload as { url?: string } | undefined;
        return up?.url && typeof sg.data.name === "string" ? { ok: true, name: sg.data.name, url: up.url } : { ok: false, error: "upload_failed" };
      });
      if (r.ok) setImgs((have) => [...have, r.item]);
      return r;
    },
  }), [imgs, id, onForbidden]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const r = await adminCall("playground", { action: "update", id, fields: { title, body, lang: pl } });
    setBusy(false);
    if (r.ok && r.data.page) {
      const p = r.data.page as PlaygroundPage;
      setPage(p); setTitle(p.title); setBody(p.body); setPl(p.lang);
      setMsg({ ok: true, text: T.saved[lang] });
      return;
    }
    if (!r.ok && r.status === 403) { onForbidden(); return; }
    setMsg({ ok: false, text: errorText(r.ok ? "store_failed" : r.error, lang) });
  };

  const remove = async () => {
    setBusy(true);
    const r = await adminCall("playground", { action: "delete", id });
    setBusy(false); setAsk(false);
    if (r.ok) { onClose(); return; }
    if (r.status === 403) { onForbidden(); return; }
    setMsg({ ok: false, text: errorText(r.error, lang) });
  };

  if (phase === "loading") return <p className="adm-quiet" role="status" aria-live="polite">{T.loading[lang]}</p>;
  if (phase === "error" || !page) {
    return (
      <div className="notice" role="alert">
        <p>{err}</p>
        <div className="adm-row">
          <button type="button" className="btn btn--primary" onClick={() => { setPhase("loading"); void load(); }}>{T.retry[lang]}</button>
          <button type="button" className="btn btn--ghost" onClick={onClose}>{T.back[lang]}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="adm-stack adm-pg">
      <div className="adm-row">
        <button type="button" className="btn btn--ghost" onClick={() => (dirty ? setLeaving(true) : onClose())}>{T.back[lang]}</button>
        <div className="adm-md__tabs" role="group" aria-label={T.modes[lang]}>
          {(["review", "edit"] as const).map((m) => (
            <button key={m} type="button" className="adm-md__tab" aria-pressed={mode === m} onClick={() => setMode(m)}>{T[m][lang]}</button>
          ))}
        </div>
        <button type="button" className="btn btn--ghost" onClick={() => void load()}>{T.refresh[lang]}</button>
      </div>
      <h2 className="adm-h" ref={headRef} tabIndex={-1} dir="auto">{title || T.untitled[lang]}</h2>
      <p className="adm-quiet">{T.by[lang]} {page.authorName || "—"} · {T.edited[lang]} {fmtDate(page.updatedAt, lang, true)}</p>
      {dirty && <p className="notice adm-pg-dirty" role="status">{T.dirty[lang]}</p>}

      {mode === "edit" ? (
        <form className="adm-editor" onSubmit={save} noValidate>
          <div className="adm-editor__meta">
            <div className="field">
              <label className="label" htmlFor="pg-t">{T.title[lang]}</label>
              <input id="pg-t" className="input" type="text" lang={pl} dir={pl === "fa" ? "rtl" : "ltr"} maxLength={PLAYGROUND_LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="field">
              <label className="label" htmlFor="pg-l">{T.lang[lang]}</label>
              <select id="pg-l" className="select" value={pl} onChange={(e) => setPl(e.target.value as PlaygroundLang)}>
                {LANGS.map((l) => <option key={l} value={l}>{T[l][lang]}</option>)}
              </select>
            </div>
          </div>
          <p className="field-hint">{T.hint[lang]}</p>
          <MarkdownHelp lang={lang} />
          <MarkdownField lang={lang} code={pl} id="pg-body" label={T.page[lang]} value={body} onChange={setBody} maxLength={PLAYGROUND_LIMITS.body} images={kit} rows={24} />
          <p className={`adm-msg${msg && !msg.ok ? " adm-msg--bad" : ""}`} role="status" aria-live="polite">{msg?.text ?? ""}</p>
          <div className="adm-row">
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? T.saving[lang] : T.save[lang]}</button>
            <button type="button" className="btn btn--quiet-danger adm-end" onClick={() => setAsk(true)} disabled={busy}>{T.del[lang]}</button>
          </div>
          <ConfirmDialog lang={lang} open={ask} title={T.dTitle[lang]} text={T.dText[lang]} confirmLabel={T.dGo[lang]} busy={busy} onConfirm={() => void remove()} onCancel={() => setAsk(false)} />
        </form>
      ) : (
        <div className="adm-pg-review">
          <div className="adm-pg-paper" ref={pageRef} tabIndex={0} aria-label={T.page[lang]}>
            {body.trim() ? <Markdown text={body} lang={pl} images={kit.urlOf} /> : <p className="adm-quiet">{T.emptyPage[lang]}</p>}
          </div>
          <Comments lang={lang} pageId={id} comments={comments} setComments={setComments} pageRef={pageRef} onForbidden={onForbidden} />
        </div>
      )}
      <DiscardDialog lang={lang} open={leaving} onCancel={() => setLeaving(false)} onDiscard={onClose} />
    </div>
  );
}

function Comments({ lang, pageId, comments, setComments, pageRef, onForbidden }: {
  lang: Locale; pageId: string; comments: PlaygroundComment[]; setComments: (f: (c: PlaygroundComment[]) => PlaygroundComment[]) => void;
  pageRef: RefObject<HTMLDivElement | null>; onForbidden: () => void;
}) {
  const [text, setText] = useState("");
  const [quote, setQuote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [hide, setHide] = useState(false);
  const [del, setDel] = useState<string | null>(null);

  const fail = (r: { ok: false; status: number; error: string }) => {
    if (r.status === 403) { onForbidden(); return; }
    setMsg({ ok: false, text: errorText(r.error, lang) });
  };

  const grab = () => {
    const sel = typeof window === "undefined" ? null : window.getSelection();
    const t = sel?.toString().replace(/\s+/g, " ").trim() ?? "";
    const inside = !!sel?.anchorNode && !!pageRef.current?.contains(sel.anchorNode);
    if (!t || !inside) { setMsg({ ok: false, text: T.cQuoteNone[lang] }); return; }
    setMsg(null);
    setQuote(t.slice(0, PLAYGROUND_LIMITS.quote));
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const r = await adminCall("playground", { action: "comment_add", id: pageId, body: text, quote: quote || undefined });
    setBusy(false);
    if (r.ok && r.data.comment) { setComments((c) => [...c, r.data.comment as PlaygroundComment]); setText(""); setQuote(""); return; }
    if (!r.ok) fail(r);
  };

  const toggle = async (c: PlaygroundComment) => {
    const r = await adminCall("playground", { action: "comment_resolve", commentId: c.id, resolved: !c.resolved });
    if (r.ok && r.data.comment) { const n = r.data.comment as PlaygroundComment; setComments((all) => all.map((x) => (x.id === n.id ? n : x))); return; }
    if (!r.ok) fail(r);
  };

  const remove = async () => {
    if (!del) return;
    setBusy(true);
    const r = await adminCall("playground", { action: "comment_delete", commentId: del });
    setBusy(false);
    const gone = del;
    setDel(null);
    if (r.ok || r.error === "not_found") { setComments((all) => all.filter((x) => x.id !== gone)); return; }
    fail(r);
  };

  const shown = hide ? comments.filter((c) => !c.resolved) : comments;
  return (
    <section className="adm-pg-comments" aria-labelledby="pg-c-h">
      <h3 id="pg-c-h" className="adm-h">{T.cTitle[lang]} ({comments.length})</h3>
      {comments.some((c) => c.resolved) && (
        <label className="adm-pg-check"><input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} /> <span>{T.hideResolved[lang]}</span></label>
      )}
      {shown.length === 0 ? <p className="adm-quiet">{T.cNone[lang]}</p> : (
        <ul className="adm-pg-clist">
          {shown.map((c) => (
            <li key={c.id} className="adm-pg-comment" data-resolved={c.resolved}>
              <p className="adm-quiet"><b>{c.authorName || "—"}</b> · {fmtDate(c.createdAt, lang, true)}{c.resolved ? ` · ${T.cResolved[lang]}` : ""}</p>
              {c.quote && <blockquote className="adm-pg-quote" dir="auto">{c.quote}</blockquote>}
              <p className="adm-pg-cbody" dir="auto">{c.body}</p>
              <div className="adm-row">
                <button type="button" className="btn btn--ghost" onClick={() => void toggle(c)}>{c.resolved ? T.cReopen[lang] : T.cResolve[lang]}</button>
                <button type="button" className="btn btn--quiet-danger" onClick={() => setDel(c.id)}>{T.cDelete[lang]}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form className="adm-pg-cform" onSubmit={add} noValidate>
        <div className="field">
          <label className="label" htmlFor="pg-c-t">{T.cLabel[lang]}</label>
          {quote && (
            <div className="adm-pg-quote-pick">
              <blockquote className="adm-pg-quote" dir="auto">{quote}</blockquote>
              <button type="button" className="btn btn--quiet-danger" onClick={() => setQuote("")}>{T.cQuoteDrop[lang]}</button>
            </div>
          )}
          <textarea id="pg-c-t" className="textarea" rows={4} maxLength={PLAYGROUND_LIMITS.comment} dir="auto" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="adm-row">
          <button type="submit" className="btn btn--primary" disabled={busy || !text.trim()}>{T.cAdd[lang]}</button>
          <button type="button" className="btn btn--ghost" onClick={grab}>{T.cQuote[lang]}</button>
        </div>
        <p className={`adm-msg${msg && !msg.ok ? " adm-msg--bad" : ""}`} role="status" aria-live="polite">{msg?.text ?? ""}</p>
      </form>
      <ConfirmDialog lang={lang} open={!!del} title={T.cDelTitle[lang]} text={T.cDelText[lang]} confirmLabel={T.dGo[lang]} busy={busy} onConfirm={() => void remove()} onCancel={() => setDel(null)} />
    </section>
  );
}
