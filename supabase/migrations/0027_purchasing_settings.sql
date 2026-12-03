-- Phase 2: two still-open items stored as pending settings (no default guessed),
-- per the spec's rule for open questions (section 1).

insert into public.settings (key, value, description) values
  (
    'purchase.transport_cost_mode',
    'null',
    'Pending Q20: whether purchase transport cost is folded into raw-material unit cost ' ||
    'or kept as a separate expense. Set by Main Management once the company answers; ' ||
    'purchases.transport_fee stays its own column either way, so either answer is buildable.'
  ),
  (
    'wac_restricted_timing',
    'null',
    'Pending Q23: when Weighted Average Cost recalculates for a Restricted receipt -- ' ||
    'at_receipt or at_release. Until set, Restricted receipts stay out of WAC. The WAC ' ||
    'calculation itself is Phase 3 (section 12); this setting exists now so Phase 3 reads ' ||
    'a company answer instead of guessing one.'
  );
