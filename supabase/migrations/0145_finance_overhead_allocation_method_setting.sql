-- Settings-screen audit: every other new field the screen needs already
-- has a row (auditor.access_days: 0073, commission.production_per_bag/
-- commission.formula_per_bag: 0098, vat.enabled/vat.rate_percent: 0115) --
-- only finance.overhead_allocation_method is new.
--
-- The method itself is already decided and built (Technical_Specification.md
-- section 16, decision 57): fg_overhead_allocation() always applies a fixed
-- monthly rate, total expenses / total bags produced that month. This row
-- exists only so the Settings screen can show that method as read-only
-- text, per Main Management's request to label it "to be confirmed by the
-- accountant" -- fg_overhead_allocation() reads no setting at all, so
-- editing this row has no effect on the calculation.
insert into public.settings (key, value, description) values
  (
    'finance.overhead_allocation_method',
    '"monthly_expense_per_bag_produced"',
    'Read-only on the Settings screen (section 16 decision 57): overhead ' ||
    'allocates at a fixed monthly rate, total expenses / total bags produced ' ||
    'that month (fg_overhead_allocation). Shown for visibility only -- ' ||
    'changing this value has no effect on the calculation.'
  );
