-- The partner program: affiliates (anyone) and four sponsorship levels (chosen by staff). The client agreed to the numbers on 2 January 2027.
-- Monthly money goes into the same balance as invite money, so there is one way to take money out. Staff approve every benefit: nothing is given by itself.
begin;

create table public.partner_levels (
  level int primary key check (level between 1 and 4),
  name text not null,
  who text not null,
  needs int not null,                           -- paying traders brought; shown as a goal, staff decide
  percent numeric not null,                     -- commission
  monthly numeric not null,                     -- dollars a month; 0 = none
  free_size numeric not null,                   -- size of the free two-step challenge; 0 = none
  free_monthly boolean not null,                -- every month, or once
  benefits text[] not null                      -- on top of the level below
);
insert into public.partner_levels values
  (1, 'Emerging Partner', 'For new creators and growing trading communities', 0, 15, 0, 5000, false, '{"Personal link and discount code","Partner profile on our website","Ready-made pictures to share"}'),
  (2, 'Growth Partner', 'For partners whose audience grows month after month', 25, 18, 0, 10000, true, '{"Help with your marketing every month","Your questions answered first"}'),
  (3, 'Elite Partner', 'For well-known traders and the strongest partners', 100, 20, 300, 25000, true, '{"Your own contact person","Sponsored live streams and shared campaigns","Invitations to company events"}'),
  (4, 'Global Ambassador', 'For partners who represent us around the world', 300, 25, 1000, 50000, true, '{"A long-term ambassador agreement","International campaigns","Time with the founders","A company trip to Dubai, if it is in your agreement"}');

create table public.partners (
  trader uuid primary key references public.traders (id),
  status text not null default 'applied' check (status in ('applied', 'active', 'refused', 'stopped')),
  level int references public.partner_levels (level),
  percent numeric check (percent between 0 and 50),   -- a commission agreed with this partner; empty = the level's
  channel text not null, link text not null, audience text not null,
  shown boolean not null default false,               -- on the public partner list
  reason text,
  applied_at timestamptz not null default now(), decided_at timestamptz,
  check (status <> 'active' or level is not null)
);

create table public.partner_benefits (
  id bigint generated always as identity primary key,
  trader uuid not null references public.partners (trader),
  kind text not null check (kind in ('money', 'account')),
  period text not null,                         -- 2027-01, or "once"
  amount numeric not null,                      -- dollars, or the account size
  status text not null default 'due' check (status in ('due', 'given', 'skipped')),
  reason text, account uuid references public.accounts (id),
  at timestamptz not null default now(), decided_at timestamptz,
  unique (trader, kind, period)
);

create table public.invite_visits (
  trader uuid not null references public.traders (id),
  day date not null, visits int not null default 1,
  primary key (trader, day)
);
alter table public.codes add column partner uuid references public.traders (id);
alter table public.invite_earnings alter column account drop not null, add column what text, add check (account is not null or what is not null);

create function public.partner_percent(p_trader uuid) returns numeric language sql stable set search_path = ''
as $$ select coalesce((select coalesce(p.percent, l.percent) from public.partners p join public.partner_levels l using (level) where p.trader = p_trader and p.status = 'active'), (select invite_percent from public.settings)) $$;

-- As before, and: a partner's code connects a buyer who came without a link, and partners earn their own share.
create or replace function public.pay_inviter(p_account uuid, p_paid numeric) returns void language plpgsql set search_path = ''
as $$
declare v_by uuid; v_amount numeric;
begin
  update public.traders t set invited_by = c.partner from public.accounts a join public.codes c on c.code = a.code
    where a.id = p_account and t.id = a.trader and t.invited_by is null and c.partner <> t.id
      and not exists (select 1 from public.accounts o where o.trader = t.id and o.id <> a.id and o.status not in ('payment', 'refused'));
  select t.invited_by into v_by from public.accounts a join public.traders t on t.id = a.trader where a.id = p_account;
  v_amount := round(p_paid * public.partner_percent(v_by) / 100, 2);
  if v_by is null or v_amount <= 0 then return; end if;
  insert into public.invite_earnings (trader, account, amount) values (v_by, p_account, v_amount);
  insert into public.events (trader, what) values (v_by, format('Earned $%s from an invited trader', v_amount));
