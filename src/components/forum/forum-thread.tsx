"use client";
// One conversation: the question, its comments, the comment box (members) and the like / dislike buttons.
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { AuthGate } from "@/components/auth-gate";
import { Markdown } from "@/components/markdown";
import { useSession } from "@/components/use-session";
import { fmtPostDate, fmtPostTime } from "@/components/news/news-common";
import type { Locale } from "@/lib/i18n";
import { errorText } from "@/lib/api-errors";
import { CATEGORY_LABEL, FORUM_LIMITS, textLang, type ForumComment, type ForumThread } from "@/lib/forum";
import { fetchComments, fetchThread, forumPost, myPosts, myVotes } from "@/lib/use-forum";
import { ForumVotes, type VoteState } from "./forum-votes";

const T = {
  back: { fa: "همه‌ی گفت‌وگوها", en: "All conversations" },
  loading: { fa: "در حال بارگذاری...", en: "Loading..." },
  gone: { fa: "این گفت‌وگو پیدا نشد؛ شاید برداشته شده است.", en: "This conversation was not found; it may have been removed." },
  failed: { fa: "بارگذاری نشد. دوباره امتحان کنید.", en: "Could not load. Try again." },
  retry: { fa: "تلاش دوباره", en: "Try again" },
  by: { fa: "از", en: "by" },
  member: { fa: "یکی از اعضا", en: "A member" },
  closed: { fa: "این گفت‌وگو بسته است و نظر تازه نمی‌پذیرد.", en: "This conversation is closed to new comments." },
  pinned: { fa: "سنجاق‌شده", en: "Pinned" },
  comments: { fa: "نظرها", en: "Comments" },
  none: { fa: "هنوز نظری نیست. اولین نفر باشید.", en: "No comments yet. Be the first." },
  yours: { fa: "نظر شما", en: "Your comment" },
  send: { fa: "فرستادن نظر", en: "Post comment" },
  sending: { fa: "در حال فرستادن...", en: "Posting..." },
  del: { fa: "حذف نظر من", en: "Delete my comment" },
  delThreadQ: { fa: "گفت‌وگوی شما حذف شود؟", en: "Delete your conversation?" },
  delCommentQ: { fa: "نظر شما حذف شود؟", en: "Delete your comment?" },
  delText: { fa: "از چشم همه پنهان می‌شود. اگر پشیمان شدید فقط مدیران می‌توانند برش گردانند.", en: "It is hidden from everyone. If you change your mind only an admin can bring it back." },
  delGo: { fa: "بله، حذف کن", en: "Yes, delete" },
  delThread: { fa: "حذف گفت‌وگوی من", en: "Delete my conversation" },
};

const authorOf = (name: string | null, lang: Locale) => name ?? T.member[lang];
type DeleteTarget = { target: "thread" | "comment"; id: string };

