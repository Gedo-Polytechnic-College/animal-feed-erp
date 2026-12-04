-- Phase 3: approve_batch_variance (spec section 5, 7; Q14). User 5 only, no
-- override path (there is no one above User 5) -- a comment is required either
-- way. Approval releases the held bags into production_area (now
-- transferable); rejection changes nothing but the recorded decision -- the
-- bags stay held_not_available until a separate documented resolution.

create function public.approve_batch_variance(
  p_batch_id uuid,
  p_approved boolean,
  p_comment text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_product_id uuid;
  v_variance_status text;
  v_bags_produced numeric;
begin
  v_role := public.current_user_role();
  if v_role <> 'main_admin' then
    raise exception 'Only Main Management (User 5) may decide a batch variance';
  end if;
  if p_comment is null or btrim(p_comment) = '' then
    raise exception 'A comment is required to decide a batch variance';
  end if;

  -- Scalar columns, not "select * into a record ... for update" -- see 0041.
  select product_id, variance_status, bags_produced
  into v_product_id, v_variance_status, v_bags_produced
  from public.batches where id = p_batch_id for update;
  if v_product_id is null then
    raise exception 'Batch not found';
  end if;
  if v_variance_status <> 'variance_pending' then
    raise exception 'This batch has no variance waiting for a decision';
  end if;

  if p_approved then
    if v_bags_produced > 0 then
      -- Per approved plan item 4: both legs of the release carry this batch's
      -- id as their reference.
      insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
      values (v_product_id, 'held_not_available', 'production', -v_bags_produced, 'batch', p_batch_id::text, auth.uid());

      insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
      values (v_product_id, 'production_area', 'production', v_bags_produced, 'batch', p_batch_id::text, auth.uid());
    end if;

    update public.batches
    set variance_status = 'variance_approved', variance_decided_by = auth.uid(), variance_decided_at = now(), variance_comment = p_comment
    where id = p_batch_id;
  else
    update public.batches
    set variance_status = 'variance_rejected', variance_decided_by = auth.uid(), variance_decided_at = now(), variance_comment = p_comment
    where id = p_batch_id;
  end if;

  perform public.write_audit_log(
    'batch_variance_decided', 'batches', p_batch_id::text,
    jsonb_build_object('variance_status', 'variance_pending'),
    jsonb_build_object('variance_status', case when p_approved then 'variance_approved' else 'variance_rejected' end),
    p_comment
  );
end;
$$;

grant execute on function public.approve_batch_variance(uuid, boolean, text) to authenticated;
