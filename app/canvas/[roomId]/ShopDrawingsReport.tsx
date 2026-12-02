// Shop drawings package (z_shop_drawings S3): one PDF per room — plan, then
// one elevation per wall — every sheet at the package scale on the same paper
// unless that sheet has its own scale, each with its heading top-left and the
// company title block at the foot ("Sheet n of N"). A sheet that doesn't fit is
// named in a warning; it is never rescaled on its own. Drawings can be dragged
// on the page. Previews are true page layouts (WYSIWYG with the PDF).
'use client'
import { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react'
import { svg2pdf } from 'svg2pdf.js'
import { armSave, armPrint, reportDoc, saveReport } from './pdfCombine'
import type { Project, Room, Wall, CabinetInstance, RoomFixture, RoomAnnotation, BenchtopInstance } from '@/src/lib/types'
import type { ResolvedCabinet } from '@/src/lib/resolver/types'
import type { LayerSet } from '@/src/lib/displayLayers/registry'
import { resolveLayerView, type LayerView } from '@/src/lib/displayLayers/resolve'
import { fixtureLayer } from '@/src/lib/fixtureGeometry'
import { useCompanyTitle } from '@/src/lib/shopDrawings/companyTitle'
import { useTutorial } from '@/src/lib/tutorial/store'
import { benchDimHeights } from './benchDims'
import PlanViewReportSVG, { type PlanViewPageOptions } from './PlanViewReportSVG'
import ElevationPrintSVG, { type ElevationPageOptions } from './ElevationPrintSVG'
import { useReturnSectionData, returnCabinetsOfWalls } from './ReturnSectionSVG'
import { useReportLayerSet, ReportLayerSetSelect } from './ReportLayerSetPicker'
import ShopTitleBlock, { SheetHeading, HEADING_H, sheetTitle, pageLayout, titleBlockHeight, scaleText } from './ShopTitleBlock'
import { packViews } from '@/src/lib/shopDrawings/sheetPack'
import { useBatchDownload } from './useBatchDownload'
import Room3DCapture, { Shot3DSVG, type Bt3DPrint } from './Room3DCapture'
import { autoShots, shotsPerSheet, type Shot3D } from '@/src/lib/shopDrawings/shots3d'
import type { HiddenLineResult } from '@/src/lib/shopDrawings/hiddenLine'
import AnnotationLayer from './AnnotationLayer'
import { IDENTITY_FRAME } from '@/src/lib/annotations/geometry'
import { isSpecBlock, layoutSpecSheet, drawnBounds } from '@/src/lib/annotations/blocks'
import { elevationViews, type ElevSide } from '@/src/lib/shopDrawings/elevationViews'
import type { SbPrint } from './useSplashbacks'
import CanvasContextMenu from './CanvasContextMenu'
import type { ContextMenuItem } from './canvasTypes'
import type { LabelOff } from '@/src/lib/labelOffsets'
import { applyTextEdits, editsKey, textHitAt, parentDelta, type PrintEdits, type TextHit, type TextOff } from '@/src/lib/shopDrawings/textEdits'

/** Editing in the preview (z_shop_drawings E1–E3): drag a CAD note, a cabinet number or a
 *  dimension figure. Notes and cabinet numbers save their own data (the canvas follows);
 *  other text is kept per view + scale in rooms.print_edits. */
export interface ShopEdit {
  /** Move a CAD note by (dx, dy) in its frame (model mm). */
  moveAnnotation: (id: string, dx: number, dy: number) => void
  /** Elevation cabinet number: offset from the cabinet's box centre; null = default spot. */
  moveCabLabel:   (id: string, off: LabelOff | null) => void
  savePrintEdits: (edits: PrintEdits) => void
}

const PAPER: Record<string, { w: number; h: number; label: string }> = {
  A4L: { w: 297, h: 210, label: 'A4' }, A3L: { w: 420, h: 297, label: 'A3' },
  A2L: { w: 594, h: 420, label: 'A2' }, A1L: { w: 841, h: 594, label: 'A1' },
}
const MARGIN = 10
const LS_SHEETS = 'shop-drawings-sheets'
/** Per-sheet scale overrides + drawing offsets, per room (Mark, 2026-11-01). */
const LS_SCALES = 'shop-drawings-scales'
const LS_OFFSETS = 'shop-drawings-offsets'
const SHEET_SCALES = [5, 10, 15, 20, 25, 30, 40, 50, 100]

/** A per-room map of sheet key → T, remembered in localStorage (per viewer). */
function useRoomMap<T>(storageKey: string, roomId: string) {
  const [map, setMap] = useState<Record<string, T>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}')[roomId]
      if (saved && typeof saved === 'object') return saved as Record<string, T>
    } catch { /* ignore */ }
    return {}
  })
  useEffect(() => {
    try {
      const all = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
      localStorage.setItem(storageKey, JSON.stringify({ ...all, [roomId]: map }))
    } catch { /* storage unavailable */ }
  }, [storageKey, map, roomId])
  const set = (key: string, v: T | undefined) => setMap(prev => {
    const next = { ...prev }
    if (v === undefined) delete next[key]; else next[key] = v
    return next
  })
  return [map, set] as const
}

// Page extras follow the Plan View / Elevation Views toggles (same storage keys);
// the title block is always on in the package.
function readPage<T extends object>(key: string, defaults: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const s = JSON.parse(raw)
      return Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, typeof s[k] === 'boolean' ? s[k] : v])) as T
    }
  } catch { /* ignore malformed storage */ }
  return defaults
}

type Sheet = { key: string; title: string; wall?: Wall; side?: ElevSide; shots?: Shot3D[]
  /** Its caption on a shared sheet ("Plan", "Elevation W1"). */
  short?: string
  /** A shared sheet: the plan + elevations drawn on it. */
  views?: Sheet[] }
/** Plan + elevations on one sheet when they all fit (S4; Mark, 2026-11-26). On unless switched off. */
const KEY_COMBO = 'combo'
const LS_COMBINE = 'shop-drawings-combine'
const VIEW_GAP = 8     // mm between views on a shared sheet
const CAPTION_H = 5    // mm above each view for its name + scale

