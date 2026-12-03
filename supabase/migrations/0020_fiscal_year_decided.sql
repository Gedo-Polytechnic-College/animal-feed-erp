-- Q28 decided (company decision, Hidar 24, 2019 / 3 December 2026):
-- fiscal year runs Hamle 1 to Sene 30 (Ethiopian calendar; Pagume falls
-- inside it). Supersedes the "pending" null seeded in 0005.

update public.settings
set value = '11'::jsonb,
    description = 'Fiscal year start month (Hamle = 11, Ethiopian calendar). Decided: fiscal year runs Hamle 1 - Sene 30.',
    updated_at = now()
where key = 'fiscal_year.start_month';

update public.settings
set value = '1'::jsonb,
    description = 'Fiscal year start day. Decided: fiscal year runs Hamle 1 - Sene 30.',
    updated_at = now()
where key = 'fiscal_year.start_day';