end $$;

-- Counts one opening of a link. Only a number: nothing about the visitor is kept.
create function public.count_visit(p_code text) returns void language sql security definer set search_path = ''
as $$ insert into public.invite_visits (trader, day) select id, public.today() from public.traders where invite_code = p_code
  on conflict (trader, day) do update set visits = public.invite_visits.visits + 1 $$;

create function public.paying_traders(p_trader uuid) returns int language sql stable set search_path = ''
as $$ select count(distinct a.trader)::int from public.invite_earnings e join public.accounts a on a.id = e.account where e.trader = p_trader and a.tx not like 'demo-%' $$;

create or replace function public.my_invites() returns json language sql stable security definer set search_path = ''
as $$
  select json_build_object('friends', (select count(*) from public.traders where invited_by = auth.uid()),
    'purchases', (select count(*) from public.invite_earnings where trader = auth.uid() and account is not null),
    'earned', e.v, 'left', e.v - (select coalesce(sum(amount), 0) from public.invite_payouts where trader = auth.uid() and status <> 'refused'))
  from (select coalesce(sum(amount), 0) v from public.invite_earnings where trader = auth.uid()) e
$$;

-- The signed-in person's own results. Invited people are shown by first name and one letter, as on the leaderboard.
create function public.invite_report() returns json language sql stable security definer set search_path = ''
as $$
  select json_build_object('percent', public.partner_percent(auth.uid()), 'paying', public.paying_traders(auth.uid()),
    'visits', (select coalesce(sum(visits), 0) from public.invite_visits where trader = auth.uid()),
    'months', (select json_agg(json_build_object('month', to_char(m, 'YYYY-MM'),
        'visits', (select coalesce(sum(visits), 0) from public.invite_visits where trader = auth.uid() and day >= m and day < m + interval '1 month'),
        'joined', (select count(*) from public.traders where invited_by = auth.uid() and created_at >= m and created_at < m + interval '1 month'),
        'purchases', (select count(*) from public.invite_earnings where trader = auth.uid() and account is not null and at >= m and at < m + interval '1 month'),
        'earned', (select coalesce(sum(amount), 0) from public.invite_earnings where trader = auth.uid() and at >= m and at < m + interval '1 month')) order by m desc)
      from generate_series(date_trunc('month', public.today()::timestamp) - interval '5 months', date_trunc('month', public.today()::timestamp), interval '1 month') m),
    'people', (select coalesce(json_agg(x), '[]') from (select split_part(trim(f.full_name), ' ', 1) || coalesce(' ' || left(nullif(split_part(trim(f.full_name), ' ', 2), ''), 1) || '.', '') as name, f.country, f.created_at as joined,
        count(e.id) as purchases, coalesce(sum(e.amount), 0) as earned
      from public.traders f left join public.accounts a on a.trader = f.id left join public.invite_earnings e on e.account = a.id and e.trader = auth.uid()
      where f.invited_by = auth.uid() group by f.id order by f.created_at desc limit 100) x),
    'codes', (select coalesce(json_agg(x), '[]') from (select c.code, c.percent, c.max_uses, c.ends_on, c.stopped, count(a.id) as used from public.codes c left join public.accounts a on a.code = c.code and a.status <> 'refused'
      where c.partner = auth.uid() group by c.code order by c.stopped, c.created_at desc) x))
$$;

create function public.apply_partner(p_channel text, p_link text, p_audience text) returns void language plpgsql security definer set search_path = ''
as $$
declare p public.partners;
begin
  if not exists (select 1 from public.traders where id = auth.uid()) then raise exception 'Sign in first.'; end if;
  if length(trim(coalesce(p_channel, ''))) not between 2 and 60 then raise exception 'Enter the name of your channel or community.'; end if;
  if trim(coalesce(p_link, '')) !~* '^https?://[^\s"<>]{4,200}$' then raise exception 'Enter the full link, starting with https://'; end if;
  if length(trim(coalesce(p_audience, ''))) not between 10 and 1000 then raise exception 'Tell us a little more about your audience.'; end if;
  select * into p from public.partners where trader = auth.uid() for update;
  if p.status in ('applied', 'active') then raise exception 'We already have your application.'; end if;
  insert into public.partners (trader, channel, link, audience) values (auth.uid(), trim(p_channel), trim(p_link), trim(p_audience))
  on conflict (trader) do update set channel = excluded.channel, link = excluded.link, audience = excluded.audience, status = 'applied', level = null, percent = null, shown = false, reason = null, applied_at = now(), decided_at = null;
  insert into public.events (trader, what) values (auth.uid(), 'Applied for the sponsorship program');
