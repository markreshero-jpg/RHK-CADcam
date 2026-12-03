'use client'
import SliderShapesSVG from '@/src/components/svg/SliderShapesSVG'
import { rotatedInternalFrontFace, isRotatedOv } from '@/src/lib/partRotateElev'
import { internalSeamPartKey } from '@/src/lib/jointDrilling'
import { useRoomPosOverrides } from './useRoomPosOverrides'
import { rectEdgeSegs, coverOf, anyExposed, EXPOSED_BOARD_ITEMS } from '@/src/lib/exposedEdges'
import { useState, useReducer, useRef, useEffect, useMemo } from 'react'
import { useIsPhone, useLineScale } from '@/src/lib/usePhone'
import { frontViewHardwareMap } from '@/src/lib/drawerHardwareBoxes'
import { Room, Wall, CabinetInstance, BenchtopInstance, BenchtopEdgeProfile, type RoomAnnotation, type SplashbackInstance, type BenchtopSegment } from '@/src/lib/types'
import { cabT, wallDir, wallEnd, dist, findFreeSlot, slideToFreeSlot, fitFreeSlot, cabsBlock, cabWallSide, centroid, wallAnchorPoint, nibsOnWall, dropWallsOnWall, wallBaseZ, SNAP_PX, wallCabTop, cabBottomZ, type Pt } from '@/src/lib/geometry'
import { stackShelfSegs } from '@/src/lib/floatShelf'
import { Selected, CabResize, viewReducer, Mode, ArmedDefinition, placeInfoFor, isBenchtopMode, MIN_STRETCH } from './canvasTypes'
import type { LayerView } from '@/src/lib/displayLayers/resolve'
import { INVERT_FILTER } from '@/src/lib/displayLayers/resolve'
import { casePartItem, kickPartItem, internalPartItem, faceZoneItem, drawerBoxPartItem } from '@/src/lib/displayLayers/registry'
import { customPartItem, CUSTOM_PART_ITEMS } from '@/src/lib/displayLayers/customPartKinds'
import { roundMm } from '@/src/lib/format'
import { DimLabel, dimLabelFits, dimLabelSides, type DimSide } from './dimLabel'
import { customExtents, customTurnedOutline } from '@/src/lib/customPartBox'
import { wheelZoomFactor } from '@/src/lib/wheelZoom'
import { getPalette, paletteToPartColors } from '@/src/lib/partPalette'
import type { ResolvedCabinet, ResolvedCasePart, ResolvedToekickPart, ResolvedFaceZone, ResolvedInternalPart, ResolvedDrawerStack, ResolvedDrawerBoxPart, ResolvedDrawerSlide } from '@/src/lib/resolver/types'
import { computeElevSeams } from '@/src/lib/cabinetSeams'
import { mergeKickJoins } from '@/src/lib/displayLayers/kickJoins'
import {
  computeElevSnap, cabinetElevCorners, ELEV_SNAP_KINDS, ELEV_SNAP_KIND_META,
  type ElevSnapSettings, type ElevSnapResult,
} from '@/src/lib/elevationSnap'
import SnapToolbar from './SnapToolbar'
import { usePinchZoom } from './usePinchZoom'
import { useRightDragPan } from './useRightDragPan'
import { SlideShape, slideBox3, doorProfileSvg } from './cabinetEditSvgHelpers'
import { panelProfileTargets } from '@/src/lib/panelProfile'
import { doorProfilePrimitives } from '@/src/lib/doorProfile'
import { useSlideTriangles, triKey, modelSilhouettePath, modelSilhouetteOutline, type SlideModelFormat } from '@/src/lib/slideSilhouette'
import { accessoryToCab } from '@/src/components/three/AccessoryModel'
import { useHandOpMarkersMulti, HandOpMarkersSVG } from './HandOpMarkers'
import { elevationShowsCabinet } from '@/src/lib/displayLayers/cabinetShown'
import { kickLocal, kickHeightMarks } from '@/src/lib/kickDims'
import BenchtopElevation, { btElevBands, type BtElevInfo } from './BenchtopElevation'
import SplashbackElevation from './SplashbackElevation'
import type { SbInfo } from './useSplashbacks'
import { sbOpenings } from '@/src/lib/splashbackGeometry'
import { fixtureCorners } from '@/src/lib/fixtureGeometry'
import { alongOf } from '@/src/lib/benchtopAnchor'
import { benchDimHeights } from './benchDims'
import FixturesElevation, { OpeningHoles } from './FixturesElevation'
import ReturnSectionSVG, { useReturnSectionData, returnCabinets } from './ReturnSectionSVG'
import { addOutline, type SnapGeometry, type CadSnapSource } from '@/src/lib/annotations/cadSnap'
import { openingOnWall, fixtureOnFace, elevationFrame, fixtureChainSpans, fixtureLayer, type StretchSide, type FixtureSnap } from '@/src/lib/fixtureGeometry'
import type { RoomFixture } from '@/src/lib/types'
import { isShapedPanelKey } from '@/src/lib/cabinetShape/partKeys'
import { caseBoxAABB, zoneBoxAABB, tkBoxAABB } from '@/src/lib/jointDrilling'
import { handleShapes } from '@/src/lib/handleGeometry'
import { markerHoleShapes } from '@/src/lib/resolver/resolveDrawerMarkers'
import { bifoldHoleShapes } from '@/src/lib/resolver/resolveBifold'
import { binOutlines } from '@/src/lib/binGeometry'
import { wallTopPoints } from '@/src/lib/wallProfile'
import { HandleElevSVG, HandleHolesSVG, SharknoseLinesSVG, DrawerMarkersSVG } from './HandleSVG'
import { useLabelMove, LabelBox } from './useLabelMove'
import { normaliseSplit, splitSuggestions, splitBaseKey } from '@/src/lib/cabinetSplit'
import { doorChevronPoints, hingeEdgeLine } from '@/src/lib/doorChevron'
import GrainSVG, { GRAIN_INK, useGrainedMaterialIds } from './GrainSVG'
import { GrainMatchFrontSVG, GrainMatchTagSVG, unionRect } from './GrainMatchSVG'
import { useGrainMatchGroups } from '@/src/lib/grainMatchStore'
import { grainMatchColour, grainMatchTag, grainMatchTagCabs } from '@/src/lib/grainMatch'

// A dragged split line snaps to a fixed-shelf suggestion this close (mm).
const SPLIT_SNAP = 15
import type { LabelOff } from '@/src/lib/labelOffsets'
import AnnotationLayer from './AnnotationLayer'
import type { CadLayerView } from '@/src/lib/annotations/cadLayers'
import CabinetPickerMenu from './CabinetPickerMenu'
import { useTutorial } from '@/src/lib/tutorial/store'
import { FillPatternDef, fillPaint } from './FillPattern'
import { withFieldsFilled, type CadFieldValues } from '@/src/lib/annotations/blocks'

// Part line/fill colours come from the editable part palette (src/lib/partPalette.ts),
// resolved per render below. PART_COLORS / LINE_DRAW_COLORS keep their `MAP[key]`
// shape so the call sites are unchanged; both now follow the same palette so a
// category's colour is consistent across normal and line-drawing presets.

function caseElevRect(p: ResolvedCasePart) {
  // Height-split pieces load from the DB as split:<key>:<n>: draw them as their part
  // (RHK6478 linen TC-03, 2026-11-05: the upper side piece lay flat, 1676 long).
  const k = splitBaseKey(p.part_key)
  if (k === 'left_side' || k === 'right_side') {
    return { ex: p.X, ey: p.Y + p.DY, ew: p.DZ, eh: p.DY }
  }
  // Shaped-cabinet panels / facet rails: their front-view footprint after AY
  // (true-width facet elevations are z_cabinet_shape Phase 5).
  if (isShapedPanelKey(k) || p.AY || p.wrap || p.upright) {
    const b = caseBoxAABB(p)
    return { ex: b.x, ey: b.y + b.h, ew: b.w, eh: b.h }
  }
  return { ex: p.X, ey: p.Y + p.DZ, ew: p.DY, eh: p.DZ }
}

function tkElevRect(p: ResolvedToekickPart) {
  // Turned bounds: shaped cabinets turn kick boards onto their facet (4b).
  const b = tkBoxAABB(p)
  return { ex: b.x, ey: b.y + b.h, ew: b.w, eh: b.h }
}

function zoneElevRect(z: ResolvedFaceZone) {
  const b = zoneBoxAABB(z)   // face: DX=width, DY=height; facet zones turn by AY (true width = Phase 5)
  return { ex: b.x, ey: b.y + b.h, ew: b.w, eh: b.h }
}

function shelfElevRect(p: ResolvedInternalPart) {
  switch (p.part_type) {
    case 'inner_drawer_front':
    case 'inner_drawer_back':
    case 'pull_out_back':
      // Face panel (drawer-box convention): DY = width (X), DX = height (Y)
      return { ex: p.X, ey: p.Y + p.DX, ew: p.DY, eh: p.DX }
    case 'inner_drawer_side':
    case 'pull_out_side':
      // Side panel edge-on: DZ = visible thickness (X), DY = height (Y)
      return { ex: p.X, ey: p.Y + p.DY, ew: p.DZ, eh: p.DY }
    case 'inner_drawer_bottom':
    case 'pull_out_bottom':
      // Bottom panel edge-on: DY = width (X), DZ = visible thickness (Y)
      return { ex: p.X, ey: p.Y + p.DZ, ew: p.DY, eh: p.DZ }
    case 'divider':
      // Divider edge-on: DZ = thickness (X), DY = height (Y)
      return { ex: p.X, ey: p.Y + p.DY, ew: p.DZ, eh: p.DY }
    default:
      // adj_shelf, fixed_shelf, accessory — shelf-like (Y = thickness DZ)
      return { ex: p.X, ey: p.Y + p.DZ, ew: p.DY, eh: p.DZ }
  }
}

function drawerBoxPartElevRect(p: ResolvedDrawerBoxPart) {
  switch (p.part_type) {
    case 'db_front':
    case 'db_back':
      // Face-on panels: DX = height, DY = width
      return { ex: p.X, ey: p.Y + p.DX, ew: p.DY, eh: p.DX }
    case 'db_left_side':
    case 'db_right_side':
      // Side panels, edge-on from front: DY = height, DZ = visible thickness
      return { ex: p.X, ey: p.Y + p.DY, ew: p.DZ, eh: p.DY }
    case 'db_bottom':
      // Bottom panel, edge-on: DY = width, DZ = visible thickness
      return { ex: p.X, ey: p.Y + p.DZ, ew: p.DY, eh: p.DZ }
  }
}

// A hanging rail / rail support's true front outline from its library model
// (z_accessories S1): filled silhouette + traced edge, like the runner models.
function AccessoryElevShape({ part, tris, project, fill, stroke, strokeWidth, opacity }: {
  part: ResolvedInternalPart; tris: Float32Array
  project: (x: number, y: number, z: number) => { x: number; y: number }
  fill: string; stroke: string; strokeWidth: number; opacity: number
}) {
  // project is rebuilt every render; key the trace on where it puts the origin + scale.
  const o = project(0, 0, 0), u = project(1, 1, 0)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the projection's origin/scale instead of its identity
  const paths = useMemo(() => {
    const toCab = accessoryToCab(part, tris)
    if (!toCab) return null
    const f = modelSilhouettePath(tris, toCab, project)
    return f ? { fill: f, outline: modelSilhouetteOutline(tris, toCab, project) } : null
  }, [tris, part.X, part.Y, part.Z, part.DX, part.DY, part.DZ, part.accessory?.side, part.accessory?.model?.url, o.x, o.y, u.x, u.y])
  if (!paths) return null
  return (
    <g opacity={opacity} style={{ pointerEvents: 'none' }}>
      <path d={paths.fill} fill={fill} fillOpacity={fill === 'none' ? 0 : 0.6} stroke="none" />
      <path d={paths.outline} fill="none" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" />
    </g>
  )
}

function slideElevRect(s: ResolvedDrawerSlide) {
  // Slide rail seen edge-on from front: DZ = visible thickness (runner), DY = height
  return { ex: s.X, ey: s.Y + s.DY, ew: s.DZ, eh: s.DY }
}


// xOf = the cabinet's left edge in elevation x (mirrored on the back side);
// `extra` = appliances in the row, already in elevation x.
function computeElevChain(cabs: CabinetInstance[], wall: Wall, xOf: (c: CabinetInstance) => number, extra: { t: number; dx: number }[] = []) {
  const sorted = [...cabs.map(c => ({ t: xOf(c), dx: c.dx })), ...extra].sort((a, b) => a.t - b.t)
  const segs: { from: number; to: number; label: number }[] = []
  let cursor = 0
  for (const { t, dx } of sorted) {
    if (t > cursor + 0.5) segs.push({ from: cursor, to: t, label: roundMm(t - cursor) })
    segs.push({ from: t, to: t + dx, label: roundMm(dx) })
    cursor = t + dx
  }
  if (cursor < wall.length - 0.5) segs.push({ from: cursor, to: wall.length, label: roundMm(wall.length - cursor) })
  return segs
}

interface ElevationSVGProps {
  walls: Wall[]
  cabinets: CabinetInstance[]
  room: Room
  elevWallId: string | null
  selected: Selected
  layers: LayerView
  multiSelect: string[]
  canEqualize: boolean
  mode: Mode
  armedDef: ArmedDefinition | null
  clipboard: CabinetInstance | null
  clipboardGroup: CabinetInstance[]
  onSelectCabinet: (id: string) => void
  onSelectWall: (id: string) => void
  onSetElevWall: (id: string) => void
  elevWallSide: 'face' | 'back'
  onSetElevWallSide: (side: 'face' | 'back') => void
  /** Cross section cut line (z_section_view): elevation x, null = off. */
  crossCutX?: number | null
  onCrossCutX?: (x: number) => void
  onToggleCrossSection?: () => void
  /** A drag of the cut line finished. */
  onCrossCutDone?: () => void
  onUpdateCabinet: (id: string, u: Partial<CabinetInstance>) => void
  onPlaceAtWall: (wall: Wall, pos_x: number, pos_y: number, dx?: number) => Promise<void>
  onCabinetContextMenu: (e: React.MouseEvent, cabId: string) => void
  /** The cabinet / fixture whose name is in move mode (right-click → Move label). */
  labelMoving?: { kind: 'cab' | 'fixture'; id: string } | null
  /** A cabinet's / fixture's name placed (elevation offset from its box centre, mm). */
  onCabLabelMove?: (cabId: string, off: LabelOff) => void
  onFixtureLabelMove?: (fixtureId: string, off: LabelOff) => void
  /** Label move mode finished (placed or cancelled). */
  onLabelMoveEnd?: () => void
  onBlankWallContextMenu: (e: React.MouseEvent, wallId: string, wallT: number) => void
  onFixtureContextMenu?: (e: React.MouseEvent, fixtureId: string) => void
  onShiftSelectCabinet: (id: string) => void
  onMarqueeSelect: (ids: string[]) => void
  onEqualizeWidths: (targetDx?: number) => void
  cabResize: CabResize | null
  onCabResizeStart: (r: CabResize) => void
  onCabResizeUpdate: (updates: { liveValue: number; livePosX?: number; livePosY?: number }) => void
  onCabResizeDone: () => void
  resolvedParts?: Map<string, ResolvedCabinet>
  onDeselect: () => void
  onSeamClick?: (cabId: string, edgeKey: string, label: string) => void
  onCabinetDoubleClick?: (e: React.MouseEvent, cabId: string) => void
  // Measure-tool + snap state (parent-owned so view switches clear it cleanly)
  elevSnapSettings:  ElevSnapSettings
  onElevSnapSettingsChange: (s: ElevSnapSettings) => void
  elevSnapResult:    ElevSnapResult | null
  setElevSnapResult: (r: ElevSnapResult | null) => void
  elevMeasureStart:  Pt | null
  elevMeasureEnd:    Pt | null
  elevMeasureCursor: Pt | null
  setElevMeasureStart:  (p: Pt | null) => void
  setElevMeasureEnd:    (p: Pt | null) => void
  setElevMeasureCursor: (p: Pt | null) => void
  // Benchtops (Phase 3b, P-h) — drawn over the cabinets at their top height
  benchtops?: BenchtopInstance[]
  benchtopInfo?: (bt: BenchtopInstance) => BtElevInfo
  edgeProfiles?: Record<string, BenchtopEdgeProfile>
  onSelectBenchtop?: (id: string) => void
  // Splashbacks (z_splashback S2) — drawn + edited in elevation
  splashbacks?: SplashbackInstance[]
  splashbackInfo?: (sb: SplashbackInstance) => SbInfo
  onSelectSplashback?: (id: string) => void
  onSplashbackSegments?: (id: string, segs: BenchtopSegment[]) => void
  /** Cut-out / joint drags on a selected splashback (z_splashback S3). */
  onSplashbackUpdate?: (id: string, u: Partial<SplashbackInstance>) => void
  onCreateSplashback?: (wallId: string, side: 'face' | 'back', segs: BenchtopSegment[]) => void
  onSplashbackContextMenu?: (e: React.MouseEvent, id: string) => void
  // Along-wall ranges of waterfall legs that block a mover on this wall + side
  waterfallOcc?: (wall: Wall, side: 'face' | 'back', mover: { assembly_class: string; dy: number; dz?: number }) => { t: number; dx: number }[]
  // Fixtures & appliances (z_fixtures P2)
  fixtures?: RoomFixture[]
  /** Fixtures that overlap a cabinet / another fixture (red, like plan). */
  fixtureClashIds?: Set<string>
  onSelectFixture?: (id: string, shift: boolean) => void
  /** Shift-picked / locked-with fixtures, drawn lit. */
  fixtureHighlight?: Set<string>
  /** P7: fixture edge stretch — handle grab, live cursor, commit (the canvas owns the state). */
  fixtureStretching?: { id: string; side: StretchSide } | null
  onFixtureStretchHandle?: (id: string, side: StretchSide) => void
  onFixtureStretchMove?: (cursor: { p?: Pt; z?: number }) => void
  onFixtureStretchCommit?: () => void
  /** Placing / moving a fixture here (mode 'place_fixture'): cursor → plan point just off this face. */
  fixtureGhost?: { snap: FixtureSnap; body: Pick<RoomFixture, 'category' | 'name' | 'width' | 'depth' | 'height'>; z: number } | null
  onFixtureCarryMove?: (p: Pt) => void
  /** z = cursor height above the floor (seats an oven in the opening under it). */
  onFixtureCarryDrop?: (p: Pt, z: number) => void
  onFixtureMoveHandle?: (id: string) => void
  /** CAD notes for this wall side (z_CAD_tool A6), drawn last inside the wall's
   *  transformed group (svg mm: x along the elevation, y down from the ceiling line). */
  annotationsLayer?: React.ReactNode
  /** Pan / zoom as it changes — the CAD tools map clicks with it. */
  onViewChange?: (v: { panX: number; panY: number; zoom: number }) => void
  /** Receives the svg element (CAD click → svg mm). */
  svgElRef?: React.MutableRefObject<SVGSVGElement | null>
  /** CAD mode (z_CAD_tool A6b): receives this wall side's snap targets — wall face,
   *  floor / ceiling, cabinets + parts, fronts, benchtops, fixtures — in the note
   *  frame (x along the elevation, y down from the floor). Omitted → not built. */
  onCadSnapGeometry?: (g: SnapGeometry) => void
  /** Item CAD (z_item_cad) a cabinet's front draws, in its front frame; + paper scale, live fields. */
  itemCadNotes?: (cab: CabinetInstance) => RoomAnnotation[]
  itemCadPaper?: number
  itemCadFields?: CadFieldValues
  /** Named CAD layers (z_cad_layers) for the item CAD notes. */
  itemCadLayers?: CadLayerView
}

