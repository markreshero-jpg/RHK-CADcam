// RHK6478 Kitchen: read-only - WC-03 rangehood block, WC-07 under panel cut-outs, TC-07 hinge strips + ops, oven state.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const cabs = chk('c', await sb.from('cabinet_instances').select('id,label,dx,dy,dz,pos_z,rangehood,part_cutouts,bottom_type').eq('room_id', R).in('label', ['WC-03', 'WC-07', 'TC-07', 'BC-13', 'TC-11']))
for (const c of cabs) console.log(c.label, c.id, `${c.dx}x${c.dy}x${c.dz} z${c.pos_z}`, 'rh', JSON.stringify(c.rangehood), 'cut', JSON.stringify(c.part_cutouts), c.bottom_type)
const by = Object.fromEntries(cabs.map(c => [c.label, c]))
for (const l of ['WC-07', 'TC-07', 'TC-11']) for (const p of chk('cu', await sb.from('cabinet_custom_parts').select('*').eq('cabinet_instance_id', by[l].id))) { const { outline, ...r } = p; console.log(l, 'custom', JSON.stringify(r)) }
for (const o of chk('ops', await sb.from('part_operations').select('*').in('source_cabinet_id', [by['WC-07'].id, by['TC-07'].id]).like('source_part_key', 'custom_%'))) console.log('op', JSON.stringify(Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== false))))
process.exit(0)
