-- Migration 027 | Four more Sohi words. Run in Supabase > SQL Editor. Safe to run more than once.
insert into public.dialect_entries (id, kind, soh, meaning_fa, meaning_en, note)
values
  ('e4241dd8-f144-45af-adbf-000000007001', 'word', 'آروون', 'پهن کردن', 'to lay out, to spread', 'Aarvoon'),
  ('e4241dd8-f144-45af-adbf-000000007002', 'word', 'آرچین', 'جمع کردن', 'to gather, to collect', 'Aarchin'),
  ('e4241dd8-f144-45af-adbf-000000007003', 'word', 'آرِندان', 'بالا بردن', 'to take up, to move up', 'Arendaan'),
  ('e4241dd8-f144-45af-adbf-000000007004', 'word', 'بِساجیم', 'بسازیم', 'let’s build it', 'Besajim')
on conflict (id) do nothing
returning soh, meaning_fa, meaning_en;
