// RHK6478 Kitchen (Mark 2026-12-02): the elevation call-outs (appliances, pocket doors, PTO, pull-outs, general items)
// were on the non-printing "Site notes" layer, so the shop drawings had none of them. Moved to the default
// (printing) layer - cad_layer_id null, like MICROWAVE / LED STRIPLIGHT which already print.
// The plan SITE NOTES box stays on Site notes. Run: node z_plan_automation/_tmp-6478-kit-notes-print.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', SITE = '2931a12f-666e-4f16-9840-8a8b4e09da50'
const a = (await sb.from('room_annotations').select('id,text,cad_layer_id').eq('room_id', R).eq('view', 'elevation').eq('cad_layer_id', SITE)).data
console.log(a.length, 'elevation notes on Site notes')
if (process.argv[2] !== 'go') process.exit(0)
fs.writeFileSync('z_plan_automation/_tmp-6478-kit-notes-print.backup.json', JSON.stringify(a, null, 2))
const r = await sb.from('room_annotations').update({ cad_layer_id: null }).in('id', a.map(x => x.id)).select('id')
console.log(r.error?.message ?? r.data.length + ' moved')
process.exit(0)
