// RHK6618 Kitchen fix-up 3 (2026-12-03): 20mm stone tops (one per wall, joint at the corner, + island 2000 x 1000),
// and the elevation margin notes re-stacked so they don't print over each other (moved in place, none deleted).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (what, r) => { if (r.error) throw new Error(what + ': ' + r.error.message); return r.data }
const R = '66e9897a-2062-49c7-9de7-8e57dac99923'
const SCHED = 'ca01b6c2-c3cc-4084-8905-5c45577fb58b', METHOD = 'fde097ae-d0e2-46dc-a549-9939ff7d8c28'
const W = Object.fromEntries(chk('walls', await sb.from('walls').select('id,name').eq('room_id', R)).map(w => [w.name, w.id]))

// ── tops ──
if (!chk('tops', await sb.from('benchtop_instances').select('id').eq('room_id', R)).length) {
  const top = (label, wall, pts, wallEdges, notes) => {
    const segments = pts.map((p, i) => ({ type: 'line', p0: p, p1: pts[(i + 1) % pts.length], edge: { wall: wallEdges.includes(i) } }))
    return { room_id: R, label, wall_id: W[wall], wall_side: 'face', benchtop_schedule_id: SCHED, benchtop_build_method_id: METHOD, notes,
      polygon: pts, segments, edge_tags: wallEdges.map(i => ({ type: 'wall', edge_index: i })), join_types: [], arc_segments: [], cutout_polygons: [], joins: [] }
  }
  const P = (x, y) => ({ x, y })
  const rows = [
    top('Benchtop 1', 'Wall 1', [P(0, 1999), P(0, 650), P(600, 650), P(600, 1999)], [0, 1, 3],
      '20mm stone, colour TBC. Cooktop run 1349 x 600 from the oven tower panel to the joint with Benchtop 2 at the corner (650 line). Cooktop cut-out centred on the drawer joint - model TBC'),
    top('Benchtop 2', 'Wall 2', [P(0, 0), P(2395.5, 0), P(2395.5, 650), P(600, 650), P(0, 650)], [0, 1, 3, 4],
      '20mm stone, colour TBC. North run 2395.5 x 650, wall to the fridge panel. Joint with Benchtop 1 on the front edge 0-600'),
    top('Island', 'Island 1', [P(1550, 2250), P(3550, 2250), P(3550, 3250), P(1550, 3250)], [],
      '20mm stone, colour TBC. Island 2000 x 1000: 5 past the drawer fronts, flush with the end panels, 20 past the fixed back panels. Undermount sink over BC-09. Boxed island vs seating overhang TBC'),
  ]
  console.log('tops', JSON.stringify(chk('tops ins', await sb.from('benchtop_instances').insert(rows).select('label'))))
} else console.log('tops already there - left alone')

// ── margin notes (text + leader) re-stacked per wall, top down, by their wrapped height ──
const notes = chk('notes', await sb.from('room_annotations').select('id,wall_id,wall_side,text,geom,style').eq('room_id', R).eq('view', 'elevation').eq('kind', 'text'))
const groups = {}
for (const n of notes) if (Array.isArray(n.geom?.leader) && n.geom?.at) (groups[`${n.wall_id}|${n.wall_side}|${n.geom.at.x}`] ??= []).push(n)
for (const g of Object.values(groups)) {
  g.sort((a, b) => a.geom.at.y - b.geom.at.y)
  let y = g[0].geom.at.y
  for (const n of g) {
    const widthMm = (n.geom.width ?? 30) * 20, size = (n.style?.size ?? 2.5) * 20
    const perLine = Math.max(8, Math.floor(widthMm / (size * 0.62)))
    let lines = 0, cur = 0
    for (const w of String(n.text).split(/\s+/)) { if (cur && cur + 1 + w.length > perLine) { lines++; cur = w.length } else cur += (cur ? 1 : 0) + w.length }
    lines++
    const h = lines * size * 1.35
    if (Math.abs(n.geom.at.y - y) > 0.5) {
      const leader = n.geom.leader.map((p, i, a) => i === a.length - 1 ? { x: p.x, y: y + (p.y - n.geom.at.y) } : p)
      chk('move', await sb.from('room_annotations').update({ geom: { ...n.geom, at: { ...n.geom.at, y }, leader } }).eq('id', n.id))
      console.log('moved', String(n.text).slice(0, 40), n.geom.at.y, '->', Math.round(y))
    }
    y += h + 60
  }
}
