// RHK6478 Kitchen (Mark 2026-12-02): "kick plan needs to show CAD for dimensions off wall and CAD between kicks".
// Mark's 3 plan dimensions (1290 off Wall 1 to the island kick, 1100 + 1220 between the wall run and the island)
// were on the non-printing "Notes for Ai" layer -> default printing layer.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const r = await sb.from('room_annotations').update({ cad_layer_id: null }).eq('room_id', 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6').eq('view', 'plan').eq('kind', 'dim').eq('cad_layer_id', '3d02682b-15ae-4ff1-85dd-40f1ca595c6b').select('id,geom')
console.log(r.error?.message ?? JSON.stringify(r.data))
process.exit(0)
