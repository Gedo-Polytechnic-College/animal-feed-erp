create extension if not exists pgcrypto;

-- Needed to run the pgTAP tests in supabase/tests/ (supabase test db).
create extension if not exists pgtap;
