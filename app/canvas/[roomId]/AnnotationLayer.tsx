'use client'

// CAD annotations (z_CAD_tool/ANNOTATION-SPEC.md) — one renderer for the canvas and
// the printed reports. geom is frame mm (mapped by `frame`); every style size is paper
// mm × `paper` (svg units per paper mm), so text prints the same size at any scale.
// Gated per item through the display layers (show / ghost / opacity only).

import React from 'react'
import type { RoomAnnotation } from '@/src/lib/types'
import type { LayerView } from '@/src/lib/displayLayers/resolve'
import {
  type AnnotFrame, type Pt, type TextGeom, type LineGeom, type BoxGeom, type CloudGeom, type DimGeom,
  type ArcGeom, type CircleGeom, arcSvgPath, bulgedPath, sampleBulged,
  type SpecialDim, isSpecialDim, specialDimText, specialDimPoints, angularSector, angOf, arcPoint, arcStart, arcEnd, arcMid, arcSample, sweepOf,
  mapPt, mapRot, arrowHead, trimEnd, layoutText, leaderAttachLocal, rotatePt, cloudPath,
  dimLayout, dimTextPt, readableAngle, dimText, annotLayerItem, boxCorners, annotationFramePoints,
} from '@/src/lib/annotations/geometry'
import { resolveStyle, printStyle, dashPattern, type ResolvedStyle, type ArrowType } from '@/src/lib/annotations/style'
import type { CadLayerView } from '@/src/lib/annotations/cadLayers'
import { annotationCentres } from '@/src/lib/annotations/planSnapGeometry'

const FONT = 'Arial, Helvetica, sans-serif'

export interface AnnotationLayerProps {
  annotations:   RoomAnnotation[]
  frame:         AnnotFrame
  /** svg units per paper mm (canvas: room annotation scale; report: its print scale). */
  paper:         number
  layers?:       LayerView
  /** Reports: "Print annotation colours" (decision 6). Canvas always shows colours. */
  printColours?: boolean
  /** Named CAD layers (z_cad_layers): off layers drop out, ByLayer colours fill in. */
  cadLayers?:    CadLayerView
  /** Reports: no-print layers drop out as well. */
  printing?:     boolean
  /** Canvas only (LW1): draw strokes no thicker than this (svg units, ≈ 1 screen px) —
   *  the CAD line-weight display off. Reports never pass it, so prints keep true weights. */
  hairline?:     number
  /** Canvas CAD mode: a small + on every object's centre (needs `edit` for its size). Never printed. */
  centreMarks?:  boolean
  /** Canvas editing (A2): selection outlines, hit areas and grips. Reports omit it. */
  edit?: AnnotationEditProps
  /** Canvas only (z_offline 1b): items with a clash to check get an amber dashed box + "!".
   *  Display layer item `annot_clash`. Reports never pass it. */
  clashIds?: ReadonlySet<string>
}

/** rotate / width: text grips. vN: drag vertex N of a line, cloud or leader. mN: drag
 *  the midpoint of segment N→N+1 to insert a vertex there. cN: box / ellipse corner N. */
export type AnnotGrip = 'rotate' | 'width' | 'size' | 'offset' | 'centre' | `v${number}` | `m${number}` | `c${number}`
  | 'arcS' | 'arcE' | 'arcM' | 'rad' | `e${number}` | 'dimAt'

export interface AnnotationEditProps {
  selectedIds: ReadonlySet<string>
  /** Being typed in the inline editor — the editor draws it instead. */
  hiddenId?:   string | null
  /** Hit / grip size in svg units (≈ a fixed number of screen px). */
  hitWidth:    number
  /** Hit areas take clicks (CAD select tool, or plain select mode). */
  hittable:    boolean
  onDown:      (e: React.PointerEvent, id: string) => void
  onDouble:    (e: React.MouseEvent, id: string) => void
  onGrip:      (e: React.PointerEvent, id: string, grip: AnnotGrip) => void
  /** Right-click on an item (B4b menu). */
  onMenu?:     (e: React.MouseEvent, id: string) => void
}

const SEL = '#38bdf8'

export default function AnnotationLayer({ annotations, frame, paper, layers, printColours = true, cadLayers, printing, hairline, centreMarks, edit, clashIds }: AnnotationLayerProps) {
  if (!annotations.length) return null
  const showClash = !!clashIds?.size && !printing && (!layers || layers.show('annot_clash'))
  const sorted = [...annotations].sort((a, b) => a.sort_order - b.sort_order)
  return (
    <g data-layer="annotations" style={{ pointerEvents: 'none' }}>
      {sorted.map(a => {
        const item = annotLayerItem(a.kind)
        if (layers && !layers.show(item)) return null   // only what's shown is selectable
        if (cadLayers && !(printing ? cadLayers.printable(a) : cadLayers.show(a))) return null
        const s0 = printStyle(resolveStyle(a.kind, a.style, cadLayers?.color(a)), printColours)
        // weights are paper mm × paper scale on screen; hairline caps them at ~1 screen px
        const s = hairline ? { ...s0, weight: Math.min(s0.weight, hairline / paper), borderWeight: Math.min(s0.borderWeight, hairline / paper) } : s0
        const opacity = layers ? layers.alpha(item) : 1
        const hidden = edit?.hiddenId === a.id
        return (
          <g key={a.id} data-annot-id={a.id}>
            {/* Being typed: the editor shows the text, but a leader stays drawn (B2 fix). */}
            <g opacity={opacity < 1 ? opacity : undefined}>{renderOne(a, s, frame, paper, hidden)}</g>
            {edit && !hidden && edit.hittable && (
              <g style={{ cursor: 'move' }}
                onPointerDown={e => { if (e.button === 0) edit.onDown(e, a.id) }}
                onDoubleClick={e => edit.onDouble(e, a.id)}
                onContextMenu={e => edit.onMenu?.(e, a.id)}>
                {hitShape(a, s, frame, paper, edit.hitWidth)}
              </g>
            )}
            {edit?.selectedIds.has(a.id) && selection(a, s, frame, paper, edit)}
            {centreMarks && edit && !hidden && centreMarksOf(a, frame, edit)}
            {showClash && clashIds!.has(a.id) && clashMark(a, s, frame, paper, edit?.hitWidth)}
          </g>
        )
      })}
    </g>
  )
}

