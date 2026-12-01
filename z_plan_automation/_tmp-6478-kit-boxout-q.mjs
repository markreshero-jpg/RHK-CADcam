// RHK6478 Kitchen: read-only - cabinets on the back of the island (Wall 5).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const { data } = await sb.from('cabinet_instances').select('id,label,pos_x,pos_y,pos_z,rotation,dx,dy,dz,has_carcass,rule_overrides,top_type,updated_at').eq('wall_id', 'c6531864-e0a3-45a8-a8f3-d5218464da86').order('pos_x', { ascending: false })
for (const c of data.filter(c => Number(c.rotation) % 360 === 0)) console.log(c.label, c.id, `x${c.pos_x} y${c.pos_y} z${c.pos_z}`, `${c.dx}x${c.dy}x${c.dz}`, 'carcass', c.has_carcass, JSON.stringify(c.rule_overrides), c.top_type)
process.exit(0)
