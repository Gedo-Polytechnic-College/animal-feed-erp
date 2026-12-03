-- Q28 decided: fiscal year runs Hamle 1 - Sene 30.
begin;
select plan(2);

select is(
  (select value from public.settings where key = 'fiscal_year.start_month'),
  '11'::jsonb,
  'fiscal year starts in Hamle (month 11)'
);
select is(
  (select value from public.settings where key = 'fiscal_year.start_day'),
  '1'::jsonb,
  'fiscal year starts on day 1'
);

select * from finish();
rollback;
