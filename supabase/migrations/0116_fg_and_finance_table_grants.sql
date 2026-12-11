-- Fixes a gap 0101 itself introduced: every table created from 0103
-- onward (0101 runs first in this same migration set) no longer gets
-- the implicit default grant older tables like rm_cost_layers (0093)
-- picked up automatically -- RLS policies alone are not enough, the
-- baseline table-level SELECT grant has to exist too, or every role
-- is denied before RLS is even evaluated. INSERT/UPDATE/DELETE stay
-- ungranted on all six (write-only through their own functions,
-- unchanged).

grant select on public.fg_cost_layers to authenticated;
grant select on public.fg_layer_consumptions to authenticated;
grant select on public.commission_payments to authenticated;
grant select on public.expenses to authenticated;
grant select on public.capital_movements to authenticated;
grant select on public.opening_balances to authenticated;
