// RHK6478 Kitchen: read-only dump of the oven core TC-11 + annotations near the oven tower (oven gap check).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', WALL2 = '59df77b8-5806-4626-8a0c-8ef2abc3f3ce'
const cabs = chk('cabs', await sb.from('cabinet_instances').select('*').eq('room_id', R).in('label', ['TC-11', 'TC-10', 'TC-12', 'BC-13']))
for (const c of cabs) {
  const { resolved_drawer_hw, ...rest } = c
  if (c.label === 'TC-11') console.log('TC-11', JSON.stringify(rest))
  else console.log(c.label, JSON.stringify({ rule_overrides: c.rule_overrides, part_cutouts: c.part_cutouts, part_expressions: c.part_expressions, part_pos_overrides: c.part_pos_overrides, def: c.cabinet_definition_id, face_grid: c.face_grid }))
  for (const p of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,dz,x,y,z').eq('cabinet_instance_id', c.id))) console.log('  case', JSON.stringify(p))
  for (const p of chk('ip', await sb.from('internal_parts').select('part_type,dx,dy,dz,x,y,z').eq('cabinet_instance_id', c.id))) console.log('  int', JSON.stringify(p))
  for (const p of chk('cu', await sb.from('cabinet_custom_parts').select('id,name,orientation,dx,dy,dz,x,y,z,expressions').eq('cabinet_instance_id', c.id))) console.log('  custom', JSON.stringify(p))
  const ops = chk('ops', await sb.from('part_operations').select('id,source_part_key,operation_type,operation_key,plane_kind,pos_x,pos_y,size_dx,size_dy,diameter,parameters').eq('source_cabinet_id', c.id))
  for (const o of ops) console.log('  op', JSON.stringify(o))
}
const an = chk('an', await sb.from('room_annotations').select('id,view,kind,text,geom,wall_id,style').eq('room_id', R).eq('wall_id', WALL2))
for (const a of an) { const s = JSON.stringify(a.geom); if (/"x":-?\d/.test(s)) { const xs = [...s.matchAll(/"x":(-?[\d.]+)/g)].map(m => Number(m[1])); if (Math.min(...xs) < 900) console.log('ANN', a.id.slice(0, 8), a.view, a.kind, JSON.stringify(a.text), s.slice(0, 300)) } }
const fx = chk('fx', await sb.from('room_fixtures').select('*').eq('room_id', R).eq('kind', 'Oven'))
for (const f of fx) console.log('FIX', JSON.stringify(f).slice(0, 1500))
process.exit(0)
