'use client'

import SliderShapesSVG from '@/src/components/svg/SliderShapesSVG'
import { useState, useEffect, useRef, useMemo } from 'react'
import CabinetFixturesOverlay from './CabinetFixturesOverlay'
import type { LocalFixtureBox } from '@/src/lib/cabinetContents'
import { zoneKey, isShapedPanelKey } from '@/src/lib/cabinetShape/partKeys'
import type { CabinetInstance } from '@/src/lib/types'
import type { ResolvedCabinet, ResolvedCasePart, ResolvedToekickPart, ResolvedInternalPart, ResolvedFaceZone, ResolvedDrawerBoxPart, ResolvedDrawerSlide, ResolvedDrawerStack } from '@/src/lib/resolver/types'
import type { PartMeta } from '@/src/components/three/PartViewer'
import type { CabinetCustomPart, PartLabels, PartComments } from './canvasDB'
import { customExtents, customPanelKind, customRotOv } from '@/src/lib/customPartBox'
import { wheelZoomFactor } from '@/src/lib/wheelZoom'
import type { PartPosOverrides, ShapeOverrides } from './canvasDB'
import { buildPartSolids, prismOutline, type View2D } from '@/src/lib/partSolids'
import {
  C_INT, C_WALL, C_STROKE, C_PANEL, C_FACE,
  RC,
  dimH, dimV, viewLabel,
  elevRect, tkElevRect, zoneElevRect, shelfElevRect, intElevRect,
  topRect, tkTopRect, shelfTopRect, zoneTopRect, intTopRect,
  sideRect, tkSideRect, shelfSideRect, zoneSideRect, intSideRect,
  dbElevRect, dbTopRect, dbSideRect,
  slideElevRect, slideTopRect, slideSideRect,
  svgCaseMeta, svgTkMeta, svgIntMeta, svgZoneMeta, svgDbMeta, svgSlideMeta, svgInternalSlideMeta,
  svgHitParts, partIdColor, DrillOverlay, SlideDrillOverlay,
  PartShape, SlideShape, paletteRC, EdgeTapeSVG, caseBox, tkBox3, intBox3, zoneBox3, dbBox3, slideBox3,
  doorProfileSvg, DoorPaneSectionSvg, DoorInsertElevSvg, addInsertMetas,
} from './cabinetEditSvgHelpers'
import type { EbByMatId } from './useMaterialColours'
import { useViewBoxPinch } from './usePinchZoom'
import { cabinetSeamDrills, orientSeamDrills, caseBoxByKey, type DrillAxis } from '@/src/lib/jointDrilling'
import { cabinetSlideDrills } from '@/src/lib/slideDrilling'
import { cabinetHingeDrills } from '@/src/lib/resolver/resolveHinges'
import { useSlideTriangles, triKey, modelSilhouetteOutline } from '@/src/lib/slideSilhouette'
import { railBlockEnds, railBlockToCab, RAIL_BLOCK_MODEL_URL } from '@/src/lib/resolver/railBlocks'
import { hingePlacement, hingeSilhouetteOutline, hingeSilhouetteSnapPoints } from '@/src/lib/hingeSilhouette'
import { useMeasure, MeasureOverlay, rectCorners, type MPt } from './cabinetMeasure'
import { useHandOpMarkers, HandOpMarkersSVG } from './HandOpMarkers'
import { handleShapes, sharknoseProfile, sharknoseTapeBand, sharknoseTopLine } from '@/src/lib/handleGeometry'
import { markerHoleShapes } from '@/src/lib/resolver/resolveDrawerMarkers'
import { bifoldHoleShapes, bifoldTracks, trackProfile } from '@/src/lib/resolver/resolveBifold'
import { HandleElevSVG, SharknoseLinesSVG, DrawerMarkersSVG } from './HandleSVG'
import { binOutlines } from '@/src/lib/binGeometry'
import { roundMm } from '@/src/lib/format'
import { normaliseSplit } from '@/src/lib/cabinetSplit'
import { PartHideTicks } from '@/src/components/PartHideTicks'
import { hingeEdgeLine } from '@/src/lib/doorChevron'

// Hinge cup/plate drill marker colour (distinct from amber slide drills).
const HINGE_DRILL_COL = '#a855f7'   // violet-500

// Fallback approximation constants (used when resolver data not available)
const PT   = 18
const BT   = 9
const FF   = 22
const FFS  = 38
const FFR  = 44
const TKH  = 150
const L = 130
const T = 100
const R = 80
const B = 70

const SEL_STROKE = '#f59e0b'

// Edge-tape display spec (colour + thickness in mm) for a part material: null
// (no tape drawn) when no edgeband spec is known — mirrors the 3D view's ebFor(),
// including its colour fallback and 1mm thickness floor.
const EB_FALLBACK = '#c8b89a'
function ebColor(ebByMatId: EbByMatId | undefined, matId: string): { color: string; t: number } | null {
  const spec = ebByMatId?.[matId]
  return spec ? { color: spec.color ?? EB_FALLBACK, t: Math.max(spec.thickness ?? 1, 1) } : null
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function applyOv<T extends { X: number; Y: number; Z: number }>(p: T, id: string, overrides: PartPosOverrides | undefined): T {
  const ov = overrides?.[id]
  return ov ? { ...p, X: p.X + ov.ox, Y: p.Y + ov.oy, Z: p.Z + ov.oz } : p
}

// True shapes (src/lib/partSolids, same solids as the 3D view + cabinet sheets):
// id → SVG path of a shaped or turned part's outline in this view (real outline
// + holes face-on, else its silhouette); null = its rect is already true.
function useTrueShapes(rp: ResolvedCabinet, partOverrides: PartPosOverrides | undefined, shapeOverrides: ShapeOverrides | undefined,
  view: View2D, map: (u: number, v: number) => { x: number; y: number }) {
  const solids = useMemo(() => buildPartSolids(rp, partOverrides, shapeOverrides), [rp, partOverrides, shapeOverrides])
  return (id: string): string | null => {
    const sol = solids.get(id)
    if (!sol?.special) return null
    const o = prismOutline(sol.prism, view)
    return [o.outer, ...o.holes].filter(l => l.length > 2)
      .map(l => 'M' + l.map(q => { const p = map(q.x, q.y); return `${p.x.toFixed(2)} ${p.y.toFixed(2)}` }).join('L') + 'Z').join('')
  }
}

function svgCustomMeta(p: CabinetCustomPart): PartMeta {
  const { ex, ey, ez } = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz))
  return {
    id: `custom_${p.id}`,
    label: p.name ?? 'Custom Part',
    w: ex, h: ey, d: ez,
    thickness: p.dz,
    edge: { top: p.edge_top, bottom: p.edge_bottom, left: p.edge_left, right: p.edge_right },
    panelKind: customPanelKind(p.orientation),
    // Front-standing customs match the face-zone frame (DX=width, DY=length).
    dxIsWidth: p.orientation === 'front' || undefined,
    x: p.x, y: p.y, z: p.z,
  }
}

// ── Part picker ───────────────────────────────────────────────────────────────

// Pull-out bin outline (z_bin_cabinet) in an editor view — dashed, not
// selectable (the bin is hardware; its rails carry no part of their own).
function binSvg(stack: ResolvedDrawerStack, view: 'front' | 'side' | 'top',
  project: (h: number, v: number) => { x: number; y: number }, key: string) {
  return binOutlines(stack, view).map((o, j) => (
    <polygon key={`${key}_${j}`} points={o.pts.map(([h, v]) => { const p = project(h, v); return `${p.x},${p.y}` }).join(' ')}
      fill={o.kind === 'bin' ? RC.slide.fill : 'none'} fillOpacity={0.25} stroke={RC.slide.stroke} strokeWidth={0.5}
      strokeDasharray="3 2" style={{ pointerEvents: 'none' }} />
  ))
}

export function PartPickerMenu({ parts, clientX, clientY, onPick, onClose }: {
  parts: PartMeta[]; clientX: number; clientY: number
  onPick: (part: PartMeta) => void; onClose: () => void
}) {
  useEffect(() => {
    const handler = () => onClose()
    const t = setTimeout(() => window.addEventListener('click', handler), 10)
    return () => { clearTimeout(t); window.removeEventListener('click', handler) }
  }, [onClose])

  const menuH = parts.length * 30 + 44
  const top  = Math.min(clientY + 6, window.innerHeight - menuH - 8)
  const left = Math.min(clientX + 6, window.innerWidth  - 200)

  return (
    <div
      className="fixed z-[70] bg-gray-800 border border-gray-600 rounded-lg shadow-2xl overflow-hidden"
      style={{ top, left, minWidth: 180 }}
      onClick={e => e.stopPropagation()}
    >
      <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-gray-500 border-b border-gray-700 bg-gray-900/60">
        {parts.length} parts here — pick one
      </div>
      {parts.map(p => (
        <button
          key={p.id}
          className="w-full text-left px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-700 hover:text-white flex items-center gap-2"
          onClick={() => onPick(p)}
        >
          <span className="w-2 h-2 rounded-full flex-none" style={{ background: partIdColor(p.id) }} />
          <span className="flex-1 truncate">{p.label}</span>
          {p.detail && <span className="text-gray-500 text-[10px] shrink-0">{p.detail.split(' · ')[0]}</span>}
        </button>
      ))}
    </div>
  )
}

// ── Part context menu ─────────────────────────────────────────────────────────

export type PartContextAction = 'edit' | 'rename' | 'comment' | 'delete'

