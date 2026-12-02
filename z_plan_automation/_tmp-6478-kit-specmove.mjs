// RHK6478 Kitchen (2026-12-02): Appliance spec block moved down so it clears the Spec block on the 1:25 kick plan
// (block text is paper-size, so the Spec block is 1715 model mm tall at 1:25; was y 1460.45).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const ID = 'a500b0be-1ac9-4e21-a579-03d025432cdc'
const a = (await sb.from('room_annotations').select('geom').eq('id', ID).single()).data
if (Math.abs(a.geom.at.y - 1460.4522179603828) > 1) { console.log('moved since - stop', a.geom.at.y); process.exit(1) }
const r = await sb.from('room_annotations').update({ geom: { ...a.geom, at: { ...a.geom.at, y: 1770 } } }).eq('id', ID).select('geom')
console.log(r.error?.message ?? JSON.stringify(r.data))
process.exit(0)
