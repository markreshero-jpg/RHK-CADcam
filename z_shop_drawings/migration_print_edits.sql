-- z_shop_drawings E2: text moved in the shop drawings preview (dimension figures and
-- other generated text). { text: { "<view key>@<scale>": { "<text>|<x>|<y>": { x, y } } } }
-- CAD notes and cabinet numbers are not kept here (room_annotations.geom, label_offsets).
alter table public.rooms add column if not exists print_edits jsonb;
