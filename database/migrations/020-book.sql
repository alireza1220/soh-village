-- Migration 020: the book "فرهنگ عامیانه مردم روستای سُه". Safe to run more than once. Run in Supabase > SQL Editor AFTER migration 019.
--   A chapter is a post of kind 'book' with a chapter number, written and published like a blog post.
alter table public.posts add column if not exists chapter_no integer;
do $$
declare c record;
begin
  -- The kind check from migration 006 has a generated name: drop whichever check lists the kinds, then add the wider one.
  for c in select conname from pg_constraint
           where conrelid = 'public.posts'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%news%' and pg_get_constraintdef(oid) like '%blog%'
  loop execute format('alter table public.posts drop constraint %I', c.conname); end loop;
  alter table public.posts add constraint posts_kind_check check (kind in ('news', 'blog', 'event', 'book'));
  if not exists (select 1 from pg_constraint where conname = 'posts_chapter_no_check') then
    alter table public.posts add constraint posts_chapter_no_check check (chapter_no is null or chapter_no between 0 and 999);
  end if;
end $$;

create or replace view public.public_posts as
  select id, kind, title_fa, title_en, body_fa, body_en, event_at, place_fa, place_en, published_at, created_at, priority, cover,
         cover_caption_fa, cover_caption_en, chapter_no
  from public.posts
  where published = true;
revoke all on public.public_posts from anon, authenticated;
grant select on public.public_posts to anon, authenticated;
grant all on public.posts to service_role;
