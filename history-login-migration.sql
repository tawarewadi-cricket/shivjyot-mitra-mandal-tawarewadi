create table if not exists public.smmt_sessions (
  username text primary key,
  sid text not null
);
create table if not exists public.smmt_deleted_entries (
  id uuid primary key,
  folder_id uuid not null references public.smmt_folders(id) on delete cascade,
  data jsonb not null,
  deleted_by text not null,
  deleted_at timestamptz not null default now()
);
alter table public.smmt_sessions enable row level security;
alter table public.smmt_deleted_entries enable row level security;
grant all on public.smmt_sessions, public.smmt_deleted_entries to service_role;
notify pgrst, 'reload schema';
