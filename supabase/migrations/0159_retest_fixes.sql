-- docs/proposals/retest-fixes.md items 1 and 3, fixing two findings from
-- docs/audits/2026-12-24-full-retest.md:
--
-- Item 1 [HIGH]: "today" inside the 0158 date-validation RPCs was the
-- database session's UTC calendar day, not Addis Ababa's -- confirmed on
-- DEV (`show timezone` -> UTC, no migration ever pins it otherwise). Every
-- day, from 21:00 UTC through 23:59:59 UTC (00:00-02:59 local Addis Ababa
-- time), the real Addis Ababa day has already advanced to tomorrow while
-- `current_date` is still on today -- a genuinely same-day entry during
-- that window was wrongly rejected as "in the future". Fixed with
-- `ALTER FUNCTION ... SET timezone TO 'Africa/Addis_Ababa'` on every
-- function that reads `current_date` (or casts a timestamptz to `date`,
-- which is equally session-timezone-dependent) to decide "what is today":
-- the 7 functions docs/proposals/retest-fixes.md named, plus send_transfer,
-- found during implementation -- its own `v_dispatch_at::date` cast runs
-- *before* delegating to validate_transaction_date, so even a fixed
-- validate_transaction_date would receive an already-wrong date from
-- send_transfer during the same window unless send_transfer gets the same
-- fix. `ALTER FUNCTION ... SET` is function-scoped: Postgres pushes the
-- GUC for the single call and restores the previous value on return *or*
-- on an exception -- nothing leaks into the rest of the calling
-- transaction, unlike a hand-written `set local` statement inside the
-- function body would. It changes only how `current_date`/`::date` casts
-- resolve to a civil calendar day while these functions run; every
-- `timestamptz` column (dispatch_at, received_at, decided_at, created_at,
-- etc.) is always stored as an absolute UTC instant regardless of this
-- setting, so no previously-stored or future-stored value is affected,
-- only the "what day is this" business decision these functions make.
-- No signature changes -- ALTER FUNCTION touches only function metadata,
-- never privileges, so no re-grant is needed either.
--
-- Scoped deliberately to only these 8 functions, not a database- or
-- role-level timezone change: ~45 other current_date/current_timestamp
-- usages across 20+ unrelated migrations (balance sheet, income statement,
-- etc.) are all already parameter-driven `as_of` dates, not implicit
-- "today" lookups, and are out of scope for this fix.

alter function public.validate_transaction_date(date, text, text, text, int)
  set timezone to 'Africa/Addis_Ababa';

alter function public.create_customer_order(uuid, uuid, numeric, date, text)
  set timezone to 'Africa/Addis_Ababa';

alter function public.save_sale(uuid, jsonb, text, date, numeric, text, text, text, text, text, text, date, text, text, text, numeric, text, text, text, text)
  set timezone to 'Africa/Addis_Ababa';

alter function public.save_batch(uuid, date, numeric, jsonb, numeric, boolean, boolean, text, text, numeric, text)
  set timezone to 'Africa/Addis_Ababa';

alter function public.save_purchase_draft(uuid, uuid, uuid, numeric, numeric, text, date, text, numeric, text, text, uuid, text)
  set timezone to 'Africa/Addis_Ababa';

alter function public.record_rm_receipt(uuid, numeric, text, text, date, text)
  set timezone to 'Africa/Addis_Ababa';

alter function public.request_wastage(text, numeric, text, text, text, uuid, uuid, text, date, text)
  set timezone to 'Africa/Addis_Ababa';

alter function public.send_transfer(jsonb, text, timestamp with time zone, text, text)
  set timezone to 'Africa/Addis_Ababa';

-- Item 3 [MEDIUM]: decide_price_proposal allowed Management to decide any
-- price proposal it didn't itself propose, contradicting the UI's
-- already-documented, already-shipped Main-Admin-only intent
-- (docs/proposals/seller-price-list-stop2-report.md). Tightening the RPC
-- to match that intent (not widening the UI, which would be a new, wider
-- policy decision, not a bug fix) -- propose_price is unchanged, still
-- open to Management and Main Admin. Same signature as before, so this
-- stays a plain create-or-replace with no grant changes needed.

create or replace function public.decide_price_proposal(p_proposal_id uuid, p_approved boolean, p_decision_reason text DEFAULT NULL::text, p_override_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_role text;
  v_status text;
  v_proposed_by uuid;
  v_product_id uuid;
  v_customer_id uuid;
  v_price_per_bag numeric;
  v_is_self boolean;
begin
  v_role := public.current_user_role();
  if v_role is null or v_role <> 'main_admin' then
    raise exception 'Only Main Management may decide a price proposal';
  end if;

  select status, proposed_by, product_id, customer_id, price_per_bag
  into v_status, v_proposed_by, v_product_id, v_customer_id, v_price_per_bag
  from public.price_proposals where id = p_proposal_id for update;

  if v_status is null then
    raise exception 'Price proposal not found';
  end if;
  if v_status <> 'pending' then
    raise exception 'This proposal has already been decided';
  end if;

  v_is_self := (v_proposed_by = auth.uid());
  if v_is_self then
    if v_role is null or v_role <> 'main_admin' then
      raise exception 'Nobody may approve their own price proposal';
    end if;
    if p_override_reason is null or btrim(p_override_reason) = '' then
      raise exception 'An override reason is required to decide your own proposal';
    end if;
  end if;

  if p_approved then
    update public.active_prices
    set superseded_at = now()
    where product_id = v_product_id
      and coalesce(customer_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(v_customer_id, '00000000-0000-0000-0000-000000000000'::uuid)
      and superseded_at is null;

    insert into public.active_prices (customer_id, product_id, price_per_bag, proposal_id)
    values (v_customer_id, v_product_id, v_price_per_bag, p_proposal_id);

    update public.price_proposals
    set status = 'approved', decided_by = auth.uid(), decided_at = now(),
        is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_proposal_id;
  else
    if p_decision_reason is null or btrim(p_decision_reason) = '' then
      raise exception 'A reason is required to reject a price proposal';
    end if;

    update public.price_proposals
    set status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_reason = p_decision_reason,
        is_override = v_is_self, override_reason = case when v_is_self then p_override_reason else null end
    where id = p_proposal_id;
  end if;

  perform public.write_audit_log(
    case when p_approved then 'price_approved' else 'price_rejected' end,
    'price_proposals', p_proposal_id::text, null,
    jsonb_build_object('approved', p_approved, 'is_override', v_is_self),
    null, v_is_self
  );
end;
$function$
;
