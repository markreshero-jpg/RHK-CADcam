// RHK6478 Kitchen (Mark 2026-12-02): "we need gpo and led strip light on visible layer" - the two Wall 5 notes
// (GPO ON END GABLE, LED STRIP LIGHT UNDER) + their leader lines moved from "Notes for Ai" to the default printing layer.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', W5 = 'c6531864-e0a3-45a8-a8f3-d5218464da86', AI = '3d02682b-15ae-4ff1-85dd-40f1ca595c6b'
const r = await sb.from('room_annotations').update({ cad_layer_id: null }).eq('room_id', R).eq('view', 'elevation').eq('wall_id', W5).eq('cad_layer_id', AI).select('id,kind,text')
console.log(r.error?.message ?? JSON.stringify(r.data))
process.exit(0)
