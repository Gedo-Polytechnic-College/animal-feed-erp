-- 2026-12-21 audit (security review, finding 2.1): approve_adjustment,
-- decide_wastage and approve_resolution let main_admin be both
-- requester/proposer and sole decider with no guard at all -- unlike
-- the conceptually identical approve_purchase (0028), decide_price_
-- proposal (0057) and decide_void (0060), which all require a non-blank
-- override reason for a self-decision and flag it in the audit log
-- (is_override). Without this, a compromised or insider main_admin
-- account could write off real inventory shrinkage/theft as a self-
-- approved "stock adjustment" or "wastage" record (or a self-decided
-- purchase resolution) with nothing in the audit log distinguishing it
-- from an ordinary, properly checked decision. This migration carries
-- the exact same guard to all three, byte-for-byte.

alter table public.stock_adjustments add column is_override boolean not null default false;
alter table public.stock_adjustments add column override_reason text;
alter table public.wastage_records add column is_override boolean not null default false;
alter table public.wastage_records add column override_reason text;
alter table public.purchase_resolutions add column is_override boolean not null default false;
alter table public.purchase_resolutions add column override_reason text;

comment on column public.stock_adjustments.is_override is
  'true when decided_by = requested_by (main_admin only -- the only '
  'role that may both request and decide); override_reason is then '
  'required and recorded alongside the ordinary decision_reason.';
comment on column public.wastage_records.is_override is
  'Same meaning as stock_adjustments.is_override.';
comment on column public.purchase_resolutions.is_override is
  'true when decided_by = proposed_by (main_admin only).';

-- approve_adjustment: add p_override_reason, mirroring approve_purchase/
-- decide_void. The function must be dropped first, not just replaced --
-- `create or replace` with a different argument list creates a second
-- overload instead of replacing the old one (064 guards against this).
drop function public.approve_adjustment(uuid, boolean, text);

