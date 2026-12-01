// RHK6478 Kitchen pre-nest (2026-12-02): applied end panels backing onto the wall - back edge untaped (edge_left):
// TC-02 / TC-03 / TC-06 / TC-10 / TC-12 (BC-04 is the island end, keeps its tape). TC-01 30 filler: wall edge untaped.
// Also prints the Teak parts in the Kitchen. Run: node z_plan_automation/_tmp-6478-kit-prenest.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const cabs = chk('c', await sb.from('cabinet_instances').select('id,label').eq('room_id', R))
const lab = Object.fromEntries(cabs.map(c => [c.id, c.label]))
const cps = chk('p', await sb.from('cabinet_custom_parts').select('id,cabinet_instance_id,name,orientation,dx,dy,dz,edge_top,edge_bottom,edge_left,edge_right,material_id,material_override_id').in('cabinet_instance_id', cabs.map(c => c.id)))
const mats = Object.fromEntries(chk('m', await sb.from('materials').select('id,name')).map(m => [m.id, m.name]))
const want = cps.filter(p => (['TC-02', 'TC-03', 'TC-06', 'TC-10', 'TC-12'].includes(lab[p.cabinet_instance_id]) && p.name === 'Applied Panel') || (lab[p.cabinet_instance_id] === 'TC-01' && p.name === 'Filler'))
for (const p of want) console.log(lab[p.cabinet_instance_id], p.name, p.orientation, `${p.dx}x${p.dy}x${p.dz}`, 'T', p.edge_top, 'B', p.edge_bottom, 'L', p.edge_left, 'R', p.edge_right)
if (process.argv[2] === 'go') { chk('u', await sb.from('cabinet_custom_parts').update({ edge_left: false }).in('id', want.map(p => p.id))); console.log('untaped edge_left on', want.length) }
console.log('--- Teak custom parts')
for (const p of cps) { const n = mats[p.material_override_id ?? p.material_id] ?? ''; if (/teak/i.test(n)) console.log(lab[p.cabinet_instance_id], p.name, `${p.dx}x${p.dy}x${p.dz}`, n) }
for (const t of ['case_parts', 'internal_parts', 'face_zones']) { const rows = chk(t, await sb.from(t).select('*').in('cabinet_instance_id', cabs.map(c => c.id))); for (const p of rows) { const n = mats[p.material_override_id ?? p.material_id] ?? ''; if (/teak/i.test(n)) console.log(lab[p.cabinet_instance_id], t, p.part_key ?? p.part_type ?? p.face_type, `${p.dx}x${p.dy}x${p.dz}`, n) } }
process.exit(0)
