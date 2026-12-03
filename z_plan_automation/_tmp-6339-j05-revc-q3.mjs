// RHK6339 J05 rev C: read-only - kick board positions (setback check).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
for (const p of (await sb.from('toekick_parts').select('part_key,sort_order,x,y,z,dx,dy,dz').eq('cabinet_instance_id', '00a7f504-3db7-4ad6-af4c-ea6b46ef3e6f').lt('sort_order', 300)).data) console.log(JSON.stringify(p))
for (const p of (await sb.from('face_parts').select('*').eq('cabinet_instance_id', 'f02ff067-062d-490a-870c-63b607c15a08')).data ?? []) console.log('face', JSON.stringify(p).slice(0, 400))