export function ForumThreadView({ lang, id, initial, onBack }: {
  lang: Locale;
  id: string;
  initial?: { thread: ForumThread; comments: ForumComment[] };
  onBack?: () => void;
}) {
  const { session } = useSession();
  const userId = session?.user.id;
  const member = !!userId;
  const uid = useId();
  const [thread, setThread] = useState<ForumThread | undefined | null | "loading">(initial?.thread ?? "loading");
  const [comments, setComments] = useState<ForumComment[]>(initial?.comments ?? []);
  const [actions, setActions] = useState<{
    userId?: string;
    thread: boolean;
    comments: string[];
    votes: Record<string, VoteState>;
    ask?: DeleteTarget | null;
  }>();
  // Keep public counts, but never show another viewer's controls or vote.
  const mine = userId && actions?.userId === userId ? actions : undefined;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [attempt, setAttempt] = useState(0);
  const ask = mine?.ask;
  const setAsk = (ask: DeleteTarget | null) => setActions((cur) =>
    cur && cur.userId === userId ? { ...cur, ask } : cur);
  const [delBusy, setDelBusy] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const next = `/${lang}/forum/${id}`;
  const router = useRouter();
  const back = onBack ?? (() => router.push(`/${lang}/forum`));

  // Loads the conversation, its comments and (for a member) their votes; again after a retry or a new comment.
  useEffect(() => {
    if (initial && !userId && !attempt) return;
    let live = true;
    void (async () => {
      const [t, c] = await Promise.all([fetchThread(id), fetchComments(id)]);
      if (!live) return;
      if (t === null || c === null) { setThread(null); return; }
      // my_votes answers for up to 100 ids of each kind per call, so the comments go in chunks of 100.
      const chunks: string[][] = [];
      for (let i = 0; i < c.length; i += 100) chunks.push(c.slice(i, i + 100).map((x) => x.id));
      const [mv, mp] = userId
        ? await Promise.all([
            Promise.all(chunks.length ? chunks.map((ids, i) => myVotes(i === 0 && t ? [t.id] : [], ids)) : [myVotes(t ? [t.id] : [], [])]).then((parts) => Object.assign({}, ...parts) as Record<string, number>),
            myPosts(id),
          ])
        : [{} as Record<string, number>, { thread: false, comments: [] as string[] }];
      if (!live) return;
      const v: Record<string, VoteState> = {};
      if (t) v[t.id] = { up: t.up, down: t.down, mine: mv[t.id] ?? 0 };
      for (const x of c) v[x.id] = { up: x.up, down: x.down, mine: mv[x.id] ?? 0 };
      setThread(t);
      setComments(c);
      setActions({ userId, ...mp, votes: v });
    })();
    return () => { live = false; };
  }, [id, userId, attempt, initial]);

  const comment = async (e: FormEvent) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    const r = await forumPost({ action: "comment_create", threadId: id, body: text });
    setBusy(false);
    if (r.ok) { setText(""); setAttempt((n) => n + 1); return; }
    setErr(errorText(r.error, lang));
  };
  const remove = async () => {
    if (!ask) return;
    setDelBusy(true); setErr("");
    const r = await forumPost({ action: "delete", target: ask.target, id: ask.id });
    setDelBusy(false);
    const was = ask; setAsk(null);
    if (r.ok) { if (was.target === "thread") back(); else setAttempt((n) => n + 1); }
    else setErr(errorText(r.error, lang));
  };
  // The conversation's title takes focus once it is shown (keyboard and screen-reader users land on it).
  const loaded = typeof thread === "object" && thread !== null;
  useEffect(() => { if (loaded) titleRef.current?.focus(); }, [loaded, id]);

  if (thread === "loading") return <p className="adm-quiet" role="status" aria-live="polite">{T.loading[lang]}</p>;
  if (thread === null) return <div className="notice" role="alert"><p>{T.failed[lang]}</p><button type="button" className="btn btn--primary" onClick={() => { setThread("loading"); setAttempt((n) => n + 1); }}>{T.retry[lang]}</button></div>;
  if (thread === undefined) return <div className="notice"><p>{T.gone[lang]}</p><button type="button" className="btn btn--ghost" onClick={back}>{T.back[lang]}</button></div>;

  const state = (x: { id: string; up: number; down: number }): VoteState => {
    const counts = actions?.votes[x.id] ?? x;
    return { up: counts.up, down: counts.down, mine: mine?.votes[x.id]?.mine ?? 0 };
  };
  const setState = (key: string, s: VoteState) => setActions((cur) => {
    if (cur && cur.userId !== userId) return cur;
    const viewer = cur ?? { userId, thread: false, comments: [], votes: {} };
    return { ...viewer, votes: { ...viewer.votes, [key]: s } };
  });
  return (
    <article className="fo-thread">
      {onBack ? <button type="button" className="fo-back" onClick={onBack}>{T.back[lang]}</button>
        : <a className="fo-back" href={`/${lang}/forum`}>{T.back[lang]}</a>}
      <p className="fo-meta">
        {thread.pinned && <span className="tag fo-pin">{T.pinned[lang]}</span>}
        <span className="tag">{CATEGORY_LABEL[thread.category][lang]}</span>
        <span>{T.by[lang]} <b>{authorOf(thread.authorName, lang)}</b></span>
        <span>{fmtPostDate(thread.createdAt, lang)}</span>
      </p>
      <h2 className="fo-title" dir="auto" ref={titleRef} tabIndex={-1}>{thread.title}</h2>
      <div className="fo-body"><Markdown text={thread.body} lang={textLang(thread.body)} /></div>
      <div className="fo-actions">
        <ForumVotes lang={lang} target="thread" id={thread.id} state={state(thread)} member={member} next={next} onChange={(s) => setState(thread.id, s)} />
        {mine?.thread && <button type="button" className="fo-link" onClick={() => setAsk({ target: "thread", id: thread.id })}>{T.delThread[lang]}</button>}
      </div>
      {err && <p className="adm-msg adm-msg--bad" role="alert">{err}</p>}
      {thread.locked && <p className="notice" role="note">{T.closed[lang]}</p>}

      <section className="fo-comments" aria-labelledby={`${uid}-c`}>
        <h3 id={`${uid}-c`} className="fo-h">{T.comments[lang]} ({comments.length})</h3>
        {comments.length === 0 ? <p className="adm-quiet">{T.none[lang]}</p> : (
          <ul className="fo-list">
            {comments.map((c) => (
              <li key={c.id} className="fo-comment">
                <p className="fo-meta"><b>{authorOf(c.authorName, lang)}</b><span>{fmtPostDate(c.createdAt, lang)} · {fmtPostTime(c.createdAt, lang)}</span></p>
                <div className="fo-body"><Markdown text={c.body} lang={textLang(c.body)} /></div>
                <div className="fo-actions">
                  <ForumVotes lang={lang} target="comment" id={c.id} state={state(c)} member={member} next={next} onChange={(s) => setState(c.id, s)} />
                  {mine?.comments.includes(c.id) && <button type="button" className="fo-link" onClick={() => setAsk({ target: "comment", id: c.id })}>{T.del[lang]}</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {!thread.locked && (
          <AuthGate lang={lang} reason="forum" next={next} requireProfile={false}>
            <form className="fo-form" onSubmit={comment} noValidate>
              <div className="field">
                <label className="label" htmlFor={`${uid}-t`}>{T.yours[lang]}</label>
                <textarea id={`${uid}-t`} className="textarea" rows={4} dir="auto" maxLength={FORUM_LIMITS.comment} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
              </div>
              <button type="submit" className="btn btn--primary" disabled={busy || !text.trim()}>{busy ? T.sending[lang] : T.send[lang]}</button>
            </form>
          </AuthGate>
        )}
      </section>
      <ConfirmDialog lang={lang} open={!!ask} title={ask?.target === "thread" ? T.delThreadQ[lang] : T.delCommentQ[lang]} text={T.delText[lang]} confirmLabel={T.delGo[lang]} busy={delBusy} onConfirm={() => void remove()} onCancel={() => setAsk(null)} />
    </article>
  );
}
