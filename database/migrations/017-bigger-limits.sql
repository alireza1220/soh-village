-- Migration 017: much longer texts and up to 20 photos. Safe to run more than once. Run in Supabase > SQL Editor AFTER migration 016.
-- Only length / count limits change (old CHECK constraints on these columns are replaced); no data is touched.
do $$
declare r record; c record;
begin
  for r in select * from (values
    ('posts', 'body_fa', 'char_length(body_fa) <= 100000'),
    ('posts', 'body_en', 'char_length(body_en) <= 100000'),
    ('posts', 'cover_caption_fa', 'char_length(cover_caption_fa) <= 1000'),
    ('posts', 'cover_caption_en', 'char_length(cover_caption_en) <= 1000'),
    ('site_photos', 'caption_fa', 'char_length(caption_fa) <= 20000'),
    ('site_photos', 'caption_en', 'char_length(caption_en) <= 20000'),
    ('site_places', 'text_fa', 'char_length(text_fa) <= 50000'),
    ('site_places', 'text_en', 'char_length(text_en) <= 50000'),
    ('forum_threads', 'body', 'char_length(body) between 1 and 50000'),
    ('forum_comments', 'body', 'char_length(body) between 1 and 10000'),
    ('playground_pages', 'body', 'char_length(body) <= 200000'),
    ('playground_comments', 'body', 'char_length(body) between 1 and 10000'),
    ('contact_requests', 'message', 'char_length(message) between 1 and 10000'),
    ('listings', 'details', 'char_length(details) <= 10000'),
    ('listings', 'images', 'cardinality(images) <= 20')
  ) as v(t, col, expr)
  loop
    for c in
      select conname from pg_constraint
      where conrelid = format('public.%I', r.t)::regclass and contype = 'c' and pg_get_constraintdef(oid) ~ ('\m' || r.col || '\M')
    loop
      execute format('alter table public.%I drop constraint %I', r.t, c.conname);
    end loop;
    execute format('alter table public.%I add constraint %I check (%s)', r.t, r.t || '_' || r.col || '_len', r.expr);
  end loop;
end $$;
