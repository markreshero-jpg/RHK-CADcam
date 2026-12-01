// RHK6478 Kitchen: read-only - WC-03 hinges vs its fixed shelf / flue box.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const { data: cs } = await sb.from('cabinet_instances').select('id,label,dx,dy,dz,rule_overrides,face_grid,internal_grid,rangehood,resolved_drawer_hw').eq('room_id', R).in('label', ['WC-03', 'WC-02', 'WC-04'])
for (const c of cs) {
  console.log(c.label, `${c.dx}x${c.dy}x${c.dz}`, JSON.stringify(c.rule_overrides), 'zones', JSON.stringify(c.face_grid.zones), 'grid', JSON.stringify(c.internal_grid))
  console.log('  hinges', JSON.stringify((c.resolved_drawer_hw?.hinge_instances ?? []).map(h => [h.col_index, h.y_position_mm, h.y_locked])), 'warn', JSON.stringify(c.resolved_drawer_hw?.warnings))
  if (c.label !== 'WC-03') continue
  for (const p of (await sb.from('case_parts').select('part_key,dx,dy,dz,x,y,z').eq('cabinet_instance_id', c.id)).data) console.log('  case', p.part_key, `${p.dx}x${p.dy}x${p.dz}`, 'at', p.x, p.y, p.z)
  for (const p of (await sb.from('internal_parts').select('part_type,dx,dy,dz,x,y,z').eq('cabinet_instance_id', c.id)).data) console.log('  int', p.part_type, `${p.dx}x${p.dy}x${p.dz}`, 'at', p.x, p.y, p.z)
  for (const z of (await sb.from('face_zones').select('col_index,dx,dy,y,hinge_side').eq('cabinet_instance_id', c.id)).data) console.log('  door', z.col_index, `${z.dx}x${z.dy}`, 'y', z.y, z.hinge_side)
}
process.exit(0)
