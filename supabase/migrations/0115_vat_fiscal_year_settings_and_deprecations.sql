-- Phase 5B-1 item 6 (VAT settings) and the user's Q28 answer and
-- worker_pay correction, bundled since all three are small, no-new-
-- function changes.
--
-- VAT: off by default, sales-side only (approved plan). No change to
-- save_sale or sales at all -- "no code change needed to switch it on"
-- is satisfied by computing the VAT split only at report time (5B-2's
-- Income Statement), from these two settings and each sale's already-
-- VAT-inclusive total. Enabling it later is a Settings change, not a
-- deploy.
insert into public.settings (key, value, description) values
  (
    'vat.enabled',
    'false',
    'Off until the company registers for VAT. While false, prices have no VAT and '
    'reports show no VAT line. Reports compute the VAT split at read time from this '
    'setting and vat.rate_percent -- turning this on needs no code change.'
  ),
  (
    'vat.rate_percent',
    'null',
    'The VAT rate, once the company registers. No default value -- set by Main '
    'Management when vat.enabled is turned on. Selling prices are treated as '
    'VAT-inclusive once set.'
  );

-- Q28 answered: Ethiopian fiscal year runs Hamle 1 - Sene 30 (month 11
-- day 1 through month 10 day 30 of the following Ethiopian year;
-- lib/ethiopian-calendar's month order is 1 Meskerem ... 10 Sene, 11
-- Hamle, 12 Nehase, 13 Pagume). These two settings have existed since
-- 0005, seeded null/"Pending"; this is the first migration to actually
-- answer them.
update public.settings
set value = '11',
    description = 'Ethiopian fiscal year starts Hamle (month 11). Decided 2026-12-11: Hamle 1 - Sene 30.'
where key = 'fiscal_year.start_month';

update public.settings
set value = '1',
    description = 'Ethiopian fiscal year starts on day 1 of its start month. Decided 2026-12-11: Hamle 1 - Sene 30.'
where key = 'fiscal_year.start_day';

-- worker_pay (0014) is a monthly-salary-shaped table built before
-- decision 6 existed ("no salary, tax or pension -- commission only").
-- Per the user's instruction: leave the table (not worth a destructive
-- migration for dead schema), mark it deprecated here, and 5B-1's own
-- screens must never surface it as a monthly salary. The commission
-- ledger (0110) is the only pay mechanism Phase 5B builds or shows.
comment on table public.worker_pay is
  'DEPRECATED (Phase 5B-1, 2026-12-11): built before decision 6 (no '
  'salary -- commission only). monthly_rate does not fit the per-bag/ '
  'per-day commission model commission_payments (0110) implements. '
  'Left in place rather than dropped -- not worth a destructive '
  'migration for dead schema -- but no screen should read or write it '
  'as a salary. C7/C38''s access rule (User 5 and the auditor, '
  'unmasked) stays proven by existing tests even though nothing writes '
  'here going forward.';