/** "Plan  1 : 20" above a view on a shared sheet (paper mm). */
function ViewCaption({ title, scale, width }: { title: string; scale: number; width: number }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${width} ${CAPTION_H}`}
      width={`${width}mm`} height={`${CAPTION_H}mm`} style={{ width: '100%', height: 'auto', display: 'block' }}
      fontFamily="Arial, Helvetica, sans-serif" fill="#000">
      <text x={0} y={CAPTION_H * 0.5} dominantBaseline="central" fontSize={3}>
        <tspan fontWeight="bold">{title}</tspan><tspan dx={3}>{scaleText(scale)}</tspan>
      </text>
    </svg>
  )
}
/** The 3D views (S8) — not to scale; one tick for all of them, laid out over as many sheets as they need. */
const KEY_3D = '3d'
const LS_3D_OFF = 'shop-drawings-3d-off'
const SHOT_GAP = 4   // mm between views on a 3D sheet

/** Views laid out in the band: 1 → whole band; 2 → side by side; 3–4 → 2 × 2. */
function shotCells(n: number, x: number, y: number, w: number, h: number) {
  const cols = n === 1 ? 1 : 2, rows = Math.ceil(n / cols)
  const cw = (w - SHOT_GAP * (cols - 1)) / cols, ch = (h - SHOT_GAP * (rows - 1)) / rows
  return Array.from({ length: n }, (_, i) => ({ x: x + (i % cols) * (cw + SHOT_GAP), y: y + Math.floor(i / cols) * (ch + SHOT_GAP), w: cw, h: ch }))
}

/** The spec blocks' own sheet (Mark, 2026-10-25): first, when the plan only fits without them. */
const KEY_SPECS = 'specs'
/** The spec sheet is NTS, so it's enlarged to fill the drawing area — up to this much (Mark, 2026-10-26). */
const SPEC_MAX_ZOOM = 2.5
/** Paper mm of white around the spec boxes on their sheet. */
const SPEC_MARGIN = 2

/** Zoom that fits a w × h paper-mm drawing into the area, capped at SPEC_MAX_ZOOM. */
function specZoom(w: number, h: number, areaW: number, areaH: number): number {
  return Math.max(1, Math.min(SPEC_MAX_ZOOM, areaW / w, areaH / h))
}

/** Spec blocks side by side at their paper size; viewBox in frame mm like the plan. */
function SpecSheetSVG({ annotations, scale, maxW, maxH, layers, printColours, svgRef }: {
  annotations: RoomAnnotation[]
  scale: number
  maxW: number
  maxH: number
  layers: LayerView
  printColours: boolean
  svgRef: (el: SVGSVGElement | null) => void
}) {
  // Wrap the blocks at whichever row width lets the sheet be enlarged the most:
  // narrower rows stack the blocks so they can grow to fill a page's height.
  let best: { laid: RoomAnnotation[]; b: NonNullable<ReturnType<typeof drawnBounds>>; zoom: number } | null = null
  for (let z = 1; z <= SPEC_MAX_ZOOM + 0.001; z += 0.125) {
    const laid = layoutSpecSheet(annotations, scale, maxW / z)
    const b = drawnBounds(laid, scale)
    if (!b) continue
    const zoom = specZoom((b.maxX - b.minX) / scale + 2 * SPEC_MARGIN, (b.maxY - b.minY) / scale + 2 * SPEC_MARGIN, maxW, maxH)
    if (!best || zoom > best.zoom + 0.001) best = { laid, b, zoom }
  }
  if (!best) return null
  const { laid, b } = best
  const pad = SPEC_MARGIN * scale   // clear of the boxes' borders
  const x = b.minX - pad, y = b.minY - pad, w = b.maxX - b.minX + pad * 2, h = b.maxY - b.minY + pad * 2
  return (
    <svg ref={svgRef} viewBox={`${x} ${y} ${w} ${h}`} xmlns="http://www.w3.org/2000/svg" data-vb-w={w} data-vb-h={h}
      fontFamily="Arial, Helvetica, sans-serif" style={{ width: '100%', height: 'auto', background: 'white', display: 'block' }}>
      <AnnotationLayer annotations={laid} frame={IDENTITY_FRAME} paper={scale} layers={layers} printColours={printColours} />
    </svg>
  )
}

/** A layer view with some items always hidden. */
function without(v: LayerView, ...ids: string[]): LayerView {
  return { ...v, show: id => !ids.includes(id) && v.show(id), any: (...xs) => xs.some(id => !ids.includes(id) && v.show(id)) }
}

export default function ShopDrawingsReport({ project, room, walls, cabinets, planResolved, elevResolved, threeDResolved, bt3d, fixtures = [], annotations = [],
  benchtops = [], benchTopZ, layerSets, activeLayerSetId, scale, paperKey, onDeleteSavedShot, batch, sb, edit }: {
  /** Drag text in the preview (the open room only). */
  edit?: ShopEdit
  /** Splashbacks (z_splashback) — plan band + on the elevations. */
  sb?: SbPrint
  /** Job Reports, several rooms: download as soon as ready, then call this (useBatchDownload). */
  batch?: () => void
  /** Remove a view saved from the 3D view (room.shop_3d_shots). */
  onDeleteSavedShot?: (id: string) => void
  /** Resolved parts with the 3D view's hidden parts removed. */
  threeDResolved: Map<string, ResolvedCabinet>
  /** Benchtop slab inputs for the 3D views (the canvas's thickness cascade + edge profiles). */
  bt3d?: Omit<Bt3DPrint, 'benchtops'>
  project:  Project | null
  room:     Room
  walls:    Wall[]
  cabinets: CabinetInstance[]
  planResolved: Map<string, ResolvedCabinet>
  elevResolved: Map<string, ResolvedCabinet>
  fixtures?:    RoomFixture[]
  /** CAD annotations — plan notes print on the plan sheet, elevation notes on their wall's sheet. */
  annotations?: RoomAnnotation[]
  benchtops?:   BenchtopInstance[]
  benchTopZ?:   (bt: BenchtopInstance) => number
  layerSets: LayerSet[]
  activeLayerSetId: string | null
  scale:    number
  paperKey: string
}) {
  const company = useCompanyTitle()
  const paper = PAPER[paperKey] ?? PAPER.A3L
  const layout = pageLayout(paper, MARGIN, titleBlockHeight(company), HEADING_H)

  const [planSet, setPlanSetId] = useReportLayerSet('plan-view-layer-set', layerSets, activeLayerSetId)
  const [elevSet, setElevSetId] = useReportLayerSet('elevation-print-layer-set', layerSets, activeLayerSetId)
  // Shop drawings never print cabinet names on the plan nor sizes on the elevations
  // (Mark, 2026-10-21), whatever the layer set — the spec block / schedules carry them.
  // Kick names only where the set turns them on outright (the Kicks set's KICK PLAN, Mark 2026-11-15).
  const planLayers = useMemo(() => {
    const kickNames = planSet?.settings?.plan?.items?.kick_labels?.visible === true
    return without(resolveLayerView(planSet, 'plan'), 'cabinet_labels', ...(kickNames ? [] : ['kick_labels']))
  }, [planSet])
  const elevLayers = useMemo(() => without(resolveLayerView(elevSet, 'elevation'), 'cabinet_sizes'), [elevSet])
  const planAnnots = useMemo(() => annotations.filter(a => a.view === 'plan'), [annotations])
  const [planShow] = useState<PlanViewPageOptions>(() => ({
    ...readPage('plan-view-layers', { titleBlock: true, annotColours: false }), titleBlock: true }))
  const [elevShow] = useState<ElevationPageOptions>(() => ({
    ...readPage('elevation-print-layers', { returnWalls: true, titleBlock: true, annotColours: false }), titleBlock: true }))

  // Sheets: the plan, then each wall in wall order, back sides + islands too (the 3D views follow, below).
  const elevViews = useMemo(() => elevationViews(walls, cabinets), [walls, cabinets])
  const baseSheets: Sheet[] = useMemo(() => [
    { key: 'plan', title: `${room.name} Plan`, short: 'Plan' },
    ...elevViews.map(v => ({ key: v.key, title: `${room.name} Elevation ${v.name}`, short: `Elevation ${v.name}`, wall: v.wall, side: v.side })),
  ], [elevViews, room.name])
  // Return cabinet sections (z_section_view R1): part overrides for every wall sheet, loaded once.
  const retCabs = useMemo(() => returnCabinetsOfWalls(walls.filter(w => w.wall_type === 'standard'), walls, cabinets), [walls, cabinets])
  const returnSec = useReturnSectionData(retCabs, elevResolved, elevLayers.show('return_sections'))

  // 3D views: auto shots, captured off-screen once per open (or on Re-render).
  // Own layer set for the 3D views — the elevation set's 3D settings often hide
  // fronts / tops or ghost the carcase (Mark, 2026-10-21). Defaults to the canvas's set.
  const [threeDSet, setThreeDSetId] = useReportLayerSet('shop-3d-layer-set', layerSets, activeLayerSetId)
  const threeDLayers = useMemo(() => resolveLayerView(threeDSet, '3d'), [threeDSet])
  // Auto views (each run, islands both sides) + views saved from the 3D view; each can be switched off.
  const allShots = useMemo(() => [
    ...autoShots(walls, cabinets, room.room_dy ?? 2400),
    ...(room.shop_3d_shots ?? []).map(s => ({ ...s, saved: true })),
  ], [walls, cabinets, room.room_dy, room.shop_3d_shots])
  const [shotsOff, setShotsOff] = useState<Set<string>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_3D_OFF) ?? '{}')[room.id]
      if (Array.isArray(saved)) return new Set(saved as string[])
    } catch { /* ignore */ }
    return new Set()
  })
  useEffect(() => {
    try {
      const all = JSON.parse(localStorage.getItem(LS_3D_OFF) ?? '{}')
      localStorage.setItem(LS_3D_OFF, JSON.stringify({ ...all, [room.id]: [...shotsOff] }))
    } catch { /* storage unavailable */ }
  }, [shotsOff, room.id])
  const shots = allShots.filter(s => !shotsOff.has(s.id))
  const [shotResults, setShotResults] = useState<Record<string, HiddenLineResult>>({})
  const [captureRun, setCaptureRun] = useState(0)
  const pending = shots.filter(s => !shotResults[s.id])
  const captured = shots.length > 0 && pending.length === 0
  const perSheet = shotsPerSheet(walls)

  // Ticks: remembered per room; by default the plan + walls with cabinets on them,
  // back sides included (an island's seating side: Mark 2026-12-02, RHK6478 Kitchen).
  const [ticked, setTicked] = useState<Set<string>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_SHEETS) ?? '{}')[room.id]
      if (Array.isArray(saved)) return new Set(saved as string[])
    } catch { /* ignore */ }
    return new Set(['plan', ...elevViews.filter(v => cabinets.some(c => c.wall_id === v.wall.id)).map(v => v.key), KEY_3D])
  })
  useEffect(() => {
    try {
      const all = JSON.parse(localStorage.getItem(LS_SHEETS) ?? '{}')
      localStorage.setItem(LS_SHEETS, JSON.stringify({ ...all, [room.id]: [...ticked] }))
    } catch { /* storage unavailable */ }
  }, [ticked, room.id])
  const toggle = (key: string) => setTicked(prev => {
    const next = new Set(prev)
    if (next.has(key)) next.delete(key); else next.add(key)
    return next
  })
  // Scale per sheet: its override, else the package scale. The spec sheet (NTS)
  // lays out at the plan's scale.
  const [scaleOv, setScaleOv] = useRoomMap<number>(LS_SCALES, room.id)
  const scaleOf = (key: string): number =>
    key === KEY_SPECS || key === 'plan:full' ? scaleOf('plan') : (scaleOv[key] ?? scale)
  // Where each drawing was dragged to: paper-mm offset from its centred spot.
  const [offsets, setOffset] = useRoomMap<{ x: number; y: number }>(LS_OFFSETS, room.id)
  // Plan + elevations on one sheet when they fit (per computer, all rooms).
  const [combine, setCombine] = useState(() => {
    try { return localStorage.getItem(LS_COMBINE) !== '0' } catch { return true }
  })
  useEffect(() => {
    try { localStorage.setItem(LS_COMBINE, combine ? '1' : '0') } catch { /* storage unavailable */ }
  }, [combine])

  // Drawing sizes (paper mm) come from each SVG's data-vb-* once it has rendered
  // ('plan:full' = the plan with its spec blocks, whether or not they're on it).
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number }>>({})
  // Spec blocks move to their own first sheet when the plan doesn't fit with them.
  const specAnnots = planAnnots.filter(isSpecBlock)
  const fullPlan = sizes['plan:full']
  const moveSpecs = specAnnots.length > 0 && !!fullPlan
    && (fullPlan.w > layout.usableW + 0.01 || fullPlan.h > layout.usableH + 0.01)

  // 3D pages: the switched-on views, perSheet at a time.
  const threeDPages: Sheet[] = []
  for (let i = 0; i < shots.length; i += perSheet) {
    threeDPages.push({ key: `${KEY_3D}:${i / perSheet}`, title: `${room.name} 3D`, shots: shots.slice(i, i + perSheet) })
  }
  const specSheet: Sheet[] = moveSpecs ? [{ key: KEY_SPECS, title: `${room.name} Specifications` }] : []
  // Small room: every ticked plan / elevation view on one sheet, each at its own
  // scale, when they all fit in the drawing area together. Otherwise one per sheet.
  const members = baseSheets.filter(s => ticked.has(s.key))
  const comboPos = combine && members.length > 1 && members.every(s => sizes[s.key])
    ? packViews(members.map(s => ({ key: s.key, ...sizes[s.key] })), layout.usableW, layout.usableH, VIEW_GAP, CAPTION_H)
    : null
  const comboSheet: Sheet[] = comboPos ? [{
    key: KEY_COMBO, views: members,
    title: `${room.name} ${members[0].key === 'plan' ? `Plan + Elevation${members.length > 2 ? 's' : ''}` : 'Elevations'}`,
  }] : []
  // On a shared sheet the views leave their own pages (unticked ones stay mounted, hidden, to be measured).
  const sheets = [...specSheet, ...comboSheet, ...baseSheets.filter(s => !comboPos || !ticked.has(s.key)), ...threeDPages]
  // The specs sheet goes with the plan's tick.
  const printed = sheets.filter(s => (s.shots ? ticked.has(KEY_3D) : s.views ? true : ticked.has(s.key === KEY_SPECS ? 'plan' : s.key)))
  /** The to-scale drawings on a sheet. */
  const viewsOf = (s: Sheet): Sheet[] => s.views ?? (s.shots ? [] : [s])
  /** A view's dragged offset is kept apart for the shared sheet. */
  const offKey = (key: string) => (comboPos?.[key] ? `${KEY_COMBO}:${key}` : key)

  const drawRefs = useRef<Map<string, SVGSVGElement>>(new Map())
  const pageRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const planRef = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      // Keep the last size of a drawing that's between pages (moving onto / off the shared sheet).
      const next: Record<string, { w: number; h: number }> = { ...sizes }
      const read = (key: string, el: SVGSVGElement | null | undefined, attr = 'vb') => {
        const w = Number(el?.getAttribute(`data-${attr}-w`)), h = Number(el?.getAttribute(`data-${attr}-h`))
        if (w > 0 && h > 0) next[key] = { w: w / scaleOf(key), h: h / scaleOf(key) }
      }
      read('plan', planRef.current)
      read('plan:full', planRef.current, 'full')
      for (const [k, el] of drawRefs.current) read(k, el)
      const same = Object.keys(next).length === Object.keys(sizes).length
        && Object.entries(next).every(([k, v]) => sizes[k]?.w === v.w && sizes[k]?.h === v.h)
      if (!same) setSizes(next)
    })
    return () => cancelAnimationFrame(id)
  })

  /** Paper-mm box of a sheet's drawing: centred across, centred in the band between heading and title block. */
  const place = (key: string) => {
    // 3D views aren't to scale: they fill the band.
    if (key.startsWith(KEY_3D)) return { x: MARGIN, y: layout.top, w: layout.usableW, h: layout.usableH, fits: true }
    const s0 = sizes[key]
    if (!s0) return null
    // NTS spec sheet: enlarged to fill the band (the PDF scales the vector with the box).
    const z = key === KEY_SPECS ? specZoom(s0.w, s0.h, layout.usableW, layout.usableH) : 1
    const s = { w: s0.w * z, h: s0.h * z }
    const o = offsets[offKey(key)] ?? { x: 0, y: 0 }
    // On the shared sheet: its packed spot, under its caption.
    const cp = comboPos?.[key]
    const x = MARGIN + (cp ? cp.x : Math.max(0, (layout.usableW - s.w) / 2)) + o.x
    const y = layout.top + (cp ? cp.y + CAPTION_H : Math.max(0, (layout.usableH - s.h) / 2)) + o.y
    return {
      x, y, w: s.w, h: s.h,
      // Inside the drawing area where it's been dragged to, not just small enough.
      fits: x >= MARGIN - 0.01 && x + s.w <= MARGIN + layout.usableW + 0.01
        && y >= layout.top - 0.01 && y + s.h <= layout.top + layout.usableH + 0.01,
    }
  }
  const misfits = printed.flatMap(viewsOf).filter(s => { const p = place(s.key); return p && !p.fits })

  const [busy, setBusy] = useState(false)
  const safeName = (s: string) => s.replace(/[^\w-]+/g, '_')
  const fileName = `shop-drawings-${safeName(project?.job_number || project?.name || 'job')}-${safeName(room.name)}.pdf`
  async function handleDownload(print = false) {
    if (printed.length === 0) return
    // Save As on a click (a batch run asked once, up front).
    if (print) armPrint()
    else if (!batch && !(await armSave(fileName))) return
    useTutorial.getState().emit('shop_pdf')
    setBusy(true)
    try {
      const orientation = paper.w >= paper.h ? 'landscape' : 'portrait'
      const doc = reportDoc(paper.w, paper.h)
      for (let i = 0; i < printed.length; i++) {
        const sheet = printed[i]
        const page = pageRefs.current.get(sheet.key)
        // Each to-scale drawing on the page with its paper-mm box (several on a shared sheet).
        const drawings = [...(page?.querySelectorAll<HTMLElement>('[data-role="drawing"]') ?? [])].flatMap(el => {
          const svg = el.querySelector<SVGSVGElement>('svg'), box = place(el.dataset.view ?? '')
          return svg && box ? [{ svg, box }] : []
        })
        if (!page || (drawings.length === 0 && !sheet.shots)) continue
        if (i > 0) doc.addPage([paper.w, paper.h], orientation)

        const heading = page.querySelector<SVGSVGElement>('[data-role="heading"] svg')
        if (heading) await svg2pdf(heading, doc, { x: MARGIN, y: MARGIN, width: layout.usableW, height: HEADING_H })

        if (sheet.shots) {
          // 3D views: each cell's paper-mm box is on its element.
          for (const cell of page.querySelectorAll<HTMLElement>('[data-role="shot"]')) {
            const svg = cell.querySelector('svg')
            const d = cell.dataset
            if (svg) await svg2pdf(svg, doc, { x: Number(d.x), y: Number(d.y), width: Number(d.w), height: Number(d.h) })
          }
        } else {
          for (const cap of page.querySelectorAll<HTMLElement>('[data-role="caption"]')) {
            const svg = cap.querySelector('svg')
            const d = cap.dataset
            if (svg) await svg2pdf(svg, doc, { x: Number(d.x), y: Number(d.y), width: Number(d.w), height: Number(d.h) })
          }
          for (const { svg, box } of drawings) {
            // True scale: the model-mm viewBox renders into vbW/(sheet scale) paper mm.
            const clone = svg.cloneNode(true) as SVGSVGElement
            clone.setAttribute('width', `${box.w}mm`)
            clone.setAttribute('height', `${box.h}mm`)
            clone.setAttribute('preserveAspectRatio', 'xMinYMin meet')
            await svg2pdf(clone, doc, { x: box.x, y: box.y, width: box.w, height: box.h })
          }
        }

        const tb = page.querySelector<SVGSVGElement>('[data-role="title-block"] svg')
        if (tb && layout.tb) await svg2pdf(tb, doc, { x: layout.tb.x, y: layout.tb.y, width: layout.tb.w, height: layout.tb.h })
      }
      saveReport(doc, fileName)
    } finally {
      setBusy(false)
    }
  }

  // Ready once every printed drawing has measured and the 3D views are rendered.
  const batchReady = printed.length === 0 || (printed.every(s => viewsOf(s).every(v => sizes[v.key]))
    && (!ticked.has(KEY_3D) || captured || shots.length === 0))
  useBatchDownload(batch, batchReady, handleDownload)

  const pct = (mm: number, of: number) => `${(mm / of) * 100}%`
  const printedScales = new Set(printed.flatMap(viewsOf).filter(s => s.key !== KEY_SPECS).map(s => scaleOf(s.key)))
  const scaleLabel = printedScales.size > 1 ? 'mixed scales' : `1:${printedScales.size ? [...printedScales][0] : scale}`

  // Text moved in the preview (E1–E3). Generated text (dimension figures…) has no row, so
  // its offsets live on the room per view + scale and go onto the rendered SVG after each
  // render; the PDF clones that SVG, so it prints where it shows.
  const textEdits = room.print_edits?.text ?? {}
  const [liveText, setLiveText] = useState<{ ek: string; key: string; off: TextOff } | null>(null)
  const textDrag = useRef<{ hit: TextHit; ek: string; x0: number; y0: number; base: TextOff; d: TextOff; orig: string | null } | null>(null)
  useLayoutEffect(() => {
    const run = (key: string, el: SVGSVGElement | null | undefined) => {
      const ek = editsKey(key, scaleOf(key))
      applyTextEdits(el, liveText?.ek === ek ? { ...textEdits[ek], [liveText.key]: liveText.off } : textEdits[ek])
    }
    run('plan', planRef.current)
    for (const [k, el] of drawRefs.current) if (k !== KEY_SPECS) run(k, el)
  })
  const setTextOff = (ek: string, key: string, off: TextOff | null) => {
    if (!edit) return
    const view = { ...textEdits[ek] }
    if (off && (off.x || off.y)) view[key] = off; else delete view[key]
    const text = { ...textEdits, [ek]: view }
    if (!Object.keys(view).length) delete text[ek]
    edit.savePrintEdits({ ...room.print_edits, text })
  }

  // Drag a drawing on its page preview; the pointer delta converts to paper mm by
  // the page's on-screen width. Double-click puts it back in the middle.
  const [drag, setDrag] = useState<{ key: string; px: number; py: number; ox: number; oy: number; k: number } | null>(null)
  // A clicked view stays selected (outlined) until a click off it or Esc (Mark, 2026-12-02);
  // the arrow keys nudge it 1mm (Shift = 5mm).
  const [selected, setSelected] = useState<string | null>(null)
  useEffect(() => {
    if (!selected) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return
      if (e.key === 'Escape') { setSelected(null); return }
      const d = e.shiftKey ? 5 : 1
      const v = e.key === 'ArrowLeft' ? [-d, 0] : e.key === 'ArrowRight' ? [d, 0] : e.key === 'ArrowUp' ? [0, -d] : e.key === 'ArrowDown' ? [0, d] : null
      if (!v) return
      e.preventDefault()
      const o = offsets[offKey(selected)] ?? { x: 0, y: 0 }
      const x = o.x + v[0], y = o.y + v[1]
      setOffset(offKey(selected), x || y ? { x, y } : undefined)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const startDrag = (key: string, pageKey: string, e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    setSelected(key)
    // On a note / cabinet number / dimension figure: move that, not the drawing.
    const hit = edit && key !== KEY_SPECS ? textHitAt(e.currentTarget, e.clientX, e.clientY) : null
    if (hit) {
      e.currentTarget.setPointerCapture(e.pointerId)
      const ek = editsKey(key, scaleOf(key))
      textDrag.current = { hit, ek, x0: e.clientX, y0: e.clientY, d: { x: 0, y: 0 }, orig: hit.el.getAttribute('transform'),
        base: hit.type === 'text' ? (textEdits[ek]?.[hit.key] ?? { x: 0, y: 0 }) : { x: 0, y: 0 } }
      return
    }
    const page = pageRefs.current.get(pageKey)
    if (!page) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const o = offsets[offKey(key)] ?? { x: 0, y: 0 }
    setDrag({ key, px: e.clientX, py: e.clientY, ox: o.x, oy: o.y, k: paper.w / page.clientWidth })
  }
  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const td = textDrag.current
    if (td) {
      // Generated text and cabinet numbers stay on the drawing: past its box they would be clipped and lost.
      const box = e.currentTarget.getBoundingClientRect(), keep = td.hit.type !== 'annot'
      const cx = keep ? Math.min(box.right - 4, Math.max(box.left + 4, e.clientX)) : e.clientX
      const cy = keep ? Math.min(box.bottom - 4, Math.max(box.top + 4, e.clientY)) : e.clientY
      const d = td.d = parentDelta(td.hit.el, td.x0, td.y0, cx, cy)
      if (td.hit.type === 'text') setLiveText({ ek: td.ek, key: td.hit.key, off: { x: td.base.x + d.x, y: td.base.y + d.y } })
      else td.hit.el.setAttribute('transform', `translate(${d.x} ${d.y}) ${td.orig ?? ''}`.trim())
      return
    }
    if (!drag) {
      if (edit) e.currentTarget.style.cursor = e.currentTarget.dataset.view !== KEY_SPECS && textHitAt(e.currentTarget, e.clientX, e.clientY) ? 'move' : ''
      return
    }
    const x = Math.round((drag.ox + (e.clientX - drag.px) * drag.k) * 2) / 2
    const y = Math.round((drag.oy + (e.clientY - drag.py) * drag.k) * 2) / 2
    setOffset(offKey(drag.key), x || y ? { x, y } : undefined)
  }

  const endDrag = () => {
    const td = textDrag.current
    textDrag.current = null
    setDrag(null)
    if (!td || !edit) return
    const { hit, d } = td
    if (hit.type !== 'text') { if (td.orig) hit.el.setAttribute('transform', td.orig); else hit.el.removeAttribute('transform') }
    setLiveText(null)
    if (!d.x && !d.y) return
    if (hit.type === 'annot') edit.moveAnnotation(hit.id, d.x, d.y)
    else if (hit.type === 'label') {
      const n = (a: string) => Number(hit.el.getAttribute(a)) || 0
      edit.moveCabLabel(hit.id, { x: n('x') + d.x - n('data-cx'), y: n('y') + d.y - n('data-cy') })
    } else setTextOff(td.ek, hit.key, { x: td.base.x + d.x, y: td.base.y + d.y })
  }

  // Right-click a drawing on its page: that view's scale (same as its box in the
  // Sheets row) + re-centre (Mark, 2026-12-02). On a shared sheet each view has its own.
  const [viewMenu, setViewMenu] = useState<{ key: string; title: string; x: number; y: number; hit?: TextHit | null } | null>(null)
  const viewMenuGroups = (): ContextMenuItem[][] => {
    if (!viewMenu) return []
    const key = viewMenu.key, cur = scaleOf(key)
    const scales: ContextMenuItem[] = key === KEY_SPECS ? [] : [
      { label: `${scaleOv[key] ? '' : '✓ '}1:${scale} (package scale)`, onClick: () => setScaleOv(key, undefined) },
      ...SHEET_SCALES.filter(n => n !== scale).map(n => (
        { label: `${scaleOv[key] && cur === n ? '✓ ' : ''}1:${n}`, onClick: () => setScaleOv(key, n) })),
    ]
    const moved = !!offsets[offKey(key)]
    // Moved text: put one back, or every one in this view (at this scale).
    const ek = editsKey(key, cur), hit = viewMenu.hit
    const textItems: ContextMenuItem[] = !edit ? [] : [
      ...(hit?.type === 'text' && textEdits[ek]?.[hit.key] ? [{ label: 'Reset this text', onClick: () => setTextOff(ek, hit.key, null) }] : []),
      ...(hit?.type === 'label' && cabinets.find(c => c.id === hit.id)?.label_offsets?.elev
        ? [{ label: 'Reset cabinet number position', onClick: () => edit.moveCabLabel(hit.id, null) }] : []),
      ...(Object.keys(textEdits[ek] ?? {}).length ? [{ label: 'Reset all moved text in this view', onClick: () => {
        const text = { ...textEdits }
        delete text[ek]
        edit.savePrintEdits({ ...room.print_edits, text })
      } }] : []),
    ]
    return [
      ...(scales.length ? [scales] : []),
      ...(textItems.length ? [textItems] : []),
      [{ label: 'Re-centre on the page', disabled: !moved, onClick: () => setOffset(offKey(key), undefined) }],
    ]
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-gray-800">
        <span className="text-[10px] text-gray-500 uppercase tracking-wider">Plan</span>
        <ReportLayerSetSelect sets={layerSets} value={planSet} onChange={setPlanSetId} />
        <span className="text-[10px] text-gray-500 uppercase tracking-wider ml-2">Elevations</span>
        <ReportLayerSetSelect sets={layerSets} value={elevSet} onChange={setElevSetId} />
        <span className="text-[10px] text-gray-500 uppercase tracking-wider ml-2">3D</span>
        <ReportLayerSetSelect sets={layerSets} value={threeDSet}
          onChange={id => { setThreeDSetId(id); setShotResults({}); setCaptureRun(n => n + 1) }} />
        {ticked.has(KEY_3D) && (
          <button onClick={() => { setShotResults({}); setCaptureRun(n => n + 1) }} disabled={!captured}
            title="Capture the 3D views again (after changing the room)"
            className="ml-auto px-2 py-1 text-xs border border-gray-700 text-gray-300 hover:border-gray-500 disabled:opacity-50 rounded">
            {captured ? 'Re-render 3D' : 'Rendering 3D…'}
          </button>
        )}
        <button data-tour="shop-download" onClick={() => void handleDownload()} disabled={busy || printed.length === 0 || (ticked.has(KEY_3D) && !captured && shots.length > 0)}
          className={`${ticked.has(KEY_3D) ? '' : 'ml-auto '}px-3 py-1 text-xs bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded transition-colors font-medium`}>
          {busy ? 'Generating…' : `Download PDF · ${printed.length} sheet${printed.length === 1 ? '' : 's'} · ${scaleLabel} ${paper.label}`}
        </button>
        <button data-report-print onClick={() => void handleDownload(true)} disabled={busy || printed.length === 0 || (ticked.has(KEY_3D) && !captured && shots.length > 0)}
          title="Build the same PDF and open the print dialog"
          className="px-3 py-1 text-xs bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-gray-100 rounded transition-colors font-medium">
          Print
        </button>
      </div>

      <div className="flex flex-wrap gap-2 pb-2 border-b border-gray-800">
        <span className="text-[10px] text-gray-500 uppercase tracking-wider self-center mr-1">Sheets:</span>
        {[...baseSheets, { key: KEY_3D, title: '3D' } as Sheet].map(s => (
          <span key={s.key} className="inline-flex items-center">
          <button onClick={() => toggle(s.key)}
            className={`px-2 py-0.5 ${s.key === KEY_3D ? 'rounded' : 'rounded-l'} text-xs border transition-colors ${
              ticked.has(s.key) ? 'bg-blue-600/25 border-blue-600/50 text-blue-300'
                                : 'bg-transparent border-gray-700 text-gray-500 hover:border-gray-500'
            }`}>
            {ticked.has(s.key) ? '☑' : '☐'} {s.key === 'plan' ? 'Plan' : s.key === KEY_3D ? '3D views' : s.wall!.name}
          </button>
          {s.key !== KEY_3D && (
            <select value={scaleOv[s.key] ?? ''} data-sheet-scale={s.key}
              title={`Scale for this sheet (first option = the package scale, 1:${scale})`}
              onChange={e => setScaleOv(s.key, e.target.value ? Number(e.target.value) : undefined)}
              className={`py-0.5 pl-1 rounded-r text-xs border border-l-0 bg-gray-900 ${scaleOv[s.key] ? 'border-blue-600/50 text-blue-300' : 'border-gray-700 text-gray-500'}`}>
              <option value="">1:{scale}</option>
              {SHEET_SCALES.filter(n => n !== scale).map(n => <option key={n} value={n}>1:{n}</option>)}
            </select>
          )}
          </span>
        ))}
        <button onClick={() => setCombine(v => !v)} data-shop-combine
          title="Plan and elevations share one sheet when they all fit on the page at their scales (small rooms). Otherwise one view per sheet."
          className={`px-2 py-0.5 rounded text-xs border transition-colors ${
            combine ? 'bg-blue-600/25 border-blue-600/50 text-blue-300' : 'bg-transparent border-gray-700 text-gray-500 hover:border-gray-500'
          }`}>
          {combine ? '☑' : '☐'} One sheet if it fits
        </button>
        <span className="text-[10px] text-gray-600 self-center ml-1">Drag a drawing to move it · double-click to re-centre · right-click a drawing for its scale{edit ? ' · drag a note, cabinet number or dimension figure to move just that' : ''}</span>
      </div>

      {ticked.has(KEY_3D) && (
        <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-gray-800">
          <span className="text-[10px] text-gray-500 uppercase tracking-wider mr-1"
            title="Saved views: right-click empty space in the 3D view → Save view for shop drawings">3D views:</span>
          {allShots.map(s => {
            const on = !shotsOff.has(s.id)
            return (
              <span key={s.id} className={`inline-flex items-center rounded text-xs border ${on ? 'bg-blue-600/25 border-blue-600/50 text-blue-300' : 'border-gray-700 text-gray-500'}`}>
                <button className="px-2 py-0.5" onClick={() => setShotsOff(prev => {
                  const next = new Set(prev)
                  if (next.has(s.id)) next.delete(s.id); else next.add(s.id)
                  return next
                })}>{on ? '☑' : '☐'} {s.label}{s.saved ? ' (saved)' : ''}</button>
                {s.saved && onDeleteSavedShot && (
                  <button className="px-1.5 py-0.5 text-gray-500 hover:text-red-400" title="Remove this saved view"
                    onClick={() => onDeleteSavedShot(s.id)}>✕</button>
                )}
              </span>
            )
          })}
          <span className="text-[10px] text-gray-600">{perSheet} per sheet</span>
        </div>
      )}

      {misfits.length > 0 && (
        <div className="rounded border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 space-y-0.5">
          <div>On {paper.label} the drawing area is {Math.floor(layout.usableW)} × {Math.floor(layout.usableH)}mm. These sheets don&apos;t fit on the page:</div>
          {misfits.map(s => {
            const p = place(s.key)!
            return <div key={s.key}>• {s.title} at 1:{scaleOf(s.key)}: {Math.ceil(p.w)} × {Math.ceil(p.h)}mm</div>
          })}
          <div>Choose bigger paper, a larger scale number for that sheet (Sheets row) or for all of them above, or drag it back onto the page.</div>
        </div>
      )}

      {/* Page previews: what the PDF will hold, sheet by sheet. Unticked sheets
          stay mounted (hidden) so their sizes are known when they're ticked. */}
      {sheets.map(sheet => {
        const n = printed.indexOf(sheet)
        const viewScales = new Set((sheet.views ?? []).map(v => scaleOf(v.key)))
        const sheetScale = sheet.shots || sheet.key === KEY_SPECS ? 'NTS'
          : sheet.views ? (viewScales.size === 1 ? [...viewScales][0] : 'As shown') : scaleOf(sheet.key)
        const cells = sheet.shots ? shotCells(sheet.shots.length, MARGIN, layout.top, layout.usableW, layout.usableH) : []
        return (
          <div key={sheet.key} ref={el => { if (el) pageRefs.current.set(sheet.key, el); else pageRefs.current.delete(sheet.key) }}
            onPointerDown={e => { if (!(e.target as HTMLElement).closest('[data-role="drawing"]')) setSelected(null) }}
            className={`relative bg-white shadow-inner rounded-sm overflow-hidden ${n < 0 ? 'hidden' : ''}`}
            style={{ aspectRatio: `${paper.w} / ${paper.h}` }}>
            <div data-role="heading" className="absolute" style={{ left: pct(MARGIN, paper.w), top: pct(MARGIN, paper.h), width: pct(layout.usableW, paper.w) }}>
              <SheetHeading title={sheet.title} scale={sheetScale} width={layout.usableW} />
            </div>
            {sheet.shots?.map((s, ci) => {
              const c = cells[ci], r = shotResults[s.id]
              return (
                <div key={s.id} data-role="shot" data-x={c.x} data-y={c.y} data-w={c.w} data-h={c.h} className="absolute"
                  style={{ left: pct(c.x, paper.w), top: pct(c.y, paper.h), width: pct(c.w, paper.w) }}>
                  {r ? <Shot3DSVG shot={r} width={c.w} height={c.h} />
                    : <div className="flex items-center justify-center text-gray-400 text-xs" style={{ aspectRatio: `${c.w} / ${c.h}` }}>Rendering {s.label}…</div>}
                </div>
              )
            })}
            {viewsOf(sheet).map(view => {
              const box = place(view.key)
              // Caption on a shared sheet: above the view, moves with it.
              const cap = sheet.views && box ? { x: box.x, y: box.y - CAPTION_H, w: Math.max(box.w, 45), h: CAPTION_H } : null
              return [
            cap && (
              <div key={`${view.key}:caption`} data-role="caption" data-x={cap.x} data-y={cap.y} data-w={cap.w} data-h={cap.h}
                className="absolute pointer-events-none" style={{ left: pct(cap.x, paper.w), top: pct(cap.y, paper.h), width: pct(cap.w, paper.w) }}>
                <ViewCaption title={view.short ?? view.title} scale={scaleOf(view.key)} width={cap.w} />
              </div>
            ),
            <div key={view.key} data-role="drawing" data-view={view.key}
              data-selected={selected === view.key ? '' : undefined}
              onDragStart={e => e.preventDefault()}
              className={`absolute touch-none select-none ${drag?.key === view.key ? 'cursor-grabbing' : 'cursor-grab'} ${selected === view.key && !(box && !box.fits) ? 'outline outline-1 outline-blue-400' : ''} ${box && !box.fits ? 'outline outline-2 outline-amber-500' : ''}`}
              title="Drag to move on the page · double-click to re-centre · right-click for this view's scale"
              onContextMenu={e => { e.preventDefault(); setSelected(view.key); setViewMenu({ key: view.key, title: view.short ?? view.title, x: e.clientX, y: e.clientY, hit: edit ? textHitAt(e.currentTarget, e.clientX, e.clientY) : null }) }}
              onPointerDown={e => startDrag(view.key, sheet.key, e)} onPointerMove={moveDrag}
              onPointerUp={endDrag} onPointerCancel={endDrag}
              onDoubleClick={e => { if (!(edit && textHitAt(e.currentTarget, e.clientX, e.clientY))) setOffset(offKey(view.key), undefined) }}
              style={box
                ? { left: pct(box.x, paper.w), top: pct(box.y, paper.h), width: pct(box.w, paper.w) }
                : { left: pct(MARGIN, paper.w), top: pct(layout.top, paper.h), width: pct(layout.usableW, paper.w), visibility: 'hidden' }}>
              {view.key === KEY_SPECS ? (
                <SpecSheetSVG annotations={specAnnots} scale={scaleOf(KEY_SPECS)} maxW={layout.usableW} maxH={layout.usableH} layers={planLayers}
                  printColours={planShow.annotColours}
                  svgRef={el => { if (el) drawRefs.current.set(view.key, el); else drawRefs.current.delete(view.key) }} />
              ) : view.wall ? (
                <ElevationPrintSVG
                  wall={view.wall} side={view.side} walls={walls} room={room}
                  cabinets={cabinets} fixtures={fixtures} annotations={annotations} resolvedParts={elevResolved}
                  benchtops={benchtops} btInfo={bt3d?.info} btProfiles={bt3d?.profiles} sb={sb}
                  benchHeights={benchTopZ ? benchDimHeights(view.wall.id, benchtops, benchTopZ, fixtures.filter(f => elevLayers.show(fixtureLayer(f.category, f.kind)))) : []}
                  svgRef={el => { if (el) drawRefs.current.set(view.key, el); else drawRefs.current.delete(view.key) }}
                  scale={scaleOf(view.key)} layers={elevLayers} show={elevShow} returnSec={returnSec}
                />
              ) : (
                <PlanViewReportSVG
                  sb={sb}
                  walls={walls} cabinets={cabinets} room={room} fixtures={fixtures} annotations={planAnnots} benchtops={benchtops}
                  btProfiles={bt3d?.profiles} btDefaultProfile={bt3d && (b => bt3d.info(b).defaultProfileId)}
                  btThickness={bt3d && (b => bt3d.info(b).thick.total)}
                  resolvedParts={planResolved} svgRef={planRef} hideSpecBlocks={moveSpecs}
                  scale={scaleOf('plan')} layers={planLayers} show={planShow}
                />
              )}
            </div>,
              ]
            })}
            {layout.tb && (
              <div data-role="title-block" className="absolute" style={{ left: pct(layout.tb.x, paper.w), top: pct(layout.tb.y, paper.h), width: pct(layout.tb.w, paper.w) }}>
                <ShopTitleBlock company={company} sheet={sheetTitle(project, room, sheetScale, Math.max(1, n + 1), printed.length)} width={layout.tb.w} />
              </div>
            )}
          </div>
        )
      })}

      {viewMenu && (
        <CanvasContextMenu x={viewMenu.x} y={viewMenu.y} groups={viewMenuGroups()} onClose={() => setViewMenu(null)} />
      )}

      {ticked.has(KEY_3D) && !captured && (
        <Room3DCapture key={captureRun} shots={pending}
          walls={walls} cabinets={cabinets} room={room} resolvedParts={threeDResolved} layers={threeDLayers}
          fixtures={fixtures} bt={bt3d && { ...bt3d, benchtops }} sb={sb}
          onCaptured={(id, r) => setShotResults(prev => ({ ...prev, [id]: r }))} />
      )}
    </div>
  )
}