export function PartContextMenu({ part, clientX, clientY, isCustom, existingComment, onAction, onClose }: {
  part: PartMeta
  clientX: number
  clientY: number
  isCustom: boolean
  existingComment?: string
  onAction: (action: PartContextAction, value?: string) => void
  onClose: () => void
}) {
  const [mode, setMode] = useState<null | 'rename' | 'comment'>(null)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (mode) return
      onClose()
    }
    const t = setTimeout(() => window.addEventListener('click', handler), 10)
    return () => { clearTimeout(t); window.removeEventListener('click', handler) }
  }, [mode, onClose])

  function startRename() { setDraft(part.label); setMode('rename') }
  function startComment() { setDraft(existingComment ?? ''); setMode('comment') }

  function commitRename() {
    const v = draft.trim()
    if (v && v !== part.label) onAction('rename', v)
    else onClose()
  }

  function commitComment() {
    onAction('comment', draft)
    onClose()
  }

  const menuW = 192
  const menuH = mode ? 120 : (isCustom ? 163 : 133) + 52   // + hide ticks row
  const top  = Math.min(clientY + 6, window.innerHeight - menuH - 8)
  const left = Math.min(clientX + 6, window.innerWidth  - menuW - 8)

  return (
    <div
      className="fixed z-[70] bg-gray-800 border border-gray-600 rounded-lg shadow-2xl overflow-hidden"
      style={{ top, left, width: menuW }}
      onClick={e => e.stopPropagation()}
    >
      <div className="px-3 py-2 border-b border-gray-700 bg-gray-900/60 flex items-center gap-2">
        <span className="w-2 h-2 rounded-full flex-none" style={{ background: partIdColor(part.id) }} />
        <span className="text-[11px] text-gray-300 truncate font-medium">{part.label}</span>
      </div>

      {mode === 'rename' && (
        <div className="px-3 py-2 space-y-1.5">
          <span className="text-[10px] text-gray-500">New name</span>
          <input
            autoFocus
            type="text"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') onClose() }}
            className="w-full bg-gray-900 border border-blue-500 rounded px-2 py-1 text-xs text-white focus:outline-none"
          />
          <div className="flex gap-1.5 pt-0.5">
            <button onClick={commitRename} className="flex-1 px-2 py-1 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded transition-colors">Save</button>
            <button onClick={onClose} className="px-2 py-1 text-gray-400 hover:text-white text-xs transition-colors">Cancel</button>
          </div>
        </div>
      )}

      {mode === 'comment' && (
        <div className="px-3 py-2 space-y-1.5">
          <span className="text-[10px] text-gray-500">Comment (blank to clear)</span>
          <textarea
            autoFocus
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Escape') onClose() }}
            rows={3}
            className="w-full bg-gray-900 border border-amber-500/60 rounded px-2 py-1 text-xs text-white focus:outline-none resize-none"
          />
          <div className="flex gap-1.5 pt-0.5">
            <button onClick={commitComment} className="flex-1 px-2 py-1 bg-amber-600 hover:bg-amber-500 text-white text-xs rounded transition-colors">Save</button>
            <button onClick={onClose} className="px-2 py-1 text-gray-400 hover:text-white text-xs transition-colors">Cancel</button>
          </div>
        </div>
      )}

      {!mode && (
        <>
          <button onClick={() => { onAction('edit'); onClose() }}
            className="w-full text-left px-3 py-2 text-xs text-blue-300 hover:bg-gray-700 hover:text-blue-200 flex items-center gap-2.5 border-b border-gray-700">
            <span>🔧</span> Edit part
          </button>
          <button onClick={startRename}
            className="w-full text-left px-3 py-2 text-xs text-gray-300 hover:bg-gray-700 hover:text-white flex items-center gap-2.5">
            <span className="text-gray-500">✎</span> Rename part
          </button>
          <button onClick={startComment}
            className="w-full text-left px-3 py-2 text-xs text-gray-300 hover:bg-gray-700 hover:text-white flex items-center gap-2.5">
            <span className="text-gray-500">💬</span>
            {existingComment ? 'Edit comment' : 'Add comment'}
          </button>
          <PartHideTicks partId={part.id} className="px-3 py-2 border-t border-gray-700" />
          {isCustom && (
            <button
              onClick={() => { onAction('delete'); onClose() }}
              className="w-full text-left px-3 py-2 text-xs text-red-400 hover:bg-red-900/40 hover:text-red-300 flex items-center gap-2.5 border-t border-gray-700"
            >
              <span>✕</span> Delete part
            </button>
          )}
          {!isCustom && (
            <div className="px-3 py-2 text-[10px] text-gray-600 border-t border-gray-700 italic">
              Resolved parts cannot be deleted
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ── Origin marker ─────────────────────────────────────────────────────────────

function OriginMarker({ sx, sy, hLabel, vLabel, vUp = true }: {
  sx: number; sy: number; hLabel: string; vLabel: string; vUp?: boolean
}) {
  const arm = 28, r = 3.5, col = '#f59e0b', fs = 18
  const vy = vUp ? -arm : arm
  return (
    <g style={{ pointerEvents: 'none' }}>
      <line x1={sx} y1={sy} x2={sx + arm} y2={sy} stroke={col} strokeWidth={1.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <line x1={sx} y1={sy} x2={sx} y2={sy + vy} stroke={col} strokeWidth={1.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={sx} cy={sy} r={r} fill={col} stroke="#0f172a" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <text x={sx + arm + 4} y={sy} dominantBaseline="central" fontSize={fs} fill={col} fontFamily="system-ui,sans-serif">{hLabel}</text>
      <text x={sx} y={sy + vy + (vUp ? -4 : 4)} textAnchor="middle" dominantBaseline={vUp ? 'auto' : 'hanging'} fontSize={fs} fill={col} fontFamily="system-ui,sans-serif">{vLabel}</text>
    </g>
  )
}

// ── Wheel-zoom hook ───────────────────────────────────────────────────────────

// `zoomOut` (default 1 = fit exactly) starts the view a little more zoomed out so
// edge dimension chains aren't clipped — e.g. 1.2 leaves ~10% margin each side.
export function useSvgZoom(initW: number, initH: number, zoomOut = 1, pad = 0) {
  // `zoomOut` scales the framing proportionally; `pad` adds an absolute margin (in
  // user units) on top — used by the Part Editor so overall-dimension annotations
  // have room even in the thin Top/Side views where one extent is just thickness.
  const w0 = initW * zoomOut + pad * 2, h0 = initH * zoomOut + pad * 2
  const x0 = -(w0 - initW) / 2, y0 = -(h0 - initH) / 2
  const initRef = useRef({ w: w0, h: h0 })
  const vbRef   = useRef({ x: x0, y: y0, w: w0, h: h0 })
  const [vb, setVb] = useState({ x: x0, y: y0, w: w0, h: h0 })
  const svgRef  = useRef<SVGSVGElement>(null)

  // Track the SVG's on-screen size so overlay glyphs (measure readout etc.) can be
  // sized in real screen pixels regardless of the cabinet's aspect ratio. A tall
  // cupboard letterboxes to fit height, shrinking the on-screen scale; without this
  // the measure text/line — sized from vb.w alone — would render far too small.
  const [boxPx, setBoxPx] = useState({ w: initW, h: initH })
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const update = () => {
      const r = el.getBoundingClientRect()
      if (r.width && r.height) setBoxPx({ w: r.width, h: r.height })
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // Convert through the SVG's actual screen transform rather than treating the
      // whole element as content. preserveAspectRatio="meet" can letterbox the
      // viewBox, so element-relative fractions make the zoom drift away from the
      // cursor for tall/wide drawings (including Part Editor ortho views).
      const ctm = el.getScreenCTM()
      if (!ctm) return
      const cursor = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
      const { x, y, w, h } = vbRef.current
      const factor = 1 / wheelZoomFactor(e)   // viewBox: larger = zoomed out
      const fx = (cursor.x - x) / w
      const fy = (cursor.y - y) / h
      const newW = Math.max(initRef.current.w / 30, Math.min(initRef.current.w * 4, w * factor))
      const newH = h * (newW / w)
      const next = { x: cursor.x - fx * newW, y: cursor.y - fy * newH, w: newW, h: newH }
      vbRef.current = next
      setVb({ ...next })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  useViewBoxPinch(svgRef, vbRef, setVb, w0 / 30, w0 * 4)

  // px-per-mm of the rendered content (preserveAspectRatio="meet" → min of the two).
  // `unit` = mm per ~1 screen-px, so MeasureOverlay's `n * unit` constants come out
  // at a constant on-screen size whatever the cabinet's proportions or zoom level.
  const pxPerUnit = Math.min(boxPx.w / vb.w, boxPx.h / vb.h) || 1
  const unit = 1 / pxPerUnit
  return { svgRef, viewBox: `${vb.x} ${vb.y} ${vb.w} ${vb.h}`, vb, initW: initRef.current.w, unit }
}

// ── Hinge silhouettes ──────────────────────────────────────────────────────────
// Projects each door hinge's combined GLB onto the current view, exactly like the
// drawer-slide silhouettes. Loads the model triangles on demand; renders nothing
// (the cup/plate drill markers still show) until the model resolves.
function HingeShapes({ rp, project }: {
  rp: ResolvedCabinet
  project: (x: number, y: number, z: number) => { x: number; y: number }
}) {
  const hinges = (rp.hinge_instances ?? []).filter(h => h.model_url || h.plate_model_url)
  // Load every distinct hinge + plate GLB used on this cabinet.
  const refs = useMemo(() => {
    const urls = new Set<string>()
    for (const h of hinges) { if (h.model_url) urls.add(h.model_url); if (h.plate_model_url) urls.add(h.plate_model_url) }
    return [...urls].map(u => ({ model_url: u, model_format: 'glb' as const }))
  }, [hinges])
  const triMap = useSlideTriangles(refs)
  const zoneByKey = useMemo(() => {
    const m = new Map<string, ResolvedFaceZone>()
    for (const z of rp.face_zones) if (z.face_type === 'door') m.set(`${z.row_index}_${z.col_index}`, z)
    return m
  }, [rp.face_zones])

  return (
    <g style={{ pointerEvents: 'none' }}>
      {hinges.flatMap((h, i) => {
        const z = zoneByKey.get(`${h.row_index}_${h.col_index}`)
        if (!z || (z.hinge_side !== 'left' && z.hinge_side !== 'right')) return []
        const pl = hingePlacement(h, { x: z.X, y: z.Y, z: z.Z, w: z.DX, d: z.DZ }, z.hinge_side)
        // The plate gets its nudge offset (matches the 3D placement).
        // Plate nudge: X flips with the mirror (matches the 3D placement); Y/Z don't.
        const platePl = { ...pl, oX: pl.oX + (pl.mirror ? 1 : -1) * h.plate_anchor_x, oY: pl.oY + h.plate_anchor_y, oZ: pl.oZ + h.plate_anchor_z }
        // Outline the hinge body AND its plate (separate GLB or combined), both
        // at the same bore-centre anchor so they sit together.
        return [h.model_url, h.plate_model_url].flatMap((url, k) => {
          if (!url) return []
          const tris = triMap.get(`glb:${url}`)
          if (!tris || !tris.length) return []
          const d = hingeSilhouetteOutline(tris, k === 1 ? platePl : pl, project)
          if (!d) return []
          return [<path key={`${i}-${k}`} d={d} fill="none" stroke="#8b919b" strokeWidth={0.5}
            strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />]
        })
      })}
    </g>
  )
}

// ── Knock-in blocks (z_handles D20) ───────────────────────────────────────────
// The Furnware CCP block at each finger-rail block hole, outlined from its GLB
// like the hinges (same placement as the 3D RailBlockModel). Nothing until the
// model loads; none on a rail fixed by an on-edge front rail.
const RAIL_BLOCK_REFS = [{ model_url: RAIL_BLOCK_MODEL_URL, model_format: 'glb' as const }]
function RailBlockShapes({ rp, project }: {
  rp: ResolvedCabinet
  project: (x: number, y: number, z: number) => { x: number; y: number }
}) {
  const ends = useMemo(() => railBlockEnds(rp.case_parts, rp.internal_parts), [rp])
  const triMap = useSlideTriangles(ends.length ? RAIL_BLOCK_REFS : [])
  const tris = triMap.get(`glb:${RAIL_BLOCK_MODEL_URL}`)
  if (!tris?.length) return null
  return (
    <g style={{ pointerEvents: 'none' }}>
      {ends.map(e => {
        const d = modelSilhouetteOutline(tris, railBlockToCab(e), project, 60)
        return d ? <path key={`${e.railKey}_${e.panelKey}`} d={d} fill="none" stroke="#d1d5db" strokeWidth={0.6}
          strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /> : null
      })}
    </g>
  )
}

// Sliding bi-fold tracks (z_bifold_slide): the end profile at each end of the
// track, joined along its length, projected into this view.
function BifoldTrackShapes({ rp, project }: {
  rp: ResolvedCabinet
  project: (x: number, y: number, z: number) => { x: number; y: number }
}) {
  const tracks = useMemo(() => bifoldTracks(rp), [rp])
  if (!tracks.length) return null
  return (
    <g style={{ pointerEvents: 'none' }}>
      {tracks.map(t => {
        const prof = trackProfile(t)
        const [a, b] = [t.x, t.x + t.dx].map(x => prof.map(p => project(x, p.y, p.z)))
        const d = [a, b].map(e => 'M' + e.map(q => `${q.x},${q.y}`).join('L') + 'Z').join('')
          + a.map((q, i) => `M${q.x},${q.y}L${b[i].x},${b[i].y}`).join('')
        return <path key={t.which} d={d} fill="none" stroke="#d1d5db" strokeWidth={0.6}
          strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      })}
    </g>
  )
}

// Distinct hinge + plate GLB refs used on a cabinet — for loading their tris in
// the parent view (so the measure tool can snap to the hinge / plate bodies).
function hingeModelRefs(rp: ResolvedCabinet) {
  const urls = new Set<string>()
  for (const h of rp.hinge_instances ?? []) { if (h.model_url) urls.add(h.model_url); if (h.plate_model_url) urls.add(h.plate_model_url) }
  return [...urls].map(u => ({ model_url: u, model_format: 'glb' as const }))
}

// Measure snap points for every door hinge + its plate, projected into the
// current view. Mirrors HingeShapes' placement so the snaps land on the drawn
// outline. Returns nothing for a hinge whose GLB hasn't loaded yet.
function hingeSnapPts(
  rp: ResolvedCabinet,
  triMap: Map<string, Float32Array>,
  project: (x: number, y: number, z: number) => { x: number; y: number },
): MPt[] {
  const zoneByKey = new Map<string, ResolvedFaceZone>()
  for (const z of rp.face_zones) if (z.face_type === 'door') zoneByKey.set(zoneKey(z), z)
  const out: MPt[] = []
  for (const h of rp.hinge_instances ?? []) {
    const z = zoneByKey.get(zoneKey(h))
    // Turned facet doors: model silhouettes are zone-frame — not projected yet (3c).
    if (!z || h.turn || (z.hinge_side !== 'left' && z.hinge_side !== 'right')) continue
    const pl = hingePlacement(h, { x: z.X, y: z.Y, z: z.Z, w: z.DX, d: z.DZ }, z.hinge_side)
    const platePl = { ...pl, oX: pl.oX + h.plate_anchor_x, oY: pl.oY + h.plate_anchor_y, oZ: pl.oZ + h.plate_anchor_z }
    for (const [url, p] of [[h.model_url, pl], [h.plate_model_url, platePl]] as const) {
      if (!url) continue
      const tris = triMap.get(`glb:${url}`)
      if (!tris || !tris.length) continue
      out.push(...hingeSilhouetteSnapPoints(tris, p, project))
    }
  }
  return out
}

// ── CAD host (z_item_cad) ─────────────────────────────────────────────────────
// A view that takes CAD notes (the Cabinet Edit modal's Elevation / Top / Side tabs,
// z_item_cad IC3a): it hands its svg, screen scale and frame origin up, draws the notes
// layer last, and ignores its own clicks while on.

/** Elevation view margins: the cabinet's left edge is at svg x = pl, its top at y = pt. */
export const ELEV_PAD = { pl: 80, pt: 50 }

export interface ModalCadHost {
  on:       boolean
  overlay:  React.ReactNode
  /** Receives the view's svg (pointer → svg mm). */
  setSvg:   (el: SVGSVGElement | null) => void
  /** svg units per screen px. */
  onUnit:   (unit: number) => void
  /** svg point of the sheet frame's origin: front / side = the cabinet's bottom at its
   *  left / back, top = its back left corner (owner.ts frames). */
  onOrigin?: (o: { x: number; y: number }) => void
}

function useModalCadHost(cad: ModalCadHost | undefined, svgRef: React.RefObject<SVGSVGElement | null>, unit: number, origin: { x: number; y: number }) {
  const setSvg = cad?.setSvg, onUnit = cad?.onUnit, onOrigin = cad?.onOrigin
  const { x, y } = origin
  useEffect(() => { setSvg?.(svgRef.current) })
  useEffect(() => { onUnit?.(unit) }, [onUnit, unit])
  useEffect(() => { onOrigin?.({ x, y }) }, [onOrigin, x, y])
}

// ── Resolved views ────────────────────────────────────────────────────────────

// Client (screen) coords → SVG user-space coords for the given <svg>, honouring
// the current zoom/pan. Used to turn a right-click on empty space into a cabinet
// position for "Add part here".
function clientToSvgUser(svg: SVGSVGElement | null, clientX: number, clientY: number): { x: number; y: number } | null {
  if (!svg) return null
  const pt = svg.createSVGPoint(); pt.x = clientX; pt.y = clientY
  const m = svg.getScreenCTM(); if (!m) return null
  const u = pt.matrixTransform(m.inverse())
  return { x: u.x, y: u.y }
}

// A right-click on empty space (no part hit) reports a cabinet-space point so the
// caller can offer "Add part here". Each ortho view maps two of the three axes.
export type EmptyContextMenu = (pos: { x: number; y: number; z: number }, clientX: number, clientY: number) => void

export function ResolvedElevation({ cab, rp, wireMode, showInternals, showDrilling, measureMode, selectedPartId, onPartsAtPoint, onPartContextMenu, onEmptyContextMenu, customParts, partOverrides, shapeOverrides, partLabels, partComments, ebByMatId, fixtures, selectedFixtureId, onFixtureSelect, cad }: {
  cab: CabinetInstance; rp: ResolvedCabinet; wireMode: boolean; showInternals: boolean
  showDrilling?: boolean; measureMode?: boolean
  // Linked fixtures drawn in the cabinet (z_ubo U5) + their selection.
  fixtures?: LocalFixtureBox[]; selectedFixtureId?: string | null; onFixtureSelect?: (id: string) => void
  selectedPartId: string | null; onPartsAtPoint: (parts: PartMeta[], cx: number, cy: number) => void
  onPartContextMenu?: (parts: PartMeta[], cx: number, cy: number) => void
  onEmptyContextMenu?: EmptyContextMenu
  customParts?: CabinetCustomPart[]; partOverrides?: PartPosOverrides; shapeOverrides?: ShapeOverrides
  partLabels?: PartLabels; partComments?: PartComments
  ebByMatId?: EbByMatId
  /** CAD in the modal (z_item_cad): notes layer drawn on top; while on, clicks go to it. */
  cad?: ModalCadHost
}) {
  const { dx, dy } = cab
  const RC = useMemo(() => paletteRC(), [])   // line colours from Settings → part colours
  const drills = useMemo(() => (showDrilling ? orientSeamDrills(cabinetSeamDrills(rp), caseBoxByKey(rp), partOverrides) : []), [rp, showDrilling, partOverrides])
  const slideDrills = useMemo(() => (showDrilling ? cabinetSlideDrills(rp.drawer_stacks ?? [], rp.internal_slides ?? []) : []), [rp, showDrilling])
  const hingeDrills = useMemo(() => (showDrilling ? cabinetHingeDrills(rp.hinge_instances ?? []) : []), [rp, showDrilling])
  const allSlides = useMemo(() => [...(rp.drawer_stacks ?? []).flatMap(s => s.slides), ...(rp.internal_slides ?? [])], [rp])
  const triMap = useSlideTriangles(allSlides)
  const hingeRefs = useMemo(() => hingeModelRefs(rp), [rp])
  const hingeTri = useSlideTriangles(hingeRefs)
  const { pl, pt } = ELEV_PAD, pr = 40, pb = 40
  const vw = dx + pl + pr
  const vh = dy + pt + pb
  const ox = pl, oy = pt
  const { svgRef, viewBox, vb, unit } = useSvgZoom(vw, vh, 1.2)

  function toSVG(ex: number, ey: number, ew: number, eh: number) {
    return { x: ox + ex, y: oy + dy - ey, w: ew, h: eh }
  }
  // Cabinet (x,y) → svg, for rotated-part silhouettes (Z ignored in elevation).
  const proj = (px: number, py: number) => ({ x: ox + px, y: oy + dy - py })
  const trueD = useTrueShapes(rp, partOverrides, shapeOverrides, 'front', proj)
  const handMarkers = useHandOpMarkers(cab.id, rp, customParts)
  function sel(id: string) { return selectedPartId === id }
  function stroke(id: string, base: string) { return sel(id) ? SEL_STROKE : base }
  function sw(id: string, base: number) { return sel(id) ? 2 : base }
  const cp: React.CSSProperties = { cursor: measureMode ? 'crosshair' : 'pointer' }
  function faceColor(ft: string) { return ft === 'drawer_face' ? RC.drawer : RC.door }

  const partMap = new Map<string, PartMeta>()
  rp.case_parts.forEach(p => {
    const m = svgCaseMeta(p); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  rp.toekick_parts.forEach(p => {
    const m = svgTkMeta(p); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  rp.internal_parts.forEach(p => {
    const m = svgIntMeta(p); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  rp.face_zones.filter(z => z.face_type !== 'open').forEach(z => {
    const m = svgZoneMeta(z); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  ;(rp.drawer_stacks ?? []).forEach(stack => {
    stack.box_parts.forEach(p => { const m = svgDbMeta(p, stack); partMap.set(m.id, m) })
    stack.slides.forEach(s => { const m = svgSlideMeta(s, stack); partMap.set(m.id, m) })
  })
  ;(rp.internal_slides ?? []).forEach(s => { const m = svgInternalSlideMeta(s); partMap.set(m.id, m) })
  addInsertMetas(rp, partMap, partOverrides)   // bought-in inserts (mirror / glass), z_faced_doors F9
  ;(customParts ?? []).filter(p => p.visible).forEach(p => { const m = svgCustomMeta(p); partMap.set(m.id, m) })
  if (partLabels)   for (const [id, lbl]  of Object.entries(partLabels))   { const m = partMap.get(id); if (m) partMap.set(id, { ...m, label: lbl }) }
  if (partComments) for (const [id, cmt]  of Object.entries(partComments)) { const m = partMap.get(id); if (m) partMap.set(id, { ...m, comment: cmt }) }

  const selOrigin = selectedPartId ? partMap.get(selectedPartId) ?? null : null

  // Snap corners: every drawn part / hardware rect corner (SVG-user space).
  const measurePts: MPt[] = []
  const rawPanelPts: MPt[] = []
  if (measureMode) {
    const push = (r: { x: number; y: number; w: number; h: number }) => measurePts.push(...rectCorners(r))
    rp.case_parts.forEach(p => { const m = svgCaseMeta(p); const pp = applyOv(p, m.id, partOverrides); const { ex, ey, ew, eh } = elevRect({ ...pp, part_key: p.part_key }); push(toSVG(ex, ey, ew, eh)) })
    rp.toekick_parts.forEach(p => { const m = svgTkMeta(p); const pp = applyOv(p, m.id, partOverrides); const { ex, ey, ew, eh } = tkElevRect(pp as typeof p); push(toSVG(ex, ey, ew, eh)) })
    rp.internal_parts.forEach(p => { const m = svgIntMeta(p); const pp = applyOv(p, m.id, partOverrides); const { ex, ey, ew, eh } = intElevRect(pp as typeof p); push(toSVG(ex, ey, ew, eh)) })
    rp.face_zones.filter(z => z.face_type !== 'open').forEach(z => {
      const m = svgZoneMeta(z)
      const pp = applyOv(z, m.id, partOverrides)
      const { ex, ey, ew, eh } = zoneElevRect(pp as typeof z)
      const finished = toSVG(ex, ey, ew, eh)
      push(finished)

      // Face-zone dimensions are the finished size, including edge tape. Register
      // the deducted board-core corners separately and give them snap priority;
      // at normal zoom a 1 mm inset otherwise overlaps the finished corner's hit
      // radius and is practically impossible to acquire.
      const eb = ebColor(ebByMatId, z.material_id)
      if (eb && eb.t > 0) {
        const left = m.edge.left ? eb.t : 0
        const right = m.edge.right ? eb.t : 0
        const top = m.edge.top ? eb.t : 0
        const bottom = m.edge.bottom ? eb.t : 0
        const core = {
          x: finished.x + left,
          y: finished.y + top,
          w: Math.max(0, finished.w - left - right),
          h: Math.max(0, finished.h - top - bottom),
        }
        rawPanelPts.push(...rectCorners(core))
      }
    })
    if (showInternals) {
      ;(rp.drawer_stacks ?? []).forEach(stack => {
        stack.box_parts.forEach(p => { const m = svgDbMeta(p, stack); const pp = applyOv(p, m.id, partOverrides); const { ex, ey, ew, eh } = dbElevRect(pp as typeof p); push(toSVG(ex, ey, ew, eh)) })
        stack.slides.forEach(s => { const m = svgSlideMeta(s, stack); const pp = applyOv(s, m.id, partOverrides); const { ex, ey, ew, eh } = slideElevRect(pp as typeof s); push(toSVG(ex, ey, ew, eh)) })
      })
      ;(rp.internal_slides ?? []).forEach(s => { const m = svgInternalSlideMeta(s); const pp = applyOv(s, m.id, partOverrides); const { ex, ey, ew, eh } = slideElevRect(pp as typeof s); push(toSVG(ex, ey, ew, eh)) })
    }
    ;(customParts ?? []).filter(p => p.visible).forEach(p => { const e = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz)); if (e.ex > 0 && e.ey > 0) push(toSVG(p.x, p.y + e.ey, e.ex, e.ey)) })
    // Drill-hole centres (carcase joints + slide-imposed), same projection as DrillOverlay.
    drills.forEach(dr => measurePts.push({ x: ox + dr.x, y: oy + dy - dr.y }))
    slideDrills.forEach(dr => measurePts.push({ x: ox + dr.x, y: oy + dy - dr.y }))
    hingeDrills.forEach(dr => measurePts.push({ x: ox + dr.x, y: oy + dy - dr.y }))
    // Hinge + plate body corners/centre (always available — the outline is drawn
    // regardless of showDrilling).
    measurePts.push(...hingeSnapPts(rp, hingeTri, proj))
  }
  const measure = useMeasure(!!measureMode, svgRef, measurePts, [], rawPanelPts)

  useModalCadHost(cad, svgRef, unit, { x: ox, y: oy + dy })

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    if (cad?.on) { e.stopPropagation(); return }
    if (measureMode) { e.stopPropagation(); measure.onClick(e); return }
    e.stopPropagation()
    onPartsAtPoint(svgHitParts(e, partMap), e.clientX, e.clientY)
  }

  function handleContextMenu(e: React.MouseEvent<SVGSVGElement>) {
    e.preventDefault(); e.stopPropagation()
    if (cad?.on) return
    if (measureMode) { measure.cancel(); return }
    const hits = svgHitParts(e, partMap)
    // Right-clicking the already-selected part → its part menu. Anywhere else
    // (incl. over a door/face zone or other unselected part) → "Add part here".
    if (selectedPartId && hits.some(h => h.id === selectedPartId)) { onPartContextMenu?.(hits, e.clientX, e.clientY); return }
    // Elevation = X/Y plane, Z at front.
    const u = clientToSvgUser(svgRef.current, e.clientX, e.clientY)
    if (u && onEmptyContextMenu) onEmptyContextMenu({ x: Math.round(u.x - ox), y: Math.round((oy + dy) - u.y), z: 0 }, e.clientX, e.clientY)
  }

  return (
    <svg ref={svgRef} viewBox={viewBox} width="100%" height="100%" style={{ maxHeight: '100%', maxWidth: '100%', cursor: 'crosshair' }} onClick={handleClick} onContextMenu={handleContextMenu} onPointerMove={measureMode ? measure.onMove : undefined}>
      <rect x={ox} y={oy} width={dx} height={dy} fill={wireMode ? '#050a12' : C_INT} />

      {showInternals && (rp.drawer_stacks ?? []).flatMap((stack, si) => [
        ...stack.box_parts.map((p, pi) => {
          const meta = svgDbMeta(p, stack)
          const pp = applyOv(p, meta.id, partOverrides)
          const { ex, ey, ew, eh } = dbElevRect(pp as typeof p)
          const r = toSVG(ex, ey, ew, eh)
          const ec = ebColor(ebByMatId, p.material_id)
          return <g key={`db${si}_${pi}`}>
            <PartShape x={r.x} y={r.y} w={r.w} h={r.h}
              box={dbBox3(p)} ov={partOverrides?.[meta.id]} project={proj}
              fill={wireMode ? 'transparent' : RC.drawerBox.fill}
              stroke={stroke(meta.id, RC.drawerBox.stroke)} strokeWidth={sw(meta.id, 0.5)}
              pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
            {ec && !trueD(meta.id) && <EdgeTapeSVG box={dbBox3(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="z" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
          </g>
        }),
        ...(stack.drawer_type === 'bin' ? binSvg(stack, 'front', (h, v) => proj(h, v), `bin${si}`) : []),
        ...(stack.drawer_type === 'bin' ? [] : stack.slides).map((s, li) => {
          const meta = svgSlideMeta(s, stack)
          const pp = applyOv(s, meta.id, partOverrides)
          const { ex, ey, ew, eh } = slideElevRect(pp as typeof s)
          const r = toSVG(ex, ey, ew, eh)
          return <SlideShape key={`sl${si}_${li}`} rectX={r.x} rectY={r.y} rectW={r.w} rectH={r.h}
            box={slideBox3(s)} ov={partOverrides?.[meta.id]} project={proj}
            slide={pp} tris={triMap.get(triKey(s) ?? '')} wireMode={wireMode} selected={sel(meta.id)}
            fill={RC.slide.fill} stroke={RC.slide.stroke} strokeWidth={sw(meta.id, 0.5)}
            strokeDasharray="3 2" dataPartId={meta.id} style={cp} />
        }),
      ])}

      {showInternals && (rp.internal_slides ?? []).map((s, li) => {
        const meta = svgInternalSlideMeta(s)
        const pp = applyOv(s, meta.id, partOverrides)
        const { ex, ey, ew, eh } = slideElevRect(pp as typeof s)
        const r = toSVG(ex, ey, ew, eh)
        return <SlideShape key={`isl${li}`} rectX={r.x} rectY={r.y} rectW={r.w} rectH={r.h}
          box={slideBox3(s)} ov={partOverrides?.[meta.id]} project={proj}
          slide={pp} tris={triMap.get(triKey(s) ?? '')} wireMode={wireMode} selected={sel(meta.id)}
          fill={RC.slide.fill} stroke={RC.slide.stroke} strokeWidth={sw(meta.id, 0.5)}
          strokeDasharray="3 2" dataPartId={meta.id} style={cp} />
      })}

      {rp.toekick_parts.map((p, i) => {
        const meta = svgTkMeta(p)
        const pp = applyOv(p, meta.id, partOverrides)
        const { ex, ey, ew, eh } = tkElevRect(pp as typeof p)
        const r = toSVG(ex, ey, ew, eh)
        const isSpreader = p.part_key === 'spreader_vertical' || p.part_key === 'spreader_horizontal'
        const ec = ebColor(ebByMatId, p.material_id)
        return <g key={`tk${i}`}>
          <PartShape x={r.x} y={r.y} w={r.w} h={r.h}
            box={tkBox3(p)} ov={partOverrides?.[meta.id]} project={proj}
            fill={isSpreader || wireMode ? 'transparent' : RC.toekick.fill}
            stroke={stroke(meta.id, RC.toekick.stroke)} strokeWidth={sw(meta.id, isSpreader ? 1 : 0.75)}
            strokeDasharray={isSpreader && !sel(meta.id) ? '4 3' : undefined}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={tkBox3(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="z" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
        </g>
      })}

      {rp.internal_parts.map((p, i) => {
        const meta = svgIntMeta(p)
        const pp = applyOv(p, meta.id, partOverrides)
        const { ex, ey, ew, eh } = intElevRect(pp as typeof p)
        const r = toSVG(ex, ey, ew, eh)
        const ec = ebColor(ebByMatId, p.material_id)
        return <g key={`sh${i}`}>
          <PartShape x={r.x} y={r.y} w={r.w} h={r.h}
            box={intBox3(p)} ov={partOverrides?.[meta.id]} project={proj}
            fill={wireMode ? 'transparent' : RC.shelf.fill}
            stroke={stroke(meta.id, RC.shelf.stroke)} strokeWidth={sw(meta.id, 0.5)}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={intBox3(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="z" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
        </g>
      })}

      {rp.case_parts.map((p, i) => {
        const meta = svgCaseMeta(p)
        const pp = applyOv(p, meta.id, partOverrides)
        const { ex, ey, ew, eh } = elevRect({ ...pp, part_key: p.part_key })
        const r = toSVG(ex, ey, ew, eh)
        const ec = ebColor(ebByMatId, p.material_id)
        return <g key={`cp${i}`}>
          <PartShape x={r.x} y={r.y} w={r.w} h={r.h}
            box={caseBox(p)} ov={partOverrides?.[meta.id]} project={proj}
            fill={wireMode ? 'transparent' : RC.carcass.fill}
            stroke={stroke(meta.id, RC.carcass.stroke)} strokeWidth={sw(meta.id, 0.75)}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={caseBox(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="z" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
        </g>
      })}

      {rp.face_zones.filter(z => z.face_type !== 'open').map((z, i) => {
        const meta = svgZoneMeta(z)
        const pp = applyOv(z, meta.id, partOverrides)
        const { ex, ey, ew, eh } = zoneElevRect(pp as typeof z)
        const r = toSVG(ex, ey, ew, eh)
        const col = faceColor(z.face_type)
        return (
          <g key={`fz${i}`}>
            <PartShape x={r.x} y={r.y} w={r.w} h={r.h}
              box={zoneBox3(z)} ov={partOverrides?.[meta.id]} project={proj}
              fill={wireMode ? 'transparent' : col.fill}
              stroke={stroke(meta.id, col.stroke)} strokeWidth={sw(meta.id, wireMode ? 0.75 : 1)}
              fillOpacity={wireMode ? 1 : 0.85}
              pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
            {(z.hinge_side === 'left' || z.hinge_side === 'right' || z.hinge_side === 'top' || z.hinge_side === 'bottom') &&
              <line {...hingeEdgeLine(z.hinge_side, { x: r.x, y: r.y, w: r.w, h: r.h })} stroke={stroke(meta.id, col.stroke)} strokeWidth={2} vectorEffect="non-scaling-stroke" data-part-id={meta.id} style={cp} />}
            {doorProfileSvg(z, { x: r.x, y: r.y, w: r.w, h: r.h }, col.stroke, 1, 0.85, true)}
            <DoorInsertElevSvg z={z} rect={{ x: r.x, y: r.y, w: r.w, h: r.h }} selectedId={selectedPartId} />
            {(() => { const ec = ebColor(ebByMatId, z.material_id); return ec && !trueD(meta.id) && <EdgeTapeSVG box={zoneBox3(z)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="z" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} /> })()}
          </g>
        )
      })}

      {(customParts ?? []).filter(p => p.visible).map((p, i) => {
        const meta = svgCustomMeta(p)
        const e = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz))
        if (e.ex <= 0 || e.ey <= 0) return null
        const r = toSVG(p.x, p.y + e.ey, e.ex, e.ey)
        const ec = p.material_id ? ebColor(ebByMatId, p.material_id) : null
        return <g key={`cust${i}`}>
          <PartShape x={r.x} y={r.y} w={Math.max(r.w, 1)} h={Math.max(r.h, 1)}
            box={{ x: p.x, y: p.y, z: p.z, w: e.ex, h: e.ey, d: e.ez }} ov={customRotOv(p)} project={proj}
            fill={wireMode ? 'transparent' : '#2d1a4a'}
            stroke={stroke(meta.id, '#a78bfa')} strokeWidth={sw(meta.id, 1.5)}
            strokeDasharray={sel(meta.id) ? undefined : '5 3'}
            dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={{ x: p.x, y: p.y, z: p.z, w: e.ex, h: e.ey, d: e.ez }} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="z" wire={wireMode} project={proj} ov={customRotOv(p)} />}
        </g>
      })}
      <DrillOverlay drills={drills}
        project={(x, y) => ({ x: ox + x, y: oy + dy - y })} />
      {showDrilling && <HandOpMarkersSVG markers={handMarkers} project={proj} />}
      <HingeShapes rp={rp} project={proj} />
      <RailBlockShapes rp={rp} project={proj} />
      <BifoldTrackShapes rp={rp} project={proj} />
      <SliderShapesSVG rp={rp} project={(x, y, z) => (proj as (a: number, b: number, c: number) => { x: number; y: number })(x, y, z)} stroke="#9ca3af" strokeWidth={0.6} nonScaling />
      <SharknoseLinesSVG zones={rp.face_zones} project={(x, y) => ({ x: ox + x, y: oy + dy - y })}
        stroke="#fbbf24" strokeWidth={1} dash="6 4" fontSize={11} />
      {/* Handles (z_handles H2); hole centres shown with the drilling overlay */}
      {handleShapes(rp.face_zones).map((s, i) => (
        <HandleElevSVG key={`hd${i}`} s={s} project={(x, y) => ({ x: ox + x, y: oy + dy - y })}
          stroke="#cbd5e1" fill={wireMode ? 'none' : '#64748b'} strokeWidth={1} showHoles={showDrilling} />
      ))}
      {/* Drawer front marker pricks (z_handles D22) with the drilling */}
      {showDrilling && <DrawerMarkersSVG holes={markerHoleShapes(rp.face_zones)}
        project={(x, y) => ({ x: ox + x, y: oy + dy - y })} color="#22d3ee" strokeWidth={1} />}
      {/* Sliding bi-fold carriage / guide / centre hinge holes (z_bifold_slide) */}
      {showDrilling && <DrawerMarkersSVG holes={bifoldHoleShapes(rp.face_zones)}
        project={(x, y) => ({ x: ox + x, y: oy + dy - y })} color={HINGE_DRILL_COL} strokeWidth={1} />}
      <SlideDrillOverlay drills={slideDrills} perp="z"
        project={(x, y) => ({ x: ox + x, y: oy + dy - y })}
        dirOf={(a: DrillAxis) => a === 'x+' ? { dx: 1, dy: 0 } : a === 'x-' ? { dx: -1, dy: 0 } : a === 'y+' ? { dx: 0, dy: -1 } : { dx: 0, dy: 1 }} />
      <SlideDrillOverlay drills={hingeDrills} perp="z" color={HINGE_DRILL_COL}
        project={(x, y) => ({ x: ox + x, y: oy + dy - y })}
        dirOf={(a: DrillAxis) => a === 'x+' ? { dx: 1, dy: 0 } : a === 'x-' ? { dx: -1, dy: 0 } : a === 'y+' ? { dx: 0, dy: -1 } : { dx: 0, dy: 1 }} />
      <rect x={ox} y={oy} width={dx} height={dy} fill="none" stroke="#6b7280" strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
      <line x1={ox-20} y1={oy+dy} x2={ox+dx+20} y2={oy+dy} stroke="#334155" strokeWidth={2} strokeDasharray="8 4" vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
      {/* Height split (z_cabinet_split): where the sides and back are cut — as on the canvas elevation. */}
      {(normaliseSplit(cab.split)?.at ?? []).map((h, i) => (
        <g key={`split${i}`} style={{ pointerEvents: 'none' }}>
          <line x1={ox - 20} y1={oy + dy - h} x2={ox + dx + 20} y2={oy + dy - h}
            stroke="#ef4444" strokeWidth={1.5} strokeDasharray="8 4" vectorEffect="non-scaling-stroke" />
          <text x={ox + dx + 24} y={oy + dy - h + 4} fill="#ef4444" fontSize={12}>SPLIT {roundMm(h)}</text>
        </g>
      ))}
      {dimH(ox, ox+dx, oy-35, `${dx}mm`, true)}
      {dimV(ox-50, oy, oy+dy, `${dy}mm`)}
      {selOrigin != null && selOrigin.x != null && selOrigin.y != null && (
        <OriginMarker sx={ox + selOrigin.x} sy={oy + dy - selOrigin.y} hLabel="X" vLabel="Y" />
      )}
      {viewLabel(ox+dx/2, vh-14, 'ELEVATION — WIDTH × HEIGHT')}
      {measureMode && <MeasureOverlay start={measure.start} end={measure.end} cursor={measure.cursor} snapped={measure.snapped} unit={unit} vb={vb} pts={[...measurePts, ...rawPanelPts]} />}
      <CabinetFixturesOverlay view="elevation" fixtures={fixtures ?? []} map={(x, y) => ({ x: ox + x, y: oy + dy - y })}
        selectedId={selectedFixtureId} onSelect={onFixtureSelect} />
      {cad?.overlay}
    </svg>
  )
}

export function ResolvedTop({ cab, rp, wireMode, showInternals, showDrilling, measureMode, selectedPartId, onPartsAtPoint, onPartContextMenu, onEmptyContextMenu, customParts, partOverrides, shapeOverrides, partLabels, partComments, ebByMatId, fixtures, selectedFixtureId, onFixtureSelect, cad }: {
  cab: CabinetInstance; rp: ResolvedCabinet; wireMode: boolean; showInternals: boolean
  showDrilling?: boolean; measureMode?: boolean
  // Linked fixtures drawn in the cabinet (z_ubo U5) + their selection.
  fixtures?: LocalFixtureBox[]; selectedFixtureId?: string | null; onFixtureSelect?: (id: string) => void
  selectedPartId: string | null; onPartsAtPoint: (parts: PartMeta[], cx: number, cy: number) => void
  onPartContextMenu?: (parts: PartMeta[], cx: number, cy: number) => void
  onEmptyContextMenu?: EmptyContextMenu
  customParts?: CabinetCustomPart[]; partOverrides?: PartPosOverrides; shapeOverrides?: ShapeOverrides
  partLabels?: PartLabels; partComments?: PartComments
  ebByMatId?: EbByMatId
  /** CAD in the modal (z_item_cad IC3a). */
  cad?: ModalCadHost
}) {
  const { dx, dz } = cab
  const RC = useMemo(() => paletteRC(), [])   // line colours from Settings → part colours
  const drills = useMemo(() => (showDrilling ? orientSeamDrills(cabinetSeamDrills(rp), caseBoxByKey(rp), partOverrides) : []), [rp, showDrilling, partOverrides])
  const slideDrills = useMemo(() => (showDrilling ? cabinetSlideDrills(rp.drawer_stacks ?? [], rp.internal_slides ?? []) : []), [rp, showDrilling])
  const hingeDrills = useMemo(() => (showDrilling ? cabinetHingeDrills(rp.hinge_instances ?? []) : []), [rp, showDrilling])
  const allSlides = useMemo(() => [...(rp.drawer_stacks ?? []).flatMap(s => s.slides), ...(rp.internal_slides ?? [])], [rp])
  const triMap = useSlideTriangles(allSlides)
  const hingeRefs = useMemo(() => hingeModelRefs(rp), [rp])
  const hingeTri = useSlideTriangles(hingeRefs)
  const wallH = 40
  const pl = 80, pt = 50 + wallH, pr = 40, pb = 50
  const vw = dx + pl + pr
  const vh = dz + pt + pb
  const ox = pl, oz = pt
  const { svgRef, viewBox, vb, unit } = useSvgZoom(vw, vh, 1.2)

  function toSVG(tx: number, tz: number, tw: number, td: number) {
    return { x: ox + tx, y: oz + tz, w: tw, h: td }
  }
  // Cabinet (x,y,z) → svg, for rotated-part silhouettes (Y ignored in top view).
  const proj = (px: number, _py: number, pz: number) => ({ x: ox + px, y: oz + pz })
  const trueD = useTrueShapes(rp, partOverrides, shapeOverrides, 'plan', (x, z) => proj(x, 0, z))
  // Shaped / curved footprint: the dx × dz box isn't the cabinet's outline, so
  // don't draw it (or its interior fill) — the parts' true shapes show the outline.
  const shapedPlan = rp.case_parts.some(p => p.wrap || p.outline || p.AY || isShapedPanelKey(p.part_key))
  const handMarkers = useHandOpMarkers(cab.id, rp, customParts)
  function sel(id: string) { return selectedPartId === id }
  function stroke(id: string, base: string) { return sel(id) ? SEL_STROKE : base }
  function sw(id: string, base: number) { return sel(id) ? 2 : base }
  const cp: React.CSSProperties = { cursor: measureMode ? 'crosshair' : 'pointer' }

  const partMap = new Map<string, PartMeta>()
  rp.case_parts.forEach(p => {
    const m = svgCaseMeta(p); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  rp.toekick_parts.forEach(p => {
    const m = svgTkMeta(p); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  rp.internal_parts.forEach(p => {
    const m = svgIntMeta(p); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  rp.face_zones.filter(z => z.face_type !== 'open').forEach(z => {
    const m = svgZoneMeta(z); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  ;(rp.drawer_stacks ?? []).forEach(stack => {
    stack.box_parts.forEach(p => { const m = svgDbMeta(p, stack); partMap.set(m.id, m) })
    stack.slides.forEach(s => { const m = svgSlideMeta(s, stack); partMap.set(m.id, m) })
  })
  ;(rp.internal_slides ?? []).forEach(s => { const m = svgInternalSlideMeta(s); partMap.set(m.id, m) })
  addInsertMetas(rp, partMap, partOverrides)   // bought-in inserts (mirror / glass), z_faced_doors F9
  ;(customParts ?? []).filter(p => p.visible).forEach(p => { const m = svgCustomMeta(p); partMap.set(m.id, m) })
  if (partLabels)   for (const [id, lbl] of Object.entries(partLabels))   { const m = partMap.get(id); if (m) partMap.set(id, { ...m, label: lbl }) }
  if (partComments) for (const [id, cmt] of Object.entries(partComments)) { const m = partMap.get(id); if (m) partMap.set(id, { ...m, comment: cmt }) }

  const selOrigin = selectedPartId ? partMap.get(selectedPartId) ?? null : null

  // Snap corners: every drawn part / hardware rect corner (SVG-user space).
  const measurePts: MPt[] = []
  if (measureMode) {
    const push = (r: { x: number; y: number; w: number; h: number }) => measurePts.push(...rectCorners(r))
    rp.case_parts.forEach(p => { const m = svgCaseMeta(p); const pp = applyOv(p, m.id, partOverrides); const r = topRect(pp as typeof p); push(toSVG(r.tx, r.tz, r.tw, r.td)) })
    rp.toekick_parts.forEach(p => { const m = svgTkMeta(p); const pp = applyOv(p, m.id, partOverrides); const r = tkTopRect(pp as typeof p); push(toSVG(r.tx, r.tz, r.tw, r.td)) })
    rp.internal_parts.forEach(p => { const m = svgIntMeta(p); const pp = applyOv(p, m.id, partOverrides); const r = intTopRect(pp as typeof p); push(toSVG(r.tx, r.tz, r.tw, r.td)) })
    rp.face_zones.filter(z => z.face_type !== 'open').forEach(z => { const m = svgZoneMeta(z); const pp = applyOv(z, m.id, partOverrides); const r = zoneTopRect(pp as typeof z); push(toSVG(r.tx, r.tz, r.tw, r.td)) })
    if (showInternals) {
      ;(rp.drawer_stacks ?? []).forEach(stack => {
        stack.box_parts.forEach(p => { const m = svgDbMeta(p, stack); const pp = applyOv(p, m.id, partOverrides); const r = dbTopRect(pp as typeof p); push(toSVG(r.tx, r.tz, r.tw, r.td)) })
        stack.slides.forEach(s => { const m = svgSlideMeta(s, stack); const pp = applyOv(s, m.id, partOverrides); const r = slideTopRect(pp as typeof s); push(toSVG(r.tx, r.tz, r.tw, r.td)) })
      })
      ;(rp.internal_slides ?? []).forEach(s => { const m = svgInternalSlideMeta(s); const pp = applyOv(s, m.id, partOverrides); const r = slideTopRect(pp as typeof s); push(toSVG(r.tx, r.tz, r.tw, r.td)) })
    }
    ;(customParts ?? []).filter(p => p.visible).forEach(p => { const e = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz)); if (e.ex > 0 && e.ez > 0) push(toSVG(p.x, p.z, e.ex, e.ez)) })
    // Drill-hole centres (carcase joints + slide-imposed), same projection as DrillOverlay.
    drills.forEach(dr => measurePts.push({ x: ox + dr.x, y: oz + dr.z }))
    slideDrills.forEach(dr => measurePts.push({ x: ox + dr.x, y: oz + dr.z }))
    hingeDrills.forEach(dr => measurePts.push({ x: ox + dr.x, y: oz + dr.z }))
    measurePts.push(...hingeSnapPts(rp, hingeTri, proj))
  }
  const measure = useMeasure(!!measureMode, svgRef, measurePts)
  useModalCadHost(cad, svgRef, unit, { x: ox, y: oz })

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    if (cad?.on) { e.stopPropagation(); return }
    if (measureMode) { e.stopPropagation(); measure.onClick(e); return }
    e.stopPropagation()
    onPartsAtPoint(svgHitParts(e, partMap), e.clientX, e.clientY)
  }

  function handleContextMenu(e: React.MouseEvent<SVGSVGElement>) {
    e.preventDefault(); e.stopPropagation()
    if (cad?.on) return
    if (measureMode) { measure.cancel(); return }
    const hits = svgHitParts(e, partMap)
    if (selectedPartId && hits.some(h => h.id === selectedPartId)) { onPartContextMenu?.(hits, e.clientX, e.clientY); return }
    // Top/plan = X/Z plane, Y at floor.
    const u = clientToSvgUser(svgRef.current, e.clientX, e.clientY)
    if (u && onEmptyContextMenu) onEmptyContextMenu({ x: Math.round(u.x - ox), y: 0, z: Math.round(u.y - oz) }, e.clientX, e.clientY)
  }

  return (
    <svg ref={svgRef} viewBox={viewBox} width="100%" height="100%" style={{ maxHeight: '100%', maxWidth: '100%', cursor: 'crosshair' }} onClick={handleClick} onContextMenu={handleContextMenu} onPointerMove={measureMode ? measure.onMove : undefined}>
      <rect x={ox} y={oz - wallH} width={dx} height={wallH} fill={C_WALL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
      <text x={ox + dx/2} y={oz - wallH/2} textAnchor="middle" dominantBaseline="central"
        fontSize={18} fill="#475569" fontFamily="system-ui,sans-serif" letterSpacing={2}>WALL</text>
      {!shapedPlan && <rect x={ox} y={oz} width={dx} height={dz} fill={wireMode ? '#050a12' : C_INT} />}

      {showInternals && (rp.drawer_stacks ?? []).flatMap((stack, si) => [
        ...stack.box_parts.map((p, pi) => {
          const meta = svgDbMeta(p, stack)
          const pp = applyOv(p, meta.id, partOverrides)
          const r = dbTopRect(pp as typeof p); const s = toSVG(r.tx, r.tz, r.tw, r.td)
          const ec = ebColor(ebByMatId, p.material_id)
          return <g key={`db${si}_${pi}`}>
            <PartShape x={s.x} y={s.y} w={s.w} h={s.h}
              box={dbBox3(p)} ov={partOverrides?.[meta.id]} project={proj}
              fill={wireMode ? 'transparent' : RC.drawerBox.fill}
              stroke={stroke(meta.id, RC.drawerBox.stroke)} strokeWidth={sw(meta.id, 0.5)}
              pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
            {ec && !trueD(meta.id) && <EdgeTapeSVG box={dbBox3(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="y" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
          </g>
        }),
        ...(stack.drawer_type === 'bin' ? binSvg(stack, 'top', (h, v) => proj(h, 0, v), `bin${si}`) : []),
        ...(stack.drawer_type === 'bin' ? [] : stack.slides).map((sl, li) => {
          const meta = svgSlideMeta(sl, stack)
          const pp = applyOv(sl, meta.id, partOverrides)
          const r = slideTopRect(pp as typeof sl); const s = toSVG(r.tx, r.tz, r.tw, r.td)
          return <SlideShape key={`sl${si}_${li}`} rectX={s.x} rectY={s.y} rectW={s.w} rectH={s.h}
            box={slideBox3(sl)} ov={partOverrides?.[meta.id]} project={proj}
            slide={pp} tris={triMap.get(triKey(sl) ?? '')} wireMode={wireMode} selected={sel(meta.id)}
            fill={RC.slide.fill} stroke={RC.slide.stroke} strokeWidth={sw(meta.id, 0.5)}
            strokeDasharray="3 2" dataPartId={meta.id} style={cp} />
        }),
      ])}

      {showInternals && (rp.internal_slides ?? []).map((sl, li) => {
        const meta = svgInternalSlideMeta(sl)
        const pp = applyOv(sl, meta.id, partOverrides)
        const r = slideTopRect(pp as typeof sl); const s = toSVG(r.tx, r.tz, r.tw, r.td)
        return <SlideShape key={`isl${li}`} rectX={s.x} rectY={s.y} rectW={s.w} rectH={s.h}
          box={slideBox3(sl)} ov={partOverrides?.[meta.id]} project={proj}
          slide={pp} tris={triMap.get(triKey(sl) ?? '')} wireMode={wireMode} selected={sel(meta.id)}
          fill={RC.slide.fill} stroke={RC.slide.stroke} strokeWidth={sw(meta.id, 0.5)}
          strokeDasharray="3 2" dataPartId={meta.id} style={cp} />
      })}

      {rp.internal_parts.map((p, i) => {
        const meta = svgIntMeta(p)
        const pp = applyOv(p, meta.id, partOverrides)
        const r = intTopRect(pp as typeof p); const s = toSVG(r.tx, r.tz, r.tw, r.td)
        const ec = ebColor(ebByMatId, p.material_id)
        return <g key={`sh${i}`}>
          <PartShape x={s.x} y={s.y} w={s.w} h={s.h}
            box={intBox3(p)} ov={partOverrides?.[meta.id]} project={proj}
            fill={wireMode ? 'transparent' : RC.shelf.fill}
            stroke={stroke(meta.id, RC.shelf.stroke)} strokeWidth={sw(meta.id, 0.5)}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={intBox3(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="y" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
        </g>
      })}

      {rp.case_parts.map((p, i) => {
        const meta = svgCaseMeta(p)
        const pp = applyOv(p, meta.id, partOverrides)
        const r = topRect(pp as typeof p); const s = toSVG(r.tx, r.tz, r.tw, r.td)
        const ec = ebColor(ebByMatId, p.material_id)
        return <g key={`cp${i}`}>
          <PartShape x={s.x} y={s.y} w={s.w} h={s.h}
            box={caseBox(p)} ov={partOverrides?.[meta.id]} project={proj}
            fill={wireMode ? 'transparent' : RC.carcass.fill}
            stroke={stroke(meta.id, RC.carcass.stroke)} strokeWidth={sw(meta.id, 0.75)}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={caseBox(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="y" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
        </g>
      })}

      {rp.toekick_parts.map((p, i) => {
        const meta = svgTkMeta(p)
        const pp = applyOv(p, meta.id, partOverrides)
        const r = tkTopRect(pp as typeof p); const s = toSVG(r.tx, r.tz, r.tw, r.td)
        const ec = ebColor(ebByMatId, p.material_id)
        return <g key={`tk${i}`}>
          <PartShape x={s.x} y={s.y} w={s.w} h={s.h}
            box={tkBox3(p)} ov={partOverrides?.[meta.id]} project={proj}
            fill={wireMode ? 'transparent' : RC.toekick.fill}
            stroke={stroke(meta.id, RC.toekick.stroke)} strokeWidth={sw(meta.id, 0.75)}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={tkBox3(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="y" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
        </g>
      })}

      {rp.face_zones.filter(z => z.face_type !== 'open').map((z, i) => {
        const meta = svgZoneMeta(z)
        const pp = applyOv(z, meta.id, partOverrides)
        const r = zoneTopRect(pp as typeof z); const s = toSVG(r.tx, r.tz, r.tw, r.td)
        const col = z.face_type === 'drawer_face' ? RC.drawer : RC.door
        const ec = ebColor(ebByMatId, z.material_id)
        return <g key={`fz${i}`}>
          <PartShape x={s.x} y={s.y} w={s.w} h={s.h}
            box={zoneBox3(z)} ov={partOverrides?.[meta.id]} project={proj}
            fill={wireMode ? 'transparent' : col.fill}
            stroke={stroke(meta.id, col.stroke)} strokeWidth={sw(meta.id, wireMode ? 0.75 : 1)}
            fillOpacity={wireMode ? 1 : 0.85}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={zoneBox3(z)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="y" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
          {/* Sharknose: where the land meets the bevel (dashed when it's under the face) */}
          {(() => {
            const l = sharknoseTopLine(pp as typeof z); if (!l) return null
            const a = proj(l.x1, 0, l.z), b = proj(l.x2, 0, l.z)
            return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#fbbf24" strokeWidth={1}
              strokeDasharray={l.hidden ? '6 4' : undefined} vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
          })()}
          {!trueD(meta.id) && <DoorPaneSectionSvg z={z} pos={pp} view="top" project={proj} selectedId={selectedPartId} />}
        </g>
      })}

      {(customParts ?? []).filter(p => p.visible).map((p, i) => {
        const meta = svgCustomMeta(p)
        const e = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz))
        if (e.ex <= 0 || e.ez <= 0) return null
        const s = toSVG(p.x, p.z, e.ex, e.ez)
        const ec = p.material_id ? ebColor(ebByMatId, p.material_id) : null
        return <g key={`cust${i}`}>
          <PartShape x={s.x} y={s.y} w={Math.max(s.w, 1)} h={Math.max(s.h, 1)}
            box={{ x: p.x, y: p.y, z: p.z, w: e.ex, h: e.ey, d: e.ez }} ov={customRotOv(p)} project={proj}
            fill={wireMode ? 'transparent' : '#2d1a4a'}
            stroke={stroke(meta.id, '#a78bfa')} strokeWidth={sw(meta.id, 1.5)}
            strokeDasharray={sel(meta.id) ? undefined : '5 3'}
            dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={{ x: p.x, y: p.y, z: p.z, w: e.ex, h: e.ey, d: e.ez }} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="y" wire={wireMode} project={proj} ov={customRotOv(p)} />}
        </g>
      })}
      <DrillOverlay drills={drills}
        project={(x, _y, z) => ({ x: ox + x, y: oz + z })} />
      {showDrilling && <HandOpMarkersSVG markers={handMarkers} project={proj} />}
      <HingeShapes rp={rp} project={proj} />
      <RailBlockShapes rp={rp} project={proj} />
      <BifoldTrackShapes rp={rp} project={proj} />
      <SliderShapesSVG rp={rp} project={(x, y, z) => (proj as (a: number, b: number, c: number) => { x: number; y: number })(x, y, z)} stroke="#9ca3af" strokeWidth={0.6} nonScaling />
      <SlideDrillOverlay drills={slideDrills} perp="y"
        project={(x, _y, z) => ({ x: ox + x, y: oz + z })}
        dirOf={(a: DrillAxis) => a === 'x+' ? { dx: 1, dy: 0 } : a === 'x-' ? { dx: -1, dy: 0 } : a === 'z+' ? { dx: 0, dy: 1 } : { dx: 0, dy: -1 }} />
      <SlideDrillOverlay drills={hingeDrills} perp="y" color={HINGE_DRILL_COL}
        project={(x, _y, z) => ({ x: ox + x, y: oz + z })}
        dirOf={(a: DrillAxis) => a === 'x+' ? { dx: 1, dy: 0 } : a === 'x-' ? { dx: -1, dy: 0 } : a === 'z+' ? { dx: 0, dy: 1 } : { dx: 0, dy: -1 }} />
      {!shapedPlan && <rect x={ox} y={oz} width={dx} height={dz} fill="none" stroke="#6b7280" strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />}
      <text x={ox + dx/2} y={oz + dz + 22} textAnchor="middle" dominantBaseline="central"
        fontSize={18} fill="#374151" fontFamily="system-ui,sans-serif">ACCESS</text>
      {dimH(ox, ox + dx, oz + dz + 50, `${dx}mm`)}
      {dimV(ox - 50, oz, oz + dz, `${dz}mm`)}
      {selOrigin != null && selOrigin.x != null && selOrigin.z != null && (
        <OriginMarker sx={ox + selOrigin.x} sy={oz + selOrigin.z} hLabel="X" vLabel="Z" vUp={false} />
      )}
      {viewLabel(ox + dx/2, vh - 14, 'TOP — WIDTH × DEPTH')}
      {measureMode && <MeasureOverlay start={measure.start} end={measure.end} cursor={measure.cursor} snapped={measure.snapped} unit={unit} vb={vb} pts={measurePts} />}
      <CabinetFixturesOverlay view="top" fixtures={fixtures ?? []} map={(x, _y, z) => ({ x: ox + x, y: oz + z })}
        selectedId={selectedFixtureId} onSelect={onFixtureSelect} />
      {cad?.overlay}
    </svg>
  )
}

export function ResolvedSide({ cab, rp, wireMode, showInternals, showDrilling, measureMode, selectedPartId, onPartsAtPoint, onPartContextMenu, onEmptyContextMenu, customParts, partOverrides, shapeOverrides, partLabels, partComments, ebByMatId, fixtures, selectedFixtureId, onFixtureSelect, cad }: {
  cab: CabinetInstance; rp: ResolvedCabinet; wireMode: boolean; showInternals: boolean
  showDrilling?: boolean; measureMode?: boolean
  // Linked fixtures drawn in the cabinet (z_ubo U5) + their selection.
  fixtures?: LocalFixtureBox[]; selectedFixtureId?: string | null; onFixtureSelect?: (id: string) => void
  selectedPartId: string | null; onPartsAtPoint: (parts: PartMeta[], cx: number, cy: number) => void
  onPartContextMenu?: (parts: PartMeta[], cx: number, cy: number) => void
  onEmptyContextMenu?: EmptyContextMenu
  customParts?: CabinetCustomPart[]; partOverrides?: PartPosOverrides; shapeOverrides?: ShapeOverrides
  partLabels?: PartLabels; partComments?: PartComments
  ebByMatId?: EbByMatId
  /** CAD in the modal (z_item_cad IC3a). */
  cad?: ModalCadHost
}) {
  const { dz, dy } = cab
  const RC = useMemo(() => paletteRC(), [])   // line colours from Settings → part colours
  const drills = useMemo(() => (showDrilling ? orientSeamDrills(cabinetSeamDrills(rp), caseBoxByKey(rp), partOverrides) : []), [rp, showDrilling, partOverrides])
  const slideDrills = useMemo(() => (showDrilling ? cabinetSlideDrills(rp.drawer_stacks ?? [], rp.internal_slides ?? []) : []), [rp, showDrilling])
  const hingeDrills = useMemo(() => (showDrilling ? cabinetHingeDrills(rp.hinge_instances ?? []) : []), [rp, showDrilling])
  const allSlides = useMemo(() => [...(rp.drawer_stacks ?? []).flatMap(s => s.slides), ...(rp.internal_slides ?? [])], [rp])
  const triMap = useSlideTriangles(allSlides)
  const hingeRefs = useMemo(() => hingeModelRefs(rp), [rp])
  const hingeTri = useSlideTriangles(hingeRefs)
  const wallW = 40

  const tkHeight = rp.toekick_parts
    .filter(p => p.part_key !== 'spreader_horizontal')
    .reduce((max, p) => Math.max(max, p.DX), 0)

  const kickZmin = rp.toekick_parts.reduce((min, p) => Math.min(min, p.Z), Infinity)
  const kickZmax = rp.toekick_parts.reduce((max, p) => Math.max(max, p.Z + p.DZ), -Infinity)

  const visibleZones = rp.face_zones
    .filter(z => z.face_type !== 'open')
    .sort((a, b) => a.Y - b.Y)

  const pl = 80 + wallW, pt = 80, pr = visibleZones.length > 0 ? 390 : 290, pb = 80
  const vw = dz + pl + pr
  const vh = dy + pt + pb
  const oz = pl, oy = pt
  const { svgRef, viewBox, vb, unit } = useSvgZoom(vw, vh, 1.2)

  function toSVG(sz: number, cy_top: number, w: number, h: number) {
    return { x: oz + sz, y: oy + dy - cy_top, w, h }
  }
  // Cabinet (x,y,z) → svg, for rotated-part silhouettes (X ignored in side view).
  const proj = (_px: number, py: number, pz: number) => ({ x: oz + pz, y: oy + dy - py })
  const trueD = useTrueShapes(rp, partOverrides, shapeOverrides, 'side', (z, y) => proj(0, y, z))
  const handMarkers = useHandOpMarkers(cab.id, rp, customParts)
  function sel(id: string) { return selectedPartId === id }
  function stroke(id: string, base: string) { return sel(id) ? SEL_STROKE : base }
  function sw(id: string, base: number) { return sel(id) ? 2 : base }
  const cp: React.CSSProperties = { cursor: measureMode ? 'crosshair' : 'pointer' }

  const partMap = new Map<string, PartMeta>()
  rp.case_parts.forEach(p => {
    const m = svgCaseMeta(p); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  rp.toekick_parts.forEach(p => {
    const m = svgTkMeta(p); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  rp.internal_parts.forEach(p => {
    const m = svgIntMeta(p); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  rp.face_zones.filter(z => z.face_type !== 'open').forEach(z => {
    const m = svgZoneMeta(z); const ov = partOverrides?.[m.id]
    partMap.set(m.id, ov ? { ...m, x: (m.x ?? 0) + ov.ox, y: (m.y ?? 0) + ov.oy, z: (m.z ?? 0) + ov.oz } : m)
  })
  ;(rp.drawer_stacks ?? []).forEach(stack => {
    stack.box_parts.forEach(p => { const m = svgDbMeta(p, stack); partMap.set(m.id, m) })
    stack.slides.forEach(s => { const m = svgSlideMeta(s, stack); partMap.set(m.id, m) })
  })
  ;(rp.internal_slides ?? []).forEach(s => { const m = svgInternalSlideMeta(s); partMap.set(m.id, m) })
  addInsertMetas(rp, partMap, partOverrides)   // bought-in inserts (mirror / glass), z_faced_doors F9
  ;(customParts ?? []).filter(p => p.visible).forEach(p => { const m = svgCustomMeta(p); partMap.set(m.id, m) })
  if (partLabels)   for (const [id, lbl] of Object.entries(partLabels))   { const m = partMap.get(id); if (m) partMap.set(id, { ...m, label: lbl }) }
  if (partComments) for (const [id, cmt] of Object.entries(partComments)) { const m = partMap.get(id); if (m) partMap.set(id, { ...m, comment: cmt }) }

  const selOrigin = selectedPartId ? partMap.get(selectedPartId) ?? null : null

  // Snap corners: every drawn part / hardware rect corner (SVG-user space).
  const measurePts: MPt[] = []
  if (measureMode) {
    const push = (r: { x: number; y: number; w: number; h: number }) => measurePts.push(...rectCorners(r))
    rp.case_parts.forEach(p => { const m = svgCaseMeta(p); const pp = applyOv(p, m.id, partOverrides); const r = sideRect(pp as typeof p); if (r) push(toSVG(r.sz, r.cy_top, r.sw, r.sh)) })
    rp.toekick_parts.forEach(p => { const m = svgTkMeta(p); const pp = applyOv(p, m.id, partOverrides); const r = tkSideRect(pp as typeof p); push(toSVG(r.sz, r.cy_top, r.sw, r.sh)) })
    rp.internal_parts.forEach(p => { const m = svgIntMeta(p); const pp = applyOv(p, m.id, partOverrides); const r = intSideRect(pp as typeof p); push(toSVG(r.sz, r.cy_top, r.sw, r.sh)) })
    rp.face_zones.filter(z => z.face_type !== 'open').forEach(z => { const m = svgZoneMeta(z); const pp = applyOv(z, m.id, partOverrides); const r = zoneSideRect(pp as typeof z); push(toSVG(r.sz, r.cy_top, r.sw, r.sh)) })
    if (showInternals) {
      ;(rp.drawer_stacks ?? []).forEach(stack => {
        stack.box_parts.forEach(p => { const m = svgDbMeta(p, stack); const pp = applyOv(p, m.id, partOverrides); const r = dbSideRect(pp as typeof p); push(toSVG(r.sz, r.cy_top, r.sw, r.sh)) })
        stack.slides.forEach(s => { const m = svgSlideMeta(s, stack); const pp = applyOv(s, m.id, partOverrides); const r = slideSideRect(pp as typeof s); push(toSVG(r.sz, r.cy_top, r.sw, r.sh)) })
      })
      ;(rp.internal_slides ?? []).forEach(s => { const m = svgInternalSlideMeta(s); const pp = applyOv(s, m.id, partOverrides); const r = slideSideRect(pp as typeof s); push(toSVG(r.sz, r.cy_top, r.sw, r.sh)) })
    }
    ;(customParts ?? []).filter(p => p.visible).forEach(p => { const e = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz)); if (e.ez > 0 && e.ey > 0) push(toSVG(p.z, p.y + e.ey, e.ez, e.ey)) })
    // Drill-hole centres (carcase joints + slide-imposed), same projection as DrillOverlay.
    drills.forEach(dr => measurePts.push({ x: oz + dr.z, y: oy + dy - dr.y }))
    slideDrills.forEach(dr => measurePts.push({ x: oz + dr.z, y: oy + dy - dr.y }))
    hingeDrills.forEach(dr => measurePts.push({ x: oz + dr.z, y: oy + dy - dr.y }))
    measurePts.push(...hingeSnapPts(rp, hingeTri, proj))
  }
  const measure = useMeasure(!!measureMode, svgRef, measurePts)
  useModalCadHost(cad, svgRef, unit, { x: oz, y: oy + dy })

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    if (cad?.on) { e.stopPropagation(); return }
    if (measureMode) { e.stopPropagation(); measure.onClick(e); return }
    e.stopPropagation()
    onPartsAtPoint(svgHitParts(e, partMap), e.clientX, e.clientY)
  }

  function handleContextMenu(e: React.MouseEvent<SVGSVGElement>) {
    e.preventDefault(); e.stopPropagation()
    if (cad?.on) return
    if (measureMode) { measure.cancel(); return }
    const hits = svgHitParts(e, partMap)
    if (selectedPartId && hits.some(h => h.id === selectedPartId)) { onPartContextMenu?.(hits, e.clientX, e.clientY); return }
    // Side = Z/Y plane, X across the cabinet.
    const u = clientToSvgUser(svgRef.current, e.clientX, e.clientY)
    if (u && onEmptyContextMenu) onEmptyContextMenu({ x: 0, y: Math.round((oy + dy) - u.y), z: Math.round(u.x - oz) }, e.clientX, e.clientY)
  }

  return (
    <svg ref={svgRef} viewBox={viewBox} width="100%" height="100%" style={{ maxHeight: '100%', maxWidth: '100%', cursor: 'crosshair' }} onClick={handleClick} onContextMenu={handleContextMenu} onPointerMove={measureMode ? measure.onMove : undefined}>
      <rect x={oz - wallW} y={oy} width={wallW} height={dy} fill={C_WALL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
      <text x={oz - wallW/2} y={oy + dy/2} textAnchor="middle" dominantBaseline="central"
        fontSize={16} fill="#475569" fontFamily="system-ui,sans-serif"
        transform={`rotate(-90,${oz - wallW/2},${oy + dy/2})`}>WALL</text>
      <rect x={oz} y={oy} width={dz} height={dy} fill={wireMode ? '#050a12' : C_INT} />

      {showInternals && (rp.drawer_stacks ?? []).flatMap((stack, si) => [
        ...stack.box_parts.map((p, pi) => {
          const meta = svgDbMeta(p, stack)
          const pp = applyOv(p, meta.id, partOverrides)
          const r = dbSideRect(pp as typeof p); const s = toSVG(r.sz, r.cy_top, r.sw, r.sh)
          const ec = ebColor(ebByMatId, p.material_id)
          return <g key={`db${si}_${pi}`}>
            <PartShape x={s.x} y={s.y} w={s.w} h={s.h}
              box={dbBox3(p)} ov={partOverrides?.[meta.id]} project={proj}
              fill={wireMode ? 'transparent' : RC.drawerBox.fill}
              stroke={stroke(meta.id, RC.drawerBox.stroke)} strokeWidth={sw(meta.id, 0.5)}
              pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
            {ec && !trueD(meta.id) && <EdgeTapeSVG box={dbBox3(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="x" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
          </g>
        }),
        ...(stack.drawer_type === 'bin' ? binSvg(stack, 'side', (h, v) => proj(0, v, h), `bin${si}`) : []),
        ...(stack.drawer_type === 'bin' ? [] : stack.slides).map((sl, li) => {
          const meta = svgSlideMeta(sl, stack)
          const pp = applyOv(sl, meta.id, partOverrides)
          const r = slideSideRect(pp as typeof sl); const s = toSVG(r.sz, r.cy_top, r.sw, r.sh)
          return <SlideShape key={`sl${si}_${li}`} rectX={s.x} rectY={s.y} rectW={s.w} rectH={s.h}
            box={slideBox3(sl)} ov={partOverrides?.[meta.id]} project={proj}
            slide={pp} tris={triMap.get(triKey(sl) ?? '')} wireMode={wireMode} selected={sel(meta.id)}
            fill={RC.slide.fill} stroke={RC.slide.stroke} strokeWidth={sw(meta.id, 0.5)}
            strokeDasharray="3 2" dataPartId={meta.id} style={cp} />
        }),
      ])}

      {showInternals && (rp.internal_slides ?? []).map((sl, li) => {
        const meta = svgInternalSlideMeta(sl)
        const pp = applyOv(sl, meta.id, partOverrides)
        const r = slideSideRect(pp as typeof sl); const s = toSVG(r.sz, r.cy_top, r.sw, r.sh)
        return <SlideShape key={`isl${li}`} rectX={s.x} rectY={s.y} rectW={s.w} rectH={s.h}
          box={slideBox3(sl)} ov={partOverrides?.[meta.id]} project={proj}
          slide={pp} tris={triMap.get(triKey(sl) ?? '')} wireMode={wireMode} selected={sel(meta.id)}
          fill={RC.slide.fill} stroke={RC.slide.stroke} strokeWidth={sw(meta.id, 0.5)}
          strokeDasharray="3 2" dataPartId={meta.id} style={cp} />
      })}

      {rp.internal_parts.map((p, i) => {
        const meta = svgIntMeta(p)
        const pp = applyOv(p, meta.id, partOverrides)
        const r = intSideRect(pp as typeof p); const s = toSVG(r.sz, r.cy_top, r.sw, r.sh)
        const ec = ebColor(ebByMatId, p.material_id)
        return <g key={`sh${i}`}>
          <PartShape x={s.x} y={s.y} w={s.w} h={s.h}
            box={intBox3(p)} ov={partOverrides?.[meta.id]} project={proj}
            fill={wireMode ? 'transparent' : RC.shelf.fill}
            stroke={stroke(meta.id, RC.shelf.stroke)} strokeWidth={sw(meta.id, 0.5)}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={intBox3(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="x" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
        </g>
      })}

      {rp.case_parts.map((p, i) => {
        const meta = svgCaseMeta(p)
        const pp = applyOv(p, meta.id, partOverrides)
        const r = sideRect(pp as typeof p); if (!r) return null
        const s = toSVG(r.sz, r.cy_top, r.sw, r.sh)
        const ec = ebColor(ebByMatId, p.material_id)
        return <g key={`cp${i}`}>
          <PartShape x={s.x} y={s.y} w={s.w} h={s.h}
            box={caseBox(p)} ov={partOverrides?.[meta.id]} project={proj}
            fill={wireMode ? 'transparent' : RC.carcass.fill}
            stroke={stroke(meta.id, RC.carcass.stroke)} strokeWidth={sw(meta.id, 0.75)}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={caseBox(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="x" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
        </g>
      })}

      {rp.toekick_parts.map((p, i) => {
        const meta = svgTkMeta(p)
        const pp = applyOv(p, meta.id, partOverrides)
        const r = tkSideRect(pp as typeof p); const s = toSVG(r.sz, r.cy_top, r.sw, r.sh)
        const ec = ebColor(ebByMatId, p.material_id)
        return <g key={`tk${i}`}>
          <PartShape x={s.x} y={s.y} w={s.w} h={s.h}
            box={tkBox3(p)} ov={partOverrides?.[meta.id]} project={proj}
            fill={wireMode ? 'transparent' : RC.toekick.fill}
            stroke={stroke(meta.id, RC.toekick.stroke)} strokeWidth={sw(meta.id, 0.75)}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={tkBox3(p)} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="x" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
        </g>
      })}

      {rp.face_zones.filter(z => z.face_type !== 'open').map((z, i) => {
        const meta = svgZoneMeta(z)
        const pp = applyOv(z, meta.id, partOverrides)
        const r = zoneSideRect(pp as typeof z); const s = toSVG(r.sz, r.cy_top, r.sw, r.sh)
        const col = z.face_type === 'drawer_face' ? RC.drawer : RC.door
        const ec = ebColor(ebByMatId, z.material_id)
        // Sharknose fronts: the true side profile, back of the grip edge cut away.
        const sn = sharknoseProfile(z)?.map(q => proj(0, pp.Y + q.y, pp.Z + q.x))
        return <g key={`fz${i}`}>
          <PartShape x={s.x} y={s.y} w={s.w} h={s.h}
            box={zoneBox3(z)} ov={partOverrides?.[meta.id]} project={proj} outline={sn}
            fill={wireMode ? 'transparent' : col.fill}
            stroke={stroke(meta.id, col.stroke)} strokeWidth={sw(meta.id, wireMode ? 0.75 : 1)}
            fillOpacity={wireMode ? 1 : 0.85}
            pathD={trueD(meta.id)} dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={zoneBox3(z)} edge={sn && z.handle ? { ...meta.edge, [z.handle.grip_edge]: false } : meta.edge}
            kind={meta.panelKind} eb={ec} viewAxis="x" wire={wireMode} project={proj} ov={partOverrides?.[meta.id]} />}
          {/* Sharknose grip edge: the tape follows the land + bevel */}
          {(() => {
            if (!ec || !sn || !z.handle || !meta.edge[z.handle.grip_edge]) return null
            const band = sharknoseTapeBand(z, Math.max(ec.t, 0)); if (!band) return null
            const pts = band.map(q => proj(0, pp.Y + q.y, pp.Z + q.x)).map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
            return <polygon points={pts} fill={wireMode ? 'transparent' : ec.color} stroke={wireMode ? ec.color : '#1a1a1a'}
              strokeWidth={0.75} vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
          })()}
          {!trueD(meta.id) && !sn && <DoorPaneSectionSvg z={z} pos={pp} view="side" project={proj} selectedId={selectedPartId} />}
        </g>
      })}

      {(customParts ?? []).filter(p => p.visible).map((p, i) => {
        const meta = svgCustomMeta(p)
        const e = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz))
        if (e.ez <= 0 || e.ey <= 0) return null
        const s = toSVG(p.z, p.y + e.ey, e.ez, e.ey)
        const ec = p.material_id ? ebColor(ebByMatId, p.material_id) : null
        return <g key={`cust${i}`}>
          <PartShape x={s.x} y={s.y} w={Math.max(s.w, 1)} h={Math.max(s.h, 1)}
            box={{ x: p.x, y: p.y, z: p.z, w: e.ex, h: e.ey, d: e.ez }} ov={customRotOv(p)} project={proj}
            fill={wireMode ? 'transparent' : '#2d1a4a'}
            stroke={stroke(meta.id, '#a78bfa')} strokeWidth={sw(meta.id, 1.5)}
            strokeDasharray={sel(meta.id) ? undefined : '5 3'}
            dataPartId={meta.id} style={cp} />
          {ec && !trueD(meta.id) && <EdgeTapeSVG box={{ x: p.x, y: p.y, z: p.z, w: e.ex, h: e.ey, d: e.ez }} edge={meta.edge} kind={meta.panelKind} eb={ec} viewAxis="x" wire={wireMode} project={proj} ov={customRotOv(p)} />}
        </g>
      })}
      <DrillOverlay drills={drills}
        project={(_x, y, z) => ({ x: oz + z, y: oy + dy - y })} />
      {showDrilling && <HandOpMarkersSVG markers={handMarkers} project={proj} />}
      <HingeShapes rp={rp} project={proj} />
      <RailBlockShapes rp={rp} project={proj} />
      <BifoldTrackShapes rp={rp} project={proj} />
      <SliderShapesSVG rp={rp} project={(x, y, z) => (proj as (a: number, b: number, c: number) => { x: number; y: number })(x, y, z)} stroke="#9ca3af" strokeWidth={0.6} nonScaling />
      <SlideDrillOverlay drills={slideDrills} perp="x"
        project={(_x, y, z) => ({ x: oz + z, y: oy + dy - y })}
        dirOf={(a: DrillAxis) => a === 'z+' ? { dx: 1, dy: 0 } : a === 'z-' ? { dx: -1, dy: 0 } : a === 'y+' ? { dx: 0, dy: -1 } : { dx: 0, dy: 1 }} />
      <SlideDrillOverlay drills={hingeDrills} perp="x" color={HINGE_DRILL_COL}
        project={(_x, y, z) => ({ x: oz + z, y: oy + dy - y })}
        dirOf={(a: DrillAxis) => a === 'z+' ? { dx: 1, dy: 0 } : a === 'z-' ? { dx: -1, dy: 0 } : a === 'y+' ? { dx: 0, dy: -1 } : { dx: 0, dy: 1 }} />
      <rect x={oz} y={oy} width={dz} height={dy} fill="none" stroke="#6b7280" strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
      <line x1={oz-20} y1={oy+dy} x2={oz+dz+20} y2={oy+dy} stroke="#334155" strokeWidth={2} strokeDasharray="8 4" vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
      {/* Height split (z_cabinet_split): the cut across the side, as in the elevation. */}
      {(normaliseSplit(cab.split)?.at ?? []).map((h, i) => (
        <g key={`split${i}`} style={{ pointerEvents: 'none' }}>
          <line x1={oz - 20} y1={oy + dy - h} x2={oz + dz + 20} y2={oy + dy - h}
            stroke="#ef4444" strokeWidth={1.5} strokeDasharray="8 4" vectorEffect="non-scaling-stroke" />
          <text x={oz + dz + 24} y={oy + dy - h + 4} fill="#ef4444" fontSize={12}>SPLIT {roundMm(h)}</text>
        </g>
      ))}

      {dimH(oz, oz + dz, oy - 50, `${dz}mm`, false)}
      {kickZmin < Infinity && dimH(oz + kickZmin, oz + kickZmax, oy + dy + 30, `${roundMm(kickZmax - kickZmin)}mm`)}
      {/* Three vertical (height) dimension columns, spaced so the white labels
          don't collide: inner = breakdown (face heights + toe kick), middle =
          gaps/reveals, outer = overall height. */}
      {dimV(visibleZones.length > 0 ? oz + dz + 290 : oz + dz + 185, oy, oy + dy, `${dy}mm`, true)}
      {tkHeight > 0 && dimV(oz + dz + 90, oy + dy - tkHeight, oy + dy, `${roundMm(tkHeight)}mm`, true)}
      {visibleZones.map((z, i) => {
        const y1 = oy + dy - (z.Y + z.DY)
        const y2 = oy + dy - z.Y
        const next = visibleZones[i + 1]
        const gap = next ? next.Y - (z.Y + z.DY) : 0
        return (
          <g key={`fd${i}`}>
            {dimV(oz + dz + 90, y1, y2, `${roundMm(z.DY)}mm`, true)}
            {gap > 1 && dimV(oz + dz + 185, oy + dy - next.Y, y1, `${roundMm(gap)}mm`, true)}
          </g>
        )
      })}
      {selOrigin != null && selOrigin.z != null && selOrigin.y != null && (
        <OriginMarker sx={oz + selOrigin.z} sy={oy + dy - selOrigin.y} hLabel="Z" vLabel="Y" />
      )}
      {measureMode && <MeasureOverlay start={measure.start} end={measure.end} cursor={measure.cursor} snapped={measure.snapped} unit={unit} vb={vb} pts={measurePts} />}
      <CabinetFixturesOverlay view="side" fixtures={fixtures ?? []} map={(_x, y, z) => ({ x: oz + z, y: oy + dy - y })}
        selectedId={selectedFixtureId} onSelect={onFixtureSelect} />
      {cad?.overlay}
    </svg>
  )
}

// ── Fallback approximate views (used when resolver data not available) ─────────

export function TopView({ cab }: { cab: CabinetInstance }) {
  const { dx, dz, has_carcass, has_face } = cab
  const wallH = 50
  const vw = dx + L + R
  const vh = dz + T + B + wallH
  const x0 = L, y0 = T + wallH
  const { svgRef, viewBox } = useSvgZoom(vw, vh)

  return (
    <svg ref={svgRef} viewBox={viewBox} width="100%" height="100%" style={{ maxHeight: '100%', maxWidth: '100%' }}>
      <rect x={x0} y={T} width={dx} height={wallH} fill={C_WALL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <text x={x0 + dx/2} y={T + wallH/2} textAnchor="middle" dominantBaseline="central" fontSize={20} fill="#475569" fontFamily="system-ui,sans-serif" letterSpacing={2}>WALL</text>
      <rect x={x0} y={y0} width={dx} height={dz} fill={C_INT} />
      {has_carcass && <>
        <rect x={x0} y={y0} width={dx} height={BT} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <rect x={x0} y={y0} width={PT} height={dz} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <rect x={x0 + dx - PT} y={y0} width={PT} height={dz} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </>}
      {has_face && (
        <rect x={x0} y={y0 + dz - FF} width={dx} height={FF} fill={C_FACE} stroke="#6b7280" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      )}
      <rect x={x0} y={y0} width={dx} height={dz} fill="none" stroke="#6b7280" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      <text x={x0 + dx/2} y={y0 + dz + 22} textAnchor="middle" dominantBaseline="central" fontSize={18} fill="#374151" fontFamily="system-ui,sans-serif">ACCESS</text>
      {dimH(x0, x0 + dx, y0 + dz + 50, `${dx}mm`)}
      {dimV(x0 - 50, y0, y0 + dz, `${dz}mm`)}
      {viewLabel(x0 + dx/2, vh - 14, 'TOP — WIDTH × DEPTH')}
    </svg>
  )
}

export function ElevationView({ cab }: { cab: CabinetInstance }) {
  const { dx, dy, has_carcass, has_face, has_toekick, assembly_class, top_type } = cab
  const isBase = assembly_class === 'base' || assembly_class === 'base_corner'
  const carcH = isBase ? dy - TKH : dy
  const vw = dx + L + R
  const vh = dy + T + B
  const x0 = L, y0 = T
  const { svgRef, viewBox } = useSvgZoom(vw, vh)

  return (
    <svg ref={svgRef} viewBox={viewBox} width="100%" height="100%" style={{ maxHeight: '100%', maxWidth: '100%' }}>
      <rect x={x0} y={y0} width={dx} height={carcH} fill={C_INT} />
      {isBase && has_toekick && (
        <rect x={x0} y={y0 + carcH} width={dx} height={TKH} fill="#080f1a" stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      )}
      {has_carcass && <>
        <rect x={x0} y={y0} width={PT} height={carcH} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <rect x={x0 + dx - PT} y={y0} width={PT} height={carcH} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {top_type === 'full_top'
          ? <rect x={x0} y={y0} width={dx} height={PT} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          : <>
              <rect x={x0} y={y0} width={FFS} height={PT} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <rect x={x0 + dx - FFS} y={y0} width={FFS} height={PT} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </>
        }
        {isBase && <rect x={x0} y={y0 + carcH - PT} width={dx} height={PT} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
      </>}
      {has_face && <>
        <rect x={x0} y={y0} width={FFS} height={carcH} fill={C_FACE} stroke="#6b7280" strokeWidth={1} opacity={0.55} vectorEffect="non-scaling-stroke" />
        <rect x={x0 + dx - FFS} y={y0} width={FFS} height={carcH} fill={C_FACE} stroke="#6b7280" strokeWidth={1} opacity={0.55} vectorEffect="non-scaling-stroke" />
        <rect x={x0} y={y0} width={dx} height={FFR} fill={C_FACE} stroke="#6b7280" strokeWidth={1} opacity={0.55} vectorEffect="non-scaling-stroke" />
        <rect x={x0} y={y0 + carcH - FFR} width={dx} height={FFR} fill={C_FACE} stroke="#6b7280" strokeWidth={1} opacity={0.55} vectorEffect="non-scaling-stroke" />
      </>}
      <rect x={x0} y={y0} width={dx} height={dy} fill="none" stroke="#6b7280" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      <line x1={x0-20} y1={y0+dy} x2={x0+dx+20} y2={y0+dy} stroke="#334155" strokeWidth={2} strokeDasharray="10 5" vectorEffect="non-scaling-stroke" />
      {dimH(x0, x0+dx, y0-50, `${dx}mm`, true)}
      {dimV(x0-50, y0, y0+dy, `${dy}mm`)}
      {viewLabel(x0+dx/2, vh-14, 'ELEVATION — WIDTH × HEIGHT')}
    </svg>
  )
}

export function SideView({ cab }: { cab: CabinetInstance }) {
  const { dz, dy, has_carcass, has_face, has_toekick, assembly_class, top_type } = cab
  const isBase = assembly_class === 'base' || assembly_class === 'base_corner'
  const carcH = isBase ? dy - TKH : dy
  const vw = dz + L + R + 60
  const vh = dy + T + B
  const x0 = L, y0 = T
  const wallW = 50
  const { svgRef, viewBox } = useSvgZoom(vw, vh)

  return (
    <svg ref={svgRef} viewBox={viewBox} width="100%" height="100%" style={{ maxHeight: '100%', maxWidth: '100%' }}>
      <rect x={x0 - wallW} y={y0} width={wallW} height={dy} fill={C_WALL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      <text x={x0 - wallW/2} y={y0 + dy/2} textAnchor="middle" dominantBaseline="central" fontSize={18} fill="#475569" fontFamily="system-ui,sans-serif"
        transform={`rotate(-90,${x0 - wallW/2},${y0 + dy/2})`}>WALL</text>
      <rect x={x0} y={y0} width={dz} height={carcH} fill={C_INT} />
      {isBase && has_toekick && (
        <rect x={x0} y={y0 + carcH} width={dz} height={TKH} fill="#080f1a" stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      )}
      {has_carcass && <>
        <rect x={x0} y={y0} width={BT} height={dy} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {top_type === 'full_top'
          ? <rect x={x0} y={y0} width={dz} height={PT} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          : <>
              <rect x={x0} y={y0} width={BT + PT} height={PT} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <rect x={x0 + dz - FF - PT} y={y0} width={FF + PT} height={PT} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
            </>
        }
        {isBase && <rect x={x0} y={y0 + carcH - PT} width={dz} height={PT} fill={C_PANEL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
        {isBase && has_toekick && (
          <rect x={x0 + dz - 60} y={y0 + carcH} width={60} height={TKH} fill={C_WALL} stroke={C_STROKE} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        )}
      </>}
      {has_face && (
        <rect x={x0 + dz - FF} y={y0} width={FF} height={carcH} fill={C_FACE} stroke="#6b7280" strokeWidth={1.5} opacity={0.6} vectorEffect="non-scaling-stroke" />
      )}
      <rect x={x0} y={y0} width={dz} height={dy} fill="none" stroke="#6b7280" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      <line x1={x0-20} y1={y0+dy} x2={x0+dz+20} y2={y0+dy} stroke="#334155" strokeWidth={2} strokeDasharray="10 5" vectorEffect="non-scaling-stroke" />
      {dimH(x0, x0+dz, y0-50, `${dz}mm`, true)}
      {dimV(x0+dz+55, y0, y0+dy, `${dy}mm`, true)}
      {isBase && has_toekick && dimV(x0+dz+90, y0+carcH, y0+dy, `${TKH}mm`, true)}
      {viewLabel(x0+dz/2, vh-14, 'SIDE — DEPTH × HEIGHT')}
    </svg>
  )
}
