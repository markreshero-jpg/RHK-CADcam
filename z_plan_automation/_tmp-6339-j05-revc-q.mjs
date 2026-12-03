// RHK6339 J05 rev C: read-only state dump (cabinets, kick run, annotations, top).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'ab417075-b6e2-4189-93c5-c281e1f05f9b'
const cabs = (await sb.from('cabinet_instances').select('*').eq('room_id', R).order('label')).data
for (const c of cabs) {
  const { id, label, pos_x, pos_z, dx, dy, dz, kick_run_id, is_kick_assembly, rule_overrides, face_grid, notes, ...rest } = c
  console.log('\n##', label, id, 'x', pos_x, 'dx', dx, 'dy', dy, 'dz', dz, 'run', kick_run_id, 'kickAsm', is_kick_assembly)
  console.log(' rules', JSON.stringify(rule_overrides)); console.log(' grid', JSON.stringify(face_grid)); console.log(' notes', notes)
  console.log(' other', JSON.stringify(Object.fromEntries(Object.entries(rest).filter(([k, v]) => v != null && v !== false && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Object.keys(v).length)))).slice(0, 1500))
}
const runs = await sb.from('kick_runs').select('*').in('id', [...new Set(cabs.map(c => c.kick_run_id).filter(Boolean))])
console.log('\nkick_runs', runs.error?.message ?? JSON.stringify(runs.data))
const kid = cabs.filter(c => c.is_kick_assembly).map(c => c.id)
for (const t of ['case_parts', 'cabinet_custom_parts']) { const r = await sb.from(t).select('*').in('cabinet_instance_id', kid); for (const p of r.data ?? []) console.log(' kick', t, JSON.stringify(p).slice(0, 600)) }
const ann = (await sb.from('room_annotations').select('id,view,wall_id,kind,cad_layer_id,text,geom,style').eq('room_id', R).order('sort_order')).data
for (const a of ann) console.log('ANN', a.id, a.view, a.kind, a.cad_layer_id?.slice(0, 8), JSON.stringify(a.text), JSON.stringify(a.geom).slice(0, 200), JSON.stringify(a.style).slice(0, 160))
console.log('\ntop', JSON.stringify((await sb.from('benchtop_instances').select('id,label,notes,height_mm,polygon').eq('room_id', R)).data))
console.log('walls', JSON.stringify((await sb.from('walls').select('*').eq('room_id', R)).data).slice(0, 1500))
console.log('room', JSON.stringify((await sb.from('rooms').select('*').eq('id', R).single()).data).slice(0, 1500))
console.log('fixtures', JSON.stringify((await sb.from('room_fixtures').select('*').eq('room_id', R)).data ?? null).slice(0, 800))
