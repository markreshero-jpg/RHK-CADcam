// RHK6339: read-only - rooms + job CAD layers (print flags) before a PDF export.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const P = 'cf31069b-1a56-49ee-91df-dade35f68fde'
console.log(JSON.stringify((await sb.from('rooms').select('id,name,sort_order,status,deleted_at').eq('project_id', P).order('sort_order')).data, null, 0))
const l = await sb.from('job_cad_layers').select('id,name,print,visible').eq('project_id', P); console.log(l.error?.message ?? JSON.stringify(l.data))
