-- Traders send identity documents and fix their name; anyone can write to the team.
-- Documents are in a private storage bucket: a trader can add to their own folder, and only staff can open them.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('identity', 'identity', false, 10485760, '{image/jpeg,image/png,image/webp,application/pdf}');

alter table public.traders
  add column identity_files jsonb,               -- {"front": path, "back": path or missing, "selfie": path}
  add column identity_sent timestamptz,          -- set while staff still have to look
  add column identity_reason text;               -- why the last documents were refused

-- 30 files is ten tries; it stops one person from filling the storage.
create function public.can_add_identity(p_path text) returns boolean language sql stable security definer set search_path = ''
as $$ select p_path ~ ('^' || auth.uid() || '/[0-9a-f-]{36}$')
  and exists (select 1 from public.traders where id = auth.uid() and not identity_ok and identity_sent is null)
  and (select count(*) from storage.objects where bucket_id = 'identity' and starts_with(name, auth.uid() || '/')) < 30 $$;
create policy "identity own insert" on storage.objects for insert to authenticated with check (bucket_id = 'identity' and public.can_add_identity(name));
create policy "identity staff read" on storage.objects for select to authenticated using (bucket_id = 'identity' and public.is_firm_staff());

create function public.send_identity(p_values jsonb) returns void language plpgsql security definer set search_path = ''
as $$
declare t public.traders; k text; v text; v_files jsonb := '{}';
begin
  select * into t from public.traders where id = auth.uid() for update;
  if t.id is null then raise exception 'Sign in first.'; end if;
  if t.identity_ok then raise exception 'Your identity is already checked.'; end if;
  if t.identity_sent is not null then raise exception 'We are already checking your documents.'; end if;
  foreach k in array array['front', 'back', 'selfie'] loop
    v := coalesce(p_values ->> k, '');
    continue when v = '' and k = 'back';
    if not starts_with(v, t.id || '/') or not exists (select 1 from storage.objects where bucket_id = 'identity' and name = v) then raise exception 'A file did not arrive. Choose your files again.'; end if;
    v_files := v_files || jsonb_build_object(k, v);
  end loop;
  update public.traders set identity_files = v_files, identity_sent = now(), identity_reason = null where id = t.id;
  insert into public.events (trader, what) values (t.id, 'Sent identity documents');
end $$;

create function public.staff_refuse_identity(p_trader uuid, p_reason text) returns void language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write a reason for the trader.'; end if;
  update public.traders set identity_sent = null, identity_reason = trim(p_reason) where id = p_trader and identity_sent is not null and not identity_ok;
  if not found then raise exception 'There are no documents to refuse.'; end if;
  insert into public.events (trader, what) values (p_trader, 'Identity documents refused: ' || trim(p_reason));
end $$;

create or replace function public.staff_identity(p_trader uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  update public.traders set identity_ok = p_ok, identity_sent = null, identity_reason = null where id = p_trader;
  if not found then raise exception 'Trader not found.'; end if;
  insert into public.events (trader, what) values (p_trader, case when p_ok then 'Identity approved' else 'Identity approval removed' end);
  if p_ok then perform public.fund_if_ready(id) from public.accounts where trader = p_trader and status = 'passed'; end if;
end $$;

-- The name must match the documents, so it is fixed once they are sent.
create function public.set_name(p_name text) returns void language plpgsql security definer set search_path = ''
as $$
declare t public.traders; v text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  select * into t from public.traders where id = auth.uid() for update;
  if t.id is null then raise exception 'Sign in first.'; end if;
  if t.identity_ok or t.identity_sent is not null then raise exception 'Your name cannot change after you send your documents. Write to us instead.'; end if;
  if length(v) not between 2 and 100 then raise exception 'Enter your full name.'; end if;
  if v = t.full_name then return; end if;
  update public.traders set full_name = v where id = t.id;
  insert into public.events (trader, what) values (t.id, format('Changed name from %s to %s', t.full_name, v));
end $$;

create table public.messages (
  id bigint generated always as identity primary key,
  trader uuid references public.traders (id),    -- empty when the sender was not signed in
  email text not null check (length(email) <= 200),
  body text not null check (length(body) between 10 and 4000),
  at timestamptz not null default now(),
  done boolean not null default false
);
create index on public.messages (at);
alter table public.messages enable row level security;
create policy read on public.messages for select to authenticated using ((select public.is_firm_staff()));
revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;

-- A signed-in trader writes from their own address. Visitors share a daily limit, so a robot cannot fill the database or block traders.
create function public.send_message(p_body text, p_email text default null) returns void language plpgsql security definer set search_path = ''
as $$
declare v_trader uuid; v_email text := lower(trim(coalesce(p_email, ''))); v_body text := trim(coalesce(p_body, ''));
begin
  perform pg_advisory_xact_lock(hashtext('send_message'));
  select id, email into v_trader, v_email from public.traders where id = auth.uid();
  if v_trader is null then v_email := lower(trim(coalesce(p_email, ''))); end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 200 then raise exception 'Enter your email address, so we can answer.'; end if;
  if length(v_body) < 10 then raise exception 'Write a little more, so we can help.'; end if;
  if length(v_body) > 4000 then raise exception 'That message is too long.'; end if;
  if (select count(*) from public.messages where email = v_email and trader is not distinct from v_trader and at > now() - interval '1 day') >= 5
    or (v_trader is null and (select count(*) from public.messages where trader is null and at > now() - interval '1 day') >= 200) then
    raise exception 'You have sent several messages today. We will answer those first.';
  end if;
  insert into public.messages (trader, email, body) values (v_trader, v_email, v_body);
end $$;

create function public.staff_message_done(p_id bigint) returns void language plpgsql security definer set search_path = ''
as $$ begin
  perform public.need_staff();
  update public.messages set done = true where id = p_id;
end $$;

revoke execute on function public.can_add_identity(text), public.send_identity(jsonb), public.staff_refuse_identity(uuid, text), public.set_name(text),
  public.send_message(text, text), public.staff_message_done(bigint) from public, anon, authenticated;
grant execute on function public.can_add_identity(text), public.send_identity(jsonb), public.staff_refuse_identity(uuid, text), public.set_name(text),
  public.send_message(text, text), public.staff_message_done(bigint) to authenticated;
grant execute on function public.send_message(text, text) to anon;
commit;
