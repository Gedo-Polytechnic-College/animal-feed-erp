-- Post-audit fix item 1: catches the exact class of leftover 0143 fixes
-- (net_income(date, date) left behind when 0141 added override params
-- via `create or replace` without dropping the old signature first,
-- unlike income_statement in the same migration, which did). Neither
-- existing catalog sweep (038: anon/PUBLIC execute grants; 041:
-- table-level write privileges) checks for an accidental duplicate
-- overload at all -- this is a third, independent sweep for that.
--
-- Scope: our own functions only. pgtap and any other installed
-- extension legitimately ship dozens of genuinely overloaded helper
-- functions into public (confirmed: pgtap alone currently has well
-- over a hundred), so the extension-owned exclusion (pg_depend's
-- deptype = 'e', the same idiom 038's own catalog sweep already uses)
-- is required, not optional, or this test would never pass.
--
-- ALLOWED_OVERLOADED_FUNCTIONS below is the explicit allow-list the
-- user asked for: empty today (every one of our own functions has
-- exactly one signature, confirmed against dev at the time this test
-- was written) -- add a name to it only for a function you are
-- deliberately overloading on purpose, so the next accidental leftover
-- still fails this test instead of being silently allow-listed by
-- accident.
begin;
select plan(1);

select set_config('test.main_admin_id', (select id::text from pg_temp.real_profiles where role = 'main_admin'), false);
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.main_admin_id'), 'role', 'authenticated')::text, true);

select is(
  (
    with allowed_overloaded_functions as (
      select unnest(array[]::text[]) as proname
    )
    select coalesce(array_agg(proname::text order by proname), array[]::text[])
    from (
      select p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind = 'f'
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
        and p.proname not in (select proname from allowed_overloaded_functions)
      group by p.proname
      having count(*) > 1
    ) dupes
  ),
  array[]::text[],
  'no non-extension function in public has more than one overload, outside the explicit allow-list'
);

select * from finish();
rollback;
