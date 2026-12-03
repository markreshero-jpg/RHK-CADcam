// RHK6618 Walk-in Pantry + Laundry set-up (2026-12-03): job handles -> Set Back SQ Edge, room properties, boards, walls.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (what, r) => { if (r.error) throw new Error(what + ': ' + r.error.message); return r.data }
const P = '9e36199c-9067-4f6c-8477-b496616b715d', K = '66e9897a-2062-49c7-9de7-8e57dac99923', PAN = '50f3fe9d-3c36-4ad7-8c35-0f882bad9251', LAU = '5198d00a-090a-4719-8c41-c8638ca62010'
const SETBACK = '69316467-c1e2-4e55-a680-3eb8217c40fc', UNDRILLED = 'a170f4d3-7c99-48cc-a86f-641deb518da6'
const STYLE16 = 'b12d551b-3c18-47a3-ae33-f5fd7ea4eb48', WHITE_COL = '7917b996-9833-42a7-8910-a2b3f1c02c81', WHITE = 'fcfa8ede-490a-4dfc-bee9-42923d1e9c0f', OAK = 'c1fc0bd9-89c2-4146-a4f4-51063bd3880a'
console.log('cad layers', JSON.stringify(chk('cl', await sb.from('cad_layers').select('*').in('id', ['3d316233-d27c-4717-a386-9d1687dcb6f8', 'b71ee30b-c4a9-43cb-9323-ee4ef62b6160', 'bc2cd709-d812-4bf9-9010-b6bd8d7a5209']))).slice(0, 900))
// Mark 2026-12-03: all finger pulls on the job are Set Back SQ Edge (kitchen was Sharknose)
chk('kit', await sb.from('rooms').update({ handle_schedule_id: SETBACK }).eq('id', K))
const fronts = { base_door_style_id: STYLE16, base_door_colour_id: WHITE_COL, tall_door_style_id: STYLE16, tall_door_colour_id: WHITE_COL, wall_door_style_id: STYLE16, wall_door_colour_id: WHITE_COL }
chk('pan', await sb.from('rooms').update({ ...fronts, room_dy: 2400, handle_schedule_id: SETBACK, class_dimension_defaults: { base: { dy: 864, dz: 475 } } }).eq('id', PAN))
chk('lau', await sb.from('rooms').update({ ...fronts, room_dy: 2400, soffit_height: 100, handle_schedule_id: UNDRILLED, class_dimension_defaults: { base: { dy: 880, dz: 610 }, tall: { dy: 2300, dz: 580 }, wall: { dy: 700, dz: 350 } } }).eq('id', LAU))
const mats = { [PAN]: [['base', WHITE], ['wall', OAK]], [LAU]: [['base', WHITE], ['tall', WHITE], ['wall', WHITE]] }
for (const [room, list] of Object.entries(mats)) {
  const have = chk('rm', await sb.from('room_materials').select('*').eq('room_id', room))
  for (const [cls, mat] of list) if (!have.find(h => h.assembly_class === cls && h.material_role === 'exposed')) chk('rm ins', await sb.from('room_materials').insert({ room_id: room, assembly_class: cls, material_role: 'exposed', material_id: mat }))
}
const walls = {
  [PAN]: [[0, 400, 270, 400], [0, 0, 0, 1450], [1450, 0, 90, 1700], [1450, 1700, 180, 1450]],
  [LAU]: [[0, 650, 270, 650], [0, 0, 0, 2370], [2370, 0, 90, 2860], [2370, 2860, 180, 3000]],
}
for (const [room, list] of Object.entries(walls)) {
  if (chk('w?', await sb.from('walls').select('id').eq('room_id', room)).length) { console.log('walls already there', room); continue }
  for (const [i, [x, y, angle, length]] of list.entries())
    chk('wall', await sb.from('walls').insert({ room_id: room, name: `Wall ${i + 1}`, sort_order: i, length, angle, pos_x: x, pos_y: y, thickness: 90, height: 2400, wall_type: 'standard' }))
  console.log('walls drawn', room)
}
