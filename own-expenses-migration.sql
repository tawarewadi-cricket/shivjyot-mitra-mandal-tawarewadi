-- Run once in the existing Supabase SQL Editor for an already created site.
-- Changes only the accounts site's entries table.
begin;
alter table public.smmt_entries drop constraint if exists smmt_entries_category_check;
alter table public.smmt_entries add constraint smmt_entries_category_check
  check (category in ('collection', 'expense', 'own_expense'));
alter table public.smmt_entries drop constraint if exists smmt_own_reason_check;
alter table public.smmt_entries add constraint smmt_own_reason_check
  check (category <> 'own_expense' or
    (description is not null and char_length(btrim(description)) between 1 and 1200));
commit;
