// RHK6618 Walk-in Pantry + Laundry: laundry tops (20 stone, by others), elevation notes, spec blocks. Skips anything already there.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (what, r) => { if (r.error) throw new Error(what + ': ' + r.error.message); return r.data }
const PAN = '50f3fe9d-3c36-4ad7-8c35-0f882bad9251', LAU = '5198d00a-090a-4719-8c41-c8638ca62010'
const L = { cloud: '3d316233-d27c-4717-a386-9d1687dcb6f8', space: 'b71ee30b-c4a9-43cb-9323-ee4ef62b6160', note: 'bc2cd709-d812-4bf9-9010-b6bd8d7a5209' }
console.log('layers', JSON.stringify(chk('l', await sb.from('job_cad_layers').select('id,name,project_id').in('id', Object.values(L)))))
const wallsOf = async r => Object.fromEntries(chk('w', await sb.from('walls').select('id,name').eq('room_id', r)).map(w => [w.name, w.id]))
const P = (x, y) => ({ x, y })
// ── laundry tops ──
const WL = await wallsOf(LAU), WP = await wallsOf(PAN)
if (!chk('t', await sb.from('benchtop_instances').select('id').eq('room_id', LAU)).length) {
  const top = (label, wall, pts, wallEdges, notes) => ({ room_id: LAU, label, wall_id: WL[wall], wall_side: 'face', benchtop_schedule_id: 'ca01b6c2-c3cc-4084-8905-5c45577fb58b', benchtop_build_method_id: 'fde097ae-d0e2-46dc-a549-9939ff7d8c28', notes,
    polygon: pts, segments: pts.map((p, i) => ({ type: 'line', p0: p, p1: pts[(i + 1) % pts.length], edge: { wall: wallEdges.includes(i) } })), edge_tags: wallEdges.map(i => ({ type: 'wall', edge_index: i })), join_types: [], arc_segments: [], cutout_polygons: [], joins: [] })
  chk('tops', await sb.from('benchtop_instances').insert([
    top('Benchtop 1', 'Wall 2', [P(0, 0), P(2370, 0), P(2370, 650), P(0, 650)], [0, 1, 3], '20mm stone BY OTHERS, colour TBC. North run 2370 x 650 over the washer / dryer space + tub. Tub cut-out - model TBC'),
    top('Benchtop 2', 'Wall 3', [P(2370, 650), P(2370, 2260), P(1920, 2260), P(1920, 650)], [0], '20mm stone BY OTHERS, colour TBC. East run 1610 x 450, joints to Benchtop 1 and 3'),
    top('Benchtop 3', 'Wall 4', [P(2370, 2260), P(2370, 2860), P(1320, 2860), P(1320, 2260)], [0, 1], '20mm stone BY OTHERS, colour TBC. South return 1050 x 600 to the linen cupboard side'),
  ])); console.log('laundry tops in')
}
// ── notes ──
const std = { src: 'markup-std', size: 2.5, align: 'center' }
const box = (room, wall, x0, x1, top, text, layer = /TBC/.test(text) ? L.cloud : L.space) => ({ sort_order: 0, room_id: room, view: 'elevation', wall_id: wall, wall_side: 'face', kind: 'text', text, style: std, cad_layer_id: layer, geom: { at: P(x0 + 30, -top), width: (x1 - x0 - 60) / 20 } })
const rect = (room, wall, x0, x1, y0, y1) => ({ sort_order: 0, room_id: room, view: 'elevation', wall_id: wall, wall_side: 'face', kind: 'rect', style: { src: 'markup-std', dash: 'dashed', weight: 0.25 }, cad_layer_id: L.space, geom: { a: P(x0, -y0), b: P(x1, -y1) } })
const cloud = (room, wall, x0, x1, y0, y1) => ({ sort_order: 0, room_id: room, view: 'elevation', wall_id: wall, wall_side: 'face', kind: 'cloud', style: { src: 'markup-std', weight: 0.25, cloudBump: 4 }, cad_layer_id: L.cloud, geom: { pts: [P(x0, -y1), P(x1, -y1), P(x1, -y0), P(x0, -y0)] } })
const rows = {
  [LAU]: [
    rect(LAU, WL['Wall 2'], 16.5, 1316.5, 0, 880), box(LAU, WL['Wall 2'], 16.5, 1316.5, 620, 'WASHER + DRYER SPACE 1300W X 880H (FREESTANDING, BY CLIENT)', L.space),
    box(LAU, WL['Wall 2'], 1333, 1902, 520, 'TUB - MODEL TBC'), cloud(LAU, WL['Wall 2'], 1333, 1902, 100, 880),
    box(LAU, WL['Wall 2'], 1942, 2370, 620, 'BLIND CORNER'),
    box(LAU, WL['Wall 3'], 0, 668, 620, 'BLIND CORNER'),
    box(LAU, WL['Wall 3'], 0, 727, 2120, 'OPEN SHELVES NATURAL OAK - 18 OR 30 THICK TBC'), cloud(LAU, WL['Wall 3'], 0, 727, 1600, 2300),
    box(LAU, WL['Wall 3'], 800, 2400, 1380, 'OVERHEADS: NO HANDLES - UNDER PANEL SET BACK 20 FOR FINGER GRAB. BASE + LINEN DOORS UNDRILLED, HANDLES BY CLIENT'),
    box(LAU, WL['Wall 3'], 2490, 2860, 2120, 'VOID CORNER'),
    box(LAU, WL['Wall 4'], 0, 352, 2120, 'VOID CORNER'), box(LAU, WL['Wall 4'], 0, 470, 620, 'BLIND CORNER'),
    box(LAU, WL['Wall 4'], 410, 1050, 1560, 'HANGING RAIL UNDER - TYPE TBC'), cloud(LAU, WL['Wall 4'], 410, 1050, 1440, 1600),
    box(LAU, WL['Wall 4'], 1450, 2850, 2380, 'LINEN: ONE CARCASS EACH, 3 DOORS HIGH, FIXED SHELF AT EACH DOOR JOIN'),
  ],
  [PAN]: [
    box(PAN, WP['Wall 2'], 917, 1450, 560, 'BLIND CORNER'),
    box(PAN, WP['Wall 2'], 0, 1450, 1220, '36 NATURAL OAK TOP (2 X 18)'),
    box(PAN, WP['Wall 2'], 0, 1450, 1560, 'FLOATING SHELVES 36 NATURAL OAK, 350 DEEP. LED EXTRUSION ROUTED UNDER, 60 BACK FROM FRONT - EXTRUSION ONLY BY RHK, NO LIGHTS OR POWER SUPPLY'),
    cloud(PAN, WP['Wall 2'], 0, 1450, 1250, 1986),
    box(PAN, WP['Wall 3'], 500, 1700, 1220, '36 NATURAL OAK TOP (2 X 18)'),
    box(PAN, WP['Wall 3'], 350, 1700, 1560, 'FLOATING SHELVES 36 NATURAL OAK, 350 DEEP. LED EXTRUSION ROUTED UNDER - EXTRUSION ONLY BY RHK'),
    box(PAN, WP['Wall 3'], 533, 933, 380, 'DRAWN 400 (PLAN 442) FOR THE 40 CORNER FILLER'),
  ],
}
const spec = (room, x, lines) => ({ room_id: room, view: 'plan', wall_id: null, wall_side: null, cad_layer_id: null, kind: 'text', sort_order: 1000, text: lines, geom: { at: P(x, -90), width: 75 }, style: { size: 2.5, bgPad: 2, block: 'Spec block', border: 'box', lineSpacing: 1.3, borderWeight: 0.35 } })
rows[LAU].push(spec(LAU, 2900, 'SPECIFICATIONS - {room}\n{job}\n\nBENCHTOP\n20MM STONE BY OTHERS - COLOUR TBC\n\nFRONTS + PANELS\nPT COLOUR MATT 16MM - COLOUR TBC\n\nCARCASS\n{carcass}\n\nOPEN SHELVES\nPT RAVINE 18MM - NATURAL OAK\n\nHANDLES\nBY CLIENT - FRONTS UNDRILLED. OVERHEADS NO HANDLES\n\nTUB\nMODEL TBC'))
rows[PAN].push(spec(PAN, 2000, 'SPECIFICATIONS - {room}\n{job}\n\nBENCHTOP\n36MM NATURAL OAK (2 X 18 PT RAVINE)\n\nFRONTS + PANELS\nPT COLOUR MATT 16MM - COLOUR TBC\n\nCARCASS\n{carcass}\n\nFLOATING SHELVES\n36MM NATURAL OAK (2 X 18 PT RAVINE), LED EXTRUSION ONLY\n\nHANDLES\nSET BACK SQ EDGE FINGER PULL'))
for (const [room, list] of Object.entries(rows)) {
  if (chk('a?', await sb.from('room_annotations').select('id').eq('room_id', room)).length) { console.log('notes already there', room); continue }
  chk('ann', await sb.from('room_annotations').insert(list)); console.log('notes in', room, list.length)
}
