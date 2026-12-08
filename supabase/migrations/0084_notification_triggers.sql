-- Phase 6B: the exactly-3 approved notification triggers. Each is a
-- plain AFTER trigger -- no caller ever invokes these directly, so none
-- needs (or gets) an EXECUTE grant to any role; a trigger fires
-- regardless of the firing statement's own privileges (same as
-- guard_raw_material_min_stock, sync_profile_email).
--
-- 1. A new message -> a notification for each recipient.
-- 2. An item enters a user's Waiting-for-me list -> a notification for
--    every Main Admin. "Waiting for me" is not a table (lib/main-admin/
--    waiting.ts computes it as six independent status = 'x' queries),
--    so this is six small per-table trigger functions sharing one
--    SECURITY DEFINER helper that does the actual insert, each firing
--    on exactly the same status transition waiting.ts already checks:
--    purchases.status -> waiting_u5, price_proposals/void_requests/
--    stock_adjustments.status -> pending (always true at insert),
--    batches.variance_status -> variance_pending (set at insert),
--    returns.status -> pending_verification (default, set at insert).
-- 3. Raw-material available stock crosses below min_stock_kg -> a
--    notification for Production, Management and Main Admin. Fires
--    once per crossing: computed from the running balance immediately
--    before and after the new movement, so it is silent for every
--    further movement while already low, and fires again only after a
--    movement brings the balance back to/above the minimum and a later
--    one drops it below again. Scoped to rm_movements' 'available'
--    bucket only, per the spec bullet naming min_stock_kg specifically
--    (finished-goods min_stock_bags is a separate, unrequested case).

-- 1. New message -> recipient.

create function public.notify_message_recipient()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (recipient_id, type, reference_type, reference_id)
  values (new.recipient_id, 'message', 'messages', new.message_id);
  return new;
end;
$$;

create trigger message_recipients_notify
  after insert on public.message_recipients
  for each row
  execute function public.notify_message_recipient();

-- 2. Waiting-for-me item -> every Main Admin.

create function public.notify_main_admin_waiting(p_reference_type text, p_reference_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (recipient_id, type, reference_type, reference_id)
  select id, 'waiting_for_me', p_reference_type, p_reference_id
  from public.profiles
  where role = 'main_admin' and active;
end;
$$;

create function public.notify_waiting_purchase()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'waiting_u5' and old.status is distinct from 'waiting_u5' then
    perform public.notify_main_admin_waiting('purchases', new.id);
  end if;
  return new;
end;
$$;

create trigger purchases_notify_waiting
  after update of status on public.purchases
  for each row
  execute function public.notify_waiting_purchase();

create function public.notify_waiting_price_proposal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'pending' then
    perform public.notify_main_admin_waiting('price_proposals', new.id);
  end if;
  return new;
end;
$$;

create trigger price_proposals_notify_waiting
  after insert on public.price_proposals
  for each row
  execute function public.notify_waiting_price_proposal();

create function public.notify_waiting_void_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'pending' then
    perform public.notify_main_admin_waiting('void_requests', new.id);
  end if;
  return new;
end;
$$;

create trigger void_requests_notify_waiting
  after insert on public.void_requests
  for each row
  execute function public.notify_waiting_void_request();

create function public.notify_waiting_stock_adjustment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'pending' then
    perform public.notify_main_admin_waiting('stock_adjustments', new.id);
  end if;
  return new;
end;
$$;

create trigger stock_adjustments_notify_waiting
  after insert on public.stock_adjustments
  for each row
  execute function public.notify_waiting_stock_adjustment();

create function public.notify_waiting_batch_variance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.variance_status = 'variance_pending' then
    perform public.notify_main_admin_waiting('batches', new.id);
  end if;
  return new;
end;
$$;

create trigger batches_notify_waiting
  after insert on public.batches
  for each row
  execute function public.notify_waiting_batch_variance();

create function public.notify_waiting_return()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'pending_verification' then
    perform public.notify_main_admin_waiting('returns', new.id);
  end if;
  return new;
end;
$$;

create trigger returns_notify_waiting
  after insert on public.returns
  for each row
  execute function public.notify_waiting_return();

-- 3. Raw-material low-stock crossing -> Production, Management, Main Admin.

create function public.notify_low_stock_crossing()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_min numeric;
  v_before numeric;
  v_after numeric;
begin
  if new.bucket <> 'available' then
    return new;
  end if;

  select min_stock_kg into v_min from public.raw_materials where id = new.raw_material_id;
  if v_min is null then
    return new;
  end if;

  select coalesce(sum(quantity_kg), 0) into v_before
  from public.rm_movements
  where raw_material_id = new.raw_material_id and bucket = 'available' and id <> new.id;

  v_after := v_before + new.quantity_kg;

  if v_before >= v_min and v_after < v_min then
    insert into public.notifications (recipient_id, type, reference_type, reference_id)
    select id, 'low_stock', 'raw_materials', new.raw_material_id
    from public.profiles
    where role in ('production', 'management', 'main_admin') and active;
  end if;

  return new;
end;
$$;

create trigger rm_movements_notify_low_stock
  after insert on public.rm_movements
  for each row
  execute function public.notify_low_stock_crossing();
