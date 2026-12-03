import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const K = '66e9897a-2062-49c7-9de7-8e57dac99923'
const { data: kit } = await sb.from('rooms').select('*').eq('id', K).single()
console.log('ROOM', JSON.stringify(Object.fromEntries(Object.entries(kit).filter(([k, v]) => v != null && !['notes'].includes(k)))).slice(0, 2500))
const { data: cabs } = await sb.from('cabinet_instances').select('label,material_overrides,rule_overrides,cabinet_definition_id,face_grid').eq('room_id', K).in('label', ['BC-05', 'WC-04', 'BC-09', 'BC-04', 'WC-09', 'TC-05', 'BC-07', 'WC-05'])
const { data: defs } = await sb.from('cabinet_definitions').select('id,name')
for (const c of cabs) console.log(c.label, defs.find(d => d.id === c.cabinet_definition_id)?.name, JSON.stringify(c.material_overrides), JSON.stringify(c.rule_overrides), JSON.stringify(c.face_grid?.zones?.map(z => [z.face_type, z.handle_id])))
console.log('DEFS', defs.map(d => d.name).filter(n => /^(D3|BSK|BFK|WF|TEPF|BEPF|FLSHLF|BCNR|WOPN|T1D|T2D|W1D|W2D|B2D|B1D)/.test(n)).join(' '))
const { data: bs } = await sb.from('benchtop_schedules').select('*').eq('id', 'c121b7eb-4d16-4c7c-9beb-88d1eca091e6').single(); console.log('BS', JSON.stringify(bs))
const { data: bm } = await sb.from('benchtop_build_methods').select('*').eq('id', 'c405909e-ca00-458a-a205-a6a87ee622cc').single(); console.log('BM', JSON.stringify(bm).slice(0, 1500))
const { data: ann } = await sb.from('room_annotations').select('*').eq('room_id', K)
const seen = new Set()
for (const a of ann) { const k = a.kind + '|' + a.view + '|' + (a.geom?.leader ? 'L' : '') + (a.geom?.width ? 'W' : ''); if (seen.has(k)) continue; seen.add(k); console.log('ANN', JSON.stringify(a).slice(0, 900)) }
console.log('ann count', ann.length)
console.log('RM', JSON.stringify((await sb.from('room_materials').select('*').eq('room_id', K)).data))
