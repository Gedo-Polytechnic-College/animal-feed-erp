-- Phase 5B-1 item 1: the table-level counterpart to 0081's function fix.
-- 0090 revoked INSERT/UPDATE/DELETE from PUBLIC/anon/authenticated on
-- every table that existed at the time; 0100 did the same, one
-- migration late, for two tables 0090 missed because they didn't exist
-- yet. Both were one-time, retroactive fixes -- neither stops the next
-- new table from inheriting a fresh database's implicit grant all over
-- again (the root cause 0090's own header describes). This closes it
-- for good, the same way 0081 closed it for functions: every future
-- table starts from zero and needs its own explicit grant, on dev, CI,
-- or a fresh production project alike. 041_write_privilege_sweep.sql
-- stays as the regression net on top of this, not instead of it.

alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables from public, anon, authenticated;