/** z_offline 1b: amber dashed box round an item with a clash to check, "!" on its corner. */
function clashMark(a: RoomAnnotation, s: ResolvedStyle, f: AnnotFrame, k: number, hw = 12 * k): React.ReactNode {
  const pts = annotationFramePoints(a.kind, a.geom, a.text, s.size, k / f.s).map(p => mapPt(f, p))
  if (!pts.length) return null
  const pad = hw * 0.8
  const x0 = Math.min(...pts.map(p => p.x)) - pad, x1 = Math.max(...pts.map(p => p.x)) + pad
  const y0 = Math.min(...pts.map(p => p.y)) - pad, y1 = Math.max(...pts.map(p => p.y)) + pad
  const r = hw * 0.75
  return (
    <g data-clash-mark={a.id}>
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="none" stroke="#f59e0b" strokeWidth={hw / 5} strokeDasharray={`${hw / 2} ${hw / 3}`} />
      <circle cx={x1} cy={y0} r={r} fill="#f59e0b" />
      <text x={x1} y={y0} dy="0.35em" textAnchor="middle" fontSize={r * 1.5} fontWeight={700} fill="#111827" fontFamily={FONT}>!</text>
    </g>
  )
}

/** Centre marks (CAD mode): a screen-sized + at each centre; bigger and brighter on a
 *  selected object. Same points as the Centres snap. */
function centreMarksOf(a: RoomAnnotation, f: AnnotFrame, edit: AnnotationEditProps): React.ReactNode {
  const pts = annotationCentres(a)
  if (!pts.length) return null
  const sel = edit.selectedIds.has(a.id), hw = edit.hitWidth
  const r = hw * (sel ? 0.7 : 0.45)
  return pts.map((p0, i) => {
    const p = mapPt(f, p0)
    return (
      <g key={`ctr${i}`}>
        <path d={`M${p.x - r} ${p.y}H${p.x + r}M${p.x} ${p.y - r}V${p.y + r}`}
          stroke={SEL} strokeWidth={hw / (sel ? 7 : 10)} opacity={sel ? 1 : 0.6} fill="none" />
        {/* CM2: click = select + type a new centre in the panel; drag = move it by its centre */}
        {edit.hittable && <circle cx={p.x} cy={p.y} r={hw * 0.6} fill="transparent" style={{ pointerEvents: 'all', cursor: 'move' }}
          onPointerDown={e => { if (e.button === 0) { e.stopPropagation(); edit.onGrip(e, a.id, 'centre') } }}>
          <title>Centre - click to type X / Y for it, or drag to move by the centre</title>
        </circle>}
      </g>
    )
  })
}

/** Text block outline in svg (4 corners), padding included. */
function textOutline(a: RoomAnnotation, s: ResolvedStyle, f: AnnotFrame, k: number): Pt[] {
  const g = a.geom as TextGeom
  const block = layoutText(a.text ?? '', s.size, { bold: s.bold, lineSpacing: s.lineSpacing, width: g.width, height: g.height })
  const pad = s.bg !== 'none' || s.border !== 'none' ? s.bgPad : 0
  const at = mapPt(f, g.at), rot = mapRot(f, g.rot)
  return [{ x: -pad, y: -pad }, { x: block.w + pad, y: -pad }, { x: block.w + pad, y: block.h + pad }, { x: -pad, y: block.h + pad }]
    .map(c => { const r = rotatePt({ x: c.x * k, y: c.y * k }, rot); return { x: at.x + r.x, y: at.y + r.y } })
}

const ptsAttr = (pts: Pt[]) => pts.map(p => `${p.x},${p.y}`).join(' ')

/** Invisible click target: the text block, or the drawn strokes widened to hitWidth
 *  (plus the inside of filled shapes). */