end $$;

-- What each partner should get now. Run every day, and when a level is given. Staff then approve or skip each one.
create function public.partner_dues() returns void language sql security definer set search_path = ''
as $$
  insert into public.partner_benefits (trader, kind, period, amount)
  select p.trader, 'money', to_char(public.today(), 'YYYY-MM'), l.monthly from public.partners p join public.partner_levels l using (level) where p.status = 'active' and l.monthly > 0
  union all
  select p.trader, 'account', case when l.free_monthly then to_char(public.today(), 'YYYY-MM') else 'once' end, l.free_size from public.partners p join public.partner_levels l using (level) where p.status = 'active' and l.free_size > 0
  on conflict do nothing
$$;

create function public.staff_partner(p_trader uuid, p_level int, p_percent text default '', p_agreement text default '') returns void language plpgsql security definer set search_path = ''
as $$
declare p public.partners; l public.partner_levels; v_percent numeric;
begin
  perform public.need_staff();
  select * into l from public.partner_levels where level = p_level;
  if l.level is null then raise exception 'Choose a level.'; end if;
  if l.level = 4 and p_agreement <> 'yes' then raise exception 'A Global Ambassador needs a signed agreement first. Tick the box when you have it.'; end if;
  if trim(coalesce(p_percent, '')) <> '' then v_percent := public.read_number('The commission', p_percent, 0, 50, false); end if;
  update public.partners set status = 'active', level = p_level, percent = v_percent, reason = null, decided_at = now() where trader = p_trader returning * into p;
  if p.trader is null then raise exception 'This person has not applied.'; end if;
  insert into public.events (trader, what) values (p_trader, format('Sponsorship level %s, %s, with %s%% commission', l.level, l.name, trim_scale(coalesce(v_percent, l.percent))));
  perform public.partner_dues();
end $$;

-- Refuses an application, or ends a partnership. What was earned stays.
create function public.staff_end_partner(p_trader uuid, p_reason text) returns void language plpgsql security definer set search_path = ''
as $$
declare v_status text;
begin
  perform public.need_staff();
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason.'; end if;
  update public.partners set status = case status when 'applied' then 'refused' else 'stopped' end, shown = false, reason = left(trim(p_reason), 300), decided_at = now()
    where trader = p_trader and status in ('applied', 'active') returning status into v_status;
  if v_status is null then raise exception 'This is already decided.'; end if;
  update public.partner_benefits set status = 'skipped', reason = 'The partnership ended', decided_at = now() where trader = p_trader and status = 'due';
  insert into public.events (trader, what) values (p_trader, case v_status when 'refused' then 'Sponsorship application refused: ' else 'Sponsorship ended: ' end || trim(p_reason));
end $$;

create function public.staff_show_partner(p_trader uuid, p_show boolean) returns void language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  update public.partners set shown = p_show where trader = p_trader and status = 'active';
  if not found then raise exception 'Only active partners can be shown.'; end if;
end $$;

