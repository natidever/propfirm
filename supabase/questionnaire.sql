-- Questionnaire storage. Run once in Supabase: SQL Editor > New query > Run.
-- Adds one table and two functions. Changes nothing that already exists.
-- Visitors cannot read or list the table. They can only save or load one
-- response, and only if they hold its random id (it is in their private link).

create table if not exists public.questionnaire_responses (
  id uuid primary key,
  answers jsonb not null,
  report text not null,          -- the answers as readable text
  submitted_at timestamptz,      -- set when the client presses "Send my answers"
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.questionnaire_responses enable row level security;
revoke all on public.questionnaire_responses from public, anon, authenticated;
grant all on public.questionnaire_responses to service_role;

create or replace function public.questionnaire_save(p_id uuid, p_answers jsonb, p_report text, p_submit boolean default false)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare saved timestamptz;
begin
  if p_id is null or p_answers is null or p_report is null
     or octet_length(p_answers::text) > 200000 or octet_length(p_report) > 200000 then
    raise exception 'Invalid response' using errcode = '22023';
  end if;
  -- Stops a stranger from filling the database.
  if not exists (select 1 from public.questionnaire_responses where id = p_id)
     and (select count(*) from public.questionnaire_responses) >= 1000 then
    raise exception 'Too many responses' using errcode = '54000';
  end if;
  insert into public.questionnaire_responses as r (id, answers, report, submitted_at)
  values (p_id, p_answers, p_report, case when p_submit then now() end)
  on conflict (id) do update set answers = excluded.answers, report = excluded.report,
    submitted_at = coalesce(excluded.submitted_at, r.submitted_at), updated_at = now()
  returning updated_at into saved;
  return saved;
end $$;

create or replace function public.questionnaire_load(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select answers from public.questionnaire_responses where id = p_id
$$;

revoke execute on function public.questionnaire_save(uuid, jsonb, text, boolean) from public;
revoke execute on function public.questionnaire_load(uuid) from public;
grant execute on function public.questionnaire_save(uuid, jsonb, text, boolean) to anon, authenticated;
grant execute on function public.questionnaire_load(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