function hitShape(a: RoomAnnotation, s: ResolvedStyle, f: AnnotFrame, k: number, hw: number): React.ReactNode {
  const stroke = { stroke: 'transparent', strokeWidth: hw, fill: 'none', pointerEvents: 'stroke' as const }
  const filled = s.fill !== 'none'
  switch (a.kind) {
    case 'text': {
      const g = a.geom as TextGeom
      if (!g?.at) return null
      return <>
        <polygon points={ptsAttr(textOutline(a, s, f, k))} fill="transparent" style={{ pointerEvents: 'all' }} />
        {g.leader?.length ? <polyline points={ptsAttr(g.leader.map(p => mapPt(f, p)))} {...stroke} /> : null}
      </>
    }
    case 'line': {
      const g = a.geom as LineGeom, pts = (g.pts ?? []).map(p => mapPt(f, p))
      return g.closed || g.bulges?.some(Boolean)
        ? <path d={bulgedPath(pts, g.bulges, !!g.closed, f.flipY)} {...stroke} fill={g.closed && s.fill !== 'none' ? 'transparent' : 'none'}
            style={{ pointerEvents: g.closed && s.fill !== 'none' ? 'all' : 'stroke' }} />
        : <polyline points={ptsAttr(pts)} {...stroke} />
    }
    case 'cloud': {
      const pts = ((a.geom as CloudGeom).pts ?? []).map(p => mapPt(f, p))
      return <polygon points={ptsAttr(pts)} {...stroke} fill={filled ? 'transparent' : 'none'}
        style={{ pointerEvents: filled ? 'all' : 'stroke' }} />
    }
    case 'rect':
    case 'ellipse': {
      const g = a.geom as BoxGeom
      const p = mapPt(f, g.a), q = mapPt(f, g.b)
      const cx = (p.x + q.x) / 2, cy = (p.y + q.y) / 2, w = Math.abs(q.x - p.x), h = Math.abs(q.y - p.y)
      const rot = mapRot(f, g.rot)
      const props = { ...stroke, fill: filled ? 'transparent' : 'none', style: { pointerEvents: filled ? 'all' as const : 'stroke' as const },
        transform: rot ? `rotate(${rot} ${cx} ${cy})` : undefined }
      return a.kind === 'rect'
        ? <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} {...props} />
        : <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} {...props} />
    }
    case 'arc': {
      const g = a.geom as ArcGeom
      return g?.c ? <path d={arcSvgPath(f, g)} {...stroke} /> : null
    }
    case 'circle': {
      const g = a.geom as CircleGeom
      if (!g?.c) return null
      const c = mapPt(f, g.c)
      return <circle cx={c.x} cy={c.y} r={g.r * f.s} {...stroke} fill={filled ? 'transparent' : 'none'}
        style={{ pointerEvents: filled ? 'all' : 'stroke' }} />
    }
    case 'dim': {
      if (isSpecialDim(a.geom)) return <polyline points={ptsAttr(specialDimHitPts(a.geom).map(p => mapPt(f, p)))} {...stroke} />
      const g = a.geom as DimGeom
      if (!g?.p1 || !g?.p2) return null
      const l = dimLayout(g)
      return <polyline points={ptsAttr([g.p1, l.d1, l.d2, g.p2].map(p => mapPt(f, p)))} {...stroke} />
    }
  }
}

/** Vertex grips (circles) + midpoint insert grips (small diamonds) along a polyline.
 *  closed: a cloud — the last point joins back to the first. */
function vertexGrips(id: string, pts: Pt[], edit: AnnotationEditProps, closed = false, mids = true, bulges?: number[]): React.ReactNode {
  const hw = edit.hitWidth
  const down = (g: AnnotGrip) => (e: React.PointerEvent) => { if (e.button === 0) { e.stopPropagation(); edit.onGrip(e, id, g) } }
  return <>
    {/* no side bar on an arc segment (a fillet) — its corners move it */}
    {mids && (closed ? pts : pts.slice(0, -1)).map((p, i) => bulges?.[i] ? null : sideBar(id, i, p, pts[(i + 1) % pts.length], edit, true))}
    {pts.map((p, i) => (
      <circle key={`v${i}`} cx={p.x} cy={p.y} r={hw * 0.4} fill="#0f172a" stroke={SEL} strokeWidth={hw / 6}
        style={{ pointerEvents: 'all', cursor: 'crosshair' }} onPointerDown={down(`v${i}`)} />
    ))}
  </>
}

/** Bar on the middle of side i: drag = slide the side parallel (B4); with `insert`,
 *  Ctrl + drag adds a corner there instead. */
function sideBar(id: string, i: number, p: Pt, q: Pt, edit: AnnotationEditProps, insert: boolean): React.ReactNode {
  const hw = edit.hitWidth
  const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }
  const ang = Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI
  return (
    <rect key={`e${i}`} x={m.x - hw * 0.6} y={m.y - hw * 0.25} width={hw * 1.2} height={hw * 0.5} rx={hw * 0.12}
      transform={`rotate(${ang} ${m.x} ${m.y})`} fill={SEL} stroke="#0f172a" strokeWidth={hw / 12}
      style={{ pointerEvents: 'all', cursor: Math.abs(Math.sin(ang * Math.PI / 180)) > 0.7 ? 'ew-resize' : 'ns-resize' }}
      onPointerDown={e => {
        if (e.button !== 0) return
        e.stopPropagation()
        edit.onGrip(e, id, insert && (e.ctrlKey || e.metaKey) ? `m${i}` : `e${i}`)
      }}>
      <title>{insert ? 'Drag to slide this side · Ctrl + drag to add a corner' : 'Drag to slide this side'}</title>
    </rect>
  )
}

/** Dashed outline round a selected annotation; text also gets rotate + (text box) width
 *  grips, lines and leaders get vertex grips. */
