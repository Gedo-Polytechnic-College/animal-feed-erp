-- Phase 4.2 item 1: a purchase created (and submitted) by Main Admin is
-- approved automatically -- no second approval, no override reason. A
-- Management-created purchase is unaffected: it still waits for Main
-- Admin exactly as before. record_rm_receipt already writes straight to
-- 'available' whenever the purchase is fully_approved, so "goods go
-- straight to Available" needs no change there -- it falls out of this.

create or replace function public.submit_purchase(p_purchase_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase record;
  v_role text;
  v_next_status text;
begin
  v_role := public.current_user_role();
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if v_purchase is null then
    raise exception 'Purchase not found';
  end if;
  if v_purchase.status <> 'draft' then
    raise exception 'Only a draft purchase can be submitted';
  end if;
  if v_purchase.created_by <> auth.uid() then
    raise exception 'Only the creator may submit this purchase';
  end if;
  if v_role not in ('management', 'main_admin') then
    raise exception 'Only Management or Main Management may submit a purchase';
  end if;

  -- C47 as amended by Phase 4.2 item 1: a management-created purchase
  -- still waits for User 5; a Main-Admin-created purchase is approved
  -- the moment it is submitted -- nobody else needs to act on it.
  v_next_status := case v_role when 'main_admin' then 'fully_approved' else 'waiting_u5' end;

  update public.purchases set status = v_next_status where id = p_purchase_id;

  insert into public.purchase_approvals (purchase_id, approver_id, role, action, is_override, reason)
  values (
    p_purchase_id, auth.uid(), v_role,
    case when v_role = 'main_admin' then 'approve' else 'submit' end,
    false, null
  );

  if v_role = 'main_admin' then
    perform public.write_audit_log(
      'purchase_submitted', 'purchases', p_purchase_id::text,
      jsonb_build_object('status', 'draft'), jsonb_build_object('status', v_next_status),
      'created and approved by Main Admin'
    );
  else
    perform public.write_audit_log(
      'purchase_submitted', 'purchases', p_purchase_id::text,
      jsonb_build_object('status', 'draft'), jsonb_build_object('status', v_next_status)
    );
  end if;
end;
$$;

comment on function public.submit_purchase is
  'Phase 4.2 item 1: a main_admin creator''s own submission is also '
  'their approval -- status jumps straight to fully_approved, logged as '
  '"created and approved by Main Admin". A management creator still '
  'waits for Main Admin''s separate approve_purchase call, unchanged.';
