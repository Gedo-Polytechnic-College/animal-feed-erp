-- Phase 3: a unique name is needed so the Formula_seed_data_v1 import (0041) can
-- merge into an existing raw material of the same system name instead of creating
-- a duplicate, per the company's import instructions.

alter table public.raw_materials add constraint raw_materials_name_unique unique (name);