function selection(a: RoomAnnotation, s: ResolvedStyle, f: AnnotFrame, k: number, edit: AnnotationEditProps): React.ReactNode {
  const hw = edit.hitWidth
  const single = edit.selectedIds.size === 1
  const line = { stroke: SEL, strokeWidth: hw / 6, strokeDasharray: `${hw / 2} ${hw / 3}`, fill: 'none' }
  if (a.kind === 'text') {
    const g = a.geom as TextGeom
    if (!g?.at) return null
    const c = textOutline(a, s, f, k)
    // Rotate grip: above the top edge's middle. Width grip: middle of the right edge.
    const top = { x: (c[0].x + c[1].x) / 2, y: (c[0].y + c[1].y) / 2 }
    const ux = c[0].x - c[3].x, uy = c[0].y - c[3].y, ul = Math.hypot(ux, uy) || 1
    const rotG = { x: top.x + ux / ul * hw * 2.5, y: top.y + uy / ul * hw * 2.5 }
    const right = { x: (c[1].x + c[2].x) / 2, y: (c[1].y + c[2].y) / 2 }
    const grip = (p: Pt, kind: AnnotGrip, round: boolean) => (
      <g style={{ pointerEvents: 'all', cursor: kind === 'rotate' ? 'grab' : kind === 'size' ? 'nwse-resize' : 'ew-resize' }}
        onPointerDown={e => { if (e.button === 0) { e.stopPropagation(); edit.onGrip(e, a.id, kind) } }}>
        {round
          ? <circle cx={p.x} cy={p.y} r={hw * 0.45} fill="#0f172a" stroke={SEL} strokeWidth={hw / 6} />
          : <rect x={p.x - hw * 0.4} y={p.y - hw * 0.4} width={hw * 0.8} height={hw * 0.8} fill="#0f172a" stroke={SEL} strokeWidth={hw / 6} />}
      </g>
    )
    return <>
      <polygon points={ptsAttr(c)} {...line} />
      <line x1={top.x} y1={top.y} x2={rotG.x} y2={rotG.y} stroke={SEL} strokeWidth={hw / 6} />
      {grip(rotG, 'rotate', true)}
      {g.width != null && grip(right, 'width', false)}
      {g.width != null && grip(c[2], 'size', false)}
      {single && g.leader?.length ? vertexGrips(a.id, g.leader.map(p => mapPt(f, p)), edit) : null}
    </>
  }
  // Arc: both ends + the middle (drag = re-bend through it); a dot marks the centre.
  // Circle: one radius grip on the right.
  if ((a.kind === 'arc' || a.kind === 'circle') && single) {
    const grip = (p: Pt, g: AnnotGrip, cursor: string) => (
      <circle key={g} cx={p.x} cy={p.y} r={hw * 0.4} fill="#0f172a" stroke={SEL} strokeWidth={hw / 6}
        style={{ pointerEvents: 'all', cursor }}
        onPointerDown={e => { if (e.button === 0) { e.stopPropagation(); edit.onGrip(e, a.id, g) } }} />
    )
    if (a.kind === 'arc') {
      const g = a.geom as ArcGeom
      if (!g?.c) return null
      const c = mapPt(f, g.c)
      return <>
        <circle cx={c.x} cy={c.y} r={hw * 0.18} fill={SEL} />
        {grip(mapPt(f, arcStart(g)), 'arcS', 'crosshair')}
        {grip(mapPt(f, arcEnd(g)), 'arcE', 'crosshair')}
        {grip(mapPt(f, arcMid(g)), 'arcM', 'move')}
      </>
    }
    const g = a.geom as CircleGeom
    if (!g?.c) return null
    const c = mapPt(f, g.c)
    return <>
      <circle cx={c.x} cy={c.y} r={hw * 0.18} fill={SEL} />
      {grip(mapPt(f, arcPoint(g, 0)), 'rad', 'ew-resize')}
    </>
  }
  // B5 dims: angular = corner + both ray points + where the arc sits; radius / diameter
  // = where the text sits; arc length = a bar on the dim arc (in / out).
  if (a.kind === 'dim' && single && isSpecialDim(a.geom)) {
    const g = a.geom
    const down = (gr: AnnotGrip) => (e: React.PointerEvent) => { if (e.button === 0) { e.stopPropagation(); edit.onGrip(e, a.id, gr) } }
    const dot = (p: Pt, gr: AnnotGrip, key: string) => (
      <circle key={key} cx={p.x} cy={p.y} r={hw * 0.4} fill="#0f172a" stroke={SEL} strokeWidth={hw / 6}
        style={{ pointerEvents: 'all', cursor: 'move' }} onPointerDown={down(gr)} />
    )
    if (g.dt === 'angular') return <>
      {vertexGrips(a.id, [g.c, g.a, g.b].map(p => mapPt(f, p)), edit, false, false)}
      {dot(mapPt(f, g.at), 'dimAt', 'at')}
    </>
    if (g.dt === 'arclen') {
      const s = sweepOf(g.a0, g.a1)
      return dot(mapPt(f, arcPoint({ c: g.c, r: g.r + g.off }, g.a0 + s / 2)), 'offset', 'off')
    }
    return dot(mapPt(f, g.at), 'dimAt', 'at')
  }
  // Dim: its two measured points, and a bar grip at the text: click (or drag) it and the
  // line + text follow the cursor — in / out, text along the line — click to place.
  if (a.kind === 'dim' && single) {
    const g = a.geom as DimGeom
    if (!g?.p1 || !g?.p2) return null
    const l = dimLayout(g)
    const d1 = mapPt(f, l.d1), d2 = mapPt(f, l.d2), m = mapPt(f, dimTextPt(g))
    const ang = Math.atan2(d2.y - d1.y, d2.x - d1.x) * 180 / Math.PI
    return <>
      {vertexGrips(a.id, [mapPt(f, g.p1), mapPt(f, g.p2)], edit, false, false)}
      <rect x={m.x - hw * 0.7} y={m.y - hw * 0.25} width={hw * 1.4} height={hw * 0.5} rx={hw * 0.15}
        transform={`rotate(${ang} ${m.x} ${m.y})`} fill="#0f172a" stroke={SEL} strokeWidth={hw / 6}
        style={{ pointerEvents: 'all', cursor: 'move' }}
        onPointerDown={e => { if (e.button === 0) { e.stopPropagation(); edit.onGrip(e, a.id, 'offset') } }} />
    </>
  }
  // SK1: a freehand sketch has too many points for grips - it gets the dashed box below.
  if ((a.kind === 'line' || a.kind === 'cloud') && single && !(a.geom as LineGeom).freehand) {
    const g = a.geom as LineGeom
    const pts = (g.pts ?? []).map(p => mapPt(f, p))
    return vertexGrips(a.id, pts, edit, (a.kind === 'cloud' && !(a.geom as { open?: boolean }).open) || !!g.closed, true, g.bulges)
  }
  // Unrotated box / ellipse: a square grip on each corner of its frame. (Rotated ones
  // move and rotate only — resizing a turned box is left for later.)
  if ((a.kind === 'rect' || a.kind === 'ellipse') && single && !((a.geom as BoxGeom).rot)) {
    const c = boxCorners(a.geom as BoxGeom).map(p => mapPt(f, p))
    return <>
      <polygon points={ptsAttr(c)} {...line} />
      {c.map((p, i) => sideBar(a.id, i, p, c[(i + 1) % 4], edit, false))}
      {c.map((p, i) => (
        <rect key={i} x={p.x - hw * 0.4} y={p.y - hw * 0.4} width={hw * 0.8} height={hw * 0.8}
          fill="#0f172a" stroke={SEL} strokeWidth={hw / 6} style={{ pointerEvents: 'all', cursor: 'nwse-resize' }}
          onPointerDown={e => { if (e.button === 0) { e.stopPropagation(); edit.onGrip(e, a.id, `c${i}`) } }} />
      ))}
    </>
  }
  const pts = selectionPoints(a, f)
  if (!pts.length) return null
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y), m = hw / 2
  return <rect x={Math.min(...xs) - m} y={Math.min(...ys) - m}
    width={Math.max(...xs) - Math.min(...xs) + 2 * m} height={Math.max(...ys) - Math.min(...ys) + 2 * m} {...line} />
}

