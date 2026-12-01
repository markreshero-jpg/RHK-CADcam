// RHK6478: read-only - compare bulkhead parts (Laundry BHs vs the new Kitchen side unit BH).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const { data } = await sb.from('cabinet_instances').select('id,label,room_id,dx,dy,dz,bulkhead').in('room_id', ['fc12bc7d-53ee-46ee-a302-3411f5129bcc', 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6']).not('bulkhead', 'is', null)
for (const c of data.filter(c => c.bulkhead.kind === 'bulkhead')) {
  console.log(c.room_id.slice(0, 4), c.label, `${c.dx}x${c.dy}x${c.dz}`, 'front', c.bulkhead.front, 'cleat', c.bulkhead.cleat, 'adj', c.bulkhead.h_adjust)
  const { data: cp } = await sb.from('case_parts').select('part_key,dx,dy,dz,x,y,z').eq('cabinet_instance_id', c.id)
  for (const p of cp) console.log('    ', p.part_key, `${p.dx}x${p.dy}x${p.dz}`, 'at', p.x, p.y, p.z)
}
process.exit(0)