export default function ElevationSVG({
  walls, cabinets, room, elevWallId, selected, layers,
  multiSelect, canEqualize, mode, armedDef, clipboard, clipboardGroup,
  onSelectCabinet, onSelectWall, onSetElevWall, onUpdateCabinet, onPlaceAtWall, onCabinetContextMenu, onCabLabelMove, onFixtureLabelMove, labelMoving, onLabelMoveEnd,
  onBlankWallContextMenu, onFixtureContextMenu, onShiftSelectCabinet, onMarqueeSelect, onEqualizeWidths,
  cabResize, onCabResizeStart, onCabResizeUpdate, onCabResizeDone,
  resolvedParts: resolvedPartsRaw, onDeselect, onSeamClick, onCabinetDoubleClick, elevWallSide, onSetElevWallSide,
  crossCutX, onCrossCutX, onToggleCrossSection, onCrossCutDone,
  elevSnapSettings, onElevSnapSettingsChange,
  elevSnapResult, setElevSnapResult,
  elevMeasureStart, elevMeasureEnd, elevMeasureCursor,
  setElevMeasureStart, setElevMeasureEnd, setElevMeasureCursor,
  benchtops, benchtopInfo, edgeProfiles, onSelectBenchtop, waterfallOcc,
  splashbacks, splashbackInfo, onSelectSplashback, onSplashbackSegments, onCreateSplashback, onSplashbackContextMenu, onSplashbackUpdate,
  fixtures, fixtureClashIds, onSelectFixture, fixtureHighlight,
  fixtureStretching, onFixtureStretchHandle, onFixtureStretchMove, onFixtureStretchCommit,
  fixtureGhost, onFixtureCarryMove, onFixtureCarryDrop, onFixtureMoveHandle,
  annotationsLayer, onViewChange, svgElRef, onCadSnapGeometry, itemCadNotes, itemCadPaper, itemCadFields, itemCadLayers,
}: ElevationSVGProps) {
  // Ghost grain on grained colours (z_material_colours MC11).
  const grainedIds = useGrainedMaterialIds()
  const gmGroups = useGrainMatchGroups(room.id)
  // Fronts in a horizontal grain match group run their grain across (z_grain_match G3).
  const frontGrainDir = (c: CabinetInstance): 'h' | 'v' => gmGroups.find(g => g.id === c.grain_match_group_id)?.direction === 'horizontal' ? 'h' : 'v'
  // Turned facet hardware (z_cabinet_shape 3b) flattened to cabinet X/Y for this front view.
  const resolvedParts = useMemo(() => frontViewHardwareMap(resolvedPartsRaw), [resolvedPartsRaw])
  const svgRef = useRef<SVGSVGElement>(null)
  const lineScale = useLineScale()
  const phone = useIsPhone()
  const [view, dispatchView] = useReducer(viewReducer, { panX: 80, panY: 60, zoom: 1 })
  useEffect(() => { onViewChange?.(view) }, [view, onViewChange])
  const panRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null)
  const spaceRef = useRef(false)
  const shiftRef = useRef(false)
  const ctrlRef  = useRef(false)
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null)
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)

  // Click-to-grab following state
  const [elevCabFollowing, setElevCabFollowing] = useState<{ id: string } | null>(null)
  // Cursor position in wall coords: t = along wall (mm), ht = height above floor (mm)
  const [elevCabFloat, setElevCabFloat] = useState<{ t: number; ht: number } | null>(null)
  // Ctrl while moving a cabinet = force placement: it lands exactly at the cursor.
  const [ctrlHeld, setCtrlHeld] = useState(false)
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.key === 'Control') setCtrlHeld(true) }
    const up = (e: KeyboardEvent) => { if (e.key === 'Control') setCtrlHeld(false) }
    const blur = () => setCtrlHeld(false)
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur) }
  }, [])

  const [hoveredCabId, setHoveredCabId] = useState<string | null>(null)
  // Stacked cabinets / fixtures under one click → pick one (CabinetPickerMenu).
  const [stackPick, setStackPick] = useState<{ cabIds: string[]; fxIds: string[]; x: number; y: number } | null>(null)
  const [stackHover, setStackHover] = useState<string | null>(null)
  const stackPickRef = useRef(false)
  stackPickRef.current = !!stackPick
  const [sectionMode, setSectionMode] = useState(false)
  const [sectionDepth, setSectionDepth] = useState(0)
  const [placeGhost, setPlaceGhost] = useState<{ t: number; cls: string; dx: number; dy: number; cursorT: number; cursorSY: number } | null>(null)
  const [elevResizeFollowing, setElevResizeFollowing] = useState<{
    cabId: string; dim: 'dx' | 'dy'; side: 'left' | 'right' | 'top'
    startCabT: number; startCabEndT: number
    resWall: Wall; neighbours: { t: number; dx: number }[]
  } | null>(null)
  // Split line being dragged (z_cabinet_split): its cabinet, cut index and live height.
  const [splitDrag, setSplitDrag] = useState<{ cabId: string; idx: number; h: number } | null>(null)
  const [elevResizeLive, setElevResizeLive] = useState<{
    cabId: string; dim: 'dx' | 'dy'; value: number; posX?: number; posY?: number
  } | null>(null)
  // The parent can end the resize without us (typed value + Enter / Apply / Esc in
  // CabinetResizePanel). Drop the local mouse-follow state with it, otherwise the
  // cabinet keeps tracking the cursor and the next click overwrites the typed value.
  if (!cabResize && (elevResizeFollowing || elevResizeLive)) {
    setElevResizeFollowing(null)
    setElevResizeLive(null)
  }
  // Prevents onMarkerClick from re-starting a resize on the same pointerup→click that just confirmed one.
  const justConfirmedRef = useRef(false)
  // Sync ref updated every render — gives the native pointermove handler fresh values without stale closures.
  const rfData = useRef({ elevResizeFollowing, view, cabinets, room } as {
    elevResizeFollowing: typeof elevResizeFollowing
    view: typeof view
    cabinets: CabinetInstance[]
    room: Room
  })

  const wall = walls.find(w => w.id === elevWallId) ?? null
  const wallCabs = wall ? cabinets.filter(c => c.wall_id === wall.id && cabWallSide(c, wall) === elevWallSide) : []
  // Elevation x runs left→right as seen by someone facing that side of the wall.
  // The face side looks from inside the room, so x = along-wall distance t. The
  // back side looks from outside, so the wall runs right-to-left: x = length − t.
  // Everything in this view (occupancy, snapping, ghosts, chains) works in
  // elevation x; only the commit sites convert back to wall space via elevPos.
  const isBack = elevWallSide === 'back'
  const mirrorX = (t: number, dx: number) => (isBack && wall ? wall.length - t - dx : t)
  /** Cabinet's left edge in elevation x. */
  const elevX = (c: CabinetInstance) => (wall ? mirrorX(cabT(c, wall), c.dx) : 0)
  /** Wall-space anchor (pos_x/pos_y) for a cabinet whose left edge sits at
   *  elevation x with width dx — the canonical landing for this side (back-side
   *  cabinets sit on the wall's outer face, see wallAnchorPoint). */
  const elevPos = (w: Wall, x: number, dx: number) => {
    const gc = centroid(walls)
    return wallAnchorPoint(w, isBack ? w.length - x - dx : x, isBack, gc)
  }
  // Waterfall legs on this wall + side, as occupied ranges for the given mover.
  const wfOcc = (mover: { assembly_class: string; dy: number; dz?: number }) =>
    wall && waterfallOcc
      ? waterfallOcc(wall, elevWallSide, mover).map(o => ({ t: mirrorX(o.t, o.dx), dx: o.dx }))
      : []
  // Dimension chains measure only cabinets the layer set draws.
  const chainCabs = wallCabs.filter(c => !c.rule_overrides?.UNDER_PANEL && elevationShowsCabinet(c, layers, resolvedParts?.get(c.id)))   // an under panel lies under its run
  // Free-standing appliances on this face, in elevation x, for the floor / wall rows.
  const chainFx = wall && fixtures
    ? fixtureChainSpans(fixtures.filter(f => layers.show(fixtureLayer(f.category, f.kind))), wall, centroid(walls))
      .filter(s => s.side === elevWallSide).map(s => ({ row: s.row, t: mirrorX(s.t, s.dx), dx: s.dx }))
    : []
  const chainFxWall = chainFx.filter(s => s.row === 'wall'), chainFxFloor = chainFx.filter(s => s.row === 'floor')
  // Hand-added part_operations for every cabinet on this wall → cabinet-space markers.
  const handMarkersByCab = useHandOpMarkersMulti(wallCabs.map(c => c.id), resolvedParts)
  // Rotate overrides (cabinet edit modal / Part Editor): turned internals draw turned (partRotateElev).
  const posOvByCab = useRoomPosOverrides(wallCabs.map(c => c.id), resolvedPartsRaw)

  // Drawer-slide model outlines: load every slide's uploaded 3D model across all
  // cabinets on this wall (a hook, so it must run unconditionally at the top level).
  // The elevation then draws each rail's TRUE projected silhouette instead of its
  // bounding box — falling back to the box for slides with no model attached.
  const allWallSlides: ResolvedDrawerSlide[] = []
  for (const cab of wallCabs) {
    const rp = resolvedParts?.get(cab.id)
    if (rp) allWallSlides.push(...(rp.drawer_stacks ?? []).flatMap(s => s.slides), ...(rp.internal_slides ?? []))
  }
  // Hanging rails + rail supports with a library model (z_accessories S1) draw
  // their true outline too — same loader, keyed by model url.
  const wallAccModels = wallCabs.flatMap(cab => (resolvedParts?.get(cab.id)?.internal_parts ?? [])
    .flatMap(p => p.accessory?.model ? [{ model_url: p.accessory.model.url, model_format: p.accessory.model.format as SlideModelFormat }] : []))
  const triMap = useSlideTriangles([...allWallSlides, ...wallAccModels])

  const roomH = wall?.height ?? room.room_dy ?? 2400
  // Raked / vaulted wall top as drawn on this side (x left to right), or null when flat.
  const wallTop = wall ? wallTopPoints(wall)?.map(p => ({ x: isBack ? wall.length - p.t : p.t, h: p.h })).sort((a, b) => a.x - b.x) ?? null : null
  // Return cabinet sections (z_section_view R1): the return walls' cabinets cut
  // side-on as part outlines, up to this wall's cabinet depth.
  const showReturns = !!wall && layers.show('return_sections')
  const retCabs = returnCabinets(wall, walls, cabinets)
  const returnSec = useReturnSectionData(retCabs, resolvedPartsRaw, showReturns)
  const maxDz = wallCabs.length > 0 ? Math.max(300, ...wallCabs.map(c => c.dz)) : 600
  const FACE_THICK = 20

  // Measure-tool snap points: the corners of every drawn resolved part / runner /
  // face on this wall, in elevation coords. Mirrors the render's per-cabinet
  // transform (rx = cabT, top y = roomH − bottomZ − dy; part rect ey is top-up) so
  // each snap point sits exactly on a drawn corner. Drilling is intentionally
  // excluded — it isn't drawn in this view.
  const partSnapPoints = useMemo<Pt[]>(() => {
    if (!wall) return []
    const pts: Pt[] = []
    for (const cab of wallCabs) {
      const rp = resolvedParts?.get(cab.id)
      if (!rp) continue
      const rx = elevX(cab)
      const topY = roomH - cabBottomZ(cab, room, wall) - cab.dy
      const push = (ex: number, ey: number, ew: number, eh: number) => {
        const x0 = rx + ex, x1 = rx + ex + ew
        const y0 = topY + cab.dy - ey, y1 = y0 + eh
        pts.push({ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x0, y: y1 }, { x: x1, y: y1 })
      }
      rp.case_parts.filter(p => splitBaseKey(p.part_key) !== 'back').forEach(p => { const r = caseElevRect(p); push(r.ex, r.ey, r.ew, r.eh) })
      rp.toekick_parts.forEach(p => { const r = tkElevRect(p); push(r.ex, r.ey, r.ew, r.eh) })
      rp.internal_parts.forEach(p => { const r = shelfElevRect(p); push(r.ex, r.ey, r.ew, r.eh) })
      ;(rp.internal_slides ?? []).forEach(s => { const r = slideElevRect(s); push(r.ex, r.ey, r.ew, r.eh) })
      rp.drawer_stacks.forEach(ds => {
        ds.box_parts.forEach(p => { const r = drawerBoxPartElevRect(p); push(r.ex, r.ey, r.ew, r.eh) })
        ds.slides.forEach(s => { const r = slideElevRect(s); push(r.ex, r.ey, r.ew, r.eh) })
      })
      rp.face_zones.forEach(fz => { const r = zoneElevRect(fz); push(r.ex, r.ey, r.ew, r.eh) })
    }
    return pts
  }, [wallCabs, resolvedParts, wall, room, roomH, isBack])

  // All enabled snap candidates, used to draw the faint white "near the cursor"
  // dot hints (mirrors the modal). Same set computeElevSnap considers.
  const snapHintPoints = useMemo<Pt[]>(() => {
    if (!wall || !elevSnapSettings.enabled) return []
    const pts: Pt[] = []
    if (elevSnapSettings.kinds['wall-corner']) {
      pts.push({ x: 0, y: 0 }, { x: wall.length, y: 0 }, { x: 0, y: roomH }, { x: wall.length, y: roomH })
    }
    if (elevSnapSettings.kinds['cabinet-corner']) {
      for (const cab of wallCabs) for (const c of cabinetElevCorners(cab, wall, room, roomH, isBack)) pts.push(c)
    }
    if (elevSnapSettings.kinds['part-corner']) pts.push(...partSnapPoints)
    return pts
  }, [wall, elevSnapSettings, wallCabs, room, roomH, partSnapPoints])
  // CAD snap targets (z_CAD_tool A6b): what this view draws, as outlines in the note
  // frame (svg y − roomH = y down from the floor). Same per-cabinet transform as
  // partSnapPoints; only cabinets / fixtures the layer set shows.
  // Deps are the stable inputs (cabinets, not the per-render wallCabs; btInfo by ref).
  const cadSnapOn = !!onCadSnapGeometry
  const btInfoRef = useRef(benchtopInfo)
  btInfoRef.current = benchtopInfo
  const cadSnapGeometry = useMemo<SnapGeometry | null>(() => {
    if (!cadSnapOn || !wall) return null
    const g: SnapGeometry = { segs: [], points: [] }
    const box = (x0: number, y0: number, w: number, h: number, src: CadSnapSource, centre = false) => {
      if (!(w > 0) || !(h > 0)) return
      const t = y0 - roomH, b = t + h
      addOutline(g, [{ x: x0, y: t }, { x: x0 + w, y: t }, { x: x0 + w, y: b }, { x: x0, y: b }], src, true, undefined, centre)
    }
    box(0, 0, wall.length, roomH, 'walls')   // wall ends, floor + ceiling lines
    for (const cab of wallCabs) {
      const rp = resolvedParts?.get(cab.id)
      if (!elevationShowsCabinet(cab, layers, rp)) continue
      const rx = elevX(cab)
      const floorY = roomH - cabBottomZ(cab, room, wall)   // svg y of the cabinet's bottom
      box(rx, floorY - cab.dy, cab.dx, cab.dy, 'cabinets', true)
      if (!rp) continue
      const part = (r: { ex: number; ey: number; ew: number; eh: number } | undefined, src: CadSnapSource) => {
        if (r) box(rx + r.ex, floorY - r.ey, r.ew, r.eh, src)
      }
      rp.case_parts.filter(p => splitBaseKey(p.part_key) !== 'back').forEach(p => part(caseElevRect(p), 'cabinets'))
      rp.toekick_parts.forEach(p => part(tkElevRect(p), 'cabinets'))
      // Added parts (fillers, panels, kick extras) the layer set draws; turned = silhouette.
      for (const p of rp.custom_parts ?? []) {
        if (!p.show_in_room || !layers.show(customPartItem(p))) continue
        const { ex, ey } = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz))
        const turned = customTurnedOutline(p, 'xy')
        if (turned) addOutline(g, turned.map(([a, b]) => ({ x: rx + a, y: floorY - b - roomH })), 'cabinets', true)
        else part({ ex: Number(p.x), ey: Number(p.y) + ey, ew: ex, eh: ey }, 'cabinets')
      }
      rp.internal_parts.forEach(p => part(shelfElevRect(p), 'cabinets'))
      rp.drawer_stacks.forEach(ds => ds.box_parts.forEach(p => part(drawerBoxPartElevRect(p), 'cabinets')))
      rp.face_zones.forEach(fz => part(zoneElevRect(fz), 'fronts'))
    }
    const roomCx = centroid(walls)
    const btInfo = btInfoRef.current
    if (benchtops && btInfo && layers.show('benchtops')) {
      for (const b of btElevBands(benchtops, walls, wall, elevWallSide, roomCx, roomH, btInfo)) box(b.t0, b.yTop, b.t1 - b.t0, b.yBot - b.yTop, 'benchtops')
    }
    if (fixtures?.length) {
      const f = elevationFrame(wall, elevWallSide, roomCx)
      for (const fx of fixtures) {
        if (!layers.show(fixtureLayer(fx.category, fx.kind))) continue
        const on = fx.category === 'opening' ? openingOnWall(fx, wall, elevWallSide, roomCx) : fixtureOnFace(fx, f)
        if (on) box(on.t0, roomH - (Number(fx.z) || 0) - Number(fx.height), on.t1 - on.t0, Number(fx.height), 'fixtures', true)
      }
    }
    return g
  }, [cadSnapOn, wall, cabinets, resolvedParts, layers, room, roomH, walls, benchtops, fixtures, elevWallSide])   // eslint-disable-line react-hooks/exhaustive-deps
  const onCadSnapRef = useRef(onCadSnapGeometry)
  onCadSnapRef.current = onCadSnapGeometry
  useEffect(() => { if (cadSnapGeometry) onCadSnapRef.current?.(cadSnapGeometry) }, [cadSnapGeometry])
  // Keep rfData current on every render (synchronous assignment, no useEffect needed).
  rfData.current = { elevResizeFollowing, view, cabinets, room }

  useEffect(() => {
    setPlaceGhost(null)
    setElevCabFollowing(null)
    setElevCabFloat(null)
    setElevResizeFollowing(null)
    setElevResizeLive(null)
    marqueeStartRef.current = null
    setMarquee(null)
  }, [mode])

  // Fit to wall on wall change; also clears any in-progress following
  useEffect(() => {
    setElevCabFollowing(null)
    setElevCabFloat(null)
    setElevResizeFollowing(null)
    setElevResizeLive(null)
    marqueeStartRef.current = null
    setMarquee(null)
    if (!svgRef.current || !wall) return
    const { width, height } = svgRef.current.getBoundingClientRect()
    // Smaller margin in a small pane (the cross-section column).
    const pad = Math.min(100, Math.min(width, height) * 0.08)
    const zx = (width  - pad * 2) / wall.length
    const zy = (height - pad * 2) / roomH
    const z  = Math.min(3, Math.max(0.02, Math.min(zx, zy)))
    dispatchView({
      type: 'set',
      panX: (width  - wall.length * z) / 2,
      panY: (height - roomH       * z) / 2,
      zoom: z,
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elevWallId])

  useEffect(() => {
    const svg = svgRef.current; if (!svg) return
    const handler = (e: WheelEvent) => {
      e.preventDefault()
      const r = svg.getBoundingClientRect()
      const factor = wheelZoomFactor(e)
      dispatchView({ type: 'zoom', factor, svgX: e.clientX - r.left, svgY: e.clientY - r.top })
    }
    svg.addEventListener('wheel', handler, { passive: false })
    return () => svg.removeEventListener('wheel', handler)
  }, [])

  usePinchZoom(svgRef, dispatchView)
  useRightDragPan(svgRef, dispatchView)

  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
      if (e.key === ' ' && !typing) { spaceRef.current = true; e.preventDefault() }
      if (e.key === 'Shift') shiftRef.current = true
      if (e.key === 'Control') ctrlRef.current = true
      if (e.key === 'Escape') {
        setElevCabFollowing(null); setElevCabFloat(null)
        setElevResizeFollowing(null); setElevResizeLive(null); onCabResizeDone()
        marqueeStartRef.current = null; setMarquee(null)
        setElevMeasureStart(null); setElevMeasureEnd(null); setElevMeasureCursor(null)
        setElevSnapResult(null)
      }
    }
    const ku = (e: KeyboardEvent) => {
      if (e.key === ' ') spaceRef.current = false
      if (e.key === 'Shift') shiftRef.current = false
      if (e.key === 'Control') ctrlRef.current = false
    }
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku)
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku) }
  }, [])

  function onPointerDown(e: React.PointerEvent) {
    if (e.button === 1 || (e.button === 0 && spaceRef.current)) {
      e.preventDefault()
      panRef.current = { startX: e.clientX, startY: e.clientY, panX: view.panX, panY: view.panY }
      svgRef.current?.setPointerCapture(e.pointerId)
      return
    }
    if (elevCabFollowing || elevResizeFollowing) return
    // Measure tool — the click itself is handled in onPointerUp (plan-canvas pattern).
    if (e.button === 0 && wall && mode === 'measure') { e.preventDefault(); return }
    if (e.button === 0 && wall && (placeInfoFor(mode, armedDef) || mode === 'paste')) {
      svgRef.current?.setPointerCapture(e.pointerId)
      return
    }
    if (e.button === 0 && mode === 'select' && wall) {
      onDeselect()
      const svgR = svgRef.current!.getBoundingClientRect()
      const x = (e.clientX - svgR.left - view.panX) / view.zoom
      const y = (e.clientY - svgR.top  - view.panY) / view.zoom
      marqueeStartRef.current = { x, y }
      svgRef.current?.setPointerCapture(e.pointerId)
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    if (panRef.current) {
      dispatchView({
        type: 'pan',
        dx: e.clientX - panRef.current.startX - (view.panX - panRef.current.panX),
        dy: e.clientY - panRef.current.startY - (view.panY - panRef.current.panY),
      })
      panRef.current.startX = e.clientX; panRef.current.startY = e.clientY
      panRef.current.panX = view.panX; panRef.current.panY = view.panY
      return
    }

    // Carrying a fixture (F6 place / Move): elevation x → a plan point just in front of
    // this face, so it snaps to this wall and side.
    if (mode === 'place_fixture' && wall && onFixtureCarryMove) {
      onFixtureCarryMove(fixtureCarryPoint(e))
      return
    }

    // Fixture edge stretch (P7): elevation x → a plan point on this face's frame, y → height.
    if (fixtureStretching && wall && onFixtureStretchMove) {
      const svgR = svgRef.current!.getBoundingClientRect()
      const ex = (e.clientX - svgR.left - view.panX) / view.zoom
      const ey = (e.clientY - svgR.top - view.panY) / view.zoom
      const fr = elevationFrame(wall, elevWallSide, centroid(walls))
      onFixtureStretchMove({ p: { x: fr.o.x + fr.d.x * ex, y: fr.o.y + fr.d.y * ex }, z: roomH - ey })
      return
    }

    // Resize following — read from ref so view/elevResizeFollowing are always fresh (no stale closure)
    const rf = rfData.current.elevResizeFollowing
    if (rf) {
      const { cabId, dim, side, startCabT, startCabEndT, resWall, neighbours } = rf
      const v = rfData.current.view
      const svgR = svgRef.current!.getBoundingClientRect()
      const vz = v.zoom
      const snap10 = (n: number) => Math.round(n / 10) * 10
      // startCabT / neighbours are elevation x. The anchor moves whenever the
      // wall-space start end moves — the elevation-left handle on the face side,
      // the elevation-right handle on the back side — so always send it.
      if (side === 'right') {
        const cursorT = (e.clientX - svgR.left - v.panX) / vz
        const rightBound = neighbours.filter(o => o.t > startCabT + 1).reduce((min, o) => Math.min(min, o.t), resWall.length)
        const newDx = Math.max(MIN_STRETCH, Math.min(rightBound - startCabT, snap10(cursorT - startCabT)))
        const { x: livePosX, y: livePosY } = elevPos(resWall, startCabT, newDx)
        setElevResizeLive({ cabId, dim, value: newDx, posX: livePosX, posY: livePosY })
        onCabResizeUpdate({ liveValue: newDx, livePosX, livePosY })
      } else if (side === 'left') {
        const cursorT = (e.clientX - svgR.left - v.panX) / vz
        const leftBound = neighbours.filter(o => o.t + o.dx < startCabEndT - 1).reduce((max, o) => Math.max(max, o.t + o.dx), 0)
        const newDx = Math.max(MIN_STRETCH, Math.min(startCabEndT - leftBound, snap10(startCabEndT - cursorT)))
        const newT = startCabEndT - newDx
        const { x: livePosX, y: livePosY } = elevPos(resWall, newT, newDx)
        setElevResizeLive({ cabId, dim, value: newDx, posX: livePosX, posY: livePosY })
        onCabResizeUpdate({ liveValue: newDx, livePosX, livePosY })
      } else if (side === 'top') {
        const cursorY = (e.clientY - svgR.top - v.panY) / vz
        const cab = rfData.current.cabinets.find(c => c.id === cabId)
        if (cab) {
          const rm = rfData.current.room
          const rH = rm.room_dy ?? 2400
          const newDy = Math.max(MIN_STRETCH, Math.min(5000, snap10(rH - cabBottomZ(cab, rm, resWall) - cursorY)))
          setElevResizeLive({ cabId, dim: 'dy', value: newDy })
          onCabResizeUpdate({ liveValue: newDy })
        }
      }
      return
    }

    // Measure tool — track cursor with snap
    if (mode === 'measure' && wall) {
      const svgR = svgRef.current!.getBoundingClientRect()
      const wp: Pt = {
        x: (e.clientX - svgR.left - view.panX) / view.zoom,
        y: (e.clientY - svgR.top  - view.panY) / view.zoom,
      }
      const snap = computeElevSnap(wp, { wallCabs, wall, room, roomH, back: isBack, partPoints: partSnapPoints }, elevSnapSettings, SNAP_PX / view.zoom,
        elevMeasureStart, { ortho: ctrlRef.current, ortho45: shiftRef.current })
      setElevSnapResult(snap.kind ? snap : null)
      setElevMeasureCursor(snap.pt)
      return
    }

    // Following mode — float ghost at cursor
    if (elevCabFollowing && wall && mode === 'select') {
      const svgR = svgRef.current!.getBoundingClientRect()
      const t  = (e.clientX - svgR.left - view.panX) / view.zoom
      const sy = (e.clientY - svgR.top  - view.panY) / view.zoom
      setElevCabFloat({ t, ht: roomH - sy })
      return
    }

    // Marquee drag — selection rectangle in select mode
    if (marqueeStartRef.current && mode === 'select') {
      const svgR = svgRef.current!.getBoundingClientRect()
      const x = (e.clientX - svgR.left - view.panX) / view.zoom
      const y = (e.clientY - svgR.top  - view.panY) / view.zoom
      setMarquee({ x1: marqueeStartRef.current.x, y1: marqueeStartRef.current.y, x2: x, y2: y })
      return
    }

    // Placement ghost — track cursor when in a place mode
    const clsInfo = placeInfoFor(mode, armedDef)
    if ((clsInfo || mode === 'paste') && wall) {
      const svgR = svgRef.current!.getBoundingClientRect()
      const cursorT = (e.clientX - svgR.left - view.panX) / view.zoom
      const cursorSY = (e.clientY - svgR.top  - view.panY) / view.zoom
      const dims = clsInfo
        ? { dx: clsInfo.dx, dy: clsInfo.dy, dz: clsInfo.dz }
        : clipboard ? { dx: clipboard.dx, dy: clipboard.dy, dz: clipboard.dz } : null
      if (dims) {
        const cls = clsInfo?.cls ?? clipboard!.assembly_class
        const occ = wallCabs
          .filter(c => !c.is_kick_assembly && cabsBlock({ assembly_class: cls, dy: dims.dy }, c, wall, room))
          .map(c => ({ t: elevX(c), dx: c.dx })).concat(wfOcc({ assembly_class: cls, dy: dims.dy, dz: dims.dz }))
        if (clsInfo) {
          // Placing a new cabinet from the library: fit it into the available gap,
          // shrinking the width when the gap is narrower than the default.
          const fit = fitFreeSlot(cursorT, dims.dx, wall.length, occ)
          setPlaceGhost({ t: fit.t, cls, dx: fit.dx, dy: dims.dy, cursorT, cursorSY })
        } else {
          // Paste keeps the copied cabinet's size; just centre + slot it.
          const t = findFreeSlot(Math.max(0, Math.min(wall.length - dims.dx, cursorT - dims.dx / 2)), dims.dx, wall.length, occ)
          setPlaceGhost({ t, cls, dx: dims.dx, dy: dims.dy, cursorT, cursorSY })
        }
      }
      return
    }
    if (mode === 'select') setPlaceGhost(null)
  }

  // Plan point for a fixture carried in elevation: on this face at the cursor's x,
  // 1 mm out from it (into the room on the face side, outside on the back).
  function fixtureCarryPoint(e: React.PointerEvent): Pt {
    const svgR = svgRef.current!.getBoundingClientRect()
    const ex = (e.clientX - svgR.left - view.panX) / view.zoom
    const fr = elevationFrame(wall!, elevWallSide, centroid(walls))
    return { x: fr.o.x + fr.d.x * ex + fr.n.x, y: fr.o.y + fr.d.y * ex + fr.n.y }
  }

  async function onPointerUp(e: React.PointerEvent) {
    const wasPanning = panRef.current !== null
    panRef.current = null
    if (wasPanning || elevCabFollowing) {
      marqueeStartRef.current = null
      setMarquee(null)
      return
    }
    // Only a left click places / drops / measures. A right-click's pointerup comes
    // before its contextmenu (which cancels placing) — it must not place first.
    if (e.button !== 0) return

    if (elevResizeFollowing) { await confirmResize(); return }
    if (fixtureStretching) { onFixtureStretchCommit?.(); return }
    if (mode === 'place_fixture' && wall && onFixtureCarryDrop) {
      const svgR = svgRef.current!.getBoundingClientRect()
      onFixtureCarryDrop(fixtureCarryPoint(e), roomH - (e.clientY - svgR.top - view.panY) / view.zoom)
      return
    }

    // Measure tool — first click sets start, second sets end; further clicks restart.
    if (mode === 'measure' && wall) {
      const svgR = svgRef.current!.getBoundingClientRect()
      const wp: Pt = {
        x: (e.clientX - svgR.left - view.panX) / view.zoom,
        y: (e.clientY - svgR.top  - view.panY) / view.zoom,
      }
      const snap = computeElevSnap(wp, { wallCabs, wall, room, roomH, back: isBack, partPoints: partSnapPoints }, elevSnapSettings, SNAP_PX / view.zoom,
        elevMeasureStart, { ortho: ctrlRef.current, ortho45: shiftRef.current })
      if (!elevMeasureStart || elevMeasureEnd) {
        setElevMeasureStart(snap.pt); setElevMeasureEnd(null); setElevMeasureCursor(snap.pt)
      } else {
        setElevMeasureEnd(snap.pt)
      }
      return
    }

    if ((placeInfoFor(mode, armedDef) || mode === 'paste') && wall && placeGhost) {
      const { x: pos_x, y: pos_y } = elevPos(wall, placeGhost.t, placeGhost.dx)
      const fitDx = placeInfoFor(mode, armedDef) ? placeGhost.dx : undefined
      setPlaceGhost(null)
      await onPlaceAtWall(wall, pos_x, pos_y, fitDx)
      return
    }

    // Marquee finalize — select cabinets the box fully encloses
    if (marqueeStartRef.current && wall) {
      const start = marqueeStartRef.current
      marqueeStartRef.current = null
      setMarquee(null)
      const svgR = svgRef.current!.getBoundingClientRect()
      const endX = (e.clientX - svgR.left - view.panX) / view.zoom
      const endY = (e.clientY - svgR.top  - view.panY) / view.zoom
      const widthPx  = Math.abs(endX - start.x) * view.zoom
      const heightPx = Math.abs(endY - start.y) * view.zoom
      if (widthPx > 5 || heightPx > 5) {
        const minX = Math.min(start.x, endX), maxX = Math.max(start.x, endX)
        const minY = Math.min(start.y, endY), maxY = Math.max(start.y, endY)
        const ids = wallCabs.filter(cab => {
          const left = elevX(cab), right = left + cab.dx
          const top  = roomH - cabBottomZ(cab, room, wall) - cab.dy, bottom = top + cab.dy
          return left >= minX && right <= maxX && top >= minY && bottom <= maxY
        }).map(c => c.id)
        onMarqueeSelect(ids)
      } else if (endX >= 0 && endX <= wall.length && endY >= 0 && endY <= roomH) {
        // Plain click (not a drag) on the wall face → select the wall so its
        // properties panel opens, matching plan-view behaviour. The wall rect's
        // own onClick never fires here: select-mode pointerdown captures the
        // pointer on the SVG, which retargets the click away from the rect.
        onSelectWall(wall.id)
      }
    }
  }

  async function confirmResize() {
    if (!elevResizeFollowing || !elevResizeLive) return
    const { cabId, dim, side } = elevResizeFollowing
    const { value, posX, posY } = elevResizeLive
    const update: Partial<CabinetInstance> = { [dim]: Math.round(value) }
    if (side !== 'top' && posX !== undefined) {
      update.pos_x = Math.round(posX)
      update.pos_y = Math.round(posY!)
    }
    justConfirmedRef.current = true
    setTimeout(() => { justConfirmedRef.current = false }, 0)
    setElevResizeFollowing(null)
    setElevResizeLive(null)
    onCabResizeDone()
    await onUpdateCabinet(cabId, update)
  }

  // Click on blank SVG area → confirm resize if active, or place/move a cabinet
  // Commit the cabinet currently being moved (following mode) at the float
  // position. Called from both onSVGClick (drop on empty wall) and the cabinet
  // click handler (drop directly onto/next to another cabinet) so the drop lands
  // wherever you release — not only on empty space.
  function dropFollowingCab() {
    if (!elevCabFollowing || !elevCabFloat || !wall) return
    const { id } = elevCabFollowing
    const cab = cabinets.find(c => c.id === id)
    if (!cab) { setElevCabFollowing(null); setElevCabFloat(null); return }

    const isWallCab = cab.assembly_class === 'wall' || cab.assembly_class === 'wall_corner'
    const wcTop = wallCabTop(wall, room)
    // Floor units keep their current vertical position (pos_z) on a move — normally 0,
    // but a kick-detached member is raised by the kick height and must stay raised,
    // otherwise it drops back onto its kick assembly and looks re-attached.
    const snapBottomZ = isWallCab ? Math.max(0, wcTop - cab.dy) : (cab.pos_z ?? 0)

    // A kick assembly spans its OWN run members freely (they no longer carry a
    // kick) but clamps against everything else that blocks it — other cabinets,
    // panels, and other kick runs — so two kicks can't overlap. It's never an
    // obstacle for normal units (a plinth sits in front of the carcass).
    const occupied = (cab.is_kick_assembly
      ? wallCabs.filter(c => c.id !== id && c.kick_run_id !== cab.kick_run_id && cabsBlock(cab, c, wall, room))
      : wallCabs.filter(c => c.id !== id && !c.is_kick_assembly && cabsBlock(cab, c, wall, room))
    ).map(c => ({ t: elevX(c), dx: c.dx })).concat(wfOcc(cab))
    const wantT = Math.max(0, Math.min(wall.length - cab.dx, elevCabFloat.t - cab.dx / 2))
    const snapT = ctrlHeld ? wantT : slideToFreeSlot(wantT, cab.dx, wall.length, occupied, elevX(cab))
    const { x: pos_x, y: pos_y } = elevPos(wall, snapT, cab.dx)

    setElevCabFollowing(null)
    setElevCabFloat(null)
    // Keep the cabinet on the side being viewed (back = facing away from the room).
    onUpdateCabinet(id, { wall_id: wall.id, pos_x, pos_y, pos_z: snapBottomZ, rotation: isBack ? wall.angle + 180 : wall.angle })
  }

  function onSVGClick() {
    if (mode === 'cad') return   // CAD clicks belong to the notes layer (z_CAD_tool A6)
    if (elevResizeFollowing) { void confirmResize(); return }
    dropFollowingCab()
  }

  function onCabCrosshairClick(e: React.MouseEvent, cab: CabinetInstance) {
    if (mode !== 'select' || !wall) return
    e.stopPropagation()
    if (elevCabFollowing?.id === cab.id) {
      setElevCabFollowing(null)
      setElevCabFloat(null)
    } else {
      // Seed ghost at cabinet's current centre
      const t  = elevX(cab) + cab.dx / 2
      const ht = cabBottomZ(cab, room, wall) + cab.dy / 2
      setElevCabFollowing({ id: cab.id })
      setElevCabFloat({ t, ht })
      onSelectCabinet(cab.id)
    }
  }

  /** More than one cabinet / fixture under the click (integrated D/W over its cabinet,
   *  stacked cabinets) → list them to pick, like plan. True = the list is showing. */
  function pickStack(e: React.PointerEvent): boolean {
    const cabIds: string[] = [], fxIds: string[] = []
    for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
      const cid = el.closest('[data-cab-id]')?.getAttribute('data-cab-id')
      if (cid && !cabIds.includes(cid) && wallCabs.some(c => c.id === cid)) cabIds.push(cid)
      const fid = el.closest('[data-fx-id]')?.getAttribute('data-fx-id')
      if (fid && !fxIds.includes(fid)) fxIds.push(fid)
    }
    if (cabIds.length + fxIds.length < 2) return false
    setStackHover(null)
    stackPickRef.current = true
    setStackPick({ cabIds, fxIds, x: e.clientX, y: e.clientY })
    return true
  }

  function onCabPointerDown(e: React.PointerEvent, cab: CabinetInstance) {
    if (e.button !== 0 || !wall || spaceRef.current) return
    if (mode === 'measure') return  // let measure clicks pass through to the svg
    e.stopPropagation()
    // Mid-stretch: a click over a neighbour commits the stretch (clamped against
    // that neighbour) via the svg's onPointerUp — don't select the neighbour.
    if (elevResizeFollowing) return
    if (elevCabFollowing) {
      // Mid-move: don't cancel on pointer-down over a cabinet — let the click
      // event drop it here (handled in the cabinet's onClick / onSVGClick).
      return
    }
    if (shiftRef.current) {
      onShiftSelectCabinet(cab.id)
      return
    }
    if (mode === 'select' && pickStack(e)) return
    onSelectCabinet(cab.id)
  }

  function onMarkerClick(e: React.MouseEvent, cab: CabinetInstance, side: 'left' | 'right' | 'top') {
    if (mode !== 'select' || !wall) return
    e.stopPropagation()
    if (justConfirmedRef.current) return
    onSelectCabinet(cab.id)
    const t = elevX(cab)
    const wd = wallDir(wall)
    const perp = { x: -wd.y, y: wd.x }
    const dim: 'dx' | 'dy' = side === 'top' ? 'dy' : 'dx'
    // A kick assembly spans its OWN run members freely (no kick of their own) but
    // clamps against everything else that blocks it (other cabinets/panels/kick
    // runs), so it can't stretch into a cabinet that already has its own kick.
    // It's never an obstacle for normal units (a plinth sits in front of them).
    const neighbours = (cab.is_kick_assembly
      ? wallCabs.filter(c => c.id !== cab.id && c.kick_run_id !== cab.kick_run_id && cabsBlock(cab, c, wall, room))
      : wallCabs.filter(c => c.id !== cab.id && !c.is_kick_assembly && cabsBlock(cab, c, wall, room))
    ).map(c => ({ t: elevX(c), dx: c.dx })).concat(wfOcc(cab))
    setElevResizeFollowing({ cabId: cab.id, dim, side, startCabT: t, startCabEndT: t + cab.dx, resWall: wall, neighbours })
    setElevResizeLive({ cabId: cab.id, dim, value: dim === 'dx' ? cab.dx : cab.dy })
    // The parent's CabResize is in wall space (side 'left' = the end at pos, which
    // moves). On the back side the elevation-left handle is the wall-space right end.
    const wallT = cabT(cab, wall)
    const wallSide = isBack && side !== 'top' ? (side === 'left' ? 'right' : 'left') : side
    onCabResizeStart({
      cabId: cab.id, dim, side: wallSide, wall, perp,
      startCabT: wallT, startCabEndT: wallT + cab.dx,
      liveValue: dim === 'dx' ? cab.dx : cab.dy,
    })
  }

  const isLineDrawing = layers.lineDrawing

  // Editable part-line palette → per-key colour map (see src/lib/partPalette.ts).
  // Read once on mount; the Settings editor persists to localStorage and the
  // canvas re-reads on remount when you navigate back.
  const PART_COLORS = useMemo(() => paletteToPartColors(getPalette()), [])
  const LINE_DRAW_COLORS = PART_COLORS

  const z = view.zoom
  // Strokes divide by the line zoom (finer on phones); text and hit targets use z.
  const lz = z / lineScale
  // Ghost grain (layer 'grain'): faint lines + light shade on grained colours.
  const grainOn = (m: string | null | undefined) => !!m && layers.show('grain') && grainedIds.has(m)
  const grainProps = { color: layers.color('grain', GRAIN_INK), strokeWidth: layers.w('grain', 0.6) / lz, opacity: layers.op('grain') }
  const labelFs = 11 / z
  const cabLabelMove = useLabelMove(labelMoving?.kind === 'cab' ? labelMoving.id : null, onCabLabelMove, onLabelMoveEnd)
  const dimFs   =  9 / z
  const tickH   = 30 / z
  // DF1: dimension rows sit at fixed mm off the drawing (not screen px), so they don't
  // move as you zoom and CAD markup on them stays put. Same paper-mm offsets as the
  // printed elevation (ElevationPrintSVG) x the room's CAD scale.
  const dm = (paperMm: number) => paperMm * (itemCadPaper ?? 20)
  const mr      =  6 / z

  return (
    <div className="flex-1 flex flex-col bg-gray-950 overflow-hidden relative" style={{ background: layers.background }}>

      {/* Wall picker + side toggle + equalize strip */}
      {/* Phones: bigger text + taller buttons; the strip slides sideways (z_mobile/MOBILE-SPEC.md). */}
      <div className={`flex-none flex items-center gap-1 px-3 py-1.5 bg-gray-900 border-b border-gray-800 overflow-x-auto shrink-0 ${phone ? '[&_button]:text-sm [&_button]:py-1.5 [&_span]:text-xs' : ''}`}>
        <span className="text-[10px] text-gray-500 mr-2 whitespace-nowrap select-none">Wall:</span>
        {walls.length === 0
          ? <span className="text-[10px] text-gray-600">No walls — draw them in Plan view first</span>
          : walls.filter(w => w.wall_type !== 'nib').map(w => (
            <button key={w.id} onClick={() => onSetElevWall(w.id)}
              className={`px-2.5 py-0.5 text-[10px] rounded whitespace-nowrap transition-colors ${
                elevWallId === w.id
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
              }`}>
              {w.name}
            </button>
          ))
        }
        {walls.length > 1 && wall && (() => {
          const idx = walls.findIndex(w => w.id === wall.id)
          const prev = walls[(idx - 1 + walls.length) % walls.length]
          const next = walls[(idx + 1) % walls.length]
          return (
            <>
              <button onClick={() => onSetElevWall(prev.id)}
                title={`Previous wall (${prev.name})`}
                className="ml-1 px-2 py-0.5 text-[10px] rounded text-gray-400 hover:text-gray-200 hover:bg-gray-800 whitespace-nowrap transition-colors">
                ◀
              </button>
              <button onClick={() => onSetElevWall(next.id)}
                title={`Next wall (${next.name})`}
                className="px-2 py-0.5 text-[10px] rounded text-gray-400 hover:text-gray-200 hover:bg-gray-800 whitespace-nowrap transition-colors">
                ▶
              </button>
            </>
          )
        })()}
        {wall && (
          <>
            <div className="mx-2 h-4 border-l border-gray-700" />
            <span className="text-[10px] text-gray-500 mr-1 whitespace-nowrap select-none">Side:</span>
            {(['face', 'back'] as const).map(s => (
              <button key={s} onClick={() => onSetElevWallSide(s)}
                className={`px-2.5 py-0.5 text-[10px] rounded whitespace-nowrap transition-colors capitalize ${
                  elevWallSide === s
                    ? 'bg-indigo-600 text-white'
                    : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
                }`}>
                {s}
              </button>
            ))}
          </>
        )}
        {canEqualize && (
          <>
            <div className="mx-2 h-4 border-l border-gray-700" />
            <button onClick={() => onEqualizeWidths()}
              title="Equalise to the average width (right-click a cabinet for smallest / largest / custom)"
              className="px-2.5 py-0.5 text-[10px] rounded bg-amber-700/40 text-amber-300 hover:bg-amber-700/60 whitespace-nowrap transition-colors">
              Equalise Widths
            </button>
          </>
        )}
        {wall && (
          <>
            <div className="mx-2 h-4 border-l border-gray-700" />
            <button
              onClick={() => {
                const next = !sectionMode
                setSectionMode(next)
                if (next) setSectionDepth(Math.round(maxDz / 3))
              }}
              className={`px-2.5 py-0.5 text-[10px] rounded whitespace-nowrap transition-colors ${
                sectionMode ? 'bg-violet-600 text-white' : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
              }`}>
              Section
            </button>
            {onToggleCrossSection && (
              <button
                onClick={onToggleCrossSection}
                title="Cross section: a side-on cut through this wall at a line you drag along it (the section fills the canvas, this elevation moves to the right-hand column)"
                className={`px-2.5 py-0.5 text-[10px] rounded whitespace-nowrap transition-colors ${
                  crossCutX != null ? 'bg-violet-600 text-white' : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
                }`}>
                Cross section
              </button>
            )}
          </>
        )}
        {multiSelect.length >= 2 && (
          <span className="ml-2 text-[10px] text-gray-500 whitespace-nowrap select-none">
            {multiSelect.length} selected · Shift+click to add/remove
          </span>
        )}
      </div>

      {/* Section depth slider */}
      {wall && sectionMode && (
        <div className="flex-none flex items-center gap-3 px-4 py-1.5 bg-gray-950 border-b border-violet-900/40 shrink-0">
          <span className="text-[10px] text-gray-400 whitespace-nowrap select-none">Cut depth:</span>
          <input
            type="range" min={0} max={maxDz} step={10}
            value={Math.min(sectionDepth, maxDz)}
            onChange={e => setSectionDepth(Number(e.target.value))}
            className="w-48 accent-violet-500 cursor-pointer"
          />
          <input
            type="number" min={0} max={maxDz} step={10}
            value={sectionDepth}
            onChange={e => {
              const v = Number(e.target.value)
              if (!isNaN(v)) setSectionDepth(Math.max(0, Math.min(maxDz, v)))
            }}
            className="w-20 bg-gray-800 border border-gray-700 rounded px-2 py-0.5 text-[10px] text-violet-300 font-mono text-right focus:outline-none focus:border-violet-500"
          />
          <span className="text-[10px] text-gray-500 whitespace-nowrap select-none">mm</span>
        </div>
      )}

      {/* SVG */}
      <svg
        ref={el => { svgRef.current = el; if (svgElRef) svgElRef.current = el }}
        className="flex-1 bg-gray-950 select-none canvas-keep-dark"
        style={{ background: layers.background, filter: layers.invert ? INVERT_FILTER : undefined, cursor: mode === 'measure' ? 'crosshair' : (placeInfoFor(mode, armedDef) || mode === 'paste') ? 'crosshair' : elevCabFollowing ? 'crosshair' : elevResizeFollowing ? (elevResizeFollowing.side === 'top' ? 'ns-resize' : 'ew-resize') : spaceRef.current ? 'grab' : 'default' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onContextMenu={e => {
          e.preventDefault()
          if (mode === 'measure') {
            setElevMeasureStart(null); setElevMeasureEnd(null); setElevMeasureCursor(null); setElevSnapResult(null)
          }
        }}
        onClick={onSVGClick}
      >
        {!wall ? (
          <text x="50%" y="50%" textAnchor="middle" dominantBaseline="middle"
            fontSize={14} fill="#4b5563" style={{ userSelect: 'none', pointerEvents: 'none' }}>
            Select a wall above to view its elevation
          </text>
        ) : (
          <g transform={`translate(${view.panX},${view.panY}) scale(${z})`}>

            {/* Section cut hatch pattern — in local (mm) coordinate space so it scales with zoom */}
            {sectionMode && (
              <defs>
                <pattern id="section-hatch" patternUnits="userSpaceOnUse" width="20" height="20">
                  <line x1="0" y1="20" x2="20" y2="0" stroke="#4b5563" strokeWidth="1.5" />
                </pattern>
              </defs>
            )}

            {/* Wall title */}
            <text x={wall.length / 2} y={-24 / z}
              textAnchor="middle" dominantBaseline="middle"
              fontSize={labelFs} fill="#ffffff"
              style={{ userSelect: 'none', pointerEvents: 'none' }}>
              {wall.name} — {elevWallSide === 'face' ? 'Face' : 'Back'}
            </text>

            {/* Wall face */}
            {(() => {
              const isWallSel = selected?.type === 'wall' && selected.id === wall.id
              const isIsland = wall.wall_type === 'island'
              // Moving / resizing a cabinet → the click bubbles to onSVGClick, which drops
              // it. Stopping it here selected the wall instead (an island's face is all hit area).
              const wallClick = (e: React.MouseEvent) => {
                if (elevCabFollowing || elevResizeFollowing) return
                e.stopPropagation(); onSelectWall(wall.id)
              }
              const cmHandler = (e: React.MouseEvent) => {
                e.preventDefault(); e.stopPropagation()
                const svgR = svgRef.current!.getBoundingClientRect()
                const wallT = (e.clientX - svgR.left - view.panX) / z
                onBlankWallContextMenu(e, wall.id, wallT)
              }
              return isIsland ? (
                <rect x={0} y={0} width={wall.length} height={roomH}
                  fill="transparent" stroke="none"
                  style={{ cursor: 'pointer' }}
                  onClick={wallClick}
                  onContextMenu={cmHandler} />
              ) : wallTop ? (
                // Raked / vaulted top (src/lib/wallProfile.ts)
                <path d={`M 0 ${roomH} ${wallTop.map(p => `L ${p.x} ${roomH - p.h}`).join(' ')} L ${wall.length} ${roomH} Z`}
                  fill={isLineDrawing ? 'none' : '#1f2937'}
                  stroke={isWallSel ? '#3b82f6' : layers.show('walls') ? layers.color('walls', '#374151') : 'none'}
                  strokeWidth={isWallSel ? 2 / lz : layers.w('walls', 1) / lz}
                  strokeOpacity={isWallSel ? 1 : layers.props('walls', z).opacity}
                  strokeDasharray={isWallSel ? undefined : layers.props('walls', z).strokeDasharray}
                  style={{ cursor: 'pointer' }}
                  onClick={wallClick}
                  onContextMenu={cmHandler} />
              ) : (
                <rect x={0} y={0} width={wall.length} height={roomH}
                  fill={isLineDrawing ? 'none' : '#1f2937'}
                  stroke={isWallSel ? '#3b82f6' : layers.show('walls') ? layers.color('walls', '#374151') : 'none'}
                  strokeWidth={isWallSel ? 2 / lz : layers.w('walls', 1) / lz}
                  strokeOpacity={isWallSel ? 1 : layers.props('walls', z).opacity}
                  strokeDasharray={isWallSel ? undefined : layers.props('walls', z).strokeDasharray}
                  style={{ cursor: 'pointer' }}
                  onClick={wallClick}
                  onContextMenu={cmHandler} />
              )
            })()}

            {/* Door / window holes (z_fixtures P5) — under everything drawn on the wall */}
            {fixtures && fixtures.length > 0 && (
              <OpeningHoles fixtures={fixtures} wall={wall} side={elevWallSide} roomCx={centroid(walls)} roomH={roomH}
                layers={layers} fill={isLineDrawing ? 'none' : (layers.background ?? '#030712')} />
            )}

            {/* Floor line */}
            <line x1={0} y1={roomH} x2={wall.length} y2={roomH}
              stroke="#4b5563" strokeWidth={2 / lz} />

            {/* Ceiling / soffit / wall-cabinet-top — not applicable to islands */}
            {wall.wall_type !== 'island' && (() => {
              // soffitH = height from floor; soffit_height (wall/room) stored as depth-from-top
              const soffitDrop = wall.soffit_height ?? room.soffit_height
              const showSoffit = layers.show('soffit_line')
              const soffitH = showSoffit && soffitDrop != null
                ? (wall.height ?? roomH) - soffitDrop
                : null
              const wcTop   = showSoffit && soffitDrop == null ? room.wall_cabinet_top ?? null : null  // a soffit overrides it
              return (<>
                {!wallTop && <line x1={0} y1={0} x2={wall.length} y2={0}
                  stroke="#374151" strokeWidth={1 / lz}
                  strokeDasharray={`${8 / z} ${4 / z}`} />}
                {soffitH != null && (
                  <line x1={0} y1={roomH - soffitH} x2={wall.length} y2={roomH - soffitH}
                    stroke="#78350f" strokeWidth={0.5 / lz} strokeDasharray={`${6 / z} ${3 / z}`} />
                )}
                {wcTop != null && (
                  <line x1={0} y1={roomH - wcTop} x2={wall.length} y2={roomH - wcTop}
                    stroke="#1e3a5f" strokeWidth={0.5 / lz} strokeDasharray={`${4 / z} ${4 / z}`} />
                )}
              </>)
            })()}

            {/* Return walls */}
            {(() => {
              const TOL = 50
              const wS = { x: wall.pos_x, y: wall.pos_y }
              const wE = wallEnd(wall)
              let leftReturn: Wall | null = null
              let rightReturn: Wall | null = null
              for (const w of walls) {
                if (w.id === wall.id || w.wall_type === 'island' || w.wall_type === 'nib') continue
                const s = { x: w.pos_x, y: w.pos_y }
                const e = wallEnd(w)
                if (!leftReturn  && (dist(s, wS) < TOL || dist(e, wS) < TOL)) leftReturn  = w
                if (!rightReturn && (dist(s, wE) < TOL || dist(e, wE) < TOL)) rightReturn = w
              }

              const dimFs2 = 10 / z
              const renderReturn = (rw: Wall, isLeft: boolean) => {
                const t    = rw.thickness
                const rwH  = rw.height ?? room.room_dy ?? 2400
                // Back side: the wall's start is on the viewer's right.
                const x0   = isLeft !== isBack ? -t : wall.length
                const slabY = roomH - rwH
                const midY  = slabY + rwH / 2
                const midX  = x0 + t / 2
                // Cut wall: infill = 'wall_fill' (default hatch), outline = 'walls', name = 'wall_names'.
                const patId = `return-fill-${rw.id}`
                const showFill = layers.show('wall_fill'), showLine = layers.show('walls')
                const pat = layers.pattern('wall_fill', 'hatch')
                return (
                  <g key={rw.id} style={{ pointerEvents: 'none' }}>
                    {showFill && (
                      <defs>
                        <FillPatternDef id={patId} pattern={pat} step={t * 1.06} bg="#111827"
                          color={layers.color('wall_fill', '#1f2937')} width={layers.w('wall_fill', 1.5) / lz} />
                      </defs>
                    )}
                    <rect x={x0} y={slabY} width={t} height={rwH}
                      fill={showFill ? fillPaint(pat, patId, layers.color('wall_fill', '#111827')) : 'none'}
                      fillOpacity={layers.props('wall_fill', z).opacity}
                      stroke={showLine ? layers.color('walls', '#4b5563') : 'none'} strokeWidth={layers.w('walls', 1) / lz}
                      strokeOpacity={layers.props('walls', z).opacity} strokeDasharray={layers.props('walls', z).strokeDasharray} />
                    {showLine && slabY > 1 && (
                      <line x1={x0} y1={slabY} x2={x0 + t} y2={slabY}
                        stroke="#6b7280" strokeWidth={1.5 / lz}
                        strokeDasharray={`${4 / z} ${3 / z}`} />
                    )}
                    {layers.show('wall_names') && <text x={midX} y={midY}
                      textAnchor="middle" dominantBaseline="middle"
                      fontSize={layers.w('wall_names', dimFs2)} fill={layers.color('wall_names', '#ffffff')} opacity={layers.op('wall_names')}
                      transform={`rotate(-90,${midX},${midY})`}
                      style={{ userSelect: 'none' }}>
                      {rw.name}
                    </text>}
                    <line x1={x0} y1={slabY - tickH * 0.7} x2={x0 + t} y2={slabY - tickH * 0.7}
                      stroke="#6b7280" strokeWidth={1 / lz} />
                    <line x1={x0}     y1={slabY - tickH * 0.3} x2={x0}     y2={slabY - tickH * 1.1} stroke="#6b7280" strokeWidth={1 / lz} />
                    <line x1={x0 + t} y1={slabY - tickH * 0.3} x2={x0 + t} y2={slabY - tickH * 1.1} stroke="#6b7280" strokeWidth={1 / lz} />
                    <text x={midX} y={slabY - tickH * 1.5}
                      textAnchor="middle" dominantBaseline="middle"
                      fontSize={dimFs2} fill="#ffffff"
                      style={{ userSelect: 'none' }}>
                      {t}
                    </text>
                  </g>
                )
              }

              return (<>
                {leftReturn  && renderReturn(leftReturn,  true)}
                {rightReturn && renderReturn(rightReturn, false)}
              </>)
            })()}

            {/* Nib walls (z_nib_wall): cut stubs standing off this wall's face, drawn as a hatched strip at their spot. */}
            {!isBack && nibsOnWall(wall, walls).map(({ nib, t: nt }) => {
              const t = nib.thickness, nH = nib.height ?? room.room_dy ?? 2400
              const x0 = nt - t / 2, slabY = roomH - nH, midX = nt, midY = slabY + nH / 2
              const patId = `nib-fill-${nib.id}`
              const showFill = layers.show('wall_fill'), showLine = layers.show('walls')
              const pat = layers.pattern('wall_fill', 'hatch')
              return (
                <g key={nib.id} style={{ pointerEvents: 'none' }}>
                  {showFill && (
                    <defs>
                      <FillPatternDef id={patId} pattern={pat} step={t * 1.06} bg="#111827"
                        color={layers.color('wall_fill', '#1f2937')} width={layers.w('wall_fill', 1.5) / lz} />
                    </defs>
                  )}
                  <rect x={x0} y={slabY} width={t} height={nH}
                    fill={showFill ? fillPaint(pat, patId, layers.color('wall_fill', '#111827')) : 'none'}
                    fillOpacity={layers.props('wall_fill', z).opacity}
                    stroke={showLine ? layers.color('walls', '#4b5563') : 'none'} strokeWidth={layers.w('walls', 1) / lz}
                    strokeOpacity={layers.props('walls', z).opacity} strokeDasharray={layers.props('walls', z).strokeDasharray} />
                  {layers.show('wall_names') && <text x={midX} y={midY}
                    textAnchor="middle" dominantBaseline="middle"
                    fontSize={layers.w('wall_names', 10 / z)} fill={layers.color('wall_names', '#ffffff')} opacity={layers.op('wall_names')}
                    transform={`rotate(-90,${midX},${midY})`}
                    style={{ userSelect: 'none' }}>
                    {nib.name}
                  </text>}
                </g>
              )
            })}

            {/* Drop / shaped nib walls in front of this face (z_nib_wall N4, e.g. a curved PB bulkhead):
                a band from base_height to the nib's height over its stretch along the wall. */}
            {!isBack && dropWallsOnWall(wall, walls, centroid(walls)).map(({ nib, t0, t1 }) => {
              const nH = nib.height ?? room.room_dy ?? 2400, b = wallBaseZ(nib)
              const yT = roomH - nH, yB = roomH - b, midX = (t0 + t1) / 2, midY = (yT + yB) / 2
              const patId = `drop-fill-${nib.id}`
              const showFill = layers.show('wall_fill'), showLine = layers.show('walls')
              const pat = layers.pattern('wall_fill', 'hatch')
              return (
                <g key={`drop-${nib.id}`} style={{ pointerEvents: 'none' }}>
                  {showFill && (
                    <defs>
                      <FillPatternDef id={patId} pattern={pat} step={60} bg="#111827"
                        color={layers.color('wall_fill', '#1f2937')} width={layers.w('wall_fill', 1.5) / lz} />
                    </defs>
                  )}
                  <rect x={t0} y={yT} width={t1 - t0} height={yB - yT}
                    fill={showFill ? fillPaint(pat, patId, layers.color('wall_fill', '#111827')) : 'none'}
                    fillOpacity={layers.props('wall_fill', z).opacity}
                    stroke={showLine ? layers.color('walls', '#4b5563') : 'none'} strokeWidth={layers.w('walls', 1) / lz}
                    strokeOpacity={layers.props('walls', z).opacity} strokeDasharray={layers.props('walls', z).strokeDasharray} />
                  {layers.show('wall_names') && <text x={midX} y={midY}
                    textAnchor="middle" dominantBaseline="middle"
                    fontSize={layers.w('wall_names', 10 / z)} fill={layers.color('wall_names', '#ffffff')} opacity={layers.op('wall_names')}
                    style={{ userSelect: 'none' }}>
                    {nib.name}
                  </text>}
                </g>
              )
            })}

            {/* Cabinets — click-through in F4 Benchtop mode (only tops pick) */}
            <g style={{ pointerEvents: isBenchtopMode(mode) ? 'none' : undefined }}>
            {wallCabs.map(cab => {
              const baseT   = elevX(cab)
              const bottomZ = cabBottomZ(cab, room, wall)
              const isSel   = selected?.type === 'cabinet' && selected.id === cab.id
              const isMultiSel = multiSelect.includes(cab.id)
              const isFollowing = elevCabFollowing?.id === cab.id

              // Apply live resize values
              let displayDx = cab.dx
              let displayDy = cab.dy
              let displayT  = baseT
              if (elevResizeLive?.cabId === cab.id) {
                if (elevResizeLive.dim === 'dx') {
                  displayDx = elevResizeLive.value
                  if (elevResizeLive.posX !== undefined) {
                    const wd2 = wallDir(wall)
                    displayT = mirrorX((elevResizeLive.posX - wall.pos_x) * wd2.x + (elevResizeLive.posY! - wall.pos_y) * wd2.y, displayDx)
                  }
                } else if (elevResizeLive.dim === 'dy') {
                  displayDy = elevResizeLive.value
                }
              }

              const rx = displayT
              const ry = roomH - bottomZ - displayDy
              const toSVGPt = (ex: number, ey: number) => ({ x: rx + ex, y: ry + displayDy - ey })

              const isBase = cab.assembly_class === 'base' || cab.assembly_class === 'base_corner'
              const isTall = cab.assembly_class === 'tall' || cab.assembly_class === 'tall_corner'
              const tkH = (isBase || isTall) && cab.has_toekick
                ? (resolvedParts?.get(cab.id)?.toekick_parts.find(p => p.part_key === 'kick_front_face')?.DX ?? 150)
                : 0

              const baseColor = isSel ? layers.cabFillSel(cab.assembly_class) : layers.cabFill(cab.assembly_class)
              const isHover = (stackPick ? stackHover : hoveredCabId) === cab.id && !isSel && !isMultiSel
              const cabStroke = isSel ? '#e2e8f0' : isMultiSel ? '#f59e0b' : isHover ? '#f97316' : '#3b82f6'
              const cabStrokeW = isSel || isMultiSel || isHover ? 2 / lz : 1 / lz

              // Layer items (z_display_layers spec)
              const showOutline = layers.show('carcass_outline')
              const carcP = layers.props('carcass_outline', z)
              const faceP = layers.props('doors', z)
              const tkP   = layers.props('kick_faces', z)
              const anyCarcase = layers.any('carcass_outline', 'carcass_gables', 'carcass_top', 'carcass_bottom')

              const pastFace = sectionMode && sectionDepth > FACE_THICK
              const faceOpacity = sectionMode ? Math.max(0, 1 - sectionDepth / FACE_THICK) : 1
              // Section cut past the face reveals internals regardless of the layer set.
              const showInt = (id: string) => layers.show(id) || pastFace
              const showBoxPart = (partType: string) => layers.show(drawerBoxPartItem(partType)) || (pastFace && !!cab.has_internal)
              const effectiveShowDrawerBox     = layers.any('drawer_boxes', 'drawer_box_backs') || (pastFace && !!cab.has_internal)
              const effectiveShowDrawerRunners = layers.show('drawer_runners') || (pastFace && !!cab.has_internal)

              // Click area + labels follow the layer set: the extent of everything this
              // cabinet actually draws (cabinet coords, ey = top edge, Y up). Nothing
              // drawn → not selectable, no name / size.
              const hitRects: { ex: number; ey: number; ew: number; eh: number }[] = []
              {
                const rpHit = elevResizeLive?.cabId === cab.id ? undefined : resolvedParts?.get(cab.id)
                const full = { ex: 0, ey: displayDy, ew: displayDx, eh: displayDy }
                if (!rpHit) {
                  // Fallback box rendering (loading / resizing): outline, kick strip, face inset.
                  if (showOutline || (faceOpacity > 0 && cab.has_face && layers.any('doors', 'drawer_fronts', 'false_panels'))) hitRects.push(full)
                  if (layers.any('kick_faces', 'kick_spreaders') && cab.has_toekick && tkH > 0) hitRects.push({ ex: 0, ey: tkH, ew: displayDx, eh: tkH })
                } else {
                  for (const p of rpHit.case_parts) if (splitBaseKey(p.part_key) !== 'back' && layers.show(casePartItem(p.part_key))) hitRects.push(caseElevRect(p))
                  for (const p of rpHit.toekick_parts) if (layers.show(kickPartItem(p.part_key))) hitRects.push(tkElevRect(p))
                  for (const p of rpHit.internal_parts) if (showInt(internalPartItem(p.part_type))) hitRects.push(shelfElevRect(p))
                  if (showInt('inner_drawer_runners')) for (const sl of rpHit.internal_slides ?? []) hitRects.push(slideElevRect(sl))
                  for (const ds of rpHit.drawer_stacks) {
                    for (const p of ds.box_parts) if (showBoxPart(p.part_type)) hitRects.push(drawerBoxPartElevRect(p))
                    if (effectiveShowDrawerRunners && ds.drawer_type !== 'bin') for (const sl of ds.slides) hitRects.push(slideElevRect(sl))
                  }
                  if (faceOpacity > 0) for (const fz of rpHit.face_zones) {
                    const it = faceZoneItem(fz.face_type)
                    if (it && layers.show(it)) hitRects.push(zoneElevRect(fz))
                  }
                  for (const p of rpHit.custom_parts ?? []) {
                    if (!p.show_in_room || !layers.show(customPartItem(p))) continue
                    const { ex, ey } = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz))
                    hitRects.push({ ex: p.x, ey: p.y + ey, ew: ex, eh: ey })
                  }
                }
              }
              const hitOk = hitRects.filter(r => r.ew > 0 && r.eh > 0)
              const hit = hitOk.length === 0 ? null : (() => {
                const x0 = Math.min(...hitOk.map(r => r.ex)), x1 = Math.max(...hitOk.map(r => r.ex + r.ew))
                const top = Math.max(...hitOk.map(r => r.ey)), bot = Math.min(...hitOk.map(r => r.ey - r.eh))
                return { x: rx + x0, y: ry + displayDy - top, w: x1 - x0, h: top - bot }
              })()

              const shelfYs: number[] = []
              if (showInt('adj_shelves') && cab.has_internal) {
                const bottom = ry + displayDy - tkH
                if (isTall) {
                  for (let offset = 300; offset < displayDy - tkH - 150; offset += 350)
                    shelfYs.push(ry + offset)
                } else {
                  shelfYs.push(ry + (displayDy - tkH) * 0.5)
                }
                shelfYs.splice(0, shelfYs.length, ...shelfYs.filter(sy => sy > ry + 20 / z && sy < bottom - 20 / z))
              }

              return (
                <g key={cab.id} data-cab-id={cab.id}
                  style={{ cursor: 'default' }}
                  opacity={isFollowing ? 0.4 : 1}
                  onPointerDown={e => onCabPointerDown(e, cab)}
                  onPointerEnter={() => setHoveredCabId(cab.id)}
                  onPointerLeave={() => setHoveredCabId(null)}
                  onClick={e => {
                    e.stopPropagation()
                    // Measuring: the click picks a point (svg pointerup), it doesn't select —
                    // on a phone selecting opened the properties drawer over the drawing.
                    if (mode === 'measure') return
                    if (elevResizeFollowing) { void confirmResize(); return }
                    if (justConfirmedRef.current) return
                    if (elevCabFollowing) { dropFollowingCab(); return }
                    if (stackPickRef.current) return   // the pick list is choosing
                    if (!shiftRef.current) onSelectCabinet(cab.id)
                  }}
                  onContextMenu={e => onCabinetContextMenu(e, cab.id)}
                  onDoubleClick={e => { if (mode === 'select' && !elevCabFollowing && !elevResizeFollowing) onCabinetDoubleClick?.(e, cab.id) }}
                >
                  {/* Invisible hit area — the extent of what's drawn (see hit) */}
                  {hit && <rect x={hit.x} y={hit.y} width={hit.w} height={hit.h} fill="transparent" stroke="none" />}

                  {/* Multi-select outline — drawn underneath so case parts render on top */}
                  {isMultiSel && (
                    <rect x={rx - 2 / z} y={ry - 2 / z}
                      width={displayDx + 4 / z} height={displayDy + 4 / z}
                      fill="none" stroke="#f59e0b" strokeWidth={2 / lz}
                      style={{ pointerEvents: 'none' }} />
                  )}

                  {/* ── Resolved geometry — actual panels ── */}
                  {(() => {
                    // During live resize, resolved panel coords are stale (fixed at original dims).
                    // Fall back to simple rect so the resize renders live.
                    const isBeingResized = elevResizeLive?.cabId === cab.id
                    const rp = isBeingResized ? undefined : resolvedParts?.get(cab.id)
                    if (!rp) {
                      return (<>
                        {showOutline && (
                          <rect x={rx} y={ry} width={displayDx} height={displayDy}
                            fill={isLineDrawing ? 'none' : (pastFace ? 'url(#section-hatch)' : baseColor)}
                            fillOpacity={isLineDrawing ? 0 : carcP.fillOpacity * layers.cabFillOpacity}
                            stroke={isLineDrawing ? (isSel ? '#e2e8f0' : layers.color('carcass_outline', '#94a3b8')) : (isSel || isMultiSel || isHover ? cabStroke : layers.color('carcass_outline', cabStroke))}
                            strokeWidth={layers.w('carcass_outline', 1) * (isLineDrawing ? 1 / lz : cabStrokeW)}
                            strokeDasharray={isLineDrawing ? undefined : carcP.strokeDasharray}
                            opacity={carcP.opacity} />
                        )}
                        {layers.any('kick_faces', 'kick_spreaders') && cab.has_toekick && tkH > 0 && !(cab.kick_run_id && !cab.is_kick_assembly) && (
                          <rect x={rx} y={ry + displayDy - tkH} width={displayDx} height={tkH}
                            fill={isLineDrawing ? 'none' : baseColor}
                            fillOpacity={isLineDrawing ? 0 : (tkP.fillOpacity * 0.5) || 0}
                            stroke={isLineDrawing ? layers.color('kick_faces', '#fbbf24') : (isSel ? '#e2e8f0' : layers.color('kick_faces', '#475569'))}
                            strokeWidth={layers.w('kick_faces', 1) / lz}
                            strokeDasharray={isLineDrawing ? undefined : (tkP.strokeDasharray ?? `${4 / z} ${2 / z}`)}
                            opacity={tkP.opacity} />
                        )}
                        {shelfYs.map((sy, i) => (
                          <line key={i} x1={rx + 4 / z} y1={sy} x2={rx + displayDx - 4 / z} y2={sy}
                            stroke={isLineDrawing ? layers.color('adj_shelves', '#a78bfa') : (pastFace ? '#818cf8' : (isSel ? '#cbd5e1' : layers.color('adj_shelves', '#4b5563')))}
                            strokeWidth={layers.w('adj_shelves', pastFace ? 1.5 : 1) / lz}
                            strokeDasharray={isLineDrawing || layers.style('adj_shelves') === 'solid' ? undefined : `${8 / z} ${4 / z}`}
                            opacity={layers.props('adj_shelves', z).opacity} />
                        ))}
                        {faceOpacity > 0 && layers.any('doors', 'drawer_fronts', 'false_panels') && cab.has_face && (() => {
                          const ins = 15; const fw = displayDx - ins * 2; const fh = displayDy - tkH - ins * 2
                          if (fw <= 0 || fh <= 0) return null
                          return <rect x={rx + ins} y={ry + ins} width={fw} height={fh}
                            fill={isLineDrawing ? 'none' : baseColor}
                            fillOpacity={isLineDrawing ? 0 : faceP.fillOpacity * 0.45 * faceOpacity}
                            stroke={isLineDrawing ? layers.color('doors', '#60a5fa') : (isSel ? '#e2e8f0' : layers.color('doors', baseColor))}
                            strokeWidth={layers.w('doors', isLineDrawing ? 1 : 0.75) / lz}
                            strokeDasharray={isLineDrawing ? undefined : faceP.strokeDasharray}
                            opacity={faceP.opacity * faceOpacity} />
                        })()}
                      </>)
                    }

                    const toSVG = (ex: number, ey: number, ew: number, eh: number) => ({
                      x: rx + ex, y: ry + displayDy - ey, w: ew, h: eh,
                    })

                    // Open parts solid (layer 'exposed_solid'): fronts drawn in front of the
                    // cabinet; a case-part edge outside them draws solid, whatever its layer style.
                    // Every front the cabinet has counts, even one the set hides ("open" = no front).
                    const covers = layers.show('exposed_solid')
                      ? rp.face_zones.filter(fz => !!faceZoneItem(fz.face_type)).map(fz => coverOf(zoneElevRect(fz)))
                      : null
                    // A board item the set hides still draws where it's in the open.
                    const showOrOpen = (it: string) => layers.show(it) || (!!covers && EXPOSED_BOARD_ITEMS.has(it))
                    return (<>
                      {rp.case_parts.filter(p => splitBaseKey(p.part_key) !== 'back' && showOrOpen(casePartItem(p.part_key))).map((p, i) => {
                        const { ex, ey, ew, eh } = caseElevRect(p)
                        const { x, y, w, h } = toSVG(ex, ey, ew, eh)
                        const cit = casePartItem(p.part_key)
                        const fill = layers.colorOf(cit) ?? PART_COLORS[p.part_key] ?? '#b8c8dc'
                        const ldStroke = layers.colorOf(cit) ?? LINE_DRAW_COLORS[p.part_key] ?? '#94a3b8'
                        const cpP = layers.props(cit, z)
                        const shown = layers.show(cit)
                        // Dashed, ghosted or switched-off parts: the open stretches draw solid at full strength.
                        const segs = covers && (!shown || cpP.strokeDasharray || layers.style(cit) === 'ghost') ? rectEdgeSegs({ ex, ey, ew, eh }, covers) : null
                        if (segs && anyExposed(segs)) {
                          const stroke = isLineDrawing ? ldStroke : (pastFace ? '#8b9eb0' : (isSel ? '#e2e8f0' : fill))
                          const sw = layers.w(cit, isLineDrawing ? 1 : (pastFace ? 1 : 0.5)) / lz
                          return (
                            <g key={`cp-${i}`} style={{ pointerEvents: 'none' }}>
                              {shown && <rect x={x} y={y} width={w} height={h} stroke="none" opacity={cpP.opacity}
                                fill={isLineDrawing ? 'none' : (pastFace ? 'url(#section-hatch)' : fill)}
                                fillOpacity={isLineDrawing ? 0 : (pastFace ? 0.9 : 0.6)} />}
                              {segs.map((sg, j) => {
                                if (!sg.exposed && !shown) return null
                                const a = toSVG(sg.x1, sg.y1, 0, 0), b = toSVG(sg.x2, sg.y2, 0, 0)
                                return <line key={j} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={stroke} strokeWidth={sw}
                                  opacity={sg.exposed ? layers.op(cit) : cpP.opacity}
                                  strokeLinecap="square" strokeDasharray={sg.exposed ? undefined : cpP.strokeDasharray} />
                              })}
                            </g>
                          )
                        }
                        if (!shown) return null
                        return (
                          <rect key={`cp-${i}`} x={x} y={y} width={w} height={h}
                            fill={isLineDrawing ? 'none' : (pastFace ? 'url(#section-hatch)' : fill)}
                            fillOpacity={isLineDrawing ? 0 : (pastFace ? 0.9 : 0.6)}
                            stroke={isLineDrawing ? ldStroke : (pastFace ? '#8b9eb0' : (isSel ? '#e2e8f0' : fill))}
                            strokeWidth={layers.w(cit, isLineDrawing ? 1 : (pastFace ? 1 : 0.5)) / lz}
                            strokeDasharray={layers.props(casePartItem(p.part_key), z).strokeDasharray}
                            opacity={layers.props(casePartItem(p.part_key), z).opacity} style={{ pointerEvents: 'none' }} />
                        )
                      })}
                      {/* kick_joins off: boards that butt end to end draw as one (no join line). */}
                      {(() => {
                        const all = rp.toekick_parts.filter(p => layers.show(kickPartItem(p.part_key))).map(p => ({ p, key: p.part_key as string, ...tkElevRect(p) }))
                        return layers.show('kick_joins') ? all : mergeKickJoins(all)
                      })().map(({ p, ex, ey, ew, eh }, i) => {
                        const tkP = layers.props(kickPartItem(p.part_key), z)
                        const { x, y, w, h } = toSVG(ex, ey, ew, eh)
                        const kit = kickPartItem(p.part_key)
                        const fill = layers.colorOf(kit) ?? PART_COLORS[p.part_key] ?? '#f59e0b'
                        const ldStroke = layers.colorOf(kit) ?? LINE_DRAW_COLORS[p.part_key] ?? '#fbbf24'
                        const isSpreader = p.part_key === 'spreader_vertical' || p.part_key === 'spreader_horizontal'
                        if (isLineDrawing) {
                          return (
                            <rect key={`tk-${i}`} x={x} y={y} width={w} height={h}
                              fill="none"
                              stroke={ldStroke} strokeWidth={layers.w(kit, 1) / lz}
                              strokeDasharray={isSpreader ? `${4 / z} ${3 / z}` : undefined}
                              opacity={tkP.opacity} style={{ pointerEvents: 'none' }} />
                          )
                        }
                        return isSpreader
                          ? <rect key={`tk-${i}`} x={x} y={y} width={w} height={h}
                              fill="none"
                              stroke={isSel ? '#e2e8f0' : fill} strokeWidth={layers.w(kit, 1) / lz}
                              strokeDasharray={`${4 / z} ${3 / z}`}
                              opacity={tkP.opacity} style={{ pointerEvents: 'none' }} />
                          : <rect key={`tk-${i}`} x={x} y={y} width={w} height={h}
                              fill={fill} fillOpacity={0.7}
                              stroke={isSel ? '#e2e8f0' : fill} strokeWidth={layers.w(kit, 0.5) / lz}
                              opacity={tkP.opacity} style={{ pointerEvents: 'none' }} />
                      })}
                      {/* Ghost grain on grained kick boards, per Kick Grain (TOEGRAIN: vertical default, horizontal = along the kick). */}
                      {rp.toekick_parts.map((p, i) => {
                        if (!grainOn(p.material_id) || p.part_key.startsWith('spreader') || !layers.show(kickPartItem(p.part_key))) return null
                        const { ex, ey, ew, eh } = tkElevRect(p)
                        const { x, y, w, h } = toSVG(ex, ey, ew, eh)
                        return <GrainSVG key={`tkg-${i}`} x={x} y={y} w={w} h={h} dir={p.grain_direction === 'horizontal' ? 'h' : 'v'} {...grainProps} />
                      })}
                      {rp.internal_parts.map(p => {
                        // Shelves / dividers in the open draw at full strength, even when the set hides or ghosts them.
                        const it = internalPartItem(p.part_type)
                        const open = !!covers && EXPOSED_BOARD_ITEMS.has(it) && anyExposed(rectEdgeSegs(shelfElevRect(p), covers))
                        return { p, open, on: showInt(it) || open }
                      }).filter(q => q.on).map(({ p, open }, i) => {
                        const intP = layers.props(internalPartItem(p.part_type), z)
                        const intEffP = open ? { ...intP, opacity: layers.op(internalPartItem(p.part_type)) } : intP
                        const { ex, ey, ew, eh } = shelfElevRect(p)
                        const { x, y, w, h } = toSVG(ex, ey, ew, eh)
                        const iit = internalPartItem(p.part_type)
                        const fill = layers.colorOf(iit) ?? PART_COLORS[p.part_type] ?? '#818cf8'
                        const ldStroke = layers.colorOf(iit) ?? LINE_DRAW_COLORS[p.part_type] ?? '#a78bfa'
                        const turned = rotatedInternalFrontFace(p, posOvByCab.get(cab.id)?.[internalSeamPartKey(p)])
                        if (turned) {
                          return <polygon key={`ip-${i}`} points={turned.map(q => { const t = toSVGPt(q.x, q.y); return `${t.x},${t.y}` }).join(' ')}
                            fill={isLineDrawing ? 'none' : fill} fillOpacity={isLineDrawing ? 0 : 0.6}
                            stroke={isLineDrawing ? ldStroke : fill} strokeWidth={layers.w(iit, isLineDrawing ? 1 : 0.5) / lz}
                            opacity={intEffP.opacity} style={{ pointerEvents: 'none' }} />
                        }
                        const am = p.accessory?.model
                        const atris = am ? triMap.get(triKey({ model_url: am.url, model_format: am.format as SlideModelFormat }) ?? '') : undefined
                        if (atris && atris.length > 0) {
                          return <AccessoryElevShape key={`ip-${i}`} part={p} tris={atris} project={toSVGPt}
                            fill={isLineDrawing ? 'none' : fill} stroke={isLineDrawing ? ldStroke : fill}
                            strokeWidth={layers.w(iit, isLineDrawing ? 1 : 0.5) / lz} opacity={intEffP.opacity} />
                        }
                        return (
                          <rect key={`ip-${i}`} x={x} y={y} width={w} height={h}
                            fill={isLineDrawing ? 'none' : fill}
                            fillOpacity={isLineDrawing ? 0 : 0.6}
                            stroke={isLineDrawing ? ldStroke : fill}
                            strokeWidth={layers.w(iit, isLineDrawing ? 1 : 0.5) / lz}
                            opacity={intEffP.opacity} style={{ pointerEvents: 'none' }} />
                        )
                      })}
                      {showInt('inner_drawer_runners') && (rp.internal_slides ?? []).map((s: ResolvedDrawerSlide, j: number) => {
                        const intEffP = layers.props('inner_drawer_runners', z)
                        const { ex, ey, ew, eh } = slideElevRect(s)
                        const { x, y, w, h } = toSVG(ex, ey, ew, eh)
                        const fill = layers.color('inner_drawer_runners', PART_COLORS.db_slide)
                        const ldStroke = layers.color('inner_drawer_runners', LINE_DRAW_COLORS.db_slide)
                        // Only use the detailed model silhouette while the rail is big enough
                        // on screen to resolve it. The silhouette is a dense run of tiny
                        // segments; on a thin rail seen edge-on they merge into a bulky blob
                        // until the rail is clearly wide on screen, so until then fall back to
                        // the plain box outline (which renders like every other cabinet line).
                        const tris = Math.min(w, h) * z >= 12 ? triMap.get(triKey(s) ?? '') : undefined
                        // Inner-drawer slide rail: true projected model outline when the
                        // slide has an uploaded 3D model; otherwise the original box.
                        if (tris && tris.length > 0) {
                          return (
                            <g key={`isl-${j}`} opacity={intEffP.opacity} style={{ pointerEvents: 'none' }}>
                              <SlideShape
                                rectX={x} rectY={y} rectW={w} rectH={h}
                                box={slideBox3(s)} project={(px, py) => toSVGPt(px, py)}
                                slide={s} tris={tris} wireMode={false} selected={false}
                                fill={isLineDrawing ? 'none' : fill}
                                stroke={isLineDrawing ? ldStroke : fill}
                                strokeWidth={layers.w('inner_drawer_runners', isLineDrawing ? 1 : 0.5) / lz}
                                dataPartId={`elev-islide-${cab.id}-${j}`} />
                            </g>
                          )
                        }
                        return (
                          <rect key={`isl-${j}`} x={x} y={y} width={w} height={h}
                            fill={isLineDrawing ? 'none' : fill}
                            fillOpacity={isLineDrawing ? 0 : 0.5}
                            stroke={isLineDrawing ? ldStroke : fill}
                            strokeWidth={layers.w('inner_drawer_runners', isLineDrawing ? 1 : 0.5) / lz}
                            opacity={intEffP.opacity} style={{ pointerEvents: 'none' }} />
                        )
                      })}
                      {/* Hinge cup + anchor bore markers (cheap circles — the full
                          GLB silhouette was too heavy to re-project on every zoom). */}
                      {showInt('hinges') && (rp.hinge_instances ?? []).flatMap((h, hi: number) =>
                        h.cup_drills.map((dr, j) => {
                          const c = toSVGPt(dr.x, dr.y)
                          return (
                            <circle key={`hg-${hi}-${j}`} cx={c.x} cy={c.y} r={Math.max(dr.radius, 0.5)}
                              fill="none" stroke={layers.color('hinges', isLineDrawing ? '#475569' : '#a855f7')}
                              strokeWidth={layers.w('hinges', isLineDrawing ? 1 : 0.6) / lz}
                              opacity={layers.props('hinges', z).opacity} style={{ pointerEvents: 'none' }} />
                          )
                        }),
                      )}
                      {/* Drawer-box fixing bores into the back of each drawer front
                          (the runner's drawer_front drill ops). Inner-drawer fronts sit
                          behind a door, so they follow the internals rule (showInt). */}
                      {[
                        ...(layers.show('drawer_front_drilling') ? rp.drawer_stacks.flatMap(ds => ds.slides) : []),
                        ...(showInt('drawer_front_drilling') && showInt('inner_drawers') ? rp.internal_slides ?? [] : []),
                      ].flatMap((s: ResolvedDrawerSlide, si: number) =>
                        s.drills.filter(dr => dr.surface === 'drawer_front').map((dr, j) => {
                          const c = toSVGPt(dr.x, dr.y)
                          return (
                            <circle key={`dfd-${si}-${j}`} cx={c.x} cy={c.y} r={Math.max(dr.radius, 0.5)}
                              fill="none" stroke={layers.color('drawer_front_drilling', isLineDrawing ? '#475569' : '#d97706')}
                              strokeWidth={layers.w('drawer_front_drilling', isLineDrawing ? 1 : 0.6) / lz}
                              opacity={layers.props('drawer_front_drilling', z).opacity} style={{ pointerEvents: 'none' }} />
                          )
                        }),
                      )}
                      {(effectiveShowDrawerBox || effectiveShowDrawerRunners || layers.show('bins')) && rp.drawer_stacks.flatMap((ds: ResolvedDrawerStack, i: number) => {
                        const intEffP = layers.props('drawer_runners', z)
                        // Pull-out bin (z_bin_cabinet): its outline replaces the rails.
                        if (ds.drawer_type === 'bin') {
                          if (!layers.show('bins')) return []
                          const binP = layers.props('bins', z)
                          const fill = layers.color('bins', '#6b7280')
                          const ldStroke = layers.color('bins', '#9ca3af')
                          return binOutlines(ds, 'front').map((o, j) => (
                            <polygon key={`ds-${i}-bin-${j}`}
                              points={o.pts.map(([px, py]) => { const p = toSVGPt(px, py); return `${p.x},${p.y}` }).join(' ')}
                              fill={isLineDrawing ? 'none' : fill}
                              fillOpacity={isLineDrawing ? 0 : o.kind === 'bin' ? 0.35 : 0.5}
                              stroke={isLineDrawing ? ldStroke : fill}
                              strokeWidth={layers.w('bins', isLineDrawing ? 1 : 0.5) / lz}
                              opacity={binP.opacity} style={{ pointerEvents: 'none' }} />
                          ))
                        }
                        return [
                        ...(effectiveShowDrawerBox ? ds.box_parts.filter(p => showBoxPart(p.part_type)) : []).map((p: ResolvedDrawerBoxPart, j: number) => {
                          const { ex, ey, ew, eh } = drawerBoxPartElevRect(p)
                          const { x, y, w, h } = toSVG(ex, ey, ew, eh)
                          const it = drawerBoxPartItem(p.part_type)
                          const boxP = layers.props(it, z)
                          const fill = layers.colorOf(it) ?? PART_COLORS[p.part_type] ?? '#34d399'
                          const ldStroke = layers.colorOf(it) ?? LINE_DRAW_COLORS[p.part_type] ?? '#6ee7b7'
                          return (
                            <rect key={`ds-${i}-bp-${j}`} x={x} y={y} width={w} height={h}
                              fill={isLineDrawing ? 'none' : fill}
                              fillOpacity={isLineDrawing ? 0 : 0.6}
                              stroke={isLineDrawing ? ldStroke : fill}
                              strokeWidth={layers.w(it, isLineDrawing ? 1 : 0.5) / lz}
                              opacity={boxP.opacity} style={{ pointerEvents: 'none' }} />
                          )
                        }),
                        ...(effectiveShowDrawerRunners ? ds.slides : []).map((s: ResolvedDrawerSlide, j: number) => {
                          const { ex, ey, ew, eh } = slideElevRect(s)
                          const { x, y, w, h } = toSVG(ex, ey, ew, eh)
                          const fill = layers.color('drawer_runners', PART_COLORS.db_slide)
                          const ldStroke = layers.color('drawer_runners', LINE_DRAW_COLORS.db_slide)
                          // Only use the detailed model silhouette while the rail is big enough
                          // on screen to resolve it; when zoomed out the dense outline merges
                          // into a bulky blob, so until the rail is clearly wide on screen fall
                          // back to the plain box outline (renders like every other cabinet line).
                          const tris = Math.min(w, h) * z >= 12 ? triMap.get(triKey(s) ?? '') : undefined
                          // True projected model outline when the slide has an uploaded
                          // 3D model; otherwise fall back to the original filled box.
                          if (tris && tris.length > 0) {
                            return (
                              <g key={`ds-${i}-sl-${j}`} opacity={intEffP.opacity} style={{ pointerEvents: 'none' }}>
                                <SlideShape
                                  rectX={x} rectY={y} rectW={w} rectH={h}
                                  box={slideBox3(s)} project={(px, py) => toSVGPt(px, py)}
                                  slide={s} tris={tris} wireMode={false} selected={false}
                                  fill={isLineDrawing ? 'none' : fill}
                                  stroke={isLineDrawing ? ldStroke : fill}
                                  strokeWidth={layers.w('drawer_runners', isLineDrawing ? 1 : 0.5) / lz}
                                  dataPartId={`elev-slide-${cab.id}-${i}-${j}`} />
                              </g>
                            )
                          }
                          return (
                            <rect key={`ds-${i}-sl-${j}`} x={x} y={y} width={w} height={h}
                              fill={isLineDrawing ? 'none' : fill}
                              fillOpacity={isLineDrawing ? 0 : 0.5}
                              stroke={isLineDrawing ? ldStroke : fill}
                              strokeWidth={layers.w('drawer_runners', isLineDrawing ? 1 : 0.5) / lz}
                              opacity={intEffP.opacity} style={{ pointerEvents: 'none' }} />
                          )
                        }),
                      ]})}
                      {faceOpacity > 0 && (
                      <g opacity={faceOpacity} style={{ pointerEvents: faceOpacity < 0.1 ? 'none' : undefined }}>
                      {rp.face_zones.map((fz, i) => {
                        const faceItem = faceZoneItem(fz.face_type)
                        if (faceItem && !layers.show(faceItem)) return null
                        const faceP = layers.props(faceItem ?? 'doors', z)
                        const { ex, ey, ew, eh } = zoneElevRect(fz)
                        const { x, y, w, h } = toSVG(ex, ey, ew, eh)
                        const fit = faceItem ?? 'doors'
                        const fill = layers.colorOf(fit) ?? PART_COLORS[fz.face_type] ?? '#60a5fa'
                        const ldStroke = layers.colorOf(fit) ?? LINE_DRAW_COLORS[fz.face_type] ?? '#60a5fa'
                        const faceStroke = isLineDrawing ? ldStroke : (isSel ? '#e2e8f0' : fill)
                        const hingeLine = fz.hinge_side
                          ? <line {...hingeEdgeLine(fz.hinge_side, { x, y, w, h })} stroke={faceStroke} strokeWidth={layers.w(fit, isLineDrawing ? 1.5 : 2) / lz} style={{ pointerEvents: 'none' }} />
                          : null
                        const chevron = layers.show('door_chevrons') && fz.face_type === 'door' && fz.hinge_side
                          ? (() => {
                              const pts = doorChevronPoints(fz.hinge_side, { x, y, w, h })
                              return <polyline points={pts} fill="none" stroke={layers.color('door_chevrons', faceStroke)}
                                strokeWidth={layers.w('door_chevrons', 0.5) / lz} strokeOpacity={0.7} opacity={layers.op('door_chevrons')}
                                strokeDasharray={`${6 / z} ${3 / z}`}
                                strokeLinejoin="miter" strokeLinecap="butt"
                                style={{ pointerEvents: 'none' }} />
                            })()
                          : null
                        const drawerLabel = fz.face_type === 'drawer_face' && layers.show('drawer_labels')
                          ? (
                            <text
                              x={x + w / 2} y={y + h - 4 / z}
                              textAnchor="middle" dominantBaseline="auto"
                              fontSize={layers.w('drawer_labels', 11) / z} fill={layers.color('drawer_labels', faceStroke)} fillOpacity={0.7} opacity={layers.op('drawer_labels')}
                              style={{ userSelect: 'none', pointerEvents: 'none' }}>
                              drawer
                            </text>
                          ) : null
                        return (
                          <g key={`fz-${i}`} style={{ pointerEvents: 'none' }}>
                            <rect x={x} y={y} width={w} height={h}
                              fill={isLineDrawing ? 'none' : fill}
                              fillOpacity={isLineDrawing ? 0 : 0.25}
                              stroke={faceStroke} strokeWidth={layers.w(fit, 1) / lz}
                              opacity={faceP.opacity} />
                            {hingeLine}
                            {chevron}
                            {drawerLabel}
                            {doorProfileSvg(fz, { x, y, w, h }, faceStroke, (isLineDrawing ? 0.6 : 0.5) / z)}
                          </g>
                        )
                      })}
                      {/* Ghost grain on grained fronts, up the front. */}
                      {rp.face_zones.map((fz, i) => {
                        const it = faceZoneItem(fz.face_type)
                        if ((it && !layers.show(it)) || !grainOn(fz.material_id)) return null
                        const { ex, ey, ew, eh } = zoneElevRect(fz)
                        const { x, y, w, h } = toSVG(ex, ey, ew, eh)
                        return <GrainSVG key={`fzg-${i}`} x={x} y={y} w={w} h={h} dir={frontGrainDir(cab)} {...grainProps} />
                      })}
                      {/* Handles (z_handles H2) — on the fronts that are drawn. */}
                      {layers.show('handles') && handleShapes(rp.face_zones.filter(fz => { const it = faceZoneItem(fz.face_type); return !it || layers.show(it) })).map((s, i) => (
                        <HandleElevSVG key={`hd-${i}`} s={s} project={toSVGPt}
                          stroke={layers.color('handles', isLineDrawing ? '#334155' : '#1e293b')}
                          fill={isLineDrawing ? 'none' : layers.color('handles', '#475569')}
                          strokeWidth={layers.w('handles', 0.8) / lz} opacity={layers.op('handles')} />
                      ))}
                      {/* Sharknose bevels — "SN" label only, no hidden line in elevation */}
                      {layers.show('handles') && (
                        <SharknoseLinesSVG zones={rp.face_zones.filter(fz => { const it = faceZoneItem(fz.face_type); return !it || layers.show(it) })}
                          project={toSVGPt} stroke={layers.color('handles', isLineDrawing ? '#334155' : '#94a3b8')}
                          strokeWidth={layers.w('handles', 0.8) / lz} dash={`${4 / z} ${3 / z}`} opacity={layers.op('handles')} fontSize={9 / z} line={false} />
                      )}
                      {/* Handle through-holes — drawn over the handle so you can see
                          what gets drilled; empty when the handle isn't drilled. */}
                      {layers.show('handle_holes') && handleShapes(rp.face_zones.filter(fz => { const it = faceZoneItem(fz.face_type); return !it || layers.show(it) })).map((s, i) => (
                        <HandleHolesSVG key={`hh-${i}`} s={s} project={toSVGPt}
                          color={layers.color('handle_holes', isLineDrawing ? '#475569' : '#f97316')}
                          strokeWidth={layers.w('handle_holes', 0.6) / lz} opacity={layers.op('handle_holes')} />
                      ))}
                      {/* Drawer front marker pricks (z_handles D22) on the fronts that are drawn. */}
                      {layers.show('drawer_markers') && (
                        <DrawerMarkersSVG holes={markerHoleShapes(rp.face_zones.filter(fz => { const it = faceZoneItem(fz.face_type); return !it || layers.show(it) }))}
                          project={toSVGPt} color={layers.color('drawer_markers', isLineDrawing ? '#475569' : '#06b6d4')}
                          strokeWidth={layers.w('drawer_markers', 0.6) / lz} opacity={layers.op('drawer_markers')} />
                      )}
                      {/* Sliding bi-fold fitting holes (z_bifold_slide) on the doors that are drawn. */}
                      {layers.show('bifold') && layers.show('doors') && (
                        <DrawerMarkersSVG holes={bifoldHoleShapes(rp.face_zones)}
                          project={toSVGPt} color={layers.color('bifold', isLineDrawing ? '#475569' : '#a855f7')}
                          strokeWidth={layers.w('bifold', 0.6) / lz} opacity={layers.op('bifold')} />
                      )}
                      {/* Slider SC tracks + door profiles (z_slider_sc). */}
                      {layers.show('slider') && (
                        <SliderShapesSVG rp={rp} project={(x, y) => toSVGPt(x, y)}
                          stroke={layers.color('slider', isLineDrawing ? '#334155' : '#94a3b8')}
                          fill={isLineDrawing ? 'none' : layers.color('slider', '#cbd5e1')} fillOpacity={isLineDrawing ? 0 : 0.6}
                          strokeWidth={layers.w('slider', 0.6) / lz} opacity={layers.op('slider')} />
                      )}
                      </g>)}

                      {/* Custom parts (panels / fillers / end panels) — room-visible only */}
                      {layers.any(...CUSTOM_PART_ITEMS) && (rp.custom_parts ?? []).filter(p => p.show_in_room && layers.show(customPartItem(p))).map((p, i) => {
                        const cpi = customPartItem(p)
                        const { ex, ey } = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz))
                        if (ex <= 0 || ey <= 0) return null
                        const { x, y, w, h } = toSVG(p.x, p.y + ey, ex, ey)
                        // A turned part draws as its turned silhouette.
                        const turned = customTurnedOutline(p, 'xy')
                        const CustomEl = turned ? 'polygon' : 'rect'
                        const geom = turned
                          ? { points: turned.map(([a, b]) => { const q = toSVGPt(a, b); return `${q.x},${q.y}` }).join(' ') }
                          : { x, y, width: w, height: h }
                        return (
                          <CustomEl key={`cust-${i}`} {...geom}
                            fill={isLineDrawing ? 'none' : layers.color(cpi, '#a78bfa')}
                            fillOpacity={isLineDrawing ? 0 : 0.4}
                            stroke={isLineDrawing ? layers.color(cpi, '#a78bfa') : (isSel ? '#e2e8f0' : layers.color(cpi, '#7c3aed'))}
                            strokeWidth={layers.w(cpi, isLineDrawing ? 1 : 0.6) / lz}
                            strokeDasharray={layers.props(cpi, z).strokeDasharray}
                            opacity={layers.props(cpi, z).opacity} style={{ pointerEvents: 'none' }} />
                        )
                      })}

                      {/* Panel door profiles (DOOR_SYSTEM_SPEC §Panel profiles) on panels seen face-on from the front. */}
                      {rp.panel_profile && panelProfileTargets(rp).filter(t => t.normal.z === 1 && layers.show(t.source_table === 'custom_parts' ? 'applied_panels' : casePartItem(t.part_key.slice(5)))).map(t => {
                        const prims = doorProfilePrimitives(t.profile, { w: t.w, h: t.h, thickness: t.thickness })
                        const stroke = isLineDrawing ? '#475569' : '#94a3b8'
                        return (
                          <g key={`pp-${t.id}`} style={{ pointerEvents: 'none' }}>
                            {prims.insetRects.map((ir, j) => {
                              const { x, y, w, h } = toSVG(t.origin.x + ir.x, t.origin.y + ir.y + ir.h, ir.w, ir.h)
                              return <rect key={j} x={x} y={y} width={w} height={h} fill="none" stroke={stroke} strokeWidth={(isLineDrawing ? 0.6 : 0.5) / z} strokeOpacity={0.85} />
                            })}
                            {prims.grooveLines.map((gl, j) => {
                              const a = toSVGPt(t.origin.x + gl.x1, t.origin.y + gl.y1), b = toSVGPt(t.origin.x + gl.x2, t.origin.y + gl.y2)
                              return <line key={`g${j}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={stroke} strokeWidth={(isLineDrawing ? 0.6 : 0.5) / z} strokeOpacity={0.85} />
                            })}
                          </g>
                        )
                      })}
                      {/* Ghost grain on grained added parts seen face-on. */}
                      {(rp.custom_parts ?? []).map((p, i) => {
                        if (!p.show_in_room || !grainOn(p.material_id) || !layers.show(customPartItem(p))) return null
                        if (p.ax || p.ay || p.az) return null   // turned: no face-on grain
                        const { ex, ey } = customExtents(p.orientation, Number(p.dx), Number(p.dy), Number(p.dz))
                        if (ex < 30 || ey < 30) return null
                        const { x, y, w, h } = toSVG(p.x, p.y + ey, ex, ey)
                        return <GrainSVG key={`cug-${i}`} x={x} y={y} w={w} h={h} dir="v" {...grainProps} />
                      })}
                      {/* Hand-added part operations (Part Editor) — projected to this
                          cabinet's elevation. Generated holes are excluded (not drawn here). */}
                      {layers.show('machining') && (handMarkersByCab.get(cab.id)?.length ?? 0) > 0 && (
                        <HandOpMarkersSVG markers={handMarkersByCab.get(cab.id)!} project={(px, py) => toSVGPt(px, py)} />
                      )}

                      {/* Inner-drawer labels — one per inner-drawer face, drawn last so
                          they sit on top of the open-zone overlay. */}
                      {showInt('inner_drawers') && layers.show('inner_drawer_labels') &&
                        rp.internal_parts.filter(p => p.part_type === 'inner_drawer_front').map((p, i) => {
                          const { ex, ey, ew, eh } = shelfElevRect(p)
                          const { x, y, w, h } = toSVG(ex, ey, ew, eh)
                          if (w < 24 / z || h < 12 / z) return null
                          const col = layers.colorOf('inner_drawer_labels') ?? (isLineDrawing
                            ? (LINE_DRAW_COLORS.inner_drawer_front ?? '#fda4af')
                            : (PART_COLORS.inner_drawer_front ?? '#fb7185'))
                          return (
                            <text key={`idl-${i}`}
                              x={x + w / 2} y={y + h - 4 / z}
                              textAnchor="middle" dominantBaseline="auto"
                              fontSize={layers.w('inner_drawer_labels', 11) / z} fill={col} fillOpacity={0.85} opacity={layers.op('inner_drawer_labels')}
                              style={{ userSelect: 'none', pointerEvents: 'none' }}>
                              inner drawer
                            </text>
                          )
                        })}

                      {/* Shelf labels — "adj sh" / "fix sh" at each shelf's top-left corner. */}
                      {layers.show('shelf_labels') &&
                        rp.internal_parts.filter(p => (p.part_type === 'adj_shelf' || p.part_type === 'fixed_shelf') && showInt(internalPartItem(p.part_type))
                          && !isRotatedOv(posOvByCab.get(cab.id)?.[internalSeamPartKey(p)])).map((p, i) => {   // turned shelves (shoe shelves / rails) go unlabelled
                          const { ex, ey, ew, eh } = shelfElevRect(p)
                          const { x, y, w } = toSVG(ex, ey, ew, eh)
                          if (w < 30 / z) return null
                          const col = layers.colorOf('shelf_labels') ?? (isLineDrawing
                            ? (LINE_DRAW_COLORS[p.part_type] ?? '#a78bfa')
                            : (PART_COLORS[p.part_type] ?? '#818cf8'))
                          return (
                            <text key={`shl-${i}`}
                              x={x + 3 / z} y={y - 2 / z}
                              textAnchor="start" dominantBaseline="auto"
                              fontSize={layers.w('shelf_labels', 9) / z} fill={col} fillOpacity={0.9} opacity={layers.op('shelf_labels')}
                              style={{ userSelect: 'none', pointerEvents: 'none' }}>
                              {p.part_type === 'adj_shelf' ? 'adj sh' : 'fix sh'}
                            </text>
                          )
                        })}
                    </>)
                  })()}

                  {/* Selection ring when the carcase is hidden */}
                  {isSel && !anyCarcase && hit && (
                    <rect
                      x={hit.x} y={hit.y} width={hit.w} height={hit.h}
                      fill="none" stroke="#3b82f6" strokeWidth={1.5 / lz}
                      strokeDasharray={`${6 / z} ${3 / z}`}
                    />
                  )}

                  {/* Label — just under the cabinet's bottom edge (Mark, 2026-10-21), as the printed elevation */}
                  {hit && layers.show('cabinet_labels') && (() => {
                    // Moved (label_offsets.elev) = box centre + offset; else just under the bottom edge.
                    const stored = cabLabelMove.offOf(cab.id, cab.label_offsets?.elev)
                    const off = stored ?? { x: 0, y: displayDy / 2 + layers.w('cabinet_labels', labelFs) * 0.75 }
                    return (
                    <LabelBox track={cabLabelMove.track(cab.id, off, (dx, dy) => ({ x: dx / z, y: dy / z }))}>
                    <text
                      x={rx + displayDx / 2 + off.x} y={ry + displayDy / 2 + off.y}
                      textAnchor="middle" dominantBaseline="middle"
                      fontSize={layers.w('cabinet_labels', labelFs)} fontWeight="600"
                      fill={isSel ? '#fff' : layers.color('cabinet_labels', '#93c5fd')} opacity={layers.op('cabinet_labels')}
                      style={{ userSelect: 'none', pointerEvents: 'none' }}>
                      {cab.label ?? '—'}
                    </text>
                    </LabelBox>
                    )
                  })()}

                  {/* Dimensions */}
                  {hit && layers.show('cabinet_sizes') && (
                    <text
                      x={rx + displayDx / 2} y={ry + displayDy / 2}
                      textAnchor="middle" dominantBaseline="middle"
                      fontSize={layers.w('cabinet_sizes', dimFs)} fill={layers.color('cabinet_sizes', '#ffffff')} opacity={layers.op('cabinet_sizes')}
                      style={{ userSelect: 'none', pointerEvents: 'none' }}>
                      {displayDx}W × {displayDy}H
                    </text>
                  )}

                  {/* Centre crosshair — visible only when selected */}
                  {isSel && (() => {
                    const cx = rx + displayDx / 2
                    const cy = ry + displayDy / 2
                    const arm = 10 / z
                    const isF = isFollowing
                    return (
                      <g>
                        <line x1={cx - arm} y1={cy} x2={cx + arm} y2={cy}
                          stroke={isF ? '#60a5fa' : 'white'} strokeWidth={1.5 / lz}
                          opacity={isF ? 1 : 0.4} strokeLinecap="round"
                          style={{ pointerEvents: 'none' }} />
                        <line x1={cx} y1={cy - arm} x2={cx} y2={cy + arm}
                          stroke={isF ? '#60a5fa' : 'white'} strokeWidth={1.5 / lz}
                          opacity={isF ? 1 : 0.4} strokeLinecap="round"
                          style={{ pointerEvents: 'none' }} />
                        <circle cx={cx} cy={cy} r={3 / z}
                          fill={isF ? '#60a5fa' : 'white'} opacity={isF ? 1 : 0.4}
                          style={{ pointerEvents: 'none' }} />
                        {/* Transparent hit circle — blocks body pointerDown, handles click */}
                        <circle cx={cx} cy={cy} r={8 / z} fill="transparent"
                          style={{ cursor: isF ? 'crosshair' : 'move' }}
                          onPointerDown={ev => ev.stopPropagation()}
                          onClick={ev => onCabCrosshairClick(ev, cab)} />
                      </g>
                    )
                  })()}

                  {/* Resize markers — selected cabinet only, hidden during multi-select */}
                  {isSel && multiSelect.length < 2 && (
                    <>
                      <circle cx={rx} cy={ry + displayDy / 2} r={mr}
                        fill="#1d4ed8" stroke="#93c5fd" strokeWidth={1.5 / lz}
                        style={{ cursor: 'ew-resize' }}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={e => onMarkerClick(e, cab, 'left')}
                      />
                      <circle cx={rx + displayDx} cy={ry + displayDy / 2} r={mr}
                        fill="#1d4ed8" stroke="#93c5fd" strokeWidth={1.5 / lz}
                        style={{ cursor: 'ew-resize' }}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={e => onMarkerClick(e, cab, 'right')}
                      />
                      <circle cx={rx + displayDx / 2} cy={ry} r={mr}
                        fill="#7c3aed" stroke="#c4b5fd" strokeWidth={1.5 / lz}
                        style={{ cursor: 'ns-resize' }}
                        onPointerDown={e => e.stopPropagation()}
                        onClick={e => onMarkerClick(e, cab, 'top')}
                      />
                    </>
                  )}
                  {/* Item CAD (z_item_cad): the cabinet's own notes + library notes on its
                      bin fronts / code, in its front frame (x from the left, y down from the bottom). */}
                  {itemCadNotes && layers.show('item_cad') && (
                    <AnnotationLayer annotations={withFieldsFilled(itemCadNotes(cab), itemCadFields)}
                      frame={{ ox: rx, oy: ry + displayDy, s: 1, flipY: false }} paper={itemCadPaper ?? 20} layers={layers} cadLayers={itemCadLayers} />
                  )}
                </g>
              )
            })}
            </g>

            {/* Height split cuts (z_cabinet_split): a dashed line across the cabinet at each cut.
                On the selected cabinet each line can be dragged: it snaps to a fixed-shelf
                suggestion (3 below its top) within SPLIT_SNAP, else to the mm, and saves on release. */}
            {layers.show('split_lines') && wallCabs.map(cab => {
              const cuts = normaliseSplit(cab.split)?.at ?? []
              if (!cuts.length) return null
              const bottomZ = cabBottomZ(cab, room, wall)
              const x0 = elevX(cab), top = roomH - bottomZ - cab.dy
              const isSel = selected?.type === 'cabinet' && selected.id === cab.id
              const hAt = (clientY: number) => {
                const r = svgRef.current!.getBoundingClientRect()
                const raw = roomH - bottomZ - (clientY - r.top - view.panY) / view.zoom
                const sug = splitSuggestions(resolvedParts?.get(cab.id)?.internal_parts ?? []).map(x => x.at)
                const near = sug.find(v => Math.abs(v - raw) <= SPLIT_SNAP)
                return Math.max(1, Math.min(cab.dy - 1, near ?? Math.round(raw)))
              }
              return (
                <g key={`split_${cab.id}`}>
                  {cuts.map((h0, i) => {
                    const live = splitDrag?.cabId === cab.id && splitDrag.idx === i
                    const h = live ? splitDrag.h : h0
                    const y = top + cab.dy - h
                    return (
                      <g key={i}>
                        <line x1={x0 - 20} y1={y} x2={x0 + cab.dx + 20} y2={y} style={{ pointerEvents: 'none' }}
                          stroke="#ef4444" strokeWidth={(live ? 2.5 : 1.5) / lz} strokeDasharray={`${8 / z} ${4 / z}`} />
                        <text x={x0 + cab.dx + 26} y={y + 4 / z} fill="#ef4444" fontSize={11 / z} style={{ pointerEvents: 'none' }}>
                          SPLIT {Math.round(h * 10) / 10}
                        </text>
                        {isSel && (
                          <line x1={x0} y1={y} x2={x0 + cab.dx} y2={y} stroke="transparent" strokeWidth={10 / z}
                            style={{ cursor: 'ns-resize' }}
                            onPointerDown={e => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setSplitDrag({ cabId: cab.id, idx: i, h: h0 }) }}
                            onPointerMove={e => { if (live) setSplitDrag({ cabId: cab.id, idx: i, h: hAt(e.clientY) }) }}
                            onPointerUp={e => {
                              if (!live) return
                              e.currentTarget.releasePointerCapture(e.pointerId)
                              const next = hAt(e.clientY)
                              setSplitDrag(null)
                              if (Math.abs(next - h0) >= 0.5) onUpdateCabinet(cab.id, { split: normaliseSplit({ ...normaliseSplit(cab.split), at: cuts.map((a, j) => (j === i ? next : a)) }) })
                            }} />
                        )}
                      </g>
                    )
                  })}
                </g>
              )
            })}

            {/* Grain match (z_grain_match G2): each matched cabinet's fronts tinted in its
                group colour; the group tag on its leftmost member here. */}
            {layers.show('grain_match') && gmGroups.length > 0 && (() => {
              const tagCabs = grainMatchTagCabs(wallCabs, elevX)
              return wallCabs.map(cab => {
                const g = cab.grain_match_group_id ? gmGroups.find(x => x.id === cab.grain_match_group_id) : undefined
                const rp = resolvedParts?.get(cab.id)
                if (!g || !rp) return null
                const x0 = elevX(cab), top = roomH - cabBottomZ(cab, room, wall) - cab.dy
                const rects = rp.face_zones.filter(fz => { const it = faceZoneItem(fz.face_type); return it && layers.show(it) }).map(fz => {
                  const { ex, ey, ew, eh } = zoneElevRect(fz)
                  return { x: x0 + ex, y: top + cab.dy - ey, w: ew, h: eh }
                })
                const col = layers.color('grain_match', grainMatchColour(g))
                const box = tagCabs.get(g.id) === cab.id ? unionRect(rects) : null
                const fs = layers.w('grain_match', 12) / z
                return (
                  <g key={'gm_' + cab.id}>
                    {rects.map((r, i) => <GrainMatchFrontSVG key={i} r={r} colour={col} sw={layers.w('grain_match', 2) / lz} opacity={layers.op('grain_match')} />)}
                    {box && <GrainMatchTagSVG x={box.x + 4 / z} y={box.y + 4 / z} text={grainMatchTag(g)} colour={col} fs={fs} opacity={layers.op('grain_match')} />}
                  </g>
                )
              })
            })()}

            {/* Fixtures & appliances (z_fixtures) — also while placing the first one */}
            {((fixtures && fixtures.length > 0) || (mode === 'place_fixture' && fixtureGhost)) && (
              <FixturesElevation
                fixtures={fixtures ?? []} wall={wall} side={elevWallSide}
                roomCx={centroid(walls)} roomH={roomH} zoom={z} layers={layers}
                selectedId={selected?.type === 'fixture' ? selected.id : null}
                highlightIds={stackPick && stackHover && stackPick.fxIds.includes(stackHover) ? new Set([...(fixtureHighlight ?? []), stackHover]) : fixtureHighlight}
                onSelect={(id, shift) => onSelectFixture?.(id, shift)}
                stretching={fixtureStretching}
                ghost={mode === 'place_fixture' ? fixtureGhost : null}
                showClearance={mode === 'select' || !!fixtureStretching}
                clashIds={fixtureClashIds}
                onContextMenu={onFixtureContextMenu}
                interactive={mode === 'select' && !elevResizeFollowing && !elevCabFollowing && !cabResize && !fixtureStretching}
                obstacles={wallCabs.map(c => {
                  const z0 = cabBottomZ(c, room, wall)
                  return { x0: elevX(c), x1: elevX(c) + c.dx, z0, z1: z0 + c.dy }
                })}
                onStretchHandle={mode === 'select' ? onFixtureStretchHandle : undefined}
                onMoveHandle={mode === 'select' ? onFixtureMoveHandle : undefined}
                labelMovingId={labelMoving?.kind === 'fixture' ? labelMoving.id : null}
                onLabelMove={onFixtureLabelMove}
                onLabelMoveEnd={onLabelMoveEnd}
                onPickStack={pickStack}
              />
            )}

            {/* Benchtops — over the cabinet tops */}
            {benchtops && benchtopInfo && (
              <BenchtopElevation
                benchtops={benchtops} walls={walls} wall={wall} side={elevWallSide}
                roomCx={centroid(walls)} roomH={roomH} zoom={z} layers={layers}
                selectedId={selected?.type === 'benchtop' ? selected.id : null}
                info={benchtopInfo} profiles={edgeProfiles ?? {}}
                interactive={mode === 'benchtop_select'}
                onSelect={id => onSelectBenchtop?.(id)}
              />
            )}

            {/* Splashbacks (z_splashback S2) — on the wall, over the bench */}
            {splashbacks && splashbackInfo && (splashbacks.length > 0 || mode === 'draw_splashback') && (() => {
              const rc = centroid(walls)
              const ef = elevationFrame(wall, elevWallSide, rc)
              // Benches: tops on this side (elevation x + surface height).
              const benches = benchtops && benchtopInfo
                ? btElevBands(benchtops, walls, wall, elevWallSide, rc, roomH, benchtopInfo).map(bn => ({ t0: bn.t0, t1: bn.t1, topZ: roomH - bn.yTop }))
                : []
              // What a default stops under: any cabinet / appliance hung off the floor on this side.
              const obstacles = [
                ...wallCabs.map(c => ({ x0: elevX(c), x1: elevX(c) + c.dx, zBot: cabBottomZ(c, room, wall) })),
                ...(fixtures ?? []).filter(f => f.category !== 'opening' && f.wall_id === wall.id && (Number(f.z) || 0) > 0).map(f => {
                  const ts = fixtureCorners(f).map(p => alongOf(ef, p))
                  return { x0: Math.min(...ts), x1: Math.max(...ts), zBot: Number(f.z) || 0 }
                }),
              ]
              return (
                <SplashbackElevation
                  splashbacks={splashbacks} wallId={wall.id} side={elevWallSide} wallLength={wall.length}
                  roomH={roomH} zoom={z} lineScale={lineScale} layers={layers}
                  selectedId={selected?.type === 'splashback' ? selected.id : null}
                  infoFor={splashbackInfo}
                  openings={sbOpenings(fixtures ?? [], wall, elevWallSide, rc)}
                  interactive={mode === 'select'}
                  drawing={mode === 'draw_splashback'}
                  benches={benches} obstacles={obstacles}
                  onSelect={id => onSelectSplashback?.(id)}
                  onChangeSegments={(id, segs) => onSplashbackSegments?.(id, segs)}
                  onUpdate={onSplashbackUpdate}
                  onCreate={segs => onCreateSplashback?.(wall.id, elevWallSide, segs)}
                  onContextMenu={onSplashbackContextMenu}
                />
              )
            })()}

            {/* Return cabinet sections — over this wall's cabinets */}
            {showReturns && (
              <ReturnSectionSVG wall={wall} side={elevWallSide} walls={walls} cabinets={cabinets} room={room} roomH={roomH}
                resolvedParts={resolvedPartsRaw} layers={layers} benchtops={benchtops} btInfo={benchtopInfo} profiles={edgeProfiles}
                data={returnSec} lw={1 / lz} />
            )}

            {/* Placement ghost — floating at cursor + snap landing */}
            {placeGhost && (() => {
              const isWallCls = placeGhost.cls === 'wall' || placeGhost.cls === 'wall_corner'
              const wcTop = wallCabTop(wall, room)
              const ghostBZ = isWallCls ? Math.max(0, wcTop - placeGhost.dy) : 0

              // Snap landing (snapped free slot, correct height)
              const snapX = placeGhost.t
              const snapY = roomH - ghostBZ - placeGhost.dy

              // Floating ghost centred on cursor
              const floatX = placeGhost.cursorT - placeGhost.dx / 2
              const floatY = placeGhost.cursorSY - placeGhost.dy / 2

              const fill = layers.cabFill(placeGhost.cls)
              const sel  = layers.cabFillSel(placeGhost.cls)

              // Arrow from float ghost face to snap surface
              const arrowFromX = placeGhost.cursorT
              const arrowFromY = isWallCls ? floatY : floatY + placeGhost.dy
              const arrowToX   = placeGhost.t + placeGhost.dx / 2
              const arrowToY   = isWallCls ? (roomH - wcTop) : roomH
              const adx = arrowToX - arrowFromX
              const ady = arrowToY - arrowFromY
              const alen = Math.sqrt(adx * adx + ady * ady)
              const arrowSize = 12 / z
              const showArrow = alen > arrowSize * 1.5

              // Multi-paste: the rest of the copied group, at their spacing + height
              // relative to the lead cabinet (which is the placeGhost above).
              const baseCab = clipboardGroup[0]
              const gwd = wallDir(wall)
              const groupExtras = (mode === 'paste' && clipboardGroup.length > 1 && baseCab)
                ? clipboardGroup.slice(1).map(gc => {
                    const wo   = (gc.pos_x - baseCab.pos_x) * gwd.x + (gc.pos_y - baseCab.pos_y) * gwd.y
                    // Wall-space offset from the lead; mirrored on the back side.
                    const o    = isBack ? baseCab.dx - wo - gc.dx : wo
                    const topY = roomH - cabBottomZ(gc, room, wall) - gc.dy
                    return { cls: gc.assembly_class, o, topY, dx: gc.dx, dy: gc.dy }
                  })
                : []

              return (<>
                {/* Snap landing outline */}
                <rect x={snapX} y={snapY} width={placeGhost.dx} height={placeGhost.dy}
                  fill="none" stroke="#60a5fa" strokeWidth={1 / lz}
                  strokeDasharray={`${4 / z} ${4 / z}`} opacity={0.5}
                  style={{ pointerEvents: 'none' }} />

                {/* Arrow from ghost face to snap surface */}
                {showArrow && (<>
                  <line x1={arrowFromX} y1={arrowFromY} x2={arrowToX} y2={arrowToY}
                    stroke="#60a5fa" strokeWidth={1.5 / lz}
                    strokeDasharray={`${8 / z} ${4 / z}`}
                    style={{ pointerEvents: 'none' }} />
                  <polygon
                    points={[
                      `${arrowToX},${arrowToY}`,
                      `${arrowToX - (adx / alen) * arrowSize - (ady / alen) * arrowSize * 0.4},${arrowToY - (ady / alen) * arrowSize + (adx / alen) * arrowSize * 0.4}`,
                      `${arrowToX - (adx / alen) * arrowSize + (ady / alen) * arrowSize * 0.4},${arrowToY - (ady / alen) * arrowSize - (adx / alen) * arrowSize * 0.4}`,
                    ].join(' ')}
                    fill="#60a5fa"
                    style={{ pointerEvents: 'none' }} />
                </>)}

                {/* Floating ghost centred on cursor */}
                <rect x={floatX} y={floatY} width={placeGhost.dx} height={placeGhost.dy}
                  fill={fill + 'cc'} stroke={sel}
                  strokeWidth={2 / lz} strokeDasharray={`${6 / z} ${3 / z}`}
                  style={{ pointerEvents: 'none' }} />

                {/* Rest of the multi-paste group */}
                {groupExtras.map((ex, i) => (
                  <g key={`gx${i}`}>
                    <rect x={placeGhost.t + ex.o} y={ex.topY} width={ex.dx} height={ex.dy}
                      fill="none" stroke="#60a5fa" strokeWidth={1 / lz}
                      strokeDasharray={`${4 / z} ${4 / z}`} opacity={0.5} style={{ pointerEvents: 'none' }} />
                    <rect x={floatX + ex.o} y={floatY + (ex.topY - snapY)} width={ex.dx} height={ex.dy}
                      fill={layers.cabFill(ex.cls) + 'cc'} stroke={layers.cabFillSel(ex.cls)}
                      strokeWidth={2 / lz} strokeDasharray={`${6 / z} ${3 / z}`} style={{ pointerEvents: 'none' }} />
                  </g>
                ))}
              </>)
            })()}

            {/* Following ghost — free-float at cursor, shows snap landing + arrow */}
            {elevCabFollowing && elevCabFloat && (() => {
              const followingCab = cabinets.find(c => c.id === elevCabFollowing.id)
              if (!followingCab || !wall) return null

              const isWallCab = followingCab.assembly_class === 'wall' || followingCab.assembly_class === 'wall_corner'
              const wcTop = wallCabTop(wall, room)
              const snapBottomZ = isWallCab ? Math.max(0, wcTop - followingCab.dy) : 0

              // Ghost centred on cursor
              const gx = elevCabFloat.t - followingCab.dx / 2
              const gy = roomH - elevCabFloat.ht - followingCab.dy / 2

              // Snap landing
              const occupied = wallCabs
                .filter(c => c.id !== elevCabFollowing.id && cabsBlock(followingCab, c, wall, room))
                .map(c => ({ t: elevX(c), dx: c.dx })).concat(wfOcc(followingCab))
              const wantT = Math.max(0, Math.min(wall.length - followingCab.dx, elevCabFloat.t - followingCab.dx / 2))
              const snapT = ctrlHeld ? wantT : slideToFreeSlot(wantT, followingCab.dx, wall.length, occupied, elevX(followingCab))
              const snapX = snapT
              const snapY = roomH - snapBottomZ - followingCab.dy

              // Arrow: from ghost face (bottom for base/tall, top for wall) toward snap surface
              const arrowFromX = elevCabFloat.t
              const arrowFromY = isWallCab ? gy : gy + followingCab.dy
              const arrowToX   = snapT + followingCab.dx / 2
              const arrowToY   = isWallCab ? (roomH - wcTop) : roomH

              const arrowSize = 12 / z
              const adx = arrowToX - arrowFromX
              const ady = arrowToY - arrowFromY
              const alen = Math.sqrt(adx * adx + ady * ady)
              const showArrow = alen > arrowSize * 1.5

              const baseColor = layers.cabFill(followingCab.assembly_class)
              const selColor  = layers.cabFillSel(followingCab.assembly_class)

              return (<>
                {/* Snap landing outline */}
                <rect x={snapX} y={snapY} width={followingCab.dx} height={followingCab.dy}
                  fill="none" stroke="#60a5fa" strokeWidth={1 / lz}
                  strokeDasharray={`${4 / z} ${4 / z}`} opacity={0.5}
                  style={{ pointerEvents: 'none' }} />

                {/* Arrow + arrowhead from ghost face to snap surface */}
                {showArrow && (<>
                  <line x1={arrowFromX} y1={arrowFromY} x2={arrowToX} y2={arrowToY}
                    stroke="#60a5fa" strokeWidth={1.5 / lz}
                    strokeDasharray={`${8 / z} ${4 / z}`}
                    style={{ pointerEvents: 'none' }} />
                  <polygon
                    points={[
                      `${arrowToX},${arrowToY}`,
                      `${arrowToX - (adx / alen) * arrowSize - (ady / alen) * arrowSize * 0.4},${arrowToY - (ady / alen) * arrowSize + (adx / alen) * arrowSize * 0.4}`,
                      `${arrowToX - (adx / alen) * arrowSize + (ady / alen) * arrowSize * 0.4},${arrowToY - (ady / alen) * arrowSize - (adx / alen) * arrowSize * 0.4}`,
                    ].join(' ')}
                    fill="#60a5fa"
                    style={{ pointerEvents: 'none' }} />
                </>)}

                {/* Floating ghost */}
                <rect x={gx} y={gy} width={followingCab.dx} height={followingCab.dy}
                  fill={baseColor + 'cc'} stroke={selColor}
                  strokeWidth={2 / lz} strokeDasharray={`${6 / z} ${3 / z}`}
                  style={{ pointerEvents: 'none' }} />
              </>)
            })()}

            {/* Top horizontal chains — overhead cabs (wall + wall_corner), and
                bulkheads on their own row just outside (they overlap the overheads
                below them, so one row can't hold both). */}
            {layers.show('dim_elev_wall_chain') && (() => {
              const isOverhead = (c: CabinetInstance) => c.assembly_class === 'wall' || c.assembly_class === 'wall_corner'
              // Floating shelves (z_floating_shelf) overlap the overheads too — the outer row.
              const overheadCabs = chainCabs.filter(c => isOverhead(c) && !c.bulkhead && !c.float_shelf)
              const bulkheadCabs = chainCabs.filter(c => isOverhead(c) && (!!c.bulkhead || !!c.float_shelf))
              const col = layers.color('dim_elev_wall_chain', '#ffffff')
              const chainOp = layers.op('dim_elev_wall_chain')
              const sw = layers.w('dim_elev_wall_chain', 1) / lz, fs = 12 / z, tk = 8 / z
              const row = (segs: ReturnType<typeof computeElevChain>, chainY: number, key: string) => {
                const boundaries = Array.from(new Set(segs.flatMap(s => [s.from, s.to])))
                const sides = dimLabelSides(segs.map(s => ({ label: s.label, span: s.to - s.from })), fs)
                return (
                  <g key={key}>
                    <line x1={0} y1={chainY} x2={wall.length} y2={chainY} stroke={col} strokeWidth={sw} />
                    {boundaries.map((x, i) => (
                      <line key={i} x1={x} y1={chainY - tk} x2={x} y2={chainY + tk} stroke={col} strokeWidth={sw} />
                    ))}
                    {segs.map((seg, i) => (
                      <DimLabel key={i} x={(seg.from + seg.to) / 2} y={chainY} label={seg.label} fs={fs} col={col}
                        bg={layers.background ?? '#030712'} side={sides[i]} />
                    ))}
                  </g>
                )
              }
              const chainY = -dm(7) - layers.offset('dim_elev_wall_chain')
              return (
                <g pointerEvents="none" opacity={chainOp} style={{ userSelect: 'none' }}>
                  {(overheadCabs.length > 0 || chainFxWall.length > 0) && row(computeElevChain(overheadCabs, wall, elevX, chainFxWall), chainY, 'oh')}
                  {bulkheadCabs.length > 0 && row(computeElevChain(bulkheadCabs, wall, elevX), chainY - dm(7), 'bh')}
                </g>
              )
            })()}

            {/* Bottom horizontal chain — floor-touching cabs (base + tall), closest to the elevation */}
            {layers.show('dim_elev_floor_chain') && (() => {
              const floorCabs = chainCabs.filter(c =>
                !c.is_kick_assembly && (
                  c.assembly_class === 'base' || c.assembly_class === 'base_corner' ||
                  c.assembly_class === 'tall' || c.assembly_class === 'tall_corner'
                )
              )
              if (floorCabs.length === 0 && chainFxFloor.length === 0) return null
              const segs = computeElevChain(floorCabs, wall, elevX, chainFxFloor)
              const chainY = roomH + dm(6) + layers.offset('dim_elev_floor_chain')
              const col = layers.color('dim_elev_floor_chain', '#ffffff')
              const chainOp = layers.op('dim_elev_floor_chain')
              const sw = layers.w('dim_elev_floor_chain', 1) / lz, fs = 12 / z, tk = 8 / z
              const boundaries = Array.from(new Set(segs.flatMap(s => [s.from, s.to])))
              return (
                <g pointerEvents="none" opacity={chainOp} style={{ userSelect: 'none' }}>
                  <line x1={0} y1={chainY} x2={wall.length} y2={chainY} stroke={col} strokeWidth={sw} />
                  {boundaries.map((x, i) => (
                    <line key={i} x1={x} y1={chainY - tk} x2={x} y2={chainY + tk} stroke={col} strokeWidth={sw} />
                  ))}
                  {(() => {
                    const sides = dimLabelSides(segs.map(s => ({ label: s.label, span: s.to - s.from })), fs)
                    return segs.map((seg, i) => (
                      <DimLabel key={i} x={(seg.from + seg.to) / 2} y={chainY} label={seg.label} fs={fs} col={col}
                        bg={layers.background ?? '#030712'} side={sides[i]} />
                    ))
                  })()}
                </g>
              )
            })()}

            {/* Kick heights — a vertical dim just inside the start of each kick
                (a run of butting kicks at the same height shares one). */}
            {layers.show('dim_kicks') && (() => {
              const kicks = wallCabs.flatMap(c => {
                const k = kickLocal(resolvedParts?.get(c.id))
                if (!k) return []
                const x = elevX(c), bz = cabBottomZ(c, room, wall)
                return [{ x0: x + k.x0, x1: x + k.x1, top: bz + k.top }]
              })
              const marks = kickHeightMarks(kicks)
              if (!marks.length) return null
              const col = layers.color('dim_kicks', '#ffffff')
              const sw = layers.w('dim_kicks', 1) / lz, fs = 12 / z, tk = 6 / z
              return (
                <g pointerEvents="none" opacity={layers.op('dim_kicks')} style={{ userSelect: 'none' }}>
                  {marks.map((m, i) => {
                    const x = m.x + dm(4) + layers.offset('dim_kicks'), y0 = roomH, y1 = roomH - m.top, my = (y0 + y1) / 2
                    return (
                      <g key={i}>
                        <line x1={x} y1={y0} x2={x} y2={y1} stroke={col} strokeWidth={sw} />
                        <line x1={x - tk} y1={y0} x2={x + tk} y2={y0} stroke={col} strokeWidth={sw} />
                        <line x1={x - tk} y1={y1} x2={x + tk} y2={y1} stroke={col} strokeWidth={sw} />
                        <g transform={`rotate(-90,${x},${my})`}>
                          <DimLabel x={x} y={my} label={roundMm(m.top)} fs={fs} col={col} bg={layers.background ?? '#030712'}
                            side={dimLabelFits(roundMm(m.top), m.top, fs) ? 0 : 1} />
                        </g>
                      </g>
                    )
                  })}
                </g>
              )
            })()}

            {/* Doors / windows (z_fixtures P5): width row above the wall (wall start →
                jambs → wall end) + sill and opening height up each one's right jamb. */}
            {layers.show('dim_openings') && fixtures && (() => {
              const rc = centroid(walls)
              const ops = fixtures.flatMap(fx => {
                const o = openingOnWall(fx, wall, elevWallSide, rc)
                return o ? [{ t0: Math.max(0, o.t0), t1: Math.min(wall.length, o.t1), sill: Number(fx.z) || 0, h: Number(fx.height) }] : []
              }).sort((a, b) => a.t0 - b.t0)
              if (!ops.length) return null
              const col = layers.color('dim_openings', '#ffffff')
              const sw = layers.w('dim_openings', 1) / lz, fs = 12 / z, tk = 8 / z
              const bg = layers.background ?? '#030712'
              const segs: { from: number; to: number }[] = []
              let cur = 0
              for (const o of ops) {
                if (o.t0 > cur + 0.5) segs.push({ from: cur, to: o.t0 })
                segs.push({ from: Math.max(cur, o.t0), to: o.t1 })
                cur = Math.max(cur, o.t1)
              }
              if (cur < wall.length - 0.5) segs.push({ from: cur, to: wall.length })
              // Outside the overhead + bulkhead rows, 7 apart like the floor rows below (Mark, 2026-11-18).
              const wallRows = layers.show('dim_elev_wall_chain')
              const bhRow = wallRows && chainCabs.some(c => (c.assembly_class === 'wall' || c.assembly_class === 'wall_corner') && (!!c.bulkhead || !!c.float_shelf))
              const chainY = -dm(bhRow ? 21 : 14) - (wallRows ? layers.offset('dim_elev_wall_chain') : 0) - layers.offset('dim_openings')
              const label = (x: number, y: number, v: number, vertical = false, side?: DimSide) => (
                <g transform={vertical ? `rotate(-90,${x},${y})` : undefined}>
                  <DimLabel x={x} y={y} label={roundMm(v)} fs={fs} col={col} bg={bg}
                    side={side ?? (dimLabelFits(roundMm(v), v, fs) ? 0 : 1)} />
                </g>
              )
              const opSides = dimLabelSides(segs.map(s => ({ label: roundMm(s.to - s.from), span: s.to - s.from })), fs)
              const vDim = (key: string, x: number, zLo: number, zHi: number) => {
                const y0 = roomH - zLo, y1 = roomH - zHi
                return (
                  <g key={key}>
                    <line x1={x} y1={y0} x2={x} y2={y1} stroke={col} strokeWidth={sw} />
                    <line x1={x - tk} y1={y0} x2={x + tk} y2={y0} stroke={col} strokeWidth={sw} />
                    <line x1={x - tk} y1={y1} x2={x + tk} y2={y1} stroke={col} strokeWidth={sw} />
                    {label(x, (y0 + y1) / 2, zHi - zLo, true)}
                  </g>
                )
              }
              return (
                <g pointerEvents="none" opacity={layers.op('dim_openings')} style={{ userSelect: 'none' }}>
                  <line x1={0} y1={chainY} x2={wall.length} y2={chainY} stroke={col} strokeWidth={sw} />
                  {Array.from(new Set(segs.flatMap(s => [s.from, s.to]))).map((x, i) => (
                    <line key={i} x1={x} y1={chainY - tk} x2={x} y2={chainY + tk} stroke={col} strokeWidth={sw} />
                  ))}
                  {segs.map((s, i) => <g key={i}>{label((s.from + s.to) / 2, chainY, s.to - s.from, false, opSides[i])}</g>)}
                  {ops.map((o, i) => {
                    const x = o.t1 - dm(4)
                    return (
                      <g key={`v${i}`}>
                        {o.sill > 0.5 && vDim('s', x, 0, o.sill)}
                        {vDim('h', x, o.sill, o.sill + o.h)}
                      </g>
                    )
                  })}
                </g>
              )
            })()}

            {/* Bottom dimension — overall wall length */}
            {(() => {
              // Overall sits outside the floor chain, so it moves out with it.
              const dimY = roomH + dm(13) + (layers.show('dim_elev_floor_chain') ? layers.offset('dim_elev_floor_chain') : 0)
              const fs = 12 / z, tk = 8 / z, sw = 1 / lz, col = '#ffffff'
              const mx = wall.length / 2
              const padX = fs * 1.8, padY = fs * 0.6
              return (
                <g pointerEvents="none" style={{ userSelect: 'none' }}>
                  <line x1={0} y1={dimY} x2={wall.length} y2={dimY} stroke={col} strokeWidth={sw} />
                  <line x1={0}           y1={dimY - tk} x2={0}           y2={dimY + tk} stroke={col} strokeWidth={sw} />
                  <line x1={wall.length} y1={dimY - tk} x2={wall.length} y2={dimY + tk} stroke={col} strokeWidth={sw} />
                  <rect x={mx - padX} y={dimY - padY} width={padX * 2} height={padY * 2} fill={layers.background ?? '#030712'} />
                  <text x={mx} y={dimY} textAnchor="middle" dominantBaseline="middle"
                    fontSize={fs} fill={col} style={{ userSelect: 'none', pointerEvents: 'none' }}>
                    {roundMm(wall.length)}
                  </text>
                </g>
              )
            })()}

            {/* Left dimension — Y-axis height chain */}
            {layers.show('dim_elev_height') && (() => {
              const baseCabEl = chainCabs.find(c => !c.is_kick_assembly && !c.rule_overrides?.UNDER_PANEL && (c.assembly_class === 'base' || c.assembly_class === 'base_corner')) ?? null
              const overheadCabEl = chainCabs.find(c => (c.assembly_class === 'wall' || c.assembly_class === 'wall_corner') && !c.bulkhead && !c.float_shelf) ?? null
              const bulkheadEl = chainCabs.find(c => !!c.bulkhead) ?? null

              // A kick-detached member carries no kick of its own (has_toekick false): its
              // dy IS the carcase height and it's raised by pos_z. The kick height comes from
              // its run's standalone kick assembly, and any gap between the kick top and the
              // raised carcase bottom is dimensioned separately. Normal base cabinets keep the
              // old behaviour (own kick + carcase = dy − kick, no gap).
              const isDetachedMemberBase = !!baseCabEl?.kick_run_id && !baseCabEl?.is_kick_assembly && baseCabEl?.has_toekick === false
              const kickAsm = isDetachedMemberBase
                ? wallCabs.find(c => c.is_kick_assembly && c.kick_run_id === baseCabEl!.kick_run_id)
                : undefined
              const kickH = isDetachedMemberBase
                ? (kickAsm?.dy ?? 0)
                : (baseCabEl?.has_toekick
                    ? (resolvedParts?.get(baseCabEl.id)?.toekick_parts.find(p => p.part_key === 'kick_front_face')?.DX ?? 150)
                    : 0)
              const baseDy = baseCabEl?.dy ?? 0
              // Carcase bottom above the floor + carcase height. A raised cabinet (floating,
              // z_floating) starts at its own bottom height; the gap below it is its own segment.
              const carcBottom = isDetachedMemberBase ? (baseCabEl!.pos_z ?? 0)
                : (baseCabEl ? cabBottomZ(baseCabEl, room, wall) : 0) + kickH
              const carcDy     = isDetachedMemberBase ? baseDy : (baseDy - kickH)
              const wcTopZ = wallCabTop(wall, room)
              const overheadDy = overheadCabEl?.dy ?? 0

              const segs: { fromY: number; toY: number; label: string }[] = []
              let cursorY = roomH

              if (baseDy > 0) {
                // Kick band at the floor.
                if (kickH > 0) {
                  segs.push({ fromY: roomH - kickH, toY: cursorY, label: `${roundMm(kickH)}` })
                  cursorY = roomH - kickH
                }
                // Gap between the kick top and the (raised) carcase bottom.
                const gap = carcBottom - kickH
                if (gap > 0.5) {
                  segs.push({ fromY: roomH - carcBottom, toY: cursorY, label: `${roundMm(gap)}` })
                  cursorY = roomH - carcBottom
                }
                // Carcase.
                const carcTopY = roomH - (carcBottom + carcDy)
                segs.push({ fromY: carcTopY, toY: cursorY, label: `${roundMm(carcDy)}` })
                cursorY = carcTopY
                // Benchtop on this wall: its thickness above the carcase.
                const benchZ = benchtops && benchtopInfo ? benchDimHeights(wall.id, benchtops, bt => benchtopInfo(bt).topZ, [])[0] ?? 0 : 0
                if (benchZ > roomH - cursorY + 0.5) {
                  const benchY = roomH - benchZ
                  segs.push({ fromY: benchY, toY: cursorY, label: `${roundMm(cursorY - benchY)}` })
                  cursorY = benchY
                }
              }

              // Floating shelves (z_floating_shelf): those under the overheads first, the rest after.
              const shelfSpans = chainCabs.filter(c => !!c.float_shelf)
                .map(c => { const b = cabBottomZ(c, room, wall); return [b, b + c.dy] as [number, number] })
              cursorY = stackShelfSegs(segs, cursorY, roomH, shelfSpans, overheadDy > 0 ? wcTopZ - overheadDy : Infinity, mm => `${roundMm(mm)}`)

              if (overheadDy > 0) {
                const overheadBotY = roomH - (wcTopZ - overheadDy)
                const overheadTopY = roomH - wcTopZ
                if (overheadBotY < cursorY - 0.5) {
                  segs.push({ fromY: overheadBotY, toY: cursorY, label: `${roundMm(cursorY - overheadBotY)}` })
                }
                segs.push({ fromY: overheadTopY, toY: overheadBotY, label: `${roundMm(overheadDy)}` })
                cursorY = overheadTopY
                cursorY = stackShelfSegs(segs, cursorY, roomH, shelfSpans, Infinity, mm => `${roundMm(mm)}`)
              }

              // Bulkhead: hangs from the ceiling (z_bulkhead), its own segment.
              if (bulkheadEl && bulkheadEl.dy > 0) {
                const bhBotY = roomH - cabBottomZ(bulkheadEl, room, wall)
                const bhTopY = bhBotY - bulkheadEl.dy
                if (bhBotY < cursorY - 0.5) segs.push({ fromY: bhBotY, toY: cursorY, label: `${roundMm(cursorY - bhBotY)}` })
                segs.push({ fromY: bhTopY, toY: Math.min(bhBotY, cursorY), label: `${roundMm(Math.min(bhBotY, cursorY) - bhTopY)}` })
                cursorY = bhTopY
              }

              if (cursorY > 0.5) {
                segs.push({ fromY: 0, toY: cursorY, label: `${roundMm(cursorY)}` })
              }

              if (segs.length === 0) {
                segs.push({ fromY: 0, toY: roomH, label: `${roundMm(roomH)}` })
              }

              const chainX = -dm(13) - layers.offset('dim_elev_height')
              const tkLen = 8 / z
              const sw = layers.w('dim_elev_height', 1) / lz
              const fs = 12 / z
              const dimCol = layers.color('dim_elev_height', '#ffffff')
              const chainOp = layers.op('dim_elev_height')
              const boundaries = Array.from(new Set(segs.flatMap(s => [s.fromY, s.toY])))

              return (
                <g pointerEvents="none" opacity={chainOp} style={{ userSelect: 'none' }}>
                  <line x1={chainX} y1={0} x2={chainX} y2={roomH} stroke={dimCol} strokeWidth={sw} />
                  {boundaries.map((y, i) => (
                    <line key={i}
                      x1={chainX - tkLen} y1={y} x2={chainX + tkLen} y2={y}
                      stroke={dimCol} strokeWidth={sw}
                    />
                  ))}
                  {(() => {
                    const sides = dimLabelSides(segs.map(s => ({ label: s.label, span: s.toY - s.fromY })), fs)
                    return segs.map((seg, i) => {
                      const midY = (seg.fromY + seg.toY) / 2
                      return (
                        <g key={i} transform={`rotate(-90,${chainX},${midY})`}>
                          <DimLabel x={chainX} y={midY} label={seg.label} fs={fs} col={dimCol}
                            bg={layers.background ?? '#030712'} side={sides[i]} />
                        </g>
                      )
                    })
                  })()}
                </g>
              )
            })()}

            {/* Bench + basin heights — overall dims from the floor, outside the height chain */}
            {layers.show('dim_elev_bench') && (() => {
              const dims = benchtops && benchtopInfo
                ? benchDimHeights(wall.id, benchtops, bt => benchtopInfo(bt).topZ, (fixtures ?? []).filter(f => layers.show(fixtureLayer(f.category, f.kind))))
                : []
              if (dims.length === 0) return null
              const col = layers.color('dim_elev_bench', '#ffffff')
              const sw = layers.w('dim_elev_bench', 1) / lz, fs = 12 / z, tk = 8 / z
              const x0 = -dm(13) - (layers.show('dim_elev_height') ? dm(8) + layers.offset('dim_elev_height') : 0) - layers.offset('dim_elev_bench')
              return (
                <g pointerEvents="none" opacity={layers.op('dim_elev_bench')} style={{ userSelect: 'none' }}>
                  {dims.map((h, i) => {
                    const x = x0 - i * dm(8), y1 = roomH - h, midY = (roomH + y1) / 2
                    return (
                      <g key={i}>
                        <line x1={x} y1={roomH} x2={x} y2={y1} stroke={col} strokeWidth={sw} />
                        <line x1={x - tk} y1={roomH} x2={x + tk} y2={roomH} stroke={col} strokeWidth={sw} />
                        <line x1={x - tk} y1={y1} x2={x + tk} y2={y1} stroke={col} strokeWidth={sw} />
                        <g transform={`rotate(-90,${x},${midY})`}>
                          <DimLabel x={x} y={midY} label={`${roundMm(h)}`} fs={fs} col={col} bg={layers.background ?? '#030712'} />
                        </g>
                      </g>
                    )
                  })}
                </g>
              )
            })()}

            {/* Wall height — floor to ceiling, outermost: one lane past the height chain / bench dims */}
            {layers.show('dim_elev_wall_height') && wall.wall_type !== 'island' && (() => {
              const benchN = layers.show('dim_elev_bench') && benchtops && benchtopInfo
                ? benchDimHeights(wall.id, benchtops, bt => benchtopInfo(bt).topZ, (fixtures ?? []).filter(f => layers.show(fixtureLayer(f.category, f.kind)))).length
                : 0
              const heightX = layers.show('dim_elev_height') ? -dm(13) - layers.offset('dim_elev_height') : null
              const benchX0 = -dm(13) - (heightX != null ? dm(8) + layers.offset('dim_elev_height') : 0) - layers.offset('dim_elev_bench')
              const outer = benchN ? benchX0 - (benchN - 1) * dm(8) : heightX
              const x = (outer != null ? outer - dm(8) : -dm(13)) - layers.offset('dim_elev_wall_height')
              const col = layers.color('dim_elev_wall_height', '#ffffff')
              const sw = layers.w('dim_elev_wall_height', 1) / lz, fs = 12 / z, tk = 8 / z, midY = roomH / 2
              const dash = layers.props('dim_elev_wall_height', z).strokeDasharray
              return (
                <g pointerEvents="none" opacity={layers.op('dim_elev_wall_height')} style={{ userSelect: 'none' }}>
                  <line x1={x} y1={0} x2={x} y2={roomH} stroke={col} strokeWidth={sw} strokeDasharray={dash} />
                  <line x1={x - tk} y1={0} x2={x + tk} y2={0} stroke={col} strokeWidth={sw} />
                  <line x1={x - tk} y1={roomH} x2={x + tk} y2={roomH} stroke={col} strokeWidth={sw} />
                  <g transform={`rotate(-90,${x},${midY})`}>
                    <DimLabel x={x} y={midY} label={`${roundMm(roomH)}`} fs={layers.w('dim_elev_wall_height', fs)} col={col} bg={layers.background ?? '#030712'} />
                  </g>
                </g>
              )
            })()}

            {/* ── Marquee selection rect ── */}
            {marquee && (
              <rect
                x={Math.min(marquee.x1, marquee.x2)} y={Math.min(marquee.y1, marquee.y2)}
                width={Math.abs(marquee.x2 - marquee.x1)} height={Math.abs(marquee.y2 - marquee.y1)}
                fill="rgba(59,130,246,0.08)" stroke="#3b82f6"
                strokeWidth={1 / lz} strokeDasharray={`${4 / z} ${2 / z}`}
                style={{ pointerEvents: 'none' }}
              />
            )}

            {/* ── Snap-point hints (faint white dots near the cursor) ── */}
            {mode === 'measure' && elevMeasureCursor && !elevMeasureEnd && (() => {
              const cur = elevMeasureCursor
              const r = 70 / z, r2 = r * r, dotR = 1.6 / z
              const near: Pt[] = []
              for (const p of snapHintPoints) {
                const dx = p.x - cur.x, dy = p.y - cur.y
                if (dx * dx + dy * dy <= r2) { near.push(p); if (near.length > 150) break }
              }
              if (near.length === 0) return null
              return (
                <g style={{ pointerEvents: 'none' }}>
                  {near.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={dotR} fill="#e5e7eb" fillOpacity={0.55} />)}
                </g>
              )
            })()}

            {/* ── Measure tool overlay ── */}
            {(() => {
              const a = elevMeasureStart
              const b = elevMeasureEnd ?? elevMeasureCursor
              if (!a) return null
              const ep = 4 / z
              if (!b) {
                return <circle cx={a.x} cy={a.y} r={ep} fill="#f59e0b" stroke="#111827" strokeWidth={1 / lz} style={{ pointerEvents: 'none' }} />
              }
              const d  = roundMm(dist(a, b))
              const ddx = roundMm(Math.abs(b.x - a.x))
              const ddy = roundMm(Math.abs(b.y - a.y))
              const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
              const fs = 11 / z, pad = 5 / z
              const boxW = fs * 6.5, boxH = fs * 2.6 + pad
              return (
                <g style={{ pointerEvents: 'none' }}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                    stroke="#f59e0b" strokeWidth={1.5 / lz}
                    strokeDasharray={elevMeasureEnd ? undefined : `${6 / z} ${3 / z}`} />
                  <circle cx={a.x} cy={a.y} r={ep} fill="#f59e0b" stroke="#111827" strokeWidth={1 / lz} />
                  <circle cx={b.x} cy={b.y} r={ep} fill="#f59e0b" stroke="#111827" strokeWidth={1 / lz} />
                  <rect x={mx - boxW / 2} y={my - boxH - pad} width={boxW} height={boxH} rx={2 / z}
                    fill="rgba(17,24,39,0.9)" stroke="#f59e0b" strokeWidth={0.75 / lz} />
                  <text x={mx} y={my - boxH + fs * 0.5} textAnchor="middle" dominantBaseline="middle"
                    fontSize={fs} fontWeight="600" fill="#fcd34d" style={{ userSelect: 'none' }}>
                    {d}mm
                  </text>
                  <text x={mx} y={my - boxH + fs * 1.7} textAnchor="middle" dominantBaseline="middle"
                    fontSize={fs * 0.8} fill="#9ca3af" style={{ userSelect: 'none' }}>
                    x {ddx}  y {ddy}
                  </text>
                </g>
              )
            })()}

            {/* ── Snap indicator glyph (active snap point) ── */}
            {elevSnapResult?.kind && (() => {
              const { pt, kind } = elevSnapResult
              const s = 5 / z
              const color = ELEV_SNAP_KIND_META[kind].color
              return (
                <g style={{ pointerEvents: 'none' }}>
                  <rect x={pt.x - s} y={pt.y - s} width={s * 2} height={s * 2}
                    fill="none" stroke={color} strokeWidth={1.5 / lz} />
                  <line x1={pt.x - s * 1.7} y1={pt.y} x2={pt.x + s * 1.7} y2={pt.y}
                    stroke={color} strokeWidth={0.75 / lz} />
                  <line x1={pt.x} y1={pt.y - s * 1.7} x2={pt.x} y2={pt.y + s * 1.7}
                    stroke={color} strokeWidth={0.75 / lz} />
                </g>
              )
            })()}

            {annotationsLayer}

            {/* Cross section cut line (z_section_view) — drag it along the wall */}
            {crossCutX != null && onCrossCutX && (() => {
              const x = crossCutX, y0 = -14 / z, y1 = roomH + 14 / z, s = 6 / z
              const toX = (e: React.PointerEvent) => {
                const r = svgRef.current!.getBoundingClientRect()
                return Math.max(0, Math.min(wall.length, Math.round((e.clientX - r.left - view.panX) / z)))
              }
              return (
                <g>
                  <line x1={x} y1={y0} x2={x} y2={y1} stroke="#8b5cf6" strokeWidth={1.5 / lz} strokeDasharray={`${10 / z} ${4 / z}`} style={{ pointerEvents: 'none' }} />
                  <path d={`M${x - s},${y0 - s * 1.6}L${x + s},${y0 - s * 1.6}L${x},${y0}Z M${x - s},${y1 + s * 1.6}L${x + s},${y1 + s * 1.6}L${x},${y1}Z`}
                    fill="#8b5cf6" style={{ pointerEvents: 'none' }} />
                  <line x1={x} y1={y0 - s * 1.6} x2={x} y2={y1 + s * 1.6} stroke="transparent" strokeWidth={14 / z}
                    style={{ cursor: 'ew-resize' }}
                    onPointerDown={e => {
                      if (e.button !== 0) return
                      e.stopPropagation(); e.preventDefault()
                      ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
                    }}
                    onPointerMove={e => {
                      if (!(e.currentTarget as Element).hasPointerCapture(e.pointerId)) return
                      e.stopPropagation()
                      onCrossCutX(toX(e))
                    }}
                    onPointerUp={e => {
                      e.stopPropagation()
                      if ((e.currentTarget as Element).hasPointerCapture(e.pointerId)) { (e.currentTarget as Element).releasePointerCapture(e.pointerId); onCrossCutDone?.() }
                    }}
                    onClick={e => e.stopPropagation()}>
                    <title>Cross section cut — drag along the wall</title>
                  </line>
                </g>
              )
            })()}
          </g>
        )}
      </svg>

      {/* Floating snap-settings toolbar (top-right of the elevation pane) — not in the
          narrow cross-section column, and not on phones (as in plan: it sat over the
          wall strip's Side buttons, and phones don't drag things onto snaps). */}
      {crossCutX == null && !phone && <SnapToolbar
        settings={elevSnapSettings}
        onChange={onElevSnapSettingsChange}
        kinds={ELEV_SNAP_KINDS}
        meta={ELEV_SNAP_KIND_META}
      />}

      {stackPick && (
        <CabinetPickerMenu
          cabinets={stackPick.cabIds.map(id => wallCabs.find(c => c.id === id)).filter((c): c is CabinetInstance => !!c)}
          fixtures={stackPick.fxIds.map(id => fixtures?.find(f => f.id === id)).filter((f): f is RoomFixture => !!f)}
          clientX={stackPick.x} clientY={stackPick.y}
          selectedId={selected?.id ?? null}
          onHover={setStackHover}
          onPick={(id, kind) => {
            setStackPick(null); setStackHover(null)
            useTutorial.getState().emit('elev_stack_pick')
            if (kind === 'fixture') onSelectFixture?.(id, false)
            else onSelectCabinet(id)
          }}
          onClose={() => { setStackPick(null); setStackHover(null) }}
        />
      )}
    </div>
  )
}