function selectionPoints(a: RoomAnnotation, f: AnnotFrame): Pt[] {
  switch (a.kind) {
    case 'line':    { const g = a.geom as LineGeom; return sampleBulged(g.pts ?? [], g.bulges, !!g.closed).map(p => mapPt(f, p)) }
    case 'cloud':   return ((a.geom as LineGeom).pts ?? []).map(p => mapPt(f, p))
    case 'rect':
    case 'ellipse': { const g = a.geom as BoxGeom; return [mapPt(f, g.a), mapPt(f, g.b)] }
    case 'dim':     {
      if (isSpecialDim(a.geom)) return specialDimPoints(a.geom).map(p => mapPt(f, p))
      const g = a.geom as DimGeom; const l = dimLayout(g); return [g.p1, g.p2, l.d1, l.d2].map(p => mapPt(f, p))
    }
    case 'arc':     return (a.geom as ArcGeom)?.c ? arcSample(a.geom as ArcGeom, 16).map(p => mapPt(f, p)) : []
    case 'circle':  { const g = a.geom as CircleGeom; return g?.c ? [mapPt(f, { x: g.c.x - g.r, y: g.c.y - g.r }), mapPt(f, { x: g.c.x + g.r, y: g.c.y + g.r })] : [] }
    default:        return []
  }
}

function strokeProps(s: ResolvedStyle, k: number, weight = s.weight, dash = s.dash, color = s.color) {
  const pat = dashPattern(dash, weight)
  return {
    stroke: color,
    strokeWidth: weight * k,
    strokeDasharray: pat.length ? pat.map(v => v * k).join(' ') : undefined,
    strokeLinecap: (dash === 'dotted' ? 'round' : 'butt') as 'round' | 'butt',
    strokeLinejoin: 'round' as const,
    fill: 'none',
  }
}

function shapeFill(s: ResolvedStyle): { fill: string; fillOpacity?: number } {
  if (s.fill === 'solid') return { fill: s.fillColor }
  if (s.fill === 'tint')  return { fill: s.fillColor, fillOpacity: s.fillOpacity }
  return { fill: 'none' }
}

/** Polyline with optional heads at each end; closed heads trim the line under them. */
function Arrowed({ pts, s, k, start, end, round }: { pts: Pt[]; s: ResolvedStyle; k: number; start: ArrowType; end: ArrowType; round?: boolean }) {
  if (pts.length < 2) return null
  const size = s.arrowSize * k
  const hs = arrowHead(pts[0], pts[1], start, size)
  const he = arrowHead(pts[pts.length - 1], pts[pts.length - 2], end, size)
  const line = [...pts]
  if (hs) line[0] = trimEnd(line[0], line[1], hs.trim)
  if (he) line[line.length - 1] = trimEnd(line[line.length - 1], line[line.length - 2], he.trim)
  const headProps = (h: { filled: boolean }) => ({
    fill: h.filled ? s.color : (s.bg === 'none' ? 'none' : '#ffffff'),
    stroke: s.color, strokeWidth: s.weight * k, strokeLinejoin: 'miter' as const,
  })
  return (
    <>
      <polyline points={line.map(p => `${p.x},${p.y}`).join(' ')} {...strokeProps(s, k)}
        {...(round && s.dash === 'solid' && !hs && !he ? { strokeLinecap: 'round' as const } : {})} />
      {hs && <path d={hs.d} {...headProps(hs)} />}
      {he && <path d={he.d} {...headProps(he)} />}
    </>
  )
}

