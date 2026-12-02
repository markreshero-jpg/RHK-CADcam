import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const ra = (await sb.from('room_annotations').select('*').eq('view', 'plan').in('kind', ['rect', 'dim', 'line', 'polyline']).limit(400))
const a = ra.data; if (ra.error) console.log(ra.error.message)
if (!a) { console.log('none'); process.exit(0) }
const seen = {}; for (const x of a) { const k = x.kind + ':' + (x.geom?.dt ?? ''); if (!seen[k]) { seen[k] = 1; console.log(JSON.stringify(x)) } }
