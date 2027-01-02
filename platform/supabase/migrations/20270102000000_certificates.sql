-- Certificates: made every minute from what the database already recorded, never from a claim. Nothing in trading, rules or payouts changes.
-- The client approved the list on 2 January 2027.
begin;

create table public.certificate_kinds (
  kind text primary key,
  sort int not null,
  title text not null,                          -- {phase} {size} {model} {amount} are filled in
  body text not null,
  from_at timestamptz                           -- achievements from this moment get one; empty = switched off
);
insert into public.certificate_kinds values
  ('phase', 1, 'Phase {phase} Passed', 'For reaching the profit target of phase {phase} and staying within every loss limit.', '-infinity'),
  ('challenge', 2, 'Challenge Passed', 'For passing every phase of the challenge and staying within every loss limit.', '-infinity'),
  ('funded', 3, 'Funded Trader', 'For passing the challenge and opening a {size} funded account.', '-infinity'),
  ('instant', 4, 'Instant Funding', 'For opening a {size} funded account.', '-infinity'),
  ('first_payout', 5, 'First Payout', 'For earning a first payout of {amount} on a {size} funded account.', '-infinity'),
  ('payout', 6, 'Successful Payout', 'For earning a payout of {amount} on a {size} funded account.', '-infinity'),
  ('milestone', 7, 'Trading Milestone', 'For reaching {amount} in payouts altogether.', '-infinity'),
  ('growth', 8, 'Account Growth', 'For steady results that grew a funded account to {amount}.', '-infinity');

alter table public.settings add column certificate_milestones numeric[] not null default '{1000,5000,10000,25000,50000,100000}';

-- Who signs. A new signer is a new row, so older certificates keep the signature they were given with. Added by hand, never by the website.
create table public.certificate_signers (
  id int generated always as identity primary key,
  name text not null, job text not null,
  signature text not null,                      -- the shape of an SVG path
  box text not null                             -- its viewBox
);

create table public.certificates (
  id text primary key default 'TO-' || upper(substr(md5(gen_random_uuid()::text || gen_random_uuid()::text), 1, 4) || '-' || substr(md5(gen_random_uuid()::text || gen_random_uuid()::text), 1, 4) || '-' || substr(md5(gen_random_uuid()::text || gen_random_uuid()::text), 1, 4)),
  source text not null unique,                  -- what earned it, so nothing earns two
  kind text not null references public.certificate_kinds (kind),
  trader uuid not null references public.traders (id),
  account uuid not null references public.accounts (id),
  -- Copied when it is made: later changes to the name or the text do not change a certificate that was given.
  name text not null, title text not null, body text not null, account_type text not null, amount numeric not null,
  facts jsonb not null,
  demo boolean not null,
  signer int references public.certificate_signers (id),
  at timestamptz not null,                      -- when it was earned
  issued_at timestamptz not null default now(),
  revoked_at timestamptz, reason text,
  replaced_by text references public.certificates (id)
);
create index on public.certificates (trader, at desc);
create index on public.certificates (account);

create function public.money(p numeric) returns text language sql immutable set search_path = ''
as $$ select '$' || to_char(p, case when p = trunc(p) then 'FM999,999,999,990' else 'FM999,999,999,990.00' end) $$;

create function public.fill_in(p_text text, p_facts jsonb) returns text language plpgsql immutable set search_path = ''
as $$ declare k text; v text; begin
  for k, v in select * from jsonb_each_text(p_facts) loop p_text := replace(p_text, '{' || k || '}', v); end loop;
  return p_text;
end $$;