function renderOne(a: RoomAnnotation, s: ResolvedStyle, f: AnnotFrame, k: number, textHidden = false): React.ReactNode {
  if (textHidden && a.kind !== 'text') return null
  switch (a.kind) {
    case 'text':    return <TextNote a={a} s={s} f={f} k={k} leaderOnly={textHidden} />
    case 'line': {
      const g = a.geom as LineGeom
      const pts = (g.pts ?? []).map(p => mapPt(f, p))
      // SK2: a sketch (handwriting) gets round pen-tip ends.
      if (!g.closed && !g.bulges?.some(Boolean)) return <Arrowed pts={pts} s={s} k={k} start={s.arrowStart} end={s.arrowEnd} round={!!g.freehand} />
      // Arcs (fillets) or a closed outline: one path; open ends still take arrowheads,
      // pointing along the first / last bit of the line.
      const smp = sampleBulged(g.pts ?? [], g.bulges, !!g.closed).map(p => mapPt(f, p))
      const size = s.arrowSize * k
      const hs = !g.closed && smp.length > 1 ? arrowHead(smp[0], smp[1], s.arrowStart, size) : null
      const he = !g.closed && smp.length > 1 ? arrowHead(smp[smp.length - 1], smp[smp.length - 2], s.arrowEnd, size) : null
      const head = (h: { d: string; filled: boolean }) => <path d={h.d} fill={h.filled ? s.color : 'none'} stroke={s.color} strokeWidth={s.weight * k} strokeLinejoin="miter" />
      return <>
        <path d={bulgedPath(pts, g.bulges, !!g.closed, f.flipY)} {...strokeProps(s, k)} {...(g.closed ? shapeFill(s) : {})} />
        {hs && head(hs)}
        {he && head(he)}
      </>
    }
    case 'rect':
    case 'ellipse': {
      const g = a.geom as BoxGeom
      const p = mapPt(f, g.a), q = mapPt(f, g.b)
      const cx = (p.x + q.x) / 2, cy = (p.y + q.y) / 2, w = Math.abs(q.x - p.x), h = Math.abs(q.y - p.y)
      const rot = mapRot(f, g.rot)
      const tf = rot ? `rotate(${rot} ${cx} ${cy})` : undefined
      const props = { ...strokeProps(s, k), ...shapeFill(s), transform: tf }
      return a.kind === 'rect'
        ? <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} {...props} />
        : <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} {...props} />
    }
    case 'cloud': {
      const cg = a.geom as CloudGeom
      const pts = (cg.pts ?? []).map(p => mapPt(f, p))
      // ER1: an erased piece is an open run; y-up frames mirror which side the bumps are on.
      const openArea = cg.open ? (cg.side ?? 1) * (f.flipY ? -1 : 1) : undefined
      return <path d={cloudPath(pts, Math.max(1, s.cloudBump) * k, openArea)} {...strokeProps(s, k)} {...(cg.open ? { fill: 'none' } : shapeFill(s))} />
    }
    case 'dim':     return <ManualDim a={a} s={s} f={f} k={k} />
    case 'arc': {
      const g = a.geom as ArcGeom
      if (!g?.c) return null
      return <ArcShape g={g} s={s} f={f} k={k} />
    }
    case 'circle': {
      const g = a.geom as CircleGeom
      if (!g?.c) return null
      const c = mapPt(f, g.c)
      return <circle cx={c.x} cy={c.y} r={g.r * f.s} {...strokeProps(s, k)} {...shapeFill(s)} />
    }
  }
}

/** Arc stroke + optional heads at its ends, pointing along the arc. */
function ArcShape({ g, s, f, k }: { g: ArcGeom; s: ResolvedStyle; f: AnnotFrame; k: number }) {
  const sw = sweepOf(g.a0, g.a1)
  const step = Math.min(sw * 0.1, 3)
  const size = s.arrowSize * k
  const hs = arrowHead(mapPt(f, arcStart(g)), mapPt(f, arcPoint(g, g.a0 + step)), s.arrowStart, size)
  const he = arrowHead(mapPt(f, arcEnd(g)), mapPt(f, arcPoint(g, g.a1 - step)), s.arrowEnd, size)
  const head = (h: { d: string; filled: boolean }) => (
    <path d={h.d} fill={h.filled ? s.color : 'none'} stroke={s.color} strokeWidth={s.weight * k} strokeLinejoin="miter" />
  )
  return <>
    <path d={arcSvgPath(f, g)} {...strokeProps(s, k)} />
    {hs && head(hs)}
    {he && head(he)}
  </>
}

