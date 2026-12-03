// RHK6339: Mark's "Mark Up For Ai" CAD layer must not print (production-pdfs skill). Stays visible on the canvas.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const L = 'ab9a0c59-f65f-40b7-94f8-f24ecc5a5eaa'
const n = await sb.from('room_annotations').select('id,room_id,text', { count: 'exact' }).eq('cad_layer_id', L)
console.log('items on the layer', n.count, JSON.stringify((n.data ?? []).map(a => a.text).filter(Boolean)).slice(0, 600))
const r = await sb.from('job_cad_layers').update({ print: false }).eq('id', L).select('name,print'); console.log(r.error?.message ?? JSON.stringify(r.data))
