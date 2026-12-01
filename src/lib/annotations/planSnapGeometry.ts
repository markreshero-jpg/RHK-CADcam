// Plan snap targets for the CAD tools (z_CAD_tool B2): walls, cabinets, door / drawer
// fronts, fixtures & appliances, benchtops and the plan annotations, all in room mm
// (the plan frame). Rebuilt when any of them change; cadSnap picks from it per move.

import type { Wall, CabinetInstance, BenchtopInstance, RoomFixture, RoomAnnotation } from '../types'
import type { ResolvedCabinet } from '../resolver/types'
import { centroid, wallMitreCorners, wallEnd, wallInwardNormal, cabWallPerp, cabinetToPlan } from '../geometry'
import { cabinetCorners } from '../canvasSnap'
import { fixtureCorners } from '../fixtureGeometry'
import { tkPlanBox, tkPlanCorners } from '../jointDrilling'
import { customExtents, customTurnedOutline } from '../customPartBox'
import { kickPartItem } from '../displayLayers/registry'
import { customPartItem } from '../displayLayers/customPartKinds'
import { addOutline, type SnapGeometry } from './cadSnap'
import {
  type Pt, type TextGeom, type LineGeom, type BoxGeom, type DimGeom,
  type ArcGeom, type CircleGeom,
  boxCorners, dimLayout, layoutText, rotatePt, textCorners, sampleBulged, bulgeMid, bulgeArc, arcSample, circleSample, arcStart, arcEnd, arcMid, arcPoint,
} from './geometry'
import { resolveStyle } from './style'