function TextNote({ a, s, f, k, leaderOnly }: { a: RoomAnnotation; s: ResolvedStyle; f: AnnotFrame; k: number; leaderOnly?: boolean }) {
  const g = a.geom as TextGeom
  if (!g?.at) return null
  // Layout in paper mm, then scale the whole block by k.
  const block = layoutText(a.text ?? '', s.size, { bold: s.bold, lineSpacing: s.lineSpacing, width: g.width, height: g.height })
  const at = mapPt(f, g.at)
  const rot = mapRot(f, g.rot)
  const pad = s.bg !== 'none' || s.border !== 'none' ? s.bgPad : 0
  const anchor = s.align === 'center' ? 'middle' : s.align === 'right' ? 'end' : 'start'
  const tx = s.align === 'center' ? block.w / 2 : s.align === 'right' ? block.w : 0

  // Leader: tip (arrowStart) → … → last point → nearer side of the block.
  let leader: React.ReactNode = null
  if (g.leader?.length) {
    const lp = g.leader.map(p => mapPt(f, p))
    const toLocal = (p: Pt) => rotatePt({ x: (p.x - at.x) / k, y: (p.y - at.y) / k }, -rot)
    const attachL = leaderAttachLocal(block, pad, toLocal(lp[lp.length - 1]))
    const r = rotatePt(attachL, rot)
    const attach = { x: at.x + r.x * k, y: at.y + r.y * k }
    leader = <Arrowed pts={[...lp, attach]} s={s} k={k} start={s.arrowStart} end="none" />
  }

  const bgFill = s.bg === 'mask' ? '#ffffff' : s.bg === 'solid' ? s.bgColor : null
  const boxW = block.w + 2 * pad, boxH = block.h + 2 * pad
  if (leaderOnly) return leader
  return (
    <>
      {leader}
      <g transform={`translate(${at.x} ${at.y})${rot ? ` rotate(${rot})` : ''} scale(${k})`}>
        {bgFill && <rect x={-pad} y={-pad} width={boxW} height={boxH} fill={bgFill}
          rx={s.border === 'round' ? s.size * 0.5 : undefined} />}
        {s.border !== 'none' && <rect x={-pad} y={-pad} width={boxW} height={boxH}
          rx={s.border === 'round' ? s.size * 0.5 : undefined}
          {...strokeProps(s, 1, s.borderWeight, s.borderDash, s.borderColor)} />}
        <text fontFamily={FONT} fontSize={s.size} fill={s.color} textAnchor={anchor}
          fontWeight={s.bold ? 700 : 400} fontStyle={s.italic ? 'italic' : undefined}
          textDecoration={s.underline ? 'underline' : undefined}>
          {block.lines.map((line, i) => (
            <tspan key={i} x={tx} y={block.baselines[i]}>{line || ' '}</tspan>
          ))}
        </text>
      </g>
    </>
  )
}

/** Hit outline for a B5 dim (the drawn arc / leader). */
function specialDimHitPts(g: SpecialDim): Pt[] {
  switch (g.dt) {
    case 'angular': { const s = angularSector(g); return arcSample({ c: g.c, r: s.r, a0: s.a0, a1: s.a1 }, 16) }
    case 'radius':  return [g.c, g.at]
    case 'diameter': { const d = angOf(g.c, g.at); return [arcPoint(g, d + 180), arcPoint(g, d), g.at] }
    case 'arclen':  return arcSample({ c: g.c, r: g.r + g.off, a0: g.a0, a1: g.a1 }, 16)
  }
}

/** Angular / radius / diameter / arc-length dims (B5). Ticks read badly on these, so a
 *  tick end draws as a closed arrow. */
