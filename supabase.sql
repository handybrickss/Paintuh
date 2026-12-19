-- Optional cloud accounts and artwork storage for My Drawing Studio.
-- Run this in the Supabase SQL Editor. Keep the anon/public key in app configuration;
-- NEVER put a service_role key in browser JavaScript.
create table if not exists public.artworks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled artwork',
  project jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.artworks enable row level security;
create policy "Users can read their own artworks" on public.artworks
  for select using (auth.uid() = user_id);
create policy "Users can insert their own artworks" on public.artworks
  for insert with check (auth.uid() = user_id);
create policy "Users can update their own artworks" on public.artworks
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete their own artworks" on public.artworks
  for delete using (auth.uid() = user_id);
create index if not exists artworks_user_updated_idx
  on public.artworks(user_id, updated_at desc);