create function public.staff_benefit(p_id bigint, p_ok boolean, p_reason text default null) returns void language plpgsql security definer set search_path = ''
as $$
declare b public.partner_benefits; g public.settings; p public.plans; v_id uuid;
begin
  perform public.need_staff();
  select * into b from public.partner_benefits where id = p_id;
  -- Trader first: the order every function locks in.
  perform 1 from public.traders where id = b.trader for update;
  select * into b from public.partner_benefits where id = p_id and status = 'due' for update;
  if b.id is null then raise exception 'This is already decided.'; end if;
  if not p_ok then
    if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason.'; end if;
    update public.partner_benefits set status = 'skipped', reason = left(trim(p_reason), 300), decided_at = now() where id = b.id;
    insert into public.events (trader, what) values (b.trader, format('Partner benefit not given (%s): %s', case b.kind when 'money' then public.money(b.amount) else 'free ' || public.money(b.amount) || ' challenge' end, trim(p_reason)));
    return;
  end if;
  if b.kind = 'money' then
    insert into public.invite_earnings (trader, amount, what) values (b.trader, b.amount, 'Partner payment for ' || b.period);
    insert into public.events (trader, what) values (b.trader, format('Partner payment of %s for %s', public.money(b.amount), b.period));
  else
    select * into g from public.settings;
    select * into p from public.plans where plan = '2-step';
    if b.amount + coalesce((select sum(size) from public.accounts where trader = b.trader and status in ('payment', 'active', 'passed')), 0) > g.max_total then raise exception 'This partner already has the most money one trader can have.'; end if;
    insert into public.accounts (trader, plan, size, price, tx, rules) values (b.trader, p.plan, b.amount, 0, 'free-' || gen_random_uuid(), to_jsonb(g) || to_jsonb(p)) returning id into v_id;
    insert into public.events (account, trader, what) values (v_id, b.trader, 'Free challenge from the partner program');
    perform public.begin_step(v_id);
  end if;
  update public.partner_benefits set status = 'given', account = v_id, decided_at = now() where id = b.id;
end $$;

-- p_values: "<level> needs", "<level> percent", "<level> monthly", "<level> free", "<level> benefits" (one on each line).
create function public.staff_partner_levels(p_values jsonb) returns void language plpgsql security definer set search_path = ''
as $$
declare l public.partner_levels; n public.partner_levels;
begin
  perform public.need_staff();
  for l in select * from public.partner_levels order by level for update loop
    n := l;
    if p_values ? (l.level || ' needs') then n.needs := public.read_number('Paying traders', p_values ->> (l.level || ' needs'), 0, 100000, true); end if;
    if p_values ? (l.level || ' percent') then n.percent := public.read_number('The commission', p_values ->> (l.level || ' percent'), 0, 50, false); end if;
    if p_values ? (l.level || ' monthly') then n.monthly := public.read_number('The monthly payment', p_values ->> (l.level || ' monthly'), 0, 100000, false); end if;
    if p_values ? (l.level || ' free') then n.free_size := public.read_number('The free account', p_values ->> (l.level || ' free'), 0, 1000000, true); end if;
    if n.free_size > 0 and not exists (select 1 from public.offers where plan = '2-step' and size = n.free_size) then raise exception 'There is no two-step challenge of $%.', n.free_size; end if;
    if p_values ? (l.level || ' benefits') then
      select coalesce(array_agg(trim(x) order by i), '{}') into n.benefits from regexp_split_to_table(p_values ->> (l.level || ' benefits'), '\r?\n') with ordinality t (x, i) where trim(x) <> '';
      if cardinality(n.benefits) > 10 or exists (select 1 from unnest(n.benefits) x where length(x) > 100) then raise exception 'Use at most 10 benefits for each level, of 100 letters each.'; end if;
    end if;
    if n is distinct from l then
      update public.partner_levels set needs = n.needs, percent = n.percent, monthly = n.monthly, free_size = n.free_size, benefits = n.benefits where level = l.level;
      insert into public.events (trader, what) values (auth.uid(), format('Changed sponsorship level %s: needs %s, %s%% commission, $%s a month, free $%s challenge', l.level, n.needs, trim_scale(n.percent), trim_scale(n.monthly), trim_scale(n.free_size)));
    end if;
  end loop;
end $$;

create function public.shown_partners() returns table (channel text, link text, level int) language sql stable security definer set search_path = ''
as $$ select channel, link, level from public.partners where shown and status = 'active' order by level desc, decided_at $$;

create view public.partner_list with (security_invoker = true) as
select p.*, t.full_name, t.email, t.country, t.identity_ok, public.partner_percent(p.trader) as pays, public.paying_traders(p.trader) as paying,
  (select count(*) from public.traders f where f.invited_by = p.trader)::int as friends, (select coalesce(sum(e.amount), 0) from public.invite_earnings e where e.trader = p.trader) as earned
