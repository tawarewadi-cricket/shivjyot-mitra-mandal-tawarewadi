create table if not exists public.smmt_folder_codes (
  folder_id uuid primary key references public.smmt_folders(id) on delete cascade,
  code_hash text not null
);
alter table public.smmt_folder_codes enable row level security;
grant all on public.smmt_folder_codes to service_role;