function SpecialDimShape({ g, a, s, f, k }: { g: SpecialDim; a: RoomAnnotation; s: ResolvedStyle; f: AnnotFrame; k: number }) {
  const text = specialDimText(g, a.text)
  const size = s.arrowSize * k, fs = s.size * k
  const endType = (t: ArrowType): ArrowType => t === 'tick' ? 'closed' : t
  const head = (h: { d: string; filled: boolean } | null, key: string) => h &&
    <path key={key} d={h.d} fill={h.filled ? s.color : 'none'} stroke={s.color} strokeWidth={s.weight * k} strokeLinejoin="miter" />
  const line = (p: Pt, q: Pt, key: string) => <line key={key} x1={p.x} y1={p.y} x2={q.x} y2={q.y} {...strokeProps(s, k, s.weight, 'solid')} />
  const label = (at: Pt, ang: number, anchor: 'start' | 'middle' | 'end') => (
    <text transform={`translate(${at.x} ${at.y}) rotate(${ang})`} y={-0.8 * k} fontFamily={FONT} fontSize={fs}
      fill={s.color} textAnchor={anchor} fontWeight={s.bold ? 700 : 400}>{text}</text>
  )
  /** An arc (frame) with heads at both ends pointing along it, text at its middle. */
  const dimArc = (arc: ArcGeom) => {
    const sw = sweepOf(arc.a0, arc.a1), step = Math.min(sw * 0.15, 4)
    const e0 = mapPt(f, arcPoint(arc, arc.a0)), e1 = mapPt(f, arcPoint(arc, arc.a1))
    const mid = arcPoint(arc, arc.a0 + sw / 2)
    const out = mapPt(f, arcPoint({ c: arc.c, r: arc.r + 1.2 * s.size * k / f.s }, arc.a0 + sw / 2))
    const tan = readableAngle(mapPt(f, arcPoint(arc, arc.a0 + sw / 2 - 1)), mapPt(f, arcPoint(arc, arc.a0 + sw / 2 + 1)))
    void mid
    return <>
      <path d={arcSvgPath(f, arc)} {...strokeProps(s, k, s.weight, 'solid')} />
      {head(arrowHead(e0, mapPt(f, arcPoint(arc, arc.a0 + step)), endType(s.arrowStart), size), 'h0')}
      {head(arrowHead(e1, mapPt(f, arcPoint(arc, arc.a1 - step)), endType(s.arrowEnd), size), 'h1')}
      {label(out, tan, 'middle')}
    </>
  }
  /** Extension line along direction `deg` from `from` out to radius r (gap + overshoot). */
  const ext = (deg: number, from: Pt, r: number, key: string) => {
    const d0 = len2(from, g.c), gap = 1 * k / f.s, over = 1.5 * k / f.s
    if (r <= d0 + gap) return null
    return line(mapPt(f, arcPoint({ c: g.c, r: d0 + gap }, deg)), mapPt(f, arcPoint({ c: g.c, r: r + over }, deg)), key)
  }
  switch (g.dt) {
    case 'angular': {
      const sec = angularSector(g)
      const rayPt = (deg: number) => {
        const near = (p: Pt) => Math.abs((((angOf(g.c, p) - deg) % 360) + 540) % 360 - 180) < 0.5
        return near(g.a) ? g.a : near(g.b) ? g.b : g.c
      }
      return <>
        {ext(sec.a0, rayPt(sec.a0), sec.r, 'x0')}
        {ext(sec.a1, rayPt(sec.a1), sec.r, 'x1')}
        {dimArc({ c: g.c, r: sec.r, a0: sec.a0, a1: sec.a1 })}
      </>
    }
    case 'arclen': {
      const R = g.r + g.off
      return <>
        {ext(g.a0, arcPoint(g, g.a0), R, 'x0')}
        {ext(g.a1, arcPoint(g, g.a1), R, 'x1')}
        {dimArc({ c: g.c, r: R, a0: g.a0, a1: g.a1 })}
      </>
    }
    case 'radius':
    case 'diameter': {
      const deg = angOf(g.c, g.at), outside = len2(g.at, g.c) > g.r
      const e1 = arcPoint(g, deg), e2 = arcPoint(g, deg + 180)
      const from = g.dt === 'radius' ? g.c : e2
      const to = outside ? g.at : e1
      const at = mapPt(f, g.at), right = at.x >= mapPt(f, g.c).x
      return <>
        {line(mapPt(f, from), mapPt(f, to), 'l')}
        {head(arrowHead(mapPt(f, e1), mapPt(f, g.c), endType(s.arrowEnd), size), 'h1')}
        {g.dt === 'diameter' && head(arrowHead(mapPt(f, e2), mapPt(f, g.c), endType(s.arrowStart), size), 'h0')}
        {outside && line(at, { x: at.x + (right ? 1 : -1) * 3 * k, y: at.y }, 'tail')}
        {label({ x: at.x + (right ? 1 : -1) * 3.5 * k, y: at.y + 0.8 * k + fs * 0.35 }, 0, right ? 'start' : 'end')}
      </>
    }
  }
}

const len2 = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y)

function ManualDim({ a, s, f, k }: { a: RoomAnnotation; s: ResolvedStyle; f: AnnotFrame; k: number }) {
  if (isSpecialDim(a.geom)) return <SpecialDimShape g={a.geom} a={a} s={s} f={f} k={k} />
  const g = a.geom as DimGeom
  if (!g?.p1 || !g?.p2) return null
  const l = dimLayout(g)
  const p1 = mapPt(f, g.p1), p2 = mapPt(f, g.p2), d1 = mapPt(f, l.d1), d2 = mapPt(f, l.d2)
  // Extension lines: a 1mm gap off the measured point, 1.5mm past the dim line (paper).
  const ext = (p: Pt, d: Pt) => {
    const v = { x: d.x - p.x, y: d.y - p.y }, L = Math.hypot(v.x, v.y)
    if (L < 1e-6) return null
    const u = { x: v.x / L, y: v.y / L }, gap = Math.min(1 * k, L), over = 1.5 * k
    return <line x1={p.x + u.x * gap} y1={p.y + u.y * gap} x2={d.x + u.x * over} y2={d.y + u.y * over}
      {...strokeProps(s, k, s.weight * 0.8, 'solid')} />
  }
  // Text at DimGeom.tx along the line (centred by default); moved past an end, the
  // dim line runs on out under it.
  const mid = mapPt(f, dimTextPt(g)), t = g.tx ?? 0.5
  const ang = readableAngle(d1, d2)
  const tail = t < 0 ? d1 : t > 1 ? d2 : null
  return (
    <>
      {ext(p1, d1)}
      {ext(p2, d2)}
      <Arrowed pts={[d1, d2]} s={{ ...s, dash: 'solid' }} k={k} start={s.arrowStart} end={s.arrowEnd} />
      {tail && <line x1={tail.x} y1={tail.y} x2={mid.x} y2={mid.y} {...strokeProps(s, k, s.weight, 'solid')} />}
      <text transform={`translate(${mid.x} ${mid.y}) rotate(${ang})`} y={-0.8 * k}
        fontFamily={FONT} fontSize={s.size * k} fill={s.color} textAnchor="middle"
        fontWeight={s.bold ? 700 : 400}>
        {dimText(l.value, a.text)}
      </text>
    </>
  )
}
