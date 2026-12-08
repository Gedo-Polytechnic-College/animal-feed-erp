-- Phase 6B: the only writes to messages/message_recipients/notifications
-- (other than the 3 triggers in 0084). Every role check fails closed on
-- a null role (85c2a49); EXECUTE granted to authenticated only -- none
-- of these are reachable pre-auth, unlike the sign-in bookkeeping
-- functions.

create function public.send_message(
  p_body text,
  p_recipient_ids uuid[],
  p_parent_message_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_message_id uuid;
  v_recipient_id uuid;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role not in ('seller', 'production', 'formula', 'management', 'main_admin') then
    raise exception 'Only a messaging role may send a message';
  end if;
  if p_body is null or btrim(p_body) = '' then
    raise exception 'A message body is required';
  end if;
  if p_recipient_ids is null or array_length(p_recipient_ids, 1) is null then
    raise exception 'At least one recipient is required';
  end if;
  -- Every recipient must be a real, non-auditor profile -- auditor is
  -- never a valid recipient, even if Main Admin tries to address one.
  if exists (
    select 1 from unnest(p_recipient_ids) as r(id)
    left join public.profiles p on p.id = r.id and p.role <> 'auditor'
    where p.id is null
  ) then
    raise exception 'Unknown recipient';
  end if;

  if v_role = 'main_admin' then
    if p_parent_message_id is not null and not exists (
      select 1 from public.messages where id = p_parent_message_id
    ) then
      raise exception 'Parent message not found';
    end if;
  else
    -- C9: Users 1-4 may only start a new root message addressed to Main
    -- Admin alone -- no parent, no other or extra recipients.
    if p_parent_message_id is not null then
      raise exception 'Only Main Admin may reply to a message';
    end if;
    if array_length(p_recipient_ids, 1) <> 1 then
      raise exception 'A message may only be addressed to Main Admin';
    end if;
    if not exists (
      select 1 from public.profiles where id = p_recipient_ids[1] and role = 'main_admin'
    ) then
      raise exception 'A message may only be addressed to Main Admin';
    end if;
  end if;

  insert into public.messages (sender_id, parent_message_id, body)
  values (auth.uid(), p_parent_message_id, btrim(p_body))
  returning id into v_message_id;

  foreach v_recipient_id in array p_recipient_ids loop
    insert into public.message_recipients (message_id, recipient_id)
    values (v_message_id, v_recipient_id);
  end loop;

  return v_message_id;
end;
$$;

grant execute on function public.send_message(text, uuid[], uuid) to authenticated;

create function public.mark_message_read(p_message_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() is null then
    raise exception 'Not authenticated';
  end if;

  update public.message_recipients
  set read_at = now()
  where message_id = p_message_id and recipient_id = auth.uid() and read_at is null;
end;
$$;

grant execute on function public.mark_message_read(uuid) to authenticated;

create function public.mark_notification_read(p_notification_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() is null then
    raise exception 'Not authenticated';
  end if;

  update public.notifications
  set read_at = now()
  where id = p_notification_id and recipient_id = auth.uid() and read_at is null;
end;
$$;

grant execute on function public.mark_notification_read(uuid) to authenticated;
