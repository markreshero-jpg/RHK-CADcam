// RHK6618 Kitchen fix-up 1 (2026-12-03, review of the in-app agent's drawing):
// library Natural Oak (Ravine 18), room set-up (sharknose, PT 16 fronts, oak overheads, panels to match),
// then an inspection dump. No geometry yet.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (what, r) => { if (r.error) throw new Error(what + ': ' + r.error.message); return r.data }
const R = '66e9897a-2062-49c7-9de7-8e57dac99923'
const RAVINE = 'fbc9e276-066d-4b11-b620-48e664495685', WALNUT = 'e7dc67af-faa0-495c-835e-855be71742b8', WALNUT_COL = '8b558dd7-379c-494f-aee0-72aa793d0560'
const STYLE16 = 'b12d551b-3c18-47a3-ae33-f5fd7ea4eb48', WHITE_COL = '7917b996-9833-42a7-8910-a2b3f1c02c81', WHITE_BOARD = 'fcfa8ede-490a-4dfc-bee9-42923d1e9c0f'
const STYLE18 = '2638716d-7be9-474a-9242-b7d999a7d62e', SHARK = '243a2e18-5966-409f-8fec-f056006d5a61'

// ── library: PT Ravine 18mm – Natural Oak (board + colour), cloned from Soft Walnut ──
let oak = chk('oak?', await sb.from('materials').select('id,name').eq('parent_id', RAVINE).ilike('colour_name', 'Natural Oak'))[0]
if (!oak) {
  const w = chk('walnut', await sb.from('materials').select('*').eq('id', WALNUT).single())
  const { id, created_at, updated_at, ...row } = w
  oak = chk('oak ins', await sb.from('materials').insert({ ...row, name: 'PT Ravine 18mm – Natural Oak', colour_name: 'Natural Oak', colour_code: null,
    face_colour: '#c8a97e', back_colour: '#c8a97e', edge_colour: '#c8a97e', texture_path: null, texture_w_mm: null, texture_h_mm: null,
    notes: 'Added 2026-12-03 for RHK6618 (cloned from Soft Walnut) - check the sheet cost + colour code' }).select('id,name').single())
  console.log('board added', oak.name)
}
let oakCol = chk('oakcol?', await sb.from('door_schedule_materials').select('id,colour_name').eq('material_id', oak.id))[0]
if (!oakCol) {
  const c = chk('walnut col', await sb.from('door_schedule_materials').select('*').eq('id', WALNUT_COL).single())
  const { id, created_at, updated_at, ...row } = c
  oakCol = chk('oakcol ins', await sb.from('door_schedule_materials').insert({ ...row, colour_name: 'Natural Oak', colour_code: null, material_id: oak.id, is_default: false }).select('id,colour_name').single())
  console.log('colour added', oakCol.colour_name)
}
console.log('oak', oak.id, oakCol.id)

// ── room: sharknose, base / tall PT Colour Matt 16 (Classic White stand-in, colour TBC), overheads Ravine Natural Oak ──
chk('room', await sb.from('rooms').update({ handle_schedule_id: SHARK,
  base_door_style_id: STYLE16, base_door_colour_id: WHITE_COL, tall_door_style_id: STYLE16, tall_door_colour_id: WHITE_COL,
  wall_door_style_id: STYLE18, wall_door_colour_id: oakCol.id,
  class_dimension_defaults: { base: { dy: 880, dz: 575 }, tall: { dy: 2300, dz: 580 }, wall: { dy: 700, dz: 350 } } }).eq('id', R))
const have = chk('rm', await sb.from('room_materials').select('*').eq('room_id', R))
console.log('room_materials before', JSON.stringify(have))
for (const [cls, mat] of [['base', WHITE_BOARD], ['tall', WHITE_BOARD], ['wall', oak.id]]) {
  const ex = have.find(h => h.assembly_class === cls && h.material_role === 'exposed')
  if (ex) chk('rm upd', await sb.from('room_materials').update({ material_id: mat }).eq('id', ex.id))
  else chk('rm ins', await sb.from('room_materials').insert({ room_id: R, assembly_class: cls, material_role: 'exposed', material_id: mat }))
}
// overheads: the per-cabinet "PT Ravine 18mm" (no colour) door board comes off - the room's wall style + Natural Oak drives them now
const cabs = chk('cabs', await sb.from('cabinet_instances').select('id,label,material_overrides,rotation,pos_x,pos_y,wall_id,cabinet_definition_id,hardware_overrides').eq('room_id', R))
for (const c of cabs) if (c.material_overrides?.door_face === RAVINE) {
  const { door_face, ...rest } = c.material_overrides
  chk(c.label, await sb.from('cabinet_instances').update({ material_overrides: rest }).eq('id', c.id)); console.log(c.label, 'door_face override cleared')
}
// ── inspection ──
for (const l of ['BC-07', 'BC-12', 'BC-08', 'WC-08', 'WC-09', 'TC-05']) {
  const c = cabs.find(c => c.label === l)
  const parts = chk('parts', await sb.from('cabinet_custom_parts').select('name,orientation,x,y,z,dx,dy,dz,expressions').eq('cabinet_instance_id', c.id))
  console.log(l, 'rot', c.rotation, c.pos_x, c.pos_y, JSON.stringify(parts))
}
console.log('walls', JSON.stringify(chk('w', await sb.from('walls').select('id,name,pos_x,pos_y,angle,length,thickness,wall_type').eq('room_id', R))))
console.log('fixtures', JSON.stringify(chk('f', await sb.from('room_fixtures').select('id,name,x,y,z,rotation,width,depth,cabinet_id,wall_id').eq('room_id', R))))
console.log('tops', JSON.stringify(chk('b', await sb.from('benchtop_instances').select('id,label').eq('room_id', R))))
console.log('kit def', JSON.stringify(chk('d', await sb.from('cabinet_definitions').select('name,kit').in('name', ['WOT', 'WOT-COMBI']))).slice(0, 1500))
