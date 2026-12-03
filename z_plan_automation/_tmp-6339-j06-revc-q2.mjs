// RHK6339 J06/J07 rev C: read-only dump of tops, CAD, WC-01 parts.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = '3bd26e44-cc9a-4c6f-bbae-a4fa0d59aeef'
const { data: room } = await sb.from('rooms').select('*').eq('id', R).single()
console.log('ROOM', JSON.stringify(room).slice(0, 1500))
const { data: walls } = await sb.from('walls').select('*').eq('room_id', R)
for (const w of walls) console.log('WALL', JSON.stringify(w).slice(0, 400))
const { data: bt } = await sb.from('benchtop_instances').select('*').eq('room_id', R)
for (const b of bt ?? []) console.log('\nTOP', JSON.stringify(b))
const { data: ann, error } = await sb.from('room_annotations').select('*').eq('room_id', R).order('created_at')
console.log('\nANN', ann?.length, error?.message)
const wn = Object.fromEntries(walls.map(w => [w.id, w.name]))
for (const a of ann ?? []) console.log(a.id, a.view, wn[a.wall_id] ?? '', a.kind, a.origin, a.user_edited_at ? 'EDITED' : '', JSON.stringify(a.text ?? '').slice(0, 600), JSON.stringify(a.geom).slice(0, 160), 'layer', a.layer_id?.slice(0, 6))
const { data: cabs } = await sb.from('cabinet_instances').select('*').eq('room_id', R).order('label')
for (const c of cabs) {
  console.log('\nCAB', c.label, 'ppo', JSON.stringify(c.part_pos_overrides), 'eo', JSON.stringify(c.edge_overrides), 'hide', JSON.stringify(c.part_hide_views), 'top', c.top_type, 'bot', c.bottom_type, 'kick', c.has_toekick, c.kick_run_id?.slice(0, 6), 'split', JSON.stringify(c.split), 'mat', JSON.stringify(c.material_overrides ?? null))
  console.log('  face', JSON.stringify(c.face_grid))
  if (['WC-01', 'WC-02', 'TC-02'].includes(c.label)) {
    for (const p of (await sb.from('case_parts').select('*').eq('cabinet_instance_id', c.id)).data) console.log('  case', p.part_key, 'xyz', p.x, p.y, p.z, 'size', p.dx, p.dy, p.dz)
    for (const p of (await sb.from('internal_parts').select('*').eq('cabinet_instance_id', c.id)).data) console.log('  int', p.part_type, p.sort_order, 'xyz', p.x, p.y, p.z, 'size', p.dx, p.dy, p.dz)
    for (const p of (await sb.from('cabinet_custom_parts').select('*').eq('cabinet_instance_id', c.id)).data) console.log('  CP', JSON.stringify(p))
    for (const p of (await sb.from('part_operations').select('*').eq('cabinet_instance_id', c.id)).data ?? []) console.log('  OP', JSON.stringify(p).slice(0, 500))
  }
}
