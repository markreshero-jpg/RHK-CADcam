// RHK6478 Kitchen: read-only - which runner products the drawer stacks use (for forcing 127 / 95 boxes).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const { data: cs } = await sb.from('cabinet_instances').select('label,resolved_drawer_hw,face_grid').eq('room_id', R).in('label', ['BC-01', 'BC-10', 'BC-13', 'BC-09'])
const ids = new Set()
for (const c of cs) for (const s of c.resolved_drawer_hw.drawer_stacks ?? []) { ids.add(s.slides[0]?.slide_id); console.log(c.label, 'row', s.face_zone_row, 'box', s.box_height, 'slide', s.slides[0]?.slide_id, 'NL', s.slides[0]?.nominal_length, JSON.stringify(c.face_grid.zones.find(z => z.row_index === s.face_zone_row)?.drawer_type_config ?? null)) }
for (const t of ['slide_products', 'drawer_slides', 'slides', 'hardware_slides']) { const r = await sb.from(t).select('*').in('id', [...ids].filter(Boolean)); if (!r.error) { for (const p of r.data) console.log(t, p.id, p.name, p.box_height, p.nominal_length); break } }
process.exit(0)
