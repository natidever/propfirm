-- Demo payment: while settings.demo_pay is on, buying takes no money and starts the account at once.
-- Before real sales: update settings set demo_pay = false, pay_to = '<network and address>';
begin;
alter table public.settings add column demo_pay boolean not null default false;

drop function public.buy(text, numeric, text, uuid);
-- Returns the account when it can be traded straight away, otherwise null.
create function public.buy(p_plan text default null, p_size numeric default null, p_tx text default null, p_retry_of uuid default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare g public.settings; p public.plans; old public.account_list; v_price numeric; v_id uuid;
begin
  -- One purchase at a time per trader, so the demo limit below cannot be raced.
  perform 1 from public.traders where id = auth.uid() for update;
  if not found then raise exception 'Sign in first.'; end if;
  select * into g from public.settings;
  if g.demo_pay then
    if (select count(*) from public.accounts where trader = auth.uid() and status = 'active') >= 10 then raise exception 'You can have 10 active demo accounts.'; end if;
    p_tx := 'demo-' || gen_random_uuid();
  end if;
  if g.pay_to = '' and not g.demo_pay then raise exception 'Sales are not open yet.'; end if;
  if length(trim(coalesce(p_tx, ''))) < 10 then raise exception 'Enter the transaction ID of your payment.'; end if;
  if p_retry_of is not null then
    select * into old from public.account_list where id = p_retry_of and trader = auth.uid();
    if old.retry_price is null then raise exception 'This offer is no longer available.'; end if;
    p_plan := old.plan; p_size := old.size; v_price := old.retry_price;
  else
    select price into v_price from public.offers where plan = p_plan and size = p_size;
  end if;
  select * into p from public.plans where plan = p_plan;
  if p.plan is null or v_price is null then raise exception 'Choose a challenge and a size.'; end if;
  insert into public.accounts (trader, plan, size, price, tx, retry_of, rules, phase)
  values (auth.uid(), p.plan, p_size, v_price, trim(p_tx), p_retry_of, to_jsonb(g) || to_jsonb(p),
    case when old.funded then cardinality(p.targets) else 0 end)
  returning id into v_id;
  insert into public.events (account, trader, what) values (v_id, auth.uid(), format('Bought for $%s, payment %s', v_price, trim(p_tx)));
  if not g.demo_pay then return null; end if;
  perform public.begin_step(v_id);
  return v_id;
end $$;
revoke execute on function public.buy(text, numeric, text, uuid) from public, anon;
grant execute on function public.buy(text, numeric, text, uuid) to authenticated;
commit;
