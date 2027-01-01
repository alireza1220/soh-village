"use client";
import { PhotoFrame } from "@/components/photo-frame";
import { PhotoZoom } from "@/components/photo-zoom";
import { Markdown } from "@/components/markdown";
import type { Locale } from "@/lib/i18n";
import { PriorityIcon } from "@/lib/admin-icons";
import { coverCaptionOf, postBodyImageUrl, postText, type PublicPost } from "@/lib/posts";
import { publicSupabase } from "@/lib/supabase";
import { coverUrls, dateBlock, fmtPostDate, fmtPostTime, nt, postWhen, priorityLabel } from "./news-common";

/** One post as an expandable card. The body is Markdown rendered by the safe <Markdown> component: never raw HTML. */
export function PostCard({ post, lang, open, onToggle }: { post: PublicPost; lang: Locale; open: boolean; onToggle?: (open: boolean) => void }) {
  const t = postText(post, lang);
  const [dt, tm] = post.eventAt ? [dateBlock(post.eventAt, lang), fmtPostTime(post.eventAt, lang)] : [null, ""];
  const kindLabel = nt[post.kind][lang];
  const cover = coverUrls(post);
  const pr = post.priority === "normal" ? null : post.priority;
  const caption = coverCaptionOf(post, lang);
  const sb = publicSupabase();
  const bodyImage = sb ? (name: string) => postBodyImageUrl(sb.url, post.id, name) : undefined;
  const body = t.body && <div className="nw-body"><Markdown text={t.body} lang={t.bodyLang} images={bodyImage} /></div>;
  return (
    <article className="nw-card" id={`post=${post.id}`} data-kind={post.kind} data-priority={post.priority}>
      {dt && (
        <div className="nw-date" aria-hidden="true">
          <b>{dt.day}</b><span>{dt.month}</span>
        </div>
      )}
      <div className="nw-card__main">
        {cover && open && (
          <figure className="nw-figure">
            <PhotoZoom lang={lang} src={cover.full} alt={caption ?? ""}><PhotoFrame className="nw-cover" src={cover.full} alt="" /></PhotoZoom>
            {caption && <figcaption className="nw-cap" dir="auto">{caption}</figcaption>}
          </figure>
        )}
        <p className="nw-meta">
          {pr && (
            <span className="nw-prio" data-priority={pr}>
              <PriorityIcon priority={pr} size={16} />{priorityLabel[pr][lang]}
            </span>
          )}
          <span className="tag">{kindLabel}</span>
          {post.eventAt ? (
            <span>{fmtPostDate(post.eventAt, lang)}{tm ? ` · ${tm}` : ""}</span>
          ) : (
            <span>{fmtPostDate(postWhen(post), lang)}</span>
          )}
          {t.place && <span>{nt.place[lang]}: <span lang={t.placeLang !== lang ? t.placeLang : undefined} dir="auto">{t.place}</span></span>}
        </p>
        {onToggle && <h3 className="nw-card__title" dir="auto" lang={t.titleLang !== lang ? t.titleLang : undefined}>
          <a href={`/${lang}/news/${post.id}`}>{t.title}</a>
        </h3>}
        {t.fellBack && <p className="nw-hint">{nt.also[lang]}</p>}
        {body && onToggle ? (
          <details className="nw-reader" open={open} onToggle={(event) => onToggle(event.currentTarget.open)}>
            <summary className="btn btn--ghost nw-toggle">
              <span className="nw-more">{nt.readMore[lang]}</span>
              <span className="nw-less">{nt.readLess[lang]}</span>
            </summary>
            {body}
          </details>
        ) : body}
      </div>
      {cover && !open && (
        <PhotoFrame className="nw-thumb" src={cover.thumb} alt="" small />
      )}
    </article>
  );
}
