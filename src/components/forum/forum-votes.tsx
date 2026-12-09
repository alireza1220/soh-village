"use client";
// Like / dislike buttons with their counts. Members vote (pressing the same button again clears the vote); everyone else sees the counts
// and a link to log in. The server decides the counts: they are replaced by its answer.
import Link from "next/link";
import { useState } from "react";
import type { Locale } from "@/lib/i18n";
import { errorText } from "@/lib/api-errors";
import { loginHref, rememberNext } from "@/lib/return-to";
import { forumVote } from "@/lib/use-forum";

const T = {
  like: { fa: "پسندیدم", en: "Like" },
  dislike: { fa: "نپسندیدم", en: "Dislike" },
  login: { fa: "برای رأی دادن وارد شوید", en: "Log in to vote" },
  likes: { fa: "پسند", en: "likes" },
  dislikes: { fa: "نپسند", en: "dislikes" },
};

const Thumb = ({ down }: { down?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={down ? { transform: "scaleY(-1)" } : undefined}>
    <path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
  </svg>
);

export type VoteState = { up: number; down: number; mine: number };

export function ForumVotes({ lang, target, id, state, member, next, onChange }: {
  lang: Locale; target: "thread" | "comment"; id: string; state: VoteState; member: boolean; next: string;
  onChange: (s: VoteState) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  if (!member) {
    const href = loginHref(lang, next);
    return (
      <div className="fo-votes" role="group" aria-label={T.login[lang]}>
        <Link className="fo-vote" href={href} onClick={() => rememberNext(next)} aria-label={`${T.like[lang]}: ${T.login[lang]}`}><Thumb /><span>{state.up}</span></Link>
        <Link className="fo-vote" href={href} onClick={() => rememberNext(next)} aria-label={`${T.dislike[lang]}: ${T.login[lang]}`}><Thumb down /><span>{state.down}</span></Link>
      </div>
    );
  }

  const cast = async (value: 1 | -1) => {
    if (busy) return;
    setBusy(true); setErr("");
    const r = await forumVote({ action: "vote", target, id, value: state.mine === value ? 0 : value });
    setBusy(false);
    if (r.ok) { onChange({ up: Number(r.data.up) || 0, down: Number(r.data.down) || 0, mine: Number(r.data.myVote) || 0 }); return; }
    setErr(errorText(r.error, lang)); // includes "your session ended, log in again" for a 401
  };

  return (
    <div className="fo-votes" role="group" aria-label={`${T.like[lang]} / ${T.dislike[lang]}`}>
      <button type="button" className="fo-vote" aria-pressed={state.mine === 1} disabled={busy} onClick={() => void cast(1)} aria-label={`${T.like[lang]} (${state.up} ${T.likes[lang]})`}><Thumb /><span>{state.up}</span></button>
      <button type="button" className="fo-vote" aria-pressed={state.mine === -1} disabled={busy} onClick={() => void cast(-1)} aria-label={`${T.dislike[lang]} (${state.down} ${T.dislikes[lang]})`}><Thumb down /><span>{state.down}</span></button>
      {err && <span className="adm-msg adm-msg--bad" role="alert">{err}</span>}
    </div>
  );
}
