// RHK6478 Kitchen (Mark 2026-12-02): TC-07 pocket door hinge strips - hinge plate pilots to the OTHER face
// (L face_back -> face_front, R face_front -> face_back). Also prints the BC-01/02/03/05 drawer grids (read only).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', TC07 = '93cbba8e-5220-4899-98d7-6d55f473c58f'
const STRIP_L = 'custom_09ca17e6-41aa-4c80-b04f-1fbeee097421', STRIP_R = 'custom_86d9289f-7d36-46fd-bdfe-33e4a1216bf1'
const ops = chk('ops', await sb.from('part_operations').select('id,source_part_key,plane_kind').eq('source_cabinet_id', TC07).in('source_part_key', [STRIP_L, STRIP_R]).eq('operation_type', 'drill'))
const l = ops.filter(o => o.source_part_key === STRIP_L), r = ops.filter(o => o.source_part_key === STRIP_R)
if (process.argv[2] === 'go') {
  if (l.length !== 6 || r.length !== 6 || l.some(o => o.plane_kind !== 'face_back') || r.some(o => o.plane_kind !== 'face_front')) { console.log('strip ops not as expected', JSON.stringify(ops)); process.exit(1) }
  chk('l', await sb.from('part_operations').update({ plane_kind: 'face_front' }).in('id', l.map(o => o.id)))
  chk('r', await sb.from('part_operations').update({ plane_kind: 'face_back' }).in('id', r.map(o => o.id)))
}
for (const o of chk('o', await sb.from('part_operations').select('source_part_key,plane_kind,pos_x,pos_y').eq('source_cabinet_id', TC07).in('source_part_key', [STRIP_L, STRIP_R]).order('source_part_key').order('pos_y'))) console.log(o.source_part_key === STRIP_L ? 'strip L' : 'strip R', o.plane_kind, o.pos_x, o.pos_y)
for (const c of chk('c', await sb.from('cabinet_instances').select('id,label,dy,face_grid,resolved_drawer_hw').eq('room_id', R).in('label', ['BC-01', 'BC-02', 'BC-03', 'BC-05']).order('label'))) {
  console.log(c.label, c.id, 'dy', c.dy, 'rows', JSON.stringify(c.face_grid.rows), 'zones', JSON.stringify(c.face_grid.zones))
  for (const s of c.resolved_drawer_hw?.drawer_stacks ?? []) console.log('   stack row', s.face_zone_row, 'box', s.box_height, 'box_Y', s.box_Y)
  for (const z of chk('z', await sb.from('face_zones').select('row_index,dy,y').eq('cabinet_instance_id', c.id).order('row_index'))) console.log('   front row', z.row_index, 'h', z.dy, 'y', z.y)
}
process.exit(0)
