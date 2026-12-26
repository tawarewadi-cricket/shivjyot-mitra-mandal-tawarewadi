-- Run in the existing Supabase project's SQL Editor.
-- Only the new smmt_ tables and the dedicated photo bucket are created.
begin;

create table if not exists public.smmt_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now()
);

create table if not exists public.smmt_entries (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.smmt_folders(id),
  category text not null check (category in ('collection', 'expense', 'own_expense')),
  name text not null check (char_length(name) between 1 and 100),
  amount numeric(12,2) not null check (amount > 0),
  entry_date date not null,
  description text check (char_length(description) <= 2000),
  photo_url text,
  batch_id uuid not null,
  created_at timestamptz not null default now(),
  constraint smmt_own_reason_check check (category <> 'own_expense' or
    (description is not null and char_length(btrim(description)) between 1 and 1200))
);

create index if not exists smmt_entries_folder_date_idx
  on public.smmt_entries(folder_id, entry_date desc);

alter table public.smmt_folders enable row level security;
alter table public.smmt_entries enable row level security;

drop policy if exists smmt_public_folders on public.smmt_folders;
create policy smmt_public_folders on public.smmt_folders
  for select to anon, authenticated using (true);
drop policy if exists smmt_public_entries on public.smmt_entries;
create policy smmt_public_entries on public.smmt_entries
  for select to anon, authenticated using (true);

grant select on public.smmt_folders, public.smmt_entries to anon, authenticated;
grant all on public.smmt_folders, public.smmt_entries to service_role;

insert into storage.buckets (id, name, public)
values ('smmt-accounts-photos', 'smmt-accounts-photos', true)
on conflict (id) do nothing;

commit;
