-- Big news and who traded around it, and a wallet on each of two networks.
begin;

alter table public.settings
  add column news_minutes int not null default 5,           -- before and after (the client chose 5 on 1 January 2027)
  add column pay_to_bnb text not null default '';           -- USDT on BNB Chain. pay_to is USDT on Tron

create table public.news (
  id bigint generated always as identity primary key,
  at timestamptz not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  title text not null check (length(title) between 2 and 120),
  by_staff boolean not null default false,
  unique (at, currency, title)
);
alter table public.news enable row level security;
create policy read on public.news for select using (true);
revoke all on public.news from anon, authenticated;
grant select on public.news to anon, authenticated;

-- This week's high-impact news. Its terms are not confirmed for business use: check them before launch. Staff can add news by hand.
create function public.save_news(v jsonb) returns int language plpgsql set search_path = ''
as $$
declare n int;
begin
  if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v) = 0 then raise exception 'No news in the answer.'; end if;
  -- News that moved or was dropped must not stay. What already happened is kept.
  delete from public.news where not by_staff and at > now();
  insert into public.news (at, currency, title)
  select (x ->> 'date')::timestamptz, x ->> 'country', left(x ->> 'title', 120) from jsonb_array_elements(v) x
  where x ->> 'impact' = 'High' and x ->> 'country' ~ '^[A-Z]{3}$'
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
create function public.fetch_news() returns int language plpgsql set search_path = ''
as $$ begin
  perform extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS', '10000');
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '10000');
  return public.save_news((select content::jsonb from extensions.http_get('https://nfs.faireconomy.media/ff_calendar_thisweek.json') where status = 200));
end $$;

create function public.staff_news(p_at text, p_currency text, p_title text) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  if upper(trim(p_currency)) not in (select base from public.symbols union select quote from public.symbols) then raise exception 'Use a currency we trade, like USD.'; end if;
  if length(trim(p_title)) < 2 then raise exception 'Enter the name of the news.'; end if;
  -- A date field carries no time zone: it is read as UTC.
  insert into public.news (at, currency, title, by_staff) values ((p_at::timestamp) at time zone 'UTC', upper(trim(p_currency)), trim(p_title), true) on conflict do nothing;
end $$;
create function public.staff_remove_news(p_id bigint) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  delete from public.news where id = p_id and by_staff;
  if not found then raise exception 'Only news added by staff can be removed.'; end if;
end $$;

-- Funded trades that the trader opened or closed too near news on one of their two currencies, since the last paid payout.
-- A stop loss or take profit that closes by itself is not counted.
create view public.news_trades with (security_invoker = true) as
select p.account, p.ticket, p.symbol, t.did, t.at, n.at as news_at, n.currency, n.title
from public.positions p join public.accounts a on a.id = p.account cross join public.settings g
cross join lateral (values ('Opened', p.opened_at), ('Closed', case when p.why = 'You' then p.closed_at end)) t (did, at)
join public.news n on n.currency in (left(p.symbol, 3), right(p.symbol, 3)) and t.at between n.at - make_interval(mins => g.news_minutes) and n.at + make_interval(mins => g.news_minutes)
where a.funded and p.phase > jsonb_array_length(a.rules -> 'targets')
  and t.at > coalesce((select max(y.created_at) from public.payouts y where y.account = a.id and y.status = 'paid'), a.started_at);
revoke all on public.news_trades from anon, authenticated;
grant select on public.news_trades to authenticated;

revoke execute on function public.save_news(jsonb), public.fetch_news(), public.staff_news(text, text, text), public.staff_remove_news(bigint) from public, anon, authenticated;
grant execute on function public.staff_news(text, text, text), public.staff_remove_news(bigint) to authenticated;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then perform cron.schedule('news', '23 * * * *', 'select public.fetch_news()'); end if;
end $$;
commit;
