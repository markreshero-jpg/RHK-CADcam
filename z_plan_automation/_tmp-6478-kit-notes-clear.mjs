// RHK6478 Kitchen (Mark 2026-12-02): "make txt not overlap cabinet numbers". Elevation notes shifted clear of the
// cabinet labels (drawn just under each cabinet's bottom edge) and of each other. y is negative-up, text `at` = top-left.
// Run: node z_plan_automation/_tmp-6478-kit-notes-clear.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
// id prefix -> [expected y, new y, what]
const MOVES = {
  'b17720df': [-1776.5, -1800, 'PTO over WC-06'], 'eb4431e9': [-1776.5, -1800, 'PTO over WC-06'],
  '4c7743a0': [-1450, -1370, 'ovens note off the Oven label'],
  'e28dfa72': [-1490, -1430, 'LED striplight off WC-03'],
  '27de6e88': [-1973, -2000, 'PTO over WC-05'], '02d3fb2f': [-1973, -2000, 'PTO over WC-05'],
  '39f10132': [-500, -670, 'top overhang note off BC-04'],
  '6c9d6c91': [-500, -620, 'oil + spice off TALL DRAWER'],
  'e4d062f4': [-560, -515, 'Teramo off BIN, under the drawer box lines'],
  '7b5999d3': [-1150, -1010, 'open shelf note under the fixed shelf'],
}
const a = (await sb.from('room_annotations').select('id,geom,text').eq('room_id', R).eq('view', 'elevation')).data
const todo = []
for (const [p, [was, to, what]] of Object.entries(MOVES)) {
  const x = a.find(q => q.id.startsWith(p))
  if (!x || Math.abs(x.geom.at.y - was) > 0.6) { console.log('unexpected', p, x?.geom?.at); process.exit(1) }
  todo.push([x, to, what])
}
if (process.argv[2] !== 'go') { console.log(todo.length, 'to move'); process.exit(0) }
fs.writeFileSync('z_plan_automation/_tmp-6478-kit-notes-clear.backup.json', JSON.stringify(todo.map(t => t[0]), null, 2))
for (const [x, to, what] of todo) { const r = await sb.from('room_annotations').update({ geom: { ...x.geom, at: { ...x.geom.at, y: to } } }).eq('id', x.id); console.log(r.error?.message ?? 'ok', what, x.geom.at.y, '->', to) }
process.exit(0)