from public.partners p join public.traders t on t.id = p.trader;
create view public.benefit_list with (security_invoker = true) as
select b.*, t.full_name, t.email, p.level, p.channel from public.partner_benefits b join public.partners p using (trader) join public.traders t on t.id = b.trader;

-- A code can belong to an affiliate: buyers who came without a link are then connected to them.
drop function public.staff_code(text, numeric, text, text);
create function public.staff_code(p_code text, p_percent numeric, p_max_uses text default '', p_ends_on text default '', p_partner text default '') returns void
language plpgsql security definer set search_path = ''
as $$
declare v_code text := upper(trim(p_code)); v_partner uuid;
begin
  perform public.need_staff();
  if v_code !~ '^[A-Z0-9]{3,20}$' then raise exception 'Use 3 to 20 letters and numbers, without spaces.'; end if;
  if p_percent is null or p_percent not between 1 and 90 then raise exception 'The discount must be between 1%% and 90%%.'; end if;
  if nullif(p_ends_on, '')::date < public.today() then raise exception 'The last day has already passed.'; end if;
  if trim(coalesce(p_partner, '')) <> '' then
    select id into v_partner from public.traders where lower(email) = lower(trim(p_partner));
    if v_partner is null then raise exception 'Nobody has joined with the email %.', trim(p_partner); end if;
  end if;
  insert into public.codes (code, percent, max_uses, ends_on, partner) values (v_code, p_percent, nullif(p_max_uses, '')::int, nullif(p_ends_on, '')::date, v_partner)
  on conflict do nothing;
  if not found then raise exception 'This code already exists.'; end if;
  insert into public.events (trader, what) values (auth.uid(), format('Made code %s, %s%% off', v_code, p_percent));
  if v_partner is not null then insert into public.events (trader, what) values (v_partner, format('Got the discount code %s, %s%% off', v_code, p_percent)); end if;
end $$;
drop view public.code_list;
create view public.code_list with (security_invoker = true) as
select c.*, t.full_name as partner_name, count(a.id)::int as used, coalesce(sum(a.price), 0) as sales
from public.codes c left join public.traders t on t.id = c.partner left join public.accounts a on a.code = c.code and a.status <> 'refused' group by c.code, t.full_name;

alter table public.partner_levels enable row level security;
alter table public.partners enable row level security;
alter table public.partner_benefits enable row level security;
alter table public.invite_visits enable row level security;
create policy read on public.partner_levels for select using (true);
create policy read on public.partners for select to authenticated using (trader = (select auth.uid()) or (select public.is_firm_staff()));
create policy read on public.partner_benefits for select to authenticated using (trader = (select auth.uid()) or (select public.is_firm_staff()));
revoke all on public.partner_levels, public.partners, public.partner_benefits, public.invite_visits, public.partner_list, public.benefit_list, public.code_list from anon, authenticated;
grant select on public.partner_levels to anon, authenticated;
grant select on public.partners, public.partner_benefits, public.partner_list, public.benefit_list, public.code_list to authenticated;
revoke execute on function public.partner_percent(uuid), public.paying_traders(uuid), public.count_visit(text), public.invite_report(), public.apply_partner(text, text, text), public.partner_dues(), public.staff_partner(uuid, int, text, text),
  public.staff_end_partner(uuid, text), public.staff_show_partner(uuid, boolean), public.staff_benefit(bigint, boolean, text), public.staff_partner_levels(jsonb), public.shown_partners(), public.staff_code(text, numeric, text, text, text) from public, anon, authenticated;
grant execute on function public.count_visit(text), public.shown_partners() to anon, authenticated;
-- The views run as the reader, so these two must be callable. Row rules still hide other people's numbers.
grant execute on function public.partner_percent(uuid), public.paying_traders(uuid), public.invite_report(), public.apply_partner(text, text, text), public.staff_partner(uuid, int, text, text), public.staff_end_partner(uuid, text),
  public.staff_show_partner(uuid, boolean), public.staff_benefit(bigint, boolean, text), public.staff_partner_levels(jsonb), public.staff_code(text, numeric, text, text, text) to authenticated;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then perform cron.schedule('partner-dues', '11 0 * * *', 'select public.partner_dues()'); end if;
end $$;
commit;
