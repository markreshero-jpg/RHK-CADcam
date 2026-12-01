// RHK6478 Kitchen TC-07 pocket doors: read-only state dump (cabinet, doors, strips, tagged ops, end panel notches).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const TC07 = '93cbba8e-5220-4899-98d7-6d55f473c58f', TC12 = '96a77767-fb6d-46dc-88ef-65a2c8c85055', TC02 = '1e535dc0-a006-4358-99e8-bc2da34ed072'
for (const c of chk('c', await sb.from('cabinet_instances').select('label,dx,dy,dz,pos_x,pos_y,pos_z,bottom_type,rule_overrides,notes,internal_grid,updated_at').in('id', [TC07, TC12, TC02]))) console.log('CAB', JSON.stringify(c))
for (const z of chk('z', await sb.from('face_zones').select('col_index,dx,dy,x,y,z').eq('cabinet_instance_id', TC07).order('col_index'))) console.log('door', JSON.stringify(z))
for (const p of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,dz,x,y,z').eq('cabinet_instance_id', TC07))) console.log('case', JSON.stringify(p))
for (const p of chk('ip', await sb.from('internal_parts').select('part_type,dx,dy,dz,x,y,z').eq('cabinet_instance_id', TC07))) console.log('int', JSON.stringify(p))
for (const p of chk('cu', await sb.from('cabinet_custom_parts').select('id,cabinet_instance_id,name,orientation,dx,dy,dz,x,y,z,expressions').in('cabinet_instance_id', [TC07, TC12, TC02]))) console.log('custom', JSON.stringify(p))
for (const o of chk('ops', await sb.from('part_operations').select('id,source_table,source_cabinet_id,source_part_key,operation_type,operation_action,operation_key,plane_kind,pos_x,pos_y,size_dx,size_dy,size_dz,diameter,depth,parameters').in('source_cabinet_id', [TC07, TC12, TC02]).eq('parameters->>tag', 'nikpol_pocket').order('source_part_key').order('pos_y')))
  console.log('op', o.id.slice(0, 8), o.source_cabinet_id.slice(0, 4), o.source_part_key.slice(0, 22), o.operation_type, o.operation_key ?? '', o.plane_kind, 'x', o.pos_x, 'y', o.pos_y, 'size', o.size_dx, o.size_dy, o.size_dz, 'dia', o.diameter, 'd', o.depth, '|', o.parameters?.note)
process.exit(0)