export function planSnapGeometry({ walls, cabinets, resolved, fixtures, benchtops, annotations, paperToFrame, show }: {
  walls:        Wall[]
  cabinets:     CabinetInstance[]
  resolved?:    Map<string, ResolvedCabinet>
  fixtures:     RoomFixture[]
  benchtops:    BenchtopInstance[]
  annotations:  RoomAnnotation[]
  /** frame mm per paper mm (text block size). */
  paperToFrame: number
  /** Display-layer gate for kick boards + added parts (default: all on). */
  show?:        (item: string) => boolean
}): SnapGeometry {
  const g: SnapGeometry = { segs: [], points: [] }
  const showOn = (item: string) => !show || show(item)
  const cx = centroid(walls)
  const wallById = new Map(walls.map(w => [w.id, w]))

  for (const w of walls) {
    if (w.wall_type === 'island') addOutline(g, [{ x: w.pos_x, y: w.pos_y }, wallEnd(w)], 'walls', false)
    else addOutline(g, wallMitreCorners(w, walls, cx), 'walls', true)
  }

  for (const c of cabinets) {
    const wall = c.wall_id ? wallById.get(c.wall_id) : undefined
    if (!wall) continue
    const [bl, br, fl, fr] = cabinetCorners(c, wall, cx)
    addOutline(g, [bl, br, fr, fl], 'cabinets', true, undefined, true)
    const rp = resolved?.get(c.id)
    if (!rp) continue
    const toPlan = cabinetToPlan(c, wall, cabWallPerp(c, wall, wallInwardNormal(wall, cx)))
    // Door / drawer fronts at their true thickness and position (unturned zones).
    for (const z of rp.face_zones ?? []) {
      if (z.AY || !(z.DX > 0) || !(z.DZ > 0)) continue
      addOutline(g, [toPlan(z.X, z.Z), toPlan(z.X + z.DX, z.Z), toPlan(z.X + z.DX, z.Z + z.DZ), toPlan(z.X, z.Z + z.DZ)], 'fronts', true)
    }
    // Every kick board (faces, backs, spreaders, returns; joined kicks too) at its true
    // corners, and the added parts (fillers, panels) — the ones the layer set draws.
    for (const p of rp.toekick_parts ?? []) {
      if (!showOn(kickPartItem(p.part_key))) continue
      const b = tkPlanBox(p)
      if (b.w > 0 && b.d > 0) addOutline(g, tkPlanCorners(p).map(q => toPlan(q.x, q.z)), 'cabinets', true)
    }
    for (const p of rp.custom_parts ?? []) {
      if (!p.show_in_room || !showOn(customPartItem(p))) continue
      const { ex, ez } = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz))
      if (!(ex > 0) || !(ez > 0)) continue
      const x = Number(p.x), z = Number(p.z)
      const pts: [number, number][] = customTurnedOutline(p, 'xz') ?? [[x, z], [x + ex, z], [x + ex, z + ez], [x, z + ez]]
      addOutline(g, pts.map(([a, b]) => toPlan(a, b)), 'cabinets', true)
    }
  }

  for (const f of fixtures) addOutline(g, fixtureCorners(f), 'fixtures', true, undefined, true)
  for (const b of benchtops) if (b.polygon?.length) addOutline(g, b.polygon, 'benchtops', true)

  for (const a of annotations) {
    const own = a.id
    switch (a.kind) {
      case 'line': {
        const lg = a.geom as LineGeom, pts = lg.pts ?? []
        if (lg.freehand) {   // SK1: along the stroke (nearest / intersection) + its two ends
          for (let i = 0; i < pts.length - 1; i++) g.segs.push({ a: pts[i], b: pts[i + 1], src: 'annotations', owner: own })
          if (pts.length) g.points.push({ p: pts[0], kind: 'end', src: 'annotations', owner: own }, { p: pts[pts.length - 1], kind: 'end', src: 'annotations', owner: own })
          break
        }
        // closed shapes snap to (and mark) their centre, like boxes and clouds
        if (!lg.bulges?.some(Boolean)) { addOutline(g, pts, 'annotations', !!lg.closed, own, !!lg.closed); break }
        // With fillet arcs: corners as ends, straight sides' middles, arc middles + centres,
        // and the sampled outline for nearest / intersection.
        const smp = sampleBulged(pts, lg.bulges, !!lg.closed)
        for (let i = 0; i < smp.length - (lg.closed ? 0 : 1); i++) g.segs.push({ a: smp[i], b: smp[(i + 1) % smp.length], src: 'annotations', owner: own })
        for (const p of pts) g.points.push({ p, kind: 'end', src: 'annotations', owner: own })
        for (let i = 0; i < (lg.closed ? pts.length : pts.length - 1); i++) {
          const p = pts[i], q = pts[(i + 1) % pts.length], bg = lg.bulges[i] ?? 0
          g.points.push({ p: bulgeMid(p, q, bg), kind: 'mid', src: 'annotations', owner: own })
          const arc = bulgeArc(p, q, bg)
          if (arc) g.points.push({ p: arc.c, kind: 'centre', src: 'annotations', owner: own })
        }
        if (lg.closed && pts.length >= 3)
          g.points.push({ p: { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length }, kind: 'centre', src: 'annotations', owner: own })
        break
      }
      case 'cloud': { const cl = !(a.geom as { open?: boolean }).open; addOutline(g, (a.geom as LineGeom).pts ?? [], 'annotations', cl, own, cl); break }
      case 'rect': {
        const bg = a.geom as BoxGeom
        addOutline(g, turnBox(bg, boxCorners(bg)), 'annotations', true, own, true)
        break
      }
      case 'ellipse': {
        const bg = a.geom as BoxGeom
        const c = { x: (bg.a.x + bg.b.x) / 2, y: (bg.a.y + bg.b.y) / 2 }
        const rx = Math.abs(bg.b.x - bg.a.x) / 2, ry = Math.abs(bg.b.y - bg.a.y) / 2
        const ring = Array.from({ length: 48 }, (_, i) => {
          const t = i / 48 * Math.PI * 2
          return { x: c.x + rx * Math.cos(t), y: c.y + ry * Math.sin(t) }
        })
        const turned = turnBox(bg, ring)
        for (let i = 0; i < 48; i++) g.segs.push({ a: turned[i], b: turned[(i + 1) % 48], src: 'annotations', owner: own })
        for (const q of [0, 12, 24, 36]) g.points.push({ p: turned[q], kind: 'end', src: 'annotations', owner: own })   // quadrants
        g.points.push({ p: c, kind: 'centre', src: 'annotations', owner: own })
        break
      }
      case 'dim': {
        const dg = a.geom as DimGeom
        if (!dg?.p1 || !dg?.p2) break
        const l = dimLayout(dg)
        addOutline(g, [l.d1, l.d2], 'annotations', false, own)
        g.points.push({ p: dg.p1, kind: 'end', src: 'annotations', owner: own }, { p: dg.p2, kind: 'end', src: 'annotations', owner: own })
        break
      }
      case 'arc': {
        const ag = a.geom as ArcGeom
        if (!ag?.c) break
        const pts = arcSample(ag, 32)
        for (let i = 0; i < pts.length - 1; i++) g.segs.push({ a: pts[i], b: pts[i + 1], src: 'annotations', owner: own })
        g.points.push({ p: arcStart(ag), kind: 'end', src: 'annotations', owner: own }, { p: arcEnd(ag), kind: 'end', src: 'annotations', owner: own },
          { p: arcMid(ag), kind: 'mid', src: 'annotations', owner: own }, { p: ag.c, kind: 'centre', src: 'annotations', owner: own })
        break
      }
      case 'circle': {
        const cg = a.geom as CircleGeom
        if (!cg?.c) break
        const ring = circleSample(cg, 48)
        for (let i = 0; i < ring.length; i++) g.segs.push({ a: ring[i], b: ring[(i + 1) % ring.length], src: 'annotations', owner: own })
        for (const q of [0, 90, 180, 270]) g.points.push({ p: arcPoint(cg, q), kind: 'end', src: 'annotations', owner: own })   // quadrants
        g.points.push({ p: cg.c, kind: 'centre', src: 'annotations', owner: own })
        break
      }
      case 'text': {
        const tg = a.geom as TextGeom
        if (!tg?.at) break
        const s = resolveStyle('text', a.style)
        const block = layoutText(a.text ?? '', s.size, { bold: s.bold, lineSpacing: s.lineSpacing, width: tg.width, height: tg.height })
        const pad = s.bg !== 'none' || s.border !== 'none' ? s.bgPad : 0
        addOutline(g, textCorners(tg, block, pad, paperToFrame), 'annotations', true, own)
        if (tg.leader?.length) addOutline(g, tg.leader, 'annotations', false, own)
        break
      }
    }
  }
  return g
}

/** Centre points of one annotation (frame mm): the same points the Centres snap uses —
 *  circle / arc / fillet centres, box / ellipse / cloud / closed-line middles. Drawn as
 *  centre marks on the canvas in CAD mode. */
export function annotationCentres(a: RoomAnnotation): Pt[] {
  const g = planSnapGeometry({ walls: [], cabinets: [], fixtures: [], benchtops: [], annotations: [a], paperToFrame: 1 })
  return g.points.filter(p => p.kind === 'centre').map(p => p.p)
}

/** Box / ellipse points turned by the box's rotation about its centre. */
function turnBox(bg: BoxGeom, pts: Pt[]): Pt[] {
  if (!bg.rot) return pts
  const c = { x: (bg.a.x + bg.b.x) / 2, y: (bg.a.y + bg.b.y) / 2 }
  return pts.map(p => { const r = rotatePt({ x: p.x - c.x, y: p.y - c.y }, bg.rot!); return { x: c.x + r.x, y: c.y + r.y } })
}
