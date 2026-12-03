// RHK6339 J04: read-only dump of the room before the rev C (29.04.26) update.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = '3bd26e44-cc9a-4c6f-bbae-a4fa0d59aeef'
const { data: room } = await sb.from('rooms').select('*').eq('id', R).single()
console.log('ROOM', room.name, 'updated', room.updated_at, 'h', room.height ?? room.room_height, 'wct', room.wall_cabinet_top)
const { data: walls } = await sb.from('walls').select('*').eq('room_id', R).order('created_at')
for (const w of walls) console.log('WALL', w.name, w.start_x ?? w.x1, w.start_y ?? w.y1, w.end_x ?? w.x2, w.end_y ?? w.y2, 'len', w.length, 'h', w.height, w.updated_at)
const { data: cabs } = await sb.from('cabinet_instances').select('*').eq('room_id', R).order('label')
for (const c of cabs) {
  console.log(`\nCAB ${c.label} dx ${c.dx} dy ${c.dy} dz ${c.dz} pos ${c.pos_x},${c.pos_y},${c.pos_z} upd ${c.updated_at} nocnc ${c.no_cnc}`)
  console.log('  notes:', c.notes)
  console.log('  rules:', JSON.stringify(c.rule_overrides))
  if (c.face_grid) console.log('  face:', JSON.stringify(c.face_grid.zones?.map(z => [z.col_index, z.row_index, z.face_type, z.hinge_side ?? ''])))
  if (c.internal_grid) console.log('  int:', JSON.stringify(c.internal_grid).slice(0, 1500))
  if (c.footprint) console.log('  footprint:', JSON.stringify(c.footprint).slice(0, 1500))
  if (c.part_pos_overrides && Object.keys(c.part_pos_overrides).length) console.log('  ppo:', JSON.stringify(c.part_pos_overrides))
  const { data: cps } = await sb.from('cabinet_custom_parts').select('*').eq('cabinet_instance_id', c.id)
  for (const p of cps ?? []) console.log(`  CP ${p.name} ${p.orientation} x${p.x} y${p.y} z${p.z} ${p.dx}x${p.dy}x${p.dz} vis ${p.visible}`)
}
const { data: ann } = await sb.from('room_annotations').select('id,view,kind,origin,user_edited_at,wall_id,layer_id,geom,style,text,created_at,updated_at').eq('room_id', R).order('created_at')
console.log('\nANNOTATIONS', ann?.length)
for (const a of ann ?? []) console.log(a.view, a.kind, a.origin, a.user_edited_at ? 'EDITED' : '', (a.created_at ?? '').slice(0, 10), JSON.stringify(a.text ?? a.geom?.text ?? '').slice(0, 400), JSON.stringify(a.geom?.at ?? '').slice(0, 60))
const { data: bt } = await sb.from('benchtops').select('*').eq('room_id', R)
for (const b of bt ?? []) console.log('\nBENCHTOP', JSON.stringify(b).slice(0, 900))
const { data: fx, error: fe } = await sb.from('room_fixtures').select('*').eq('room_id', R)
console.log('\nFIXTURES', fe?.message ?? '', JSON.stringify(fx)?.slice(0, 1200))
