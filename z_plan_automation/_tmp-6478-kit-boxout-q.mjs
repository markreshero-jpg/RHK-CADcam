// RHK6478 Kitchen: read-only - BC-14 island back panel (material, parts) + what sits against it.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const { data: cs } = await sb.from('cabinet_instances').select('id,label,cabinet_definition_id,pos_x,pos_y,pos_z,dx,dy,dz,material_overrides,rule_overrides,back_panel,curved_end,notes').eq('room_id', R).in('label', ['BC-14', 'BC-15', 'BC-16'])
const mats = Object.fromEntries((await sb.from('materials').select('id,name,dz')).data.map(m => [m.id, `${m.name} (${m.dz})`]))
for (const c of cs) {
  const d = (await sb.from('cabinet_definitions').select('name').eq('id', c.cabinet_definition_id).single()).data
  console.log(c.label, d?.name, `x${c.pos_x} y${c.pos_y} ${c.dx}x${c.dy}x${c.dz}`, 'mo', JSON.stringify(c.material_overrides), 'bp', JSON.stringify(c.back_panel), '|', c.notes)
  for (const p of (await sb.from('case_parts').select('part_key,dx,dy,dz,x,y,z,material_id').eq('cabinet_instance_id', c.id)).data) console.log('   case', p.part_key, `${p.dx}x${p.dy}x${p.dz}`, 'at', p.x, p.y, p.z, mats[p.material_id])
  for (const p of (await sb.from('cabinet_custom_parts').select('name,orientation,dx,dy,dz,x,y,z,material_id,material_override_id,expressions').eq('cabinet_instance_id', c.id)).data) console.log('   custom', p.name, p.orientation, `${p.dx}x${p.dy}x${p.dz}`, 'at', p.x, p.y, p.z, mats[p.material_id], 'ovr', mats[p.material_override_id], JSON.stringify(p.expressions))
}
process.exit(0)
