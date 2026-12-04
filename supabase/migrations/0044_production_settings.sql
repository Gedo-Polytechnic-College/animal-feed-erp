-- Phase 3: Q14 (decided) -- acceptable variance between formula guide and
-- actual consumption, per ingredient.

insert into public.settings (key, value, description) values
  (
    'production.variance_limit_percent',
    '2',
    'Q14: a batch ingredient more than this percent off the formula guide puts '
    'the whole batch into "Variance pending approval" and holds its bags from '
    'transfer until User 5 decides (save_batch, approve_batch_variance).'
  );
