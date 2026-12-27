-- StrainAI: run once in Supabase (SQL Editor, paste, Run). Safe to run again.
-- Afterwards, in Table Editor:
--   user_plans  one row per account: pick free, plus or max in the "plan" column
--   plans       what each plan includes
-- Only your server (secret key) and you (dashboard) can read or change these tables.

create table if not exists public.plans (
  name text primary key,
  max_sandboxes int not null check (max_sandboxes between 1 and 20),
  practice boolean not null,
  real boolean not null
);
insert into public.plans (name, max_sandboxes, practice, real) values
  ('free', 1, false, true),
  ('plus', 2, true, true),
  ('max', 5, true, true)
on conflict (name) do nothing;

create table if not exists public.user_plans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  plan text not null default 'free' references public.plans (name) on update cascade,
  created_at timestamptz not null default now()
);

-- every new account gets a row; a problem here never blocks signing up
create or replace function public.add_user_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_plans (user_id, email) values (new.id, new.email) on conflict (user_id) do nothing;
  return new;
exception when others then
  raise warning 'add_user_plan: %', sqlerrm;
  return new;
end $$;
revoke execute on function public.add_user_plan() from public, anon, authenticated;
drop trigger if exists add_user_plan on auth.users;
create trigger add_user_plan after insert on auth.users for each row execute function public.add_user_plan();
insert into public.user_plans (user_id, email) select id, email from auth.users on conflict (user_id) do nothing;

-- how many of the sandboxes may trade real money at once
alter table public.plans add column if not exists max_live int not null default 1;
update public.plans set max_live = 5 where name = 'max' and max_live = 1;
-- row level security with no rules: users cannot see or change plans, not even their own
alter table public.plans enable row level security;
alter table public.user_plans enable row level security;
revoke all on public.plans, public.user_plans from anon, authenticated;
-- the server reads them with the secret key; some projects do not give this by themselves
grant select on public.plans, public.user_plans to service_role;

-- for saving closed trades, only used if SUPABASE_URL and SUPABASE_KEY point at this project (see README.md)
create table if not exists public.trades (
  id text primary key,
  sandbox text not null,
  mode text not null,
  run text not null,
  day date not null,
  at timestamptz not null,
  sym text,
  mint text,
  cost bigint,
  got bigint,
  pnl bigint,
  pnl_sol double precision,
  why text,
  dur_ms bigint,
  feat jsonb,
  created_at timestamptz not null default now()
);
create index if not exists trades_by_day on public.trades (sandbox, run, day);
alter table public.trades enable row level security;
grant select, insert, update on public.trades to service_role;

-- profile pictures (/profile): anyone with the link can view one; only its owner can add, change or remove it
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 262144, array['image/jpeg'])
on conflict (id) do nothing;
drop policy if exists "own avatar: read" on storage.objects;
drop policy if exists "own avatar: add" on storage.objects;
drop policy if exists "own avatar: change" on storage.objects;
drop policy if exists "own avatar: delete" on storage.objects;
create policy "own avatar: read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own avatar: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');
create policy "own avatar: change" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');
create policy "own avatar: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- upgrade requests from /upgrade: no payments yet, you switch the plan on in user_plans
create table if not exists public.upgrade_requests (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  email text default (auth.jwt() ->> 'email'),
  plan text not null check (plan in ('plus','max')),
  requested_at timestamptz not null default now()
);
alter table public.upgrade_requests enable row level security;
revoke all on public.upgrade_requests from anon, authenticated;
alter table public.upgrade_requests add column if not exists billing text check (billing in ('monthly','yearly'));
grant select, insert (plan, billing), update (plan, billing) on public.upgrade_requests to authenticated;
drop policy if exists "own request: read" on public.upgrade_requests;
drop policy if exists "own request: add" on public.upgrade_requests;
drop policy if exists "own request: change" on public.upgrade_requests;
create policy "own request: read" on public.upgrade_requests for select to authenticated using (user_id = (select auth.uid()));
create policy "own request: add" on public.upgrade_requests for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own request: change" on public.upgrade_requests for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