-- Gives every certificate that is due and not yet given. Safe to run again at any time.
-- It reads the whole history each time: fine for tens of thousands of payouts, then it needs a starting point.
create function public.issue_certificates() returns int language plpgsql security definer set search_path = ''
as $$
declare v_count int;
begin
  with a as (
    select id, trader, size - grown as first_size, size, funded, jsonb_array_length(rules -> 'targets') as phases, coalesce(tx like 'demo-%', false) as demo,
      (rules ->> 'name') || case when activation is not null then ', Pay After Pass' else '' end as model
    from public.accounts
  ), passed as (
    select e.id as event, e.at, a.*, substring(e.what from '^Passed step (\d+) with ')::int as phase
    from public.events e join a on a.id = e.account where e.what ~ '^Passed step \d+ with '
  ), paid as (
    select y.id as payout, y.amount, y.decided_at as at, a.*,
      row_number() over (partition by y.trader, a.demo order by y.decided_at, y.id) as n,
      sum(y.amount) over (partition by y.trader, a.demo order by y.decided_at, y.id) as total
    from public.payouts y join a on a.id = y.account where y.status = 'paid'
  ), due (source, kind, id, trader, at, size, model, demo, amount, phase, phases) as (
    select 'phase ' || event, 'phase', id, trader, at, first_size, model, demo, first_size, phase, phases from passed where phases > 1
    union all select 'challenge ' || event, 'challenge', id, trader, at, first_size, model, demo, first_size, null, null from passed where phase = phases
    -- A replacement for a lost funded account is bought, not earned.
    union all select 'funded ' || e.id, case when a.phases = 0 then 'instant' else 'funded' end, a.id, a.trader, e.at, a.first_size, a.model, a.demo, a.first_size, null, null
      from public.events e join a on a.id = e.account where e.what = 'Started funded account' and (a.phases = 0 or exists (select 1 from passed p where p.id = a.id))
    union all select 'payout ' || payout, case when n = 1 then 'first_payout' else 'payout' end, id, trader, at, size, model, demo, amount, null, null from paid
    union all select format('milestone %s %s %s', p.trader, trim_scale(m), p.demo), 'milestone', p.id, p.trader, p.at, p.size, p.model, p.demo, m, null, null
      from paid p cross join public.settings g cross join unnest(g.certificate_milestones) m where p.total >= m and p.total - p.amount < m
    union all select 'growth ' || e.id, 'growth', a.id, a.trader, e.at, a.size, a.model, a.demo, substring(e.what from ' to \$([\d.]+)$')::numeric, null, null
      from public.events e join a on a.id = e.account where e.what ~ '^Account grew by \$[\d.]+ to \$[\d.]+$'
  )
  insert into public.certificates (source, kind, trader, account, name, title, body, account_type, amount, facts, demo, signer, at)
  select d.source, d.kind, d.trader, d.id, t.full_name, public.fill_in(k.title, f.facts), public.fill_in(k.body, f.facts), public.money(d.size) || ', ' || d.model, d.amount, f.facts, d.demo,
    (select max(id) from public.certificate_signers), d.at
  from due d join public.certificate_kinds k using (kind) join public.traders t on t.id = d.trader
  cross join lateral (select jsonb_strip_nulls(jsonb_build_object('size', public.money(d.size), 'model', d.model, 'amount', public.money(d.amount), 'phase', d.phase, 'phases', d.phases)) as facts) f
  where d.at >= k.from_at and not exists (select 1 from public.certificates c where c.source = d.source)
  on conflict (source) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- For anyone with the number: is it real? Says nothing about the person once it is no longer valid.
create function public.check_certificate(p_id text) returns json language sql stable security definer set search_path = ''
as $$ select case when revoked_at is not null then json_build_object('status', 'revoked', 'replaced', replaced_by is not null)
  else json_build_object('status', 'valid', 'name', name, 'title', title, 'body', body, 'account_type', account_type, 'demo', demo, 'at', at, 'issued_at', issued_at) end
  from public.certificates where id = upper(trim(p_id)) $$;

-- The signature goes only onto a certificate that the person may open.
create function public.certificate_signer(p_id text) returns json language sql stable security definer set search_path = ''
as $$ select json_build_object('name', s.name, 'job', s.job, 'signature', s.signature, 'box', s.box) from public.certificates c join public.certificate_signers s on s.id = c.signer
  where c.id = p_id and (c.trader = auth.uid() or public.is_firm_staff()) $$;

create function public.staff_revoke_certificate(p_id text, p_reason text) returns void language plpgsql security definer set search_path = ''
as $$
declare c public.certificates;
begin
  perform public.need_staff();
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason.'; end if;
  update public.certificates set revoked_at = now(), reason = left(trim(p_reason), 300) where id = p_id and revoked_at is null returning * into c;
  if c.id is null then raise exception 'This certificate is already revoked.'; end if;
  insert into public.events (account, trader, what) values (c.account, c.trader, format('Certificate %s (%s) revoked: %s', c.id, c.title, c.reason));
end $$;

