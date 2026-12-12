-- Fixes a bug in 0128: decide_wastage inserts movement_type = 'wastage'
-- into rm_movements/fg_movements, but neither table's check constraint
-- allowed that value yet (0128 was never exercised against real data
-- before this fix). Kept as its own value rather than reusing
-- 'adjustment' (what stock_adjustments posts): the company explicitly
-- asked for wastage to be tracked separately from a stock-count
-- adjustment (its own table, its own Income Statement line), and
-- movement_type is the ledger's own event classification -- blending a
-- witnessed loss event into the same bucket as a count discrepancy
-- would blur that distinction for anyone reading the ledger directly.

alter table public.rm_movements drop constraint rm_movements_movement_type_check;
alter table public.rm_movements add constraint rm_movements_movement_type_check check (movement_type in (
  'opening_stock', 'receipt_restricted', 'receipt_available', 'release',
  'consumption', 'adjustment', 'return_to_supplier', 'wastage'
));

alter table public.fg_movements drop constraint fg_movements_movement_type_check;
alter table public.fg_movements add constraint fg_movements_movement_type_check check (movement_type in (
  'opening_stock', 'production', 'transfer_out', 'transfer_in', 'shortage', 'excess',
  'sale', 'return', 'adjustment', 'wastage'
));
