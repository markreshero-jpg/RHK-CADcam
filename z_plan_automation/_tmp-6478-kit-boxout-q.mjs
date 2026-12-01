// RHK6478 Kitchen: read-only look-ups for the BC-14 box-out carcasses (materials, overrides, Wall 5 state).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); return [] } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', W5 = 'c6531864-e0a3-45a8-a8f3-d5218464da86'
for (const m of chk('m', await sb.from('materials').select('*').or('name.ilike.%whiteboard%,name.ilike.%hmr%,name.ilike.%packer%,name.ilike.%green%'))) console.log('MAT', JSON.stringify(m))
console.log('WALL', JSON.stringify(chk('w', await sb.from('walls').select('*').eq('id', W5))))
for (const c of chk('c', await sb.from('cabinet_instances').select('label,pos_x,pos_y,pos_z,rotation,dx,dy,dz,has_face,has_toekick,has_carcass,cabinet_definition_id,material_overrides,rule_overrides,kick_run_id').eq('wall_id', W5).order('pos_x'))) console.log('CAB', JSON.stringify(c))
for (const c of chk('mo', await sb.from('cabinet_instances').select('label,material_overrides').neq('material_overrides', '{}').limit(6))) console.log('OVR', c.label, JSON.stringify(c.material_overrides))
for (const d of chk('d', await sb.from('cabinet_definitions').select('id,name,assembly_class,has_face,has_toekick').in('name', ['B1D', 'B2D', 'BOPEN', 'B1', 'B2', 'BO']))) console.log('DEF', JSON.stringify(d))
for (const t of chk('t', await sb.from('benchtops').select('id,name,polygon,thickness,height_mm').eq('room_id', R))) console.log('TOP', JSON.stringify(t).slice(0, 600))
process.exit(0)
