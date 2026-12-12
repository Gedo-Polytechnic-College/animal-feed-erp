-- Phase 5B-2: cross-checks the SQL port of the Ethiopian calendar
-- (0118) against the same five fixture dates used to ground-truth it
-- against the TypeScript implementation (lib/ethiopian-calendar,
-- lib/reports/ethiopian-period.test.ts), including both Pagume
-- lengths. Run before (and as a prerequisite of) 047's overhead
-- allocation tests, which depend on this being correct.

begin;
select plan(10);

-- 2024-07-08 is Hamle 1, 2016 -- an ordinary 30-day month.
select is(
  (select month_start from public.ethiopian_month_bounds('2024-07-08'::date)),
  '2024-07-08'::date, 'Hamle 1, 2016 starts on 2024-07-08'
);
select is(
  (select month_end from public.ethiopian_month_bounds('2024-07-08'::date)),
  '2024-08-07'::date, 'Hamle 2016 ends (exclusive) on 2024-08-07'
);

-- 2024-01-15 is Tir 6, 2016 -- an ordinary month, mid-month probe.
select is(
  (select month_start from public.ethiopian_month_bounds('2024-01-15'::date)),
  '2024-01-10'::date, 'Tir 2016 starts on 2024-01-10'
);
select is(
  (select month_end from public.ethiopian_month_bounds('2024-01-15'::date)),
  '2024-02-09'::date, 'Tir 2016 ends (exclusive) on 2024-02-09'
);

-- 2025-09-10 is Pagume 5, 2017 -- a non-leap Pagume, 5 days.
select is(
  (select month_start from public.ethiopian_month_bounds('2025-09-10'::date)),
  '2025-09-06'::date, 'Pagume 2017 (non-leap) starts on 2025-09-06'
);
select is(
  (select month_end from public.ethiopian_month_bounds('2025-09-10'::date)),
  '2025-09-11'::date, 'Pagume 2017 (non-leap) ends (exclusive) on 2025-09-11, a 5-day month'
);

-- 2023-09-11 is Pagume 6, 2015 -- an Ethiopian leap year, 6-day Pagume.
select is(
  (select month_start from public.ethiopian_month_bounds('2023-09-11'::date)),
  '2023-09-06'::date, 'Pagume 2015 (leap) starts on 2023-09-06'
);
select is(
  (select month_end from public.ethiopian_month_bounds('2023-09-11'::date)),
  '2023-09-12'::date, 'Pagume 2015 (leap) ends (exclusive) on 2023-09-12, a 6-day month'
);

-- 2026-12-11 is Tahsas 2, 2019 -- today's date at time of writing.
select is(
  (select month_start from public.ethiopian_month_bounds('2026-12-11'::date)),
  '2026-12-10'::date, 'Tahsas 2019 starts on 2026-12-10'
);
select is(
  (select month_end from public.ethiopian_month_bounds('2026-12-11'::date)),
  '2027-01-09'::date, 'Tahsas 2019 ends (exclusive) on 2027-01-09'
);

select * from finish();
rollback;
