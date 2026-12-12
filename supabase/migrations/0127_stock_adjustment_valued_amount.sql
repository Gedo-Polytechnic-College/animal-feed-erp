-- Phase 7A item 1: closes a real, pre-existing gap found while
-- investigating wastage accounting. approve_adjustment (0097/0109/0117)
-- already values a stock-count gain/loss at FIFO cost (consume_rm_fifo/
-- consume_fg_fifo for a shortage, the last known unit cost for an
-- overage) but never recorded that value anywhere -- so income_statement
-- (and therefore net_income/retained_earnings/the Balance Sheet) had no
-- line for it at all. A real shrinkage adjustment today silently reduces
-- RM/FG inventory value (an asset) with no offsetting reduction in
-- net income/equity, breaking Assets = Liabilities + Equity. This
-- migration captures that value on the row itself; 0129 surfaces it on
-- the Income Statement.
--
-- Sign convention: positive = a net gain (counted more than the system
-- expected), negative = a net loss (counted less). Null for a rejected
-- request, or an approved request with v_delta = 0 (nothing posted), or
-- an approved finished-goods request for a location that gets no cost
-- layer at all (held_not_available, in_transit, under_investigation --
-- unchanged from 0117's existing guard).

alter table public.stock_adjustments add column valued_amount numeric(14, 2);

comment on column public.stock_adjustments.valued_amount is
  'FIFO-costed value of posted_delta, signed (+gain/-loss), set only '
  'when status becomes approved. Read by income_statement (0129).';

create or replace function public.approve_adjustment(p_adjustment_id uuid, p_approved boolean, p_decision_reason text)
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

  select status, item_type, raw_material_id, product_id, location, counted_quantity
  into v_status, v_item_type, v_raw_material_id, v_product_id, v_location, v_counted
  from public.stock_adjustments where id = p_adjustment_id for update;

  if v_status is null then
    raise exception 'Stock adjustment request not found';
  end if;
  if v_status <> 'pending' then
    raise exception 'This request has already been decided';
  end if;

  if not p_approved then
    update public.stock_adjustments
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason
    where id = p_adjustment_id;

    perform public.write_audit_log('stock_adjustment_rejected', 'stock_adjustments', p_adjustment_id::text, null, null);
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
      posted_delta = v_delta, valued_amount = v_valued_amount
  where id = p_adjustment_id;

  perform public.write_audit_log('stock_adjustment_approved', 'stock_adjustments', p_adjustment_id::text, null, jsonb_build_object('posted_delta', v_delta, 'valued_amount', v_valued_amount));
end;
$$;
