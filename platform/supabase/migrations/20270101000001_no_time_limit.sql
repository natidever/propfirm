-- The client removed the 30-day limit for each step on 1 January 2027, also for accounts already open.
-- To bring it back for new accounts: update settings set limit_days = 30;
begin;
alter table public.settings alter column limit_days drop default;
update public.settings set limit_days = null;
update public.accounts set rules = rules || '{"limit_days": null}' where status in ('payment', 'active', 'passed');
commit;