-- A corrected copy gets a new number, with the trader's name and our text as they are now. The old number then says it was replaced.
create function public.staff_redo_certificate(p_id text, p_reason text) returns void language plpgsql security definer set search_path = ''
as $$
declare c public.certificates; v_new text;
begin
  perform public.need_staff();
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason.'; end if;
  select * into c from public.certificates where id = p_id for update;
  if c.id is null or c.replaced_by is not null then raise exception 'This certificate was already replaced.'; end if;
  update public.certificates set source = source || ' until ' || id where id = c.id;
  insert into public.certificates (source, kind, trader, account, name, title, body, account_type, amount, facts, demo, signer, at)
  select c.source, c.kind, c.trader, c.account, t.full_name, public.fill_in(k.title, c.facts), public.fill_in(k.body, c.facts), c.account_type, c.amount, c.facts, c.demo, (select max(id) from public.certificate_signers), c.at
  from public.traders t, public.certificate_kinds k where t.id = c.trader and k.kind = c.kind returning id into v_new;
  update public.certificates set revoked_at = coalesce(revoked_at, now()), reason = left(trim(p_reason), 300), replaced_by = v_new where id = c.id;
  insert into public.events (account, trader, what) values (c.account, c.trader, format('Certificate %s (%s) replaced by %s: %s', c.id, c.title, v_new, trim(p_reason)));
end $$;

-- p_values: "on <kind>", "title <kind>", "body <kind>" and "milestones". Certificates already given do not change.
create function public.staff_certificates(p_values jsonb) returns void language plpgsql security definer set search_path = ''
as $$
declare k public.certificate_kinds; v_title text; v_body text; v_on boolean; v_list numeric[]; v_text text; v_word text;
begin
  perform public.need_staff();
  for k in select * from public.certificate_kinds order by sort loop
    v_title := trim(coalesce(p_values ->> ('title ' || k.kind), k.title)); v_body := trim(coalesce(p_values ->> ('body ' || k.kind), k.body));
    v_on := coalesce(p_values ->> ('on ' || k.kind), case when k.from_at is null then 'no' else 'yes' end) = 'yes';
    if length(v_title) not between 3 and 40 then raise exception 'The title "%" must have 3 to 40 letters.', v_title; end if;
    if length(v_body) not between 10 and 160 then raise exception 'The text of "%" must have 10 to 160 letters.', v_title; end if;
    for v_word in select m[1] from regexp_matches(v_title || v_body, '\{([^}]*)\}', 'g') m loop
      if v_word not in ('size', 'model', 'amount') and not (v_word = 'phase' and k.kind = 'phase') then raise exception '"{%}" cannot be used in "%".', v_word, v_title; end if;
    end loop;
    if (v_title, v_body, v_on) is distinct from (k.title, k.body, k.from_at is not null) then
      update public.certificate_kinds set title = v_title, body = v_body, from_at = case when not v_on then null when k.from_at is null then now() else k.from_at end where kind = k.kind;
      insert into public.events (trader, what) values (auth.uid(), format('Changed the certificate "%s"%s', v_title, case when v_on and k.from_at is null then ': switched on' when not v_on and k.from_at is not null then ': switched off' else '' end));
    end if;
  end loop;
  v_text := regexp_replace(coalesce(p_values ->> 'milestones', ''), '[$\s]', '', 'g');
  if p_values ? 'milestones' then
    if v_text !~ '^\d{2,9}(;\d{2,9}){0,11}$' then raise exception 'Write the milestone amounts as whole dollars with a semicolon between them, for example 1000; 5000.'; end if;
    select array_agg(distinct x::numeric order by x::numeric) into v_list from unnest(string_to_array(v_text, ';')) x;
    if v_list is distinct from (select certificate_milestones from public.settings) then
      update public.settings set certificate_milestones = v_list;
      insert into public.events (trader, what) values (auth.uid(), 'Changed the milestone amounts to ' || array_to_string(v_list, ', '));
    end if;
  end if;
end $$;

alter table public.certificate_kinds enable row level security;
alter table public.certificate_signers enable row level security;
alter table public.certificates enable row level security;
create policy read on public.certificate_kinds for select to authenticated using (true);
create policy read on public.certificates for select to authenticated using (trader = (select auth.uid()) or (select public.is_firm_staff()));
revoke all on public.certificate_kinds, public.certificate_signers, public.certificates from anon, authenticated;
grant select on public.certificate_kinds, public.certificates to authenticated;
revoke execute on function public.money(numeric), public.fill_in(text, jsonb), public.issue_certificates(), public.check_certificate(text), public.certificate_signer(text), public.staff_revoke_certificate(text, text), public.staff_redo_certificate(text, text), public.staff_certificates(jsonb) from public, anon, authenticated;
grant execute on function public.check_certificate(text) to anon, authenticated;
grant execute on function public.certificate_signer(text), public.staff_revoke_certificate(text, text), public.staff_redo_certificate(text, text), public.staff_certificates(jsonb) to authenticated;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then perform cron.schedule('certificates', '* * * * *', 'select public.issue_certificates()'); end if;
end $$;
commit;
