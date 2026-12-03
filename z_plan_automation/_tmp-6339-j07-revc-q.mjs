// RHK6339 J06/J07: read-only - heights of the WC-02 top, door frame BC-04 and beam BC-05.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = '3bd26e44-cc9a-4c6f-bbae-a4fa0d59aeef'
const walls = (await sb.from('walls').select('id,name,length,height,pos_x,pos_y,angle').eq('room_id', R).order('sort_order')).data
console.log(JSON.stringify(walls)); const wn = Object.fromEntries(walls.map(w => [w.id, w.name]))
console.log('room', JSON.stringify((await sb.from('rooms').select('room_dy,wall_cabinet_top,rule_overrides').eq('id', R).single()).data))
const cabs = (await sb.from('cabinet_instances').select('id,label,wall_id,assembly_class,pos_x,pos_y,pos_z,dx,dy,dz,rule_overrides,notes,updated_at').eq('room_id', R).order('label')).data
for (const c of cabs) {
  console.log('\n##', c.label, wn[c.wall_id], c.assembly_class, 'x', c.pos_x, 'z', c.pos_z, 'dx', c.dx, 'dy', c.dy, 'dz', c.dz, JSON.stringify(c.rule_overrides), '|', c.notes)
  if (/^(WC-02|BC-04|BC-05|TC-0[123]|WC-01)$/.test(c.label)) for (const p of (await sb.from('cabinet_custom_parts').select('name,orientation,x,y,z,dx,dy,dz,updated_at').eq('cabinet_instance_id', c.id)).data ?? []) console.log('   part', JSON.stringify(p))
}
for (const a of (await sb.from('room_annotations').select('id,view,wall_id,kind,text,geom,updated_at').eq('room_id', R).not('text', 'is', null)).data) if (/jamb|beam|2227|2260|2240|lintel|top/i.test(a.text)) console.log('ANN', a.id.slice(0, 8), a.view, wn[a.wall_id], JSON.stringify(a.text).slice(0, 260), JSON.stringify(a.geom).slice(0, 90))
