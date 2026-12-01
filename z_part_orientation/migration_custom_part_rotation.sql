-- Added (custom) parts can be turned like resolved parts (their oax / oay / oaz
-- position overrides): degrees, XYZ Euler, about the part's min corner (x, y, z).
-- On the part row (not part_pos_overrides) so the turn goes with a copy, a kit
-- and a library definition's custom_parts snapshot.
alter table public.cabinet_custom_parts add column if not exists ax numeric not null default 0;
alter table public.cabinet_custom_parts add column if not exists ay numeric not null default 0;
alter table public.cabinet_custom_parts add column if not exists az numeric not null default 0;
