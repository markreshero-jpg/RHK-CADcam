// RHK6478 Kitchen: read-only - side unit (Wall 6) cabinets, fillers, kick run.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const { data: cabs } = await sb.from('cabinet_instances').select('id,label,wall_id,cabinet_definition_id,pos_x,pos_y,pos_z,rotation,dx,dy,dz,has_toekick,kick_run_id,is_kick_assembly,rule_overrides,material_overrides,notes').eq('room_id', R).in('label', ['TC-08', 'TC-09', 'BC-10', 'BC-11', 'BC-12', 'KICK 5', 'TC-01'])
const { data: w } = await sb.from('walls').select('*').eq('id', cabs.find(c => c.label === 'BC-10').wall_id); console.log('WALL', JSON.stringify(w))
const defs = Object.fromEntries((await sb.from('cabinet_definitions').select('id,name').in('id', cabs.map(c => c.cabinet_definition_id).filter(Boolean))).data.map(d => [d.id, d.name]))
for (const c of cabs.sort((a, b) => a.pos_y - b.pos_y)) {
  console.log(c.label, defs[c.cabinet_definition_id], `x${c.pos_x} y${c.pos_y} z${c.pos_z} rot${c.rotation}`, `${c.dx}x${c.dy}x${c.dz}`, 'kick', c.has_toekick, c.kick_run_id?.slice(0, 8), JSON.stringify(c.rule_overrides), JSON.stringify(c.material_overrides), '|', c.notes)
  const { data: cp } = await sb.from('cabinet_custom_parts').select('name,orientation,x,y,z,dx,dy,dz,expressions,edge_top,edge_bottom,edge_left,edge_right,material_id,material_override_id').eq('cabinet_instance_id', c.id)
  for (const p of cp) console.log('    cp', JSON.stringify(p))
}
const { data: kr } = await sb.from('kick_runs').select('*').eq('id', cabs.find(c => c.label === 'KICK 5').kick_run_id); console.log('RUN', JSON.stringify(kr))
const { data: tfk } = await sb.from('cabinet_definitions').select('id,name').in('name', ['TFK', 'TFKW', 'TFF']); console.log(JSON.stringify(tfk))
const { data: an } = await sb.from('room_annotations').select('id,view,kind,text,geom,origin').eq('room_id', R).eq('wall_id', w[0].id); for (const a of an ?? []) console.log('ANN', a.id.slice(0, 8), a.view, a.kind, a.origin, JSON.stringify(a.text), JSON.stringify(a.geom).slice(0, 160))
process.exit(0)
