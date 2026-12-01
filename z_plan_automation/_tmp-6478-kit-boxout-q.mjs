// RHK6478 Kitchen: read-only - BC-06 oil & spice pull-out: front, drawer box, overrides.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const { data: c } = await sb.from('cabinet_instances').select('*').eq('room_id', R).eq('label', 'BC-06').single()
const { resolved_drawer_hw: hw, ...rest } = c
console.log(JSON.stringify(rest))
for (const s of hw?.drawer_stacks ?? []) { const { slides, box_parts, ...o } = s; console.log('stack', JSON.stringify(o)); for (const p of box_parts) console.log('   part', JSON.stringify(p)); console.log('   slide', slides[0]?.slide_id, slides[0]?.box_height, slides[0]?.nominal_length, slides[0]?.Y) }
console.log('warn', JSON.stringify(hw?.warnings))
for (const z of (await sb.from('face_zones').select('row_index,face_type,dx,dy,y,drawerbox_overrides,rule_overrides').eq('cabinet_instance_id', c.id)).data) console.log('front', JSON.stringify(z))
for (const p of (await sb.from('case_parts').select('part_key,dx,dy,dz,y').eq('cabinet_instance_id', c.id)).data) console.log('case', p.part_key, `${p.dx}x${p.dy}x${p.dz}`, 'y', p.y)
process.exit(0)
