-- Notifications for homes. Run once in Supabase (SQL Editor), after schema.sql. Safe to re-run.
-- Why it is built this way: a minute-by-minute job sends a note only when today's milk has stayed
-- the same for two minutes, so a wrong tap that is undone tells nobody.

alter table public.shares add column if not exists changed_at timestamptz;
alter table public.shares add column if not exists told jsonb;

-- Where to reach each phone. Only known push services are accepted, so the server can never be
-- pointed at some other address.
create table if not exists public.push_subs (
  endpoint text primary key check (length(endpoint) < 1000 and endpoint ~
    '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  user_id  uuid not null references auth.users(id) on delete cascade,
  p256dh   text not null check (length(p256dh) < 200),
  auth     text not null check (length(auth) < 100),
  lang     text not null default 'en' check (lang in ('en', 'ur')),
  unit     text not null default 'litre' check (unit in ('litre', 'kg'))
);
alter table public.push_subs enable row level security;
drop policy if exists own_subs on public.push_subs;
create policy own_subs on public.push_subs to authenticated using (user_id = auth.uid());
revoke all on public.push_subs from anon, authenticated;
grant select, delete on public.push_subs to authenticated;

-- Saving goes through this, so a phone handed to another person moves to that person.
create or replace function public.save_push(p_endpoint text, p_p256dh text, p_auth text, p_lang text, p_unit text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  insert into public.push_subs (endpoint, user_id, p256dh, auth, lang, unit)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, p_lang, p_unit)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh,
    auth = excluded.auth, lang = excluded.lang, unit = excluded.unit;
end $$;

-- Today's total in Pakistan time, as written in the home's copy. Null: nothing written yet.
create or replace function public.milk_today(book jsonb) returns text
language sql stable set search_path = '' as $$
  select m -> 'days' ->> extract(day from now() at time zone 'Asia/Karachi')::int::text
  from jsonb_array_elements(coalesce(book -> 'months', '[]'::jsonb)) m
  where m ->> 'month' = to_char(now() at time zone 'Asia/Karachi', 'YYYY-MM')
  limit 1
$$;

create or replace function public.note_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.milk_today(new.book) is distinct from public.milk_today(old.book) then new.changed_at := now(); end if;
  return new;
end $$;
drop trigger if exists shares_note_change on public.shares;
create trigger shares_note_change before update of book on public.shares
  for each row execute function public.note_change();

-- Hands the server each note once: picking it up and marking it sent are one step.
create or replace function public.claim_notes()
returns table (endpoint text, p256dh text, auth text, lang text, unit text, qty text, rider text)
language sql security definer set search_path = '' as $$
  with due as (
    update public.shares s
    set told = jsonb_build_object('day', (now() at time zone 'Asia/Karachi')::date, 'qty', public.milk_today(s.book))
    where s.home is not null
      and s.changed_at < now() - interval '2 minutes'
      and public.milk_today(s.book) is not null
      and s.told is distinct from jsonb_build_object('day', (now() at time zone 'Asia/Karachi')::date, 'qty', public.milk_today(s.book))
      and exists (select 1 from public.push_subs p where p.user_id = s.home)
    returning s.home, public.milk_today(s.book) as qty, s.book -> 'months' -> 0 ->> 'from' as rider
  )
  select p.endpoint, p.p256dh, p.auth, p.lang, p.unit, due.qty, due.rider
  from due join public.push_subs p on p.user_id = due.home
$$;

revoke all on function public.save_push(text, text, text, text, text), public.claim_notes() from public, anon, authenticated;
grant execute on function public.save_push(text, text, text, text, text) to authenticated;
grant execute on function public.claim_notes() to service_role;
grant select, delete on public.push_subs to service_role;

-- Run the sender every minute. Replace YOUR-PROJECT with the start of your project URL.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('dairytrio-notify', '* * * * *',
  $job$ select net.http_post(url := 'https://YOUR-PROJECT.supabase.co/functions/v1/notify') $job$);
