-- Run once in Supabase Dashboard -> SQL Editor -> New query.
-- Backend uses the service-role key only. Never put that key in frontend code.
create table if not exists public.uk49s_content (
  id uuid primary key,
  app_name text not null,
  content_type text not null check (content_type in ('owner-post', 'community-comment', 'winning-proof')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists uk49s_content_app_type_created_idx
  on public.uk49s_content (app_name, content_type, created_at desc);
alter table public.uk49s_content enable row level security;

-- Public image delivery; uploads/deletes are still performed by the backend
-- with its private service-role key.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uk49s-media', 'uk49s-media', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];
