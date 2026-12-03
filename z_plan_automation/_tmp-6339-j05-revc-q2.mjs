// RHK6339 J05 rev C: read-only - layer sets, kick rules (setback / grain), J04 annotations for wording.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const sets = (await sb.from('drawing_layer_sets').select('*').order('sort_order')).data
for (const s of sets) console.log('SET', s.id, JSON.stringify(s.name), 'elev kicks', JSON.stringify(Object.fromEntries(Object.entries(s.settings?.elevation?.items ?? {}).filter(([k]) => k.startsWith('kick')))), Object.keys(s).join(','))
const KICK = '00a7f504-3db7-4ad6-af4c-ea6b46ef3e6f'
for (const t of ['toekick_parts']) { const r = await sb.from(t).select('*').eq('cabinet_instance_id', KICK); console.log(t, r.error?.message); for (const p of r.data ?? []) console.log(' ', p.part_key, p.sort_order, 'X', p.pos_x ?? p.X, 'Y', p.pos_y ?? p.Y, 'Z', p.pos_z ?? p.Z, 'd', p.dx ?? p.DX, p.dy ?? p.DY, p.dz ?? p.DZ, p.grain_direction, JSON.stringify(p).slice(0, 0)) }
const one = (await sb.from('toekick_parts').select('*').eq('cabinet_instance_id', KICK).limit(1)).data?.[0]; console.log('cols', one && Object.keys(one).join(','))
const proj = (await sb.from('projects').select('*').eq('id', 'cf31069b-1a56-49ee-91df-dade35f68fde').single()).data
console.log('project rules', JSON.stringify(proj.rule_overrides), 'toekick sched', proj.toekick_schedule_id)
const J04 = 'b2252689-fdc9-4fd7-be9a-f29853f0391e'
for (const a of (await sb.from('room_annotations').select('id,view,kind,text,geom,style,cad_layer_id').eq('room_id', J04).not('text', 'is', null)).data) if (a.kind === 'text' && !['sharknose-detail'].includes(a.style?.src)) console.log('J04', a.view, a.cad_layer_id?.slice(0, 8), JSON.stringify(a.text).slice(0, 400), JSON.stringify(a.geom).slice(0, 120), JSON.stringify(a.style).slice(0, 120))
console.log('layers', JSON.stringify((await sb.from('cad_layers').select('id,name').eq('project_id', proj.id)).data))
