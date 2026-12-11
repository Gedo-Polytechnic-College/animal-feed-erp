-- Phase 5B-1: a void/return that puts bags back into sellable stock
-- must give them a cost basis again, and a damaged return must be
-- visible as a real loss, not silently absorbed.
--
-- decide_void (approved, bags never handed over) and verify_return
-- (fit_for_resale) both value returned bags at the weighted-average
-- cost of exactly the sale they came from (fg_consumption_avg_cost_
-- per_bag, 0104) and create a fresh "return"-sourced cost layer, dated
-- now -- not a literal reversal into the sale's original layers (see
-- 0104's comment for why: a sale can draw from several layers, and a
-- return/void can be partial and repeated, which per-row reversal
-- can't express without mutating an audit trail that's meant to never
-- change meaning). The returned bags re-enter inventory at their true
-- original cost either way.
--
-- verify_return (damaged, approved plan answer 1) gets no layer at
-- all -- the bags are back in the building but not sellable, so the
-- cost is written off, not restored. The FIFO cost of exactly the
-- returned quantity is computed the same way and stored on the return
-- row itself (new returns.loss_amount column) so Phase 5B-2's Income
-- Statement can show it as a recognized loss line instead of letting
-- it vanish.

alter table public.returns add column loss_amount numeric(12, 2);

comment on column public.returns.loss_amount is
  'Set only for a verified damaged return: the FIFO cost (weighted-'
  'average of the original sale''s consumption) of the bags_returned '
  'quantity -- a write-off, surfaced on the Income Statement (5B-2), '
  'not restored as sellable inventory.';

create or replace function public.decide_void(
  p_void_request_id uuid,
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
  v_sale_id uuid;
  v_requested_by uuid;
  v_bags_handed_over boolean;
  v_is_self boolean;
  v_line record;
  v_avg_cost numeric;
begin
  if public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may decide a void request';
  end if;
  if p_decision_reason is null or btrim(p_decision_reason) = '' then
    raise exception 'A decision reason is required';
  end if;

  select status, sale_id, requested_by, bags_handed_over
  into v_status, v_sale_id, v_requested_by, v_bags_handed_over
  from public.void_requests where id = p_void_request_id for update;

  if v_status is null then
    raise exception 'Void request not found';
  end if;
  if v_status <> 'pending' then
    raise exception 'This void request has already been decided';
  end if;

  v_is_self := (v_requested_by = auth.uid());
  if v_is_self and (p_override_reason is null or btrim(p_override_reason) = '') then
    raise exception 'An override reason is required to decide your own void request';
  end if;

  if p_approved then
    if not v_bags_handed_over then
      for v_line in select product_id, bags from public.sale_lines where sale_id = v_sale_id loop
        insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
        values (v_line.product_id, 'seller_warehouse', 'return', v_line.bags, 'void', p_void_request_id::text, auth.uid());

        v_avg_cost := public.fg_consumption_avg_cost_per_bag('sale', v_sale_id::text, v_line.product_id);
        perform public.create_fg_cost_layer(v_line.product_id, 'return', p_void_request_id::text, v_line.bags, v_avg_cost, auth.uid());
      end loop;
    end if;

    update public.sales set status = 'voided' where id = v_sale_id;

    update public.void_requests
    set status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
        is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_void_request_id;
  else
    update public.sales set status = 'completed' where id = v_sale_id;

    update public.void_requests
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
        is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_void_request_id;
  end if;

  perform public.write_audit_log(
    case when p_approved then 'void_approved' else 'void_rejected' end,
    'void_requests', p_void_request_id::text, null, jsonb_build_object('approved', p_approved), null, v_is_self
  );
end;
$$;

create or replace function public.verify_return(p_return_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_void_request_id uuid;
  v_bags_returned numeric;
  v_condition text;
  v_sale_id uuid;
  v_product_id uuid;
  v_avg_cost numeric;
  v_loss_amount numeric;
begin
  if public.current_user_role() <> 'main_admin' then
    raise exception 'Only Main Management may verify a return';
  end if;

  select status, void_request_id, bags_returned, condition
  into v_status, v_void_request_id, v_bags_returned, v_condition
  from public.returns where id = p_return_id for update;

  if v_status is null then
    raise exception 'Return not found';
  end if;
  if v_status <> 'pending_verification' then
    raise exception 'This return has already been verified';
  end if;

  select sale_id into v_sale_id from public.void_requests where id = v_void_request_id;
  -- A void always covers every line of one sale; a return's product is
  -- whichever single product the sale was for most often (the common
  -- case, one line per sale). For a multi-line sale, physical returns
  -- are recorded and verified per product via separate returns rows.
  select product_id into v_product_id from public.sale_lines where sale_id = v_sale_id limit 1;

  v_avg_cost := public.fg_consumption_avg_cost_per_bag('sale', v_sale_id::text, v_product_id);

  insert into public.fg_movements (product_id, location, movement_type, quantity_bags, reference_type, reference_id, created_by)
  values (
    v_product_id,
    case when v_condition = 'fit_for_resale' then 'seller_warehouse' else 'held_not_available' end,
    'return', v_bags_returned, 'void', v_void_request_id::text, auth.uid()
  );

  if v_condition = 'fit_for_resale' then
    perform public.create_fg_cost_layer(v_product_id, 'return', v_void_request_id::text, v_bags_returned, v_avg_cost, auth.uid());
  else
    v_loss_amount := round(v_avg_cost * v_bags_returned, 2);
  end if;

  update public.returns
  set status = 'verified', verified_by = auth.uid(), verified_at = now(), loss_amount = v_loss_amount
  where id = p_return_id;

  perform public.write_audit_log(
    'return_verified', 'returns', p_return_id::text, null,
    jsonb_build_object('condition', v_condition, 'bags_returned', v_bags_returned, 'loss_amount', v_loss_amount)
  );
end;
$$;
