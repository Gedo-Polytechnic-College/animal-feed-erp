-- New company answers, confirming two previously-pending items: (1)
-- production.normal_loss_percent's default of 2 is confirmed, not
-- pending -- updates the setting's own description (0130 marked it
-- "PENDING company confirmation of the default"); the value itself
-- (2) is unchanged, so no data migration is needed. (2) Cattle, sheep
-- & goat and fish are confirmed to have no growth stages at all, ever
-- -- not merely undecided (0132's own header called this "stages
-- pending"); documents the confirmation on the table itself so a
-- future reader doesn't need to find this migration to know it's
-- final, not an open question.

update public.settings
set description =
  'A batch whose output-kg loss (input kg - output kg) exceeds this '
  'percent of input kg is saved normally and flagged loss_over_limit '
  '-- a warning only, same as production.variance_limit_percent '
  '(0091), never a hold. Confirmed by the company at the original '
  'default of 2 (0130).'
where key = 'production.normal_loss_percent';

comment on table public.animal_stages is
  'Chicken has 4 seeded stages (Starter/Grower/Layer/Finisher). Cattle, '
  'Sheep & goat and Fish are confirmed to have no growth stages at all '
  '-- not merely undecided (0132 called this "pending"; the company '
  'has since confirmed it as final) -- so animal_stage_code stays null '
  'for every product in those three categories, permanently, not '
  'awaiting a future migration.';
