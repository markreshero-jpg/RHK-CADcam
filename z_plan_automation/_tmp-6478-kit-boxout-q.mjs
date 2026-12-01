// RHK6478 Kitchen: read-only - part_operations counts per cabinet (are the box-out joint holes stored?).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const { data: cabs } = await sb.from('cabinet_instances').select('id,label,has_carcass,updated_at,carcase_joints').eq('room_id', R).in('label', ['BC-16', 'BC-17', 'BC-18', 'BC-13', 'BC-10', 'BC-12', 'BC-01', 'WC-06', 'TC-07'])
for (const c of cabs) {
  const { data: ops } = await sb.from('part_operations').select('operation_key,parameters,created_at').eq('source_cabinet_id', c.id)
  const gen = (ops ?? []).filter(o => o.parameters?.generated)
  console.log(c.label, 'ops', ops?.length, 'generated', gen.length, 'latest', gen.map(o => o.created_at).sort().pop() ?? '-', JSON.stringify(c.carcase_joints))
}
process.exit(0)