create function public.approve_adjustment(
  p_adjustment_id uuid,
  p_approved boolean,
  p_decision_reason text,
  p_override_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_item_type text;
  v_raw_material_id uuid;
  v_product_id uuid;
  v_location text;
  v_counted numeric;
  v_requested_by uuid;
  v_is_self boolean;
  v_lock bigint;
  v_live_quantity numeric;
  v_delta numeric;
  v_last_unit_cost numeric;
  v_consumed_cost numeric;
  v_valued_amount numeric;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may decide a stock adjustment request';
  end if;
  if p_decision_reason is null or btrim(p_decision_reason) = '' then
    raise exception 'A decision reason is required';
  end if;

  select status, item_type, raw_material_id, product_id, location, counted_quantity, requested_by
  into v_status, v_item_type, v_raw_material_id, v_product_id, v_location, v_counted, v_requested_by
  from public.stock_adjustments where id = p_adjustment_id for update;

  if v_status is null then
    raise exception 'Stock adjustment request not found';
  end if;
  if v_status <> 'pending' then
    raise exception 'This request has already been decided';
  end if;

  v_is_self := (v_requested_by = auth.uid());
  if v_is_self and (p_override_reason is null or btrim(p_override_reason) = '') then
    raise exception 'An override reason is required to decide your own stock adjustment request';
  end if;

  if not p_approved then
    update public.stock_adjustments
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
        is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_adjustment_id;

    perform public.write_audit_log('stock_adjustment_rejected', 'stock_adjustments', p_adjustment_id::text, null, null, null, v_is_self);
    return;
  end if;

  if v_item_type = 'raw_material' then
    v_lock := hashtextextended('rm:' || v_raw_material_id::text || ':available', 0);
    perform pg_advisory_xact_lock(v_lock);

    select coalesce(sum(quantity_kg), 0) into v_live_quantity
    from public.rm_movements where raw_material_id = v_raw_material_id and bucket = 'available';

    v_delta := v_counted - v_live_quantity;

    if v_delta <> 0 then
      insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
      values (v_raw_material_id, 'available', 'adjustment', v_delta, 'stock_adjustment', p_adjustment_id::text, auth.uid());

      if v_delta > 0 then
        select unit_cost_per_kg into v_last_unit_cost
        from public.rm_cost_layers
        where raw_material_id = v_raw_material_id
        order by created_at desc, seq desc
        limit 1;

        if v_last_unit_cost is null then
          raise exception 'Cannot value this adjustment: no purchase or opening-stock cost history exists yet for this raw material';
        end if;

        perform public.create_rm_cost_layer(
          v_raw_material_id, 'adjustment', p_adjustment_id::text, v_delta, v_last_unit_cost, auth.uid()
        );
        v_valued_amount := v_delta * v_last_unit_cost;
      else
        select public.consume_rm_fifo(v_raw_material_id, -v_delta, 'stock_adjustment', p_adjustment_id::text) into v_consumed_cost;
        v_valued_amount := -v_consumed_cost;
      end if;
    end if;
  else
    v_lock := hashtextextended('fg:' || v_product_id::text || ':' || v_location, 0);
    perform pg_advisory_xact_lock(v_lock);

    select coalesce(sum(quantity_bags), 0) into v_live_quantity
    from public.fg_movements where product_id = v_product_id and location = v_location;

    v_delta := v_counted - v_live_quantity;

    if v_delta <> 0 then
      insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
      values (v_product_id, v_location, 'adjustment', v_delta, 'stock_adjustment', p_adjustment_id::text, auth.uid());

      if v_location in ('production_area', 'seller_warehouse') then
        if v_delta > 0 then
          select cost_per_bag into v_last_unit_cost
          from public.fg_cost_layers
          where product_id = v_product_id
          order by created_at desc, seq desc
          limit 1;

          if v_last_unit_cost is null then
            raise exception 'Cannot value this adjustment: no batch or opening-stock cost history exists yet for this product';
          end if;

          perform public.create_fg_cost_layer(
            v_product_id, 'adjustment', p_adjustment_id::text, v_delta, v_last_unit_cost, auth.uid()
          );
          v_valued_amount := v_delta * v_last_unit_cost;
        else
          select public.consume_fg_fifo(v_product_id, -v_delta, 'stock_adjustment', p_adjustment_id::text) into v_consumed_cost;
          v_valued_amount := -v_consumed_cost;
        end if;
      end if;
    end if;
  end if;

  update public.stock_adjustments
  set status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
      posted_delta = v_delta, valued_amount = v_valued_amount,
      is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
  where id = p_adjustment_id;

  perform public.write_audit_log('stock_adjustment_approved', 'stock_adjustments', p_adjustment_id::text, null, jsonb_build_object('posted_delta', v_delta, 'valued_amount', v_valued_amount), null, v_is_self);
end;
$$;

revoke execute on function public.approve_adjustment(uuid, boolean, text, text) from public, anon;
grant execute on function public.approve_adjustment(uuid, boolean, text, text) to authenticated;

-- decide_wastage: same treatment.
drop function public.decide_wastage(uuid, boolean, text);

create function public.decide_wastage(
  p_wastage_id uuid,
  p_approved boolean,
  p_decision_reason text,
  p_override_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_item_type text;
  v_raw_material_id uuid;
  v_product_id uuid;
  v_location text;
  v_quantity numeric;
  v_requested_by uuid;
  v_is_self boolean;
  v_lock bigint;
  v_valued_amount numeric;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may decide a wastage record';
  end if;
  if p_decision_reason is null or btrim(p_decision_reason) = '' then
    raise exception 'A decision reason is required';
  end if;

  select status, item_type, raw_material_id, product_id, location, quantity, requested_by
  into v_status, v_item_type, v_raw_material_id, v_product_id, v_location, v_quantity, v_requested_by
  from public.wastage_records where id = p_wastage_id for update;

  if v_status is null then
    raise exception 'Wastage record not found';
  end if;
  if v_status <> 'pending' then
    raise exception 'This wastage record has already been decided';
  end if;

  v_is_self := (v_requested_by = auth.uid());
  if v_is_self and (p_override_reason is null or btrim(p_override_reason) = '') then
    raise exception 'An override reason is required to decide your own wastage record';
  end if;

  if not p_approved then
    update public.wastage_records
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
        is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_wastage_id;

    perform public.write_audit_log('wastage_rejected', 'wastage_records', p_wastage_id::text, null, null, null, v_is_self);
    return;
  end if;

  if v_item_type = 'raw_material' then
    v_lock := hashtextextended('rm:' || v_raw_material_id::text || ':available', 0);
    perform pg_advisory_xact_lock(v_lock);

    insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, created_by)
    values (v_raw_material_id, 'available', 'wastage', -v_quantity, 'wastage_record', p_wastage_id::text, auth.uid());

    select public.consume_rm_fifo(v_raw_material_id, v_quantity, 'wastage_record', p_wastage_id::text) into v_valued_amount;
  else
    v_lock := hashtextextended('fg:' || v_product_id::text || ':' || v_location, 0);
    perform pg_advisory_xact_lock(v_lock);

    insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
    values (v_product_id, v_location, 'wastage', -v_quantity, 'wastage_record', p_wastage_id::text, auth.uid());

    select public.consume_fg_fifo(v_product_id, v_quantity, 'wastage_record', p_wastage_id::text) into v_valued_amount;
  end if;

  update public.wastage_records
  set status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason, valued_amount = v_valued_amount,
      is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
  where id = p_wastage_id;

  perform public.write_audit_log('wastage_approved', 'wastage_records', p_wastage_id::text, null, jsonb_build_object('valued_amount', v_valued_amount), null, v_is_self);
end;
$$;

revoke execute on function public.decide_wastage(uuid, boolean, text, text) from public, anon;
grant execute on function public.decide_wastage(uuid, boolean, text, text) to authenticated;

-- approve_resolution: same treatment.
drop function public.approve_resolution(uuid, boolean, text);

create function public.approve_resolution(
  p_resolution_id uuid,
  p_approve boolean,
  p_decision_reason text,
  p_override_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_resolution record;
  v_purchase record;
  v_corrected_purchase record;
  v_outstanding_restricted numeric;
  v_write_off_qty numeric;
  v_lock_restricted bigint;
  v_lock_available bigint;
  v_unit_cost_per_kg numeric;
  v_is_self boolean;
begin
  if public.current_user_role() is null or public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may decide a resolution';
  end if;
  if p_decision_reason is null or btrim(p_decision_reason) = '' then
    raise exception 'A reason is required';
  end if;

  select * into v_resolution from public.purchase_resolutions where id = p_resolution_id for update;
  if v_resolution is null then
    raise exception 'Resolution not found';
  end if;
  if v_resolution.status <> 'proposed' then
    raise exception 'Only a proposed resolution can be decided';
  end if;

  v_is_self := (v_resolution.proposed_by = auth.uid());
  if v_is_self and (p_override_reason is null or btrim(p_override_reason) = '') then
    raise exception 'An override reason is required to decide your own resolution';
  end if;

  if not p_approve then
    update public.purchase_resolutions set
      status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
      is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_resolution_id;

    perform public.write_audit_log(
      'purchase_resolution_rejected', 'purchase_resolutions', p_resolution_id::text,
      jsonb_build_object('status', 'proposed'), jsonb_build_object('status', 'rejected'), p_decision_reason, v_is_self
    );
    return;
  end if;

  select * into v_purchase from public.purchases where id = v_resolution.purchase_id for update;
  if v_purchase.status <> 'rejected_goods_held' then
    raise exception 'The purchase is no longer rejected with goods held';
  end if;

  select coalesce(sum(quantity_kg), 0) into v_outstanding_restricted
    from public.rm_movements
    where reference_type = 'purchase' and reference_id = v_purchase.id::text and bucket = 'restricted';
  if v_resolution.proposed_quantity_kg > v_outstanding_restricted then
    raise exception 'Proposed quantity (%) exceeds the restricted goods still held (%)', v_resolution.proposed_quantity_kg, v_outstanding_restricted;
  end if;

  v_lock_restricted := hashtextextended('rm:' || v_purchase.raw_material_id::text || ':restricted', 0);
  perform pg_advisory_xact_lock(v_lock_restricted);

  if v_resolution.accepted_quantity_kg > 0 then
    v_lock_available := hashtextextended('rm:' || v_purchase.raw_material_id::text || ':available', 0);
    perform pg_advisory_xact_lock(v_lock_available);

    insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, note, created_by)
    values (
      v_purchase.raw_material_id, 'restricted', 'release', -v_resolution.accepted_quantity_kg,
      'purchase', v_purchase.id::text,
      'Accepted via resolution ' || p_resolution_id::text || ' under corrected purchase ' || v_resolution.corrected_purchase_id::text,
      auth.uid()
    );
    insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, note, created_by)
    values (
      v_purchase.raw_material_id, 'available', 'release', v_resolution.accepted_quantity_kg,
      'purchase', v_resolution.corrected_purchase_id::text,
      'Accepted via resolution ' || p_resolution_id::text || ' from rejected purchase ' || v_purchase.id::text,
      auth.uid()
    );

    select * into v_corrected_purchase from public.purchases where id = v_resolution.corrected_purchase_id;
    v_unit_cost_per_kg := v_corrected_purchase.unit_price + coalesce(v_corrected_purchase.transport_fee, 0) / v_corrected_purchase.quantity_kg;
    perform public.create_rm_cost_layer(
      v_purchase.raw_material_id, 'purchase_release', v_resolution.corrected_purchase_id::text,
      v_resolution.accepted_quantity_kg, v_unit_cost_per_kg, auth.uid()
    );
  end if;

  if v_resolution.resolution_type = 'write_off_loss' then
    v_write_off_qty := v_resolution.proposed_quantity_kg - v_resolution.accepted_quantity_kg;
    if v_write_off_qty > 0 then
      insert into public.rm_movements (raw_material_id, bucket, movement_type, quantity_kg, reference_type, reference_id, note, created_by)
      values (
        v_purchase.raw_material_id, 'restricted', 'adjustment', -v_write_off_qty,
        'purchase', v_purchase.id::text,
        'Written off as a loss via resolution ' || p_resolution_id::text, auth.uid()
      );
    end if;
  end if;

  update public.purchase_resolutions set
    status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
    is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
  where id = p_resolution_id;

  perform public.write_audit_log(
    'purchase_resolution_approved', 'purchase_resolutions', p_resolution_id::text,
    jsonb_build_object('status', 'proposed'), jsonb_build_object('status', 'approved'), p_decision_reason, v_is_self
  );
end;
$$;

revoke execute on function public.approve_resolution(uuid, boolean, text, text) from public, anon;
grant execute on function public.approve_resolution(uuid, boolean, text, text) to authenticated;
