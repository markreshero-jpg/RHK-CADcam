// RHK6547 rev 6 query: current state before the 2185 / 600 top change.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (w, r) => { if (r.error) throw new Error(w + ': ' + r.error.message); return r.data }
const R = '20601f2b-4fa7-49c1-bfff-36d1d53ed308'
console.log('WALLS', JSON.stringify(chk('w', await sb.from('walls').select('*').eq('room_id', R)), null, 0))
for (const c of chk('c', await sb.from('cabinet_instances').select('id,label,wall_id,pos_x,pos_y,pos_z,dx,dy,dz,rotation,notes,kick_run_id,bulkhead,float_shelf').eq('room_id', R)))
  console.log('CAB', JSON.stringify(c))
console.log('BT', JSON.stringify(chk('b', await sb.from('benchtop_instances').select('*').eq('room_id', R))))
console.log('FX', JSON.stringify(chk('f', await sb.from('room_fixtures').select('*').eq('room_id', R))))
for (const a of chk('a', await sb.from('room_annotations').select('*').eq('room_id', R)))
  console.log('ANN', a.id.slice(0, 8), a.view, a.kind, a.origin, a.user_edited_at ? 'EDITED' : '', JSON.stringify(a.geom).slice(0, 160), '|', (a.text ?? '').slice(0, 70).replace(/\n/g, ' / '), '|', a.style?.src ?? '')
process.exit(0)
