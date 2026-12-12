-- Phase 5B-2: a SQL-side port of lib/ethiopian-calendar/index.ts's Rata
-- Die conversion (Dershowitz & Reingold), kept in lock-step so a
-- batch's own production month can be bucketed for overhead allocation
-- entirely inside a SQL aggregate, with no round trip to the
-- application layer. All of the underscore-prefixed helpers are
-- Bucket 3 (0081's pattern): no grants to any role, called only from
-- ethiopian_month_bounds and, through it, fg_overhead_allocation
-- (0119). Cross-checked by pgTAP (046) against the same known values
-- lib/reports/ethiopian-period.test.ts already proves in TypeScript,
-- including both Pagume lengths (5 vs. 6 days) -- this is a second,
-- independent implementation of the same arithmetic, not a caller of
-- the TypeScript one, so both are tested against the same fixtures on
-- purpose.

create function public._gregorian_leap_year(p_year bigint)
returns boolean
language sql immutable
as $$
  select (p_year % 4 = 0 and p_year % 100 <> 0) or p_year % 400 = 0;
$$;

create function public._fixed_from_gregorian(p_year bigint, p_month bigint, p_day bigint)
returns bigint
language sql immutable
as $$
  select (
    365 * (p_year - 1)
      + floor((p_year - 1) / 4.0)
      - floor((p_year - 1) / 100.0)
      + floor((p_year - 1) / 400.0)
      + floor((367 * p_month - 362) / 12.0)
      + (case when p_month > 2 then (case when public._gregorian_leap_year(p_year) then -1 else -2 end) else 0 end)
      + p_day
  )::bigint;
$$;

create function public._gregorian_year_from_fixed(p_rd bigint)
returns bigint
language sql immutable
as $$
  with d0 as (select (p_rd - 1)::bigint as v),
  n400 as (select floor(d0.v / 146097.0)::bigint as v from d0),
  d1 as (select ((d0.v % 146097) + 146097) % 146097 as v from d0),
  n100 as (select floor(d1.v / 36524.0)::bigint as v from d1),
  d2 as (select (d1.v % 36524)::bigint as v from d1),
  n4 as (select floor(d2.v / 1461.0)::bigint as v from d2),
  d3 as (select (d2.v % 1461)::bigint as v from d2),
  n1 as (select floor(d3.v / 365.0)::bigint as v from d3)
  select (
    case when n100.v = 4 or n1.v = 4
      then 400 * n400.v + 100 * n100.v + 4 * n4.v + n1.v
      else 400 * n400.v + 100 * n100.v + 4 * n4.v + n1.v + 1
    end
  )::bigint
  from n400, n100, n4, n1;
$$;

create function public._gregorian_date_from_fixed(p_rd bigint)
returns date
language plpgsql immutable
as $$
declare
  v_year bigint;
  v_month bigint;
  v_day bigint;
  v_prior_days bigint;
  v_correction bigint;
begin
  v_year := public._gregorian_year_from_fixed(p_rd);
  v_prior_days := p_rd - public._fixed_from_gregorian(v_year, 1, 1);
  v_correction := case
    when p_rd < public._fixed_from_gregorian(v_year, 3, 1) then 0
    when public._gregorian_leap_year(v_year) then 1
    else 2
  end;
  v_month := floor((12 * (v_prior_days + v_correction) + 373) / 367.0);
  v_day := p_rd - public._fixed_from_gregorian(v_year, v_month, 1) + 1;
  return make_date(v_year::int, v_month::int, v_day::int);
end;
$$;

create function public._fixed_from_ethiopic(p_year bigint, p_month bigint, p_day bigint)
returns bigint
language sql immutable
as $$
  select (2796 + 365 * (p_year - 1) + floor(p_year / 4.0) + 30 * (p_month - 1) + (p_day - 1))::bigint;
$$;

-- Packed as year * 100 + month (month is always 1-13, so this is exact
-- and lossless) -- avoids a composite OUT-parameter return type for
-- what is otherwise just two integers.
create function public._ethiopic_year_month_from_fixed(p_rd bigint)
returns bigint
language sql immutable
as $$
  with y as (
    select floor((4 * (p_rd - 2796) + 1463) / 1461.0)::bigint as year
  )
  select (y.year * 100 + (floor((p_rd - public._fixed_from_ethiopic(y.year, 1, 1)) / 30.0) + 1))::bigint
  from y;
$$;

-- The Gregorian [month_start, month_end) bounds of the Ethiopian month
-- containing p_date -- same half-open shape as lib/reports/ethiopian-
-- period.ts's getEthiopianMonthRange. Pagume (month 13) is its own
-- period here too, exactly as in the TypeScript version.
create function public.ethiopian_month_bounds(p_date date, out month_start date, out month_end date)
language plpgsql immutable
as $$
declare
  v_rd bigint;
  v_ym bigint;
  v_e_year bigint;
  v_e_month bigint;
  v_next_year bigint;
  v_next_month bigint;
begin
  v_rd := public._fixed_from_gregorian(extract(year from p_date)::bigint, extract(month from p_date)::bigint, extract(day from p_date)::bigint);
  v_ym := public._ethiopic_year_month_from_fixed(v_rd);
  v_e_year := v_ym / 100;
  v_e_month := v_ym % 100;

  month_start := public._gregorian_date_from_fixed(public._fixed_from_ethiopic(v_e_year, v_e_month, 1));

  if v_e_month = 13 then
    v_next_year := v_e_year + 1;
    v_next_month := 1;
  else
    v_next_year := v_e_year;
    v_next_month := v_e_month + 1;
  end if;

  month_end := public._gregorian_date_from_fixed(public._fixed_from_ethiopic(v_next_year, v_next_month, 1));
end;
$$;
