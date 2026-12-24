-- Dairy Trio online sharing. Paste the whole file into Supabase > SQL Editor > Run. Safe to run again.
--
-- One idea keeps it simple: the rider's phone stays the real register. For each shared house it
-- sends a copy (the "book") that the home can read and nobody but that rider can change.

create table if not exists public.shares (
  id         uuid primary key default gen_random_uuid(),
  rider      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  house      text not null check (length(house) <= 40),        -- the house id on the rider's phone
  code       text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  home       uuid references auth.users(id) on delete set null,
  book       jsonb not null default '{}' check (pg_column_size(book) < 200000),
  updated_at timestamptz not null default now(),
  unique (rider, house)
);

-- A home can only ask. The rider decides.
create table if not exists public.requests (
  id         uuid primary key default gen_random_uuid(),
  share      uuid not null references public.shares(id) on delete cascade,
  kind       text not null check (kind in ('away', 'differs')),
  from_date  date not null,
  to_date    date not null check (to_date >= from_date),
  note       text not null default '' check (length(note) <= 500),
  status     text not null default 'new' check (status in ('new', 'done', 'rejected')),
  created_at timestamptz not null default now()
);

alter table public.shares   enable row level security;
alter table public.requests enable row level security;

-- Who may touch what. Without a matching rule, a row is invisible.
drop policy if exists rider_all   on public.shares;
drop policy if exists home_read   on public.shares;
drop policy if exists home_ask    on public.requests;
drop policy if exists both_read   on public.requests;
drop policy if exists rider_answer on public.requests;

create policy rider_all on public.shares for all to authenticated
  using (rider = auth.uid()) with check (rider = auth.uid());
create policy home_read on public.shares for select to authenticated
  using (home = auth.uid());

-- The inner selects obey the rules above, so they only find the caller's own houses.
create policy home_ask on public.requests for insert to authenticated
  with check (status = 'new' and exists (select 1 from public.shares s where s.id = share and s.home = auth.uid()));
create policy both_read on public.requests for select to authenticated
  using (exists (select 1 from public.shares s where s.id = share));
create policy rider_answer on public.requests for update to authenticated
  using (exists (select 1 from public.shares s where s.id = share and s.rider = auth.uid()))
  with check (exists (select 1 from public.shares s where s.id = share and s.rider = auth.uid()));

-- Signed-out visitors get nothing. Signed-in users get only these actions.
revoke all on public.shares, public.requests from anon, authenticated;
grant select, insert, delete on public.shares to authenticated;
grant update (book, updated_at, home, code) on public.shares to authenticated;
grant select, insert on public.requests to authenticated;
grant update (status) on public.requests to authenticated;

-- A home joins with the code its rider gave. One code, one home.
create or replace function public.join_house(join_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare found uuid;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  update public.shares set home = auth.uid()
    where code = upper(trim(join_code)) and (home is null or home = auth.uid()) and rider <> auth.uid()
    returning id into found;
  return found;   -- null: wrong code, or already used by another home
end $$;

-- "Delete account": removes the sign-in, and with it the rider's shares and their requests.
create or replace function public.delete_me() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;

-- For the daily watchdog (.github/workflows/watchdog.yml): it answers "ok" and reveals nothing.
create or replace function public.ping() returns text
language sql set search_path = '' as $$ select 'ok'::text $$;
grant execute on function public.ping() to anon, authenticated;

revoke all on function public.join_house(text), public.delete_me() from public, anon;
grant execute on function public.join_house(text), public.delete_me() to authenticated;
