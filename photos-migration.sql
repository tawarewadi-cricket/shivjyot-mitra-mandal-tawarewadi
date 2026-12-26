-- Run in Supabase SQL Editor to enable the separate Memories gallery.
begin;
create table if not exists public.smmt_media_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now()
);
create table if not exists public.smmt_media_items (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null,
  kind text not null check (kind in ('image', 'video')),
  mime text not null,
  object_path text not null unique,
  ready boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists smmt_media_items_folder_idx on public.smmt_media_items(folder_id, created_at desc);
alter table public.smmt_media_folders enable row level security;
alter table public.smmt_media_items enable row level security;
grant all on public.smmt_media_folders, public.smmt_media_items to service_role;
insert into storage.buckets (id, name, public, file_size_limit)
values ('smmt-memories', 'smmt-memories', true, 52428800)
on conflict (id) do nothing;
commit;
