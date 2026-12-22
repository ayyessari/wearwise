-- WearWise schema: every row and every photo belongs to exactly one user.
-- Row Level Security makes the database itself refuse cross-user access.

-- ---------- Items (one row per clothing item) ----------
create table public.items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category      text not null check (category in ('top','bottom','one-piece','outerwear','shoes','watch','belt','bag','hat','glasses','jewelry','scarf')),
  subcategory   text check (char_length(subcategory) <= 80),
  colors        text[] not null default '{}',
  pattern       text not null default 'solid' check (pattern in ('solid','stripe','check','print','other')),
  material      text check (char_length(material) <= 40),
  formality     smallint not null check (formality between 1 and 5),
  warmth        smallint not null check (warmth between 1 and 5),
  seasons       text[] not null default '{}',
  moods         text[] not null default '{}',
  image_path    text not null,
  thumb_path    text not null,
  last_worn_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index items_user_id_idx on public.items (user_id, created_at desc);

-- ---------- History (suggested / worn / liked / skipped) ----------
create table public.history (
  id        bigint generated always as identity primary key,
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day       text not null check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  mood      text not null check (mood in ('classy','casual','sport','work','night-out')),
  item_ids  text[] not null,
  action    text not null check (action in ('suggested','worn','liked','skipped')),
  at        timestamptz not null default now()
);
create index history_user_at_idx on public.history (user_id, at desc);
create index history_user_day_idx on public.history (user_id, day);

-- ---------- Daily plans (one per user per day) ----------
create table public.plans (
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day      text not null check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  data     jsonb not null,
  primary key (user_id, day)
);

-- ---------- Settings (one row per user) ----------
create table public.settings (
  user_id  uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data     jsonb not null default '{}'
);

-- ---------- Row Level Security: owner-only access on every table ----------
alter table public.items    enable row level security;
alter table public.history  enable row level security;
alter table public.plans    enable row level security;
alter table public.settings enable row level security;

create policy "owner can do everything" on public.items
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner can do everything" on public.history
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner can do everything" on public.plans
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner can do everything" on public.settings
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Signed-in users may use the tables (RLS above still limits them to their own rows).
-- Explicit, so it works whether or not "Grant API access to new tables automatically" is on.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.items, public.history, public.plans, public.settings to authenticated;

-- Anonymous (not signed in) users get nothing.
revoke all on public.items, public.history, public.plans, public.settings from anon;

-- ---------- Photo storage: private bucket, one folder per user ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wardrobe', 'wardrobe', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- Objects must live under "<user id>/..." and only that user can touch them.
create policy "owner reads own photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "owner uploads own photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "owner updates own photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "owner deletes own photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'wardrobe' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------- Keep-alive ----------
-- Free Supabase projects pause after 7 days without activity. A daily GitHub
-- Action calls this harmless function (it returns the time, no data).
create function public.ping() returns timestamptz
  language sql stable security invoker set search_path = ''
  as $$ select now() $$;
grant execute on function public.ping() to anon, authenticated;
