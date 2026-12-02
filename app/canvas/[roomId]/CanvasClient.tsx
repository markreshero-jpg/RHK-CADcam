'use client'

import { useState, useRef, useEffect, useCallback, useReducer, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '@/src/lib/supabase'
import { getCachedInput, applyEdgeOverrides } from '@/src/lib/resolver/resolveCabinetFromDB'
import { resolveCabinet } from '@/src/lib/resolver/resolver'
import { normaliseSplit, splitSuggestions } from '@/src/lib/cabinetSplit'
import { underPanelRun, carcassesOverPanel, isUnderPanel, withoutScribe, UNDER_PANEL_DEF } from '@/src/lib/underPanel'
import { panelLinkSignature } from '@/src/lib/rangehoodLink'
import { useIsAdmin } from '@/src/lib/useRole'
import { Project, Room, Wall, CabinetInstance, CabinetDefinition, AssemblyClass, DEFAULT_DIMS, BenchtopInstance, BenchtopSegment, RoomFixture, RoomAnnotation, FixtureCatalogItem, CadLayer, SplashbackInstance } from '@/src/lib/types'
import {
  Pt, MIN_ZOOM, MAX_ZOOM, MIN_WALL_LEN, SNAP_PX, WALL_SNAP_PX,
  toDeg, dist,
  wallEnd, wallDir, wallCorners,
  snapAngle,
  nearestWall, wallMitreCorners, findFreeSlot, slideToFreeSlot, slideAlongWall, fitFreeSlot, cabsBlock, cabT, nextLabel,
  centroid, wallInwardNormal, cabWallPerp, cabWallSide, cabinetCornerPts, wallAnchorPoint, cabWallGap, cabWallSpan,
  wallCabTop,
} from '@/src/lib/geometry'
import { bulkheadAutoHeight } from '@/src/lib/bulkhead'
import { angledFillerSnap } from '@/src/lib/cabinetShape/angledFillerSnap'
import { waterfallLegs, waterfallOccupancy } from '@/src/lib/waterfallObstacles'
import { crossWallCabinetOccupancy, fixtureOccupancy, bandOccupancy, solidFixtures } from '@/src/lib/cabinetObstacles'
import { cabBottomZ } from '@/src/lib/elevationSnap'
import { btSegments, effectiveProfileId, transformBenchtop, translateFn } from '@/src/lib/benchtopGeometry'
import { btPosition, wallFrame, btOverhangs, offOf } from '@/src/lib/benchtopAnchor'
import { isEndpointUpdate, computeJointUpdates } from '@/src/lib/wallJoints'
import { dbSaveWall, dbUpdateWall, dbDeleteWall, dbInsertCabinet, dbResolveAndPersistCabinet, dbUpdateCabinet, dbDeleteCabinet, dbLoadCabinetDefinition, buildInstanceFromDefinition, dbInsertDefinitionParts, dbCopyCabinetChildren, dbMigrateLegacyKickMembers, type KickRunMutation } from './canvasDB'
import type { ResolvedCabinet } from '@/src/lib/resolver/types'
import { usePinchZoom } from './usePinchZoom'
import { useRightDragPan } from './useRightDragPan'
import { useIsPhone } from '@/src/lib/usePhone'
import PhoneDrawerTab from './PhoneDrawerTab'
import { resolveClassDims, shopDimsFromSettings, type ShopDimDefaults } from '@/src/lib/resolver/resolveClassDims'
import { floatShelfThickness } from '@/src/lib/floatShelf'
import { withLabelOff, type LabelOff, type LabelView } from '@/src/lib/labelOffsets'
import { declutterPlanLabels } from '@/src/lib/labelDeclutter'
import { filterHiddenMap } from '@/src/lib/resolver/filterHidden'
import { invalidateResolverCaches } from '@/src/lib/resolver/resolveCabinetFromDB'
import { useCanvasHistory } from './useCanvasHistory'
import { useMaterialColours } from './useMaterialColours'
import { useCabinetOps } from './useCabinetOps'
import { useMultiSelectOps } from './useMultiSelectOps'
import { useKickRunOps } from './useKickRunOps'
import { useGrainMatch } from './useGrainMatch'
import { buildMenus } from './canvasMenuConfig'
import {
  Mode, ArmedDefinition, Selected, CanvasView, ViewState, ViewAction, PlaceGhost, CabDrag, CabMoveDrag, CabResize, ContextMenuState, SectionCut,
  viewReducer, placeInfoFor, isBenchtopMode, MIN_STRETCH,
} from './canvasTypes'
import { useBenchtopInteraction } from './useBenchtopInteraction'
import { useFixtureInteraction, bodyFromCatalog } from './useFixtureInteraction'
import FixturesPlan from './FixturesPlan'
import AnnotationLayer from './AnnotationLayer'
import AnnotTextEditor from './AnnotTextEditor'
import CadRibbon from './CadRibbon'
import { useAnnotationTool } from './useAnnotationTool'
import { cadSnap, EMPTY_SNAP_GEOMETRY, type CadSnapSettings, type SnapGeometry } from '@/src/lib/annotations/cadSnap'
import { planSnapGeometry } from '@/src/lib/annotations/planSnapGeometry'
import CadSnapMarker from './CadSnapMarker'
import CadMeasureOverlay from './CadMeasureOverlay'
import CadPanel from './CadPanel'
import { useItemCad } from './useItemCad'
import { useCadFields } from './useCadFields'
import { withFieldsFilled, annotationsBounds } from '@/src/lib/annotations/blocks'
import CadContextMenu from './CadContextMenu'
import { IDENTITY_FRAME, mapPt, translateGeom, type TextGeom } from '@/src/lib/annotations/geometry'
import type { PrintEdits } from '@/src/lib/shopDrawings/textEdits'
import { dbUpdateAnnotation } from './canvasDB'
import { PLAN_OWNER, elevationOwner, elevationAnnotFrame, ownedBy } from '@/src/lib/annotations/owner'
import { cadLayerView } from '@/src/lib/annotations/cadLayers'
import { useCadLayerOps, CadLayerManagerModal } from './CadLayers'
import TutorialHintsPlan from './TutorialHintsPlan'
import AiChatPanel from './AiChatPanel'
import { useTutorial } from '@/src/lib/tutorial/store'
import { room3dScene, sceneToGlb, toBase64, buildViewerHtml, exportFileName, downloadText, downloadBlob, glbToUsdz, uploadShare } from '@/src/lib/export3d/roomHtml'
import FixturePanel from './FixturePanel'
import FixtureViewModal from './FixtureViewModal'
import { withFixtureCutouts, benchtopAt, openingSpans, fixtureChainSpans, refitOpenings, slideClear, fixtureCorners, fixtureCenter, fixtureClearances, sitsOnCabinets, type StretchSide } from '@/src/lib/fixtureGeometry'
import { cabinetPlans, linkFor, followLinks, fixtureClashes, stretchObstacles, linkedPose } from '@/src/lib/fixtureLinks'
import { groupFollow, lockMates, alignPatches, type AlignMode } from '@/src/lib/fixtureGroups'
import { zoneFollow, fixtureLocalBox, pickOpenZone, zoneSeat } from '@/src/lib/cabinetContents'
import { dbSpawnDefinitionContents } from './contentsDB'
import { parseKit } from '@/src/lib/cabinetKit'
import { dbPlaceKit } from './kitPlacement'
import { useLayerSets } from '@/src/lib/displayLayers/useLayerSets'
import { resolveLayerView, type LayerView } from '@/src/lib/displayLayers/resolve'
import { findLayerSet } from '@/src/lib/displayLayers/legacy'
import type { ItemSetting, LayerSet } from '@/src/lib/displayLayers/registry'
import LayerManagerPanel from './LayerManagerPanel'
import CanvasMenubar from './CanvasMenubar'
import CanvasSidebar from './CanvasSidebar'
import CanvasSVG from './CanvasSVG'
import ElevationSVG from './ElevationSVG'
import SectionSVG from './SectionSVG'
import CrossSectionView from './CrossSectionView'
import CanvasContextMenu from './CanvasContextMenu'
import CabinetPickerMenu, { cabinetsAtPoint, splashbacksAtPoint } from './CabinetPickerMenu'
import { buildContextMenuGroups } from './canvasContextItems'
import ConfirmDeleteModal from '@/src/components/ConfirmDeleteModal'
import SplitCabinetModal from './SplitCabinetModal'
import SaveToLibraryModal from './SaveToLibraryModal'
import ReplaceCabinetModal from './ReplaceCabinetModal'
import InsertFavouritesModal from './InsertFavouritesModal'
import { loadInsertFavourites, saveInsertFavourites, foldClass, type InsertFavourite } from './insertFavourites'
import KickRunSettingsModal from './KickRunSettingsModal'
import DrawingPanel, { type DrawingPanelHandle } from './DrawingPanel'
import WallStartPanel, { type WallStart, type WallStartPanelHandle, wallStartPoint } from './WallStartPanel'
import BenchtopDrawPanel, { type BenchtopDrawPanelHandle } from './BenchtopDrawPanel'
import WallDrawPanel from './WallDrawPanel'
import WallPanel from './WallPanel'
import MultiWallPanel from './MultiWallPanel'
import WallDetachModal, { type WallDetachChoice } from './WallDetachModal'
import { detachedNeighbours, connectedWallIds, stretchNeighbour, type DetachedNeighbour } from '@/src/lib/wallJoints'
import CabinetPanel from './CabinetPanel'
import CabinetGroupPanel from './CabinetGroupPanel'
import { detectNeighbours, type NeighbourPair } from '@/src/lib/neighbours'
import CabinetResizePanel from './CabinetResizePanel'
import CabinetEditModal from './CabinetEditModal'
import BenchtopEditModal from './BenchtopEditModal'
import JobPropertiesModal, { type JobPropertiesTab } from './JobPropertiesModal'
import RoomPropertiesModal, { type RoomPropertiesTab } from './RoomPropertiesModal'
import { type RoomSwitcherHandle } from './RoomSwitcher'
import ObjectTreeModal from './ObjectTreeModal'
import ReportsModal, { type ReportScope, type ReportId } from './ReportsModal'
import Room3DScene, { type Camera3DState } from './Room3DScene'
import type { Shot3D } from '@/src/lib/shopDrawings/shots3d'
import BenchtopPanel from './BenchtopPanel'
import BenchtopShapeEditPanel, { SaveShapePrompt } from './BenchtopShapeEditPanel'
import BenchtopJoinDialog from './BenchtopJoinDialog'
import BenchtopAutoBuildDialog from './BenchtopAutoBuildDialog'
import { autoTopUnderside } from '@/src/lib/benchtopAutoBuild'
import SplashbackAutoBuildDialog from './SplashbackAutoBuildDialog'
import { autoBuildSplashbacks, type AutoSbPiece } from '@/src/lib/splashbackAutoBuild'
import BenchtopEdgeEditPanel from './BenchtopEdgeEditPanel'
import CabinetShapeEditPanel from './CabinetShapeEditPanel'
import CabinetShapeEditPlan, { shapeEditGeo, shapeEditPickAt } from './CabinetShapeEditPlan'
import { useShapeCad } from './useShapeCad'
import { useCabinetShapeEdit, shapeEditable, kickShapeEditable, type ShapeEditLayer } from './useCabinetShapeEdit'
import { edgeTape } from '@/src/lib/benchtopEdgeband'
import { useBenchtopCatalog } from './useBenchtopCatalog'
import { useSplashbacks } from './useSplashbacks'
import SplashbackPanel from './SplashbackPanel'
import { sbPlanPolys } from '@/src/lib/splashbackGeometry'
import dynamic from 'next/dynamic'
import SnapToolbar from './SnapToolbar'
import { getUserPrefs, setUserPrefs, type PlanGridPrefs, type ViewStyle, type WallDrawPrefs } from '@/src/lib/userPrefs'
import { wheelZoomFactor } from '@/src/lib/wheelZoom'
import { computeSnap, cabinetCorners, SNAP_KINDS, SNAP_KIND_META, type SnapSettings, type SnapResult } from '@/src/lib/canvasSnap'
import { type ElevSnapSettings, type ElevSnapResult } from '@/src/lib/elevationSnap'
import { benchtopSeedFromCabinets, btFrontOverhang } from '@/src/lib/benchtopSeed'
import { loadRoomHandleSchedule } from '@/src/lib/resolver/loadCabinetInput'
import { ThemeToggle } from '@/app/ThemeToggle'
import { initOutbox, applyPending, outbox } from '@/src/lib/offline/outbox'
import { useClashes } from '@/src/lib/offline/clashes'
import ClashPanel from './ClashPanel'
import OfflineCopyBanner from './OfflineCopyBanner'
import { useRoomSnapshot } from './useRoomSnapshot'

// Last canvas tab for a room (see canvasView state). A stored elevation wall that
// no longer exists falls back to the first wall.
function loadStoredCanvasView(roomId: string, walls: Wall[]): { view: CanvasView; elevWallId: string | null; elevWallSide: 'face' | 'back' } | null {
  try {
    const v = JSON.parse(localStorage.getItem(`rhk.canvasView.${roomId}`) ?? 'null')
    if (!v || !['plan', 'elevation', '3d'].includes(v.view)) return null
    const wallId = walls.some(w => w.id === v.elevWallId) ? v.elevWallId as string : walls[0]?.id ?? null
    if (v.view === 'elevation' && !wallId) return null
    return { view: v.view, elevWallId: wallId, elevWallSide: v.elevWallSide === 'back' && wallId === v.elevWallId ? 'back' : 'face' }
  } catch { return null }
}

// Shape Editor overlay is client-only and heavy — load it when first opened.
const BenchtopShapeEditor = dynamic(() => import('./BenchtopShapeEditor'), { ssr: false })
const SplashbackShapeEditor = dynamic(() => import('./SplashbackShapeEditor'), { ssr: false })

export default function CanvasClient({ project: initProject, room: initRoom, walls: initWalls, initialCabinets, initialBenchtops, initialFixtures, initialAnnotations, initialCadLayers, initialSplashbacks, offlineCopy }: {
  project: Project | null
  room: Room
  walls: Wall[]
  initialCabinets: CabinetInstance[]
  initialBenchtops: BenchtopInstance[]
  initialFixtures?: RoomFixture[]
  /** CAD annotations (z_CAD_tool) — every view's rows for this room. */
  initialAnnotations?: RoomAnnotation[]
  /** The job's named CAD layers (z_cad_layers). */
  initialCadLayers?: CadLayer[]
  /** Splashbacks (z_splashback S2). */
  initialSplashbacks?: SplashbackInstance[]
  /** Opened from this device's copy with no signal (z_offline step 2): when it was saved. */
  offlineCopy?: { savedAt: number }
}) {
  const [project, setProjectState] = useState<Project | null>(initProject)
  const [room, setRoomState] = useState<Room>(initRoom)
  // Shop-level cabinet size defaults (lowest cascade level above the system
  // constant). Loaded once; null until fetched / when no shop_settings row.
  const [shopDims, setShopDims] = useState<ShopDimDefaults | null>(null)
  useEffect(() => {
    let cancelled = false
    supabase.from('shop_settings')
      .select('default_base_dy, default_base_dz, default_wall_dy, default_wall_dz, default_tall_dy, default_tall_dz')
      .limit(1).maybeSingle()
      .then(({ data }) => { if (!cancelled) setShopDims(shopDimsFromSettings(data)) })
    return () => { cancelled = true }
  }, [])
  const [walls, setWalls] = useState<Wall[]>(initWalls)
  const [cabinets, setCabinets] = useState<CabinetInstance[]>(initialCabinets)
  const [mode, setMode] = useState<Mode>('select')
  // Library definition armed for placement (mode === 'place_definition').
  const [armedDef, setArmedDef] = useState<ArmedDefinition | null>(null)
  // Kit definitions seen by buildDraftFromDefinition, by id (z_wot K3).
  const kitDefsRef = useRef(new Map<string, CabinetDefinition>())
  // Drafts already placed (placeFromDraft is once per armed draft).
  const placedDraftsRef = useRef(new WeakSet<CabinetInstance>())
  // Editable draft of the armed cabinet (drives the right-hand panel + what gets placed).
  const [armedDraft, setArmedDraft] = useState<CabinetInstance | null>(null)
  const [selected, setSelected] = useState<Selected>(null)
  const [view, dispatchView] = useReducer(viewReducer, { panX: 200, panY: 200, zoom: 0.15 })
  const [svgSize, setSvgSize] = useState({ w: 1200, h: 800 })
  // Wall draw tool settings (chain / thickness / angle snap), remembered per user.
  const [wallDraw, setWallDrawState] = useState<WallDrawPrefs>(() => getUserPrefs().wallDraw)
  const updateWallDraw = useCallback((patch: Partial<WallDrawPrefs>) => {
    setWallDrawState(prev => { const next = { ...prev, ...patch }; setUserPrefs({ wallDraw: next }); return next })
  }, [])
  const drawThickness = wallDraw.thickness
  const setDrawThickness = useCallback((v: number) => updateWallDraw({ thickness: v }), [updateWallDraw])
  const [drawSoffit, setDrawSoffit] = useState<number | null>(null)
  const [drawStart, setDrawStart] = useState<Pt | null>(null)
  // Chained wall drawing: first point of the chain (click it again to close the
  // loop) and how many walls the current chain has placed.
  const chainStartRef = useRef<Pt | null>(null)
  const [chainCount, setChainCount] = useState(0)
  const drawStartRef = useRef<Pt | null>(null)
  drawStartRef.current = drawStart
  const wallDrawRef = useRef(wallDraw)
  wallDrawRef.current = wallDraw
  const [drawCursor, setDrawCursor] = useState<Pt | null>(null)
  const [placeGhost, setPlaceGhost] = useState<PlaceGhost | null>(null)
  const [cabDrag, setCabDrag] = useState<CabDrag | null>(null)
  const [cabResize, setCabResize] = useState<CabResize | null>(null)
  // Esc in Edit shape with unsaved changes → ask to save (Mark 2026-10-12).
  const [btSavePrompt, setBtSavePrompt] = useState(false)
  // Edit edges: hovering an edge in the panel drawing lights it on the plan (Phase 7b).
  const [btEdgeHover, setBtEdgeHover] = useState<{ btId: string; i: number } | null>(null)
  const [cabMoveDrag, setCabMoveDrag] = useState<CabMoveDrag | null>(null)
  const [cabFollowing, setCabFollowing] = useState<{ id: string; assemblyClass: string } | null>(null)
  const [multiSelect, setMultiSelect] = useState<string[]>([])
  // Shift+click fixtures (plan / elevation) — align / lock from the right-click menu.
  const [fixtureMulti, setFixtureMulti] = useState<string[]>([])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (selected?.type !== 'fixture' && fixtureMulti.length) setFixtureMulti([])
  }, [selected, fixtureMulti.length])
  // Box / Shift+click wall selection. `selected` holds one of these walls;
  // any other selection drops the set (effect below).
  const [multiWalls, setMultiWalls] = useState<string[]>([])
  useEffect(() => {
    if (multiWalls.length && !(selected?.type === 'wall' && multiWalls.includes(selected.id))) setMultiWalls([])
  }, [selected, multiWalls])
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  // Stacked cabinets under one plan click → pick one (CabinetPickerMenu).
  const [cabPicker, setCabPicker] = useState<{ ids: string[]; sbIds?: string[]; x: number; y: number } | null>(null)
  const [cabPickHover, setCabPickHover] = useState<string | null>(null)
  const [deleteWallPending, setDeleteWallPending] = useState<string[] | null>(null)
  const [deleteCabsPending, setDeleteCabsPending] = useState<string[] | null>(null)
  const [splitCabId, setSplitCabId] = useState<string | null>(null)
  const [saveLibCabId, setSaveLibCabId] = useState<string | null>(null)
  const isAdmin = useIsAdmin()   // testers can't write the shared library
  const [replaceCabId, setReplaceCabId] = useState<string | null>(null)
  // Right-click → Insert list (library items offered beside a cabinet).
  // Only read when the menu opens, so a server render's empty list can't mismatch.
  const [insertFavs, setInsertFavs] = useState<InsertFavourite[]>(loadInsertFavourites)
  const [editInsertList, setEditInsertList] = useState(false)
  const [kickSettingsRunId, setKickSettingsRunId] = useState<string | null>(null)
  const [libRefresh, setLibRefresh] = useState(0)   // bump to reload the library palette
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2800)
    return () => clearTimeout(t)
  }, [toast])
  const [clipboard, setClipboard] = useState<CabinetInstance | null>(null)
  // Keyboard copy/cut buffer — holds one or many cabinets (separate from the
  // context-menu `clipboard`, which drives the click-to-place ghost paste).
  const [clipboardGroup, setClipboardGroup] = useState<CabinetInstance[]>([])
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [wallMenuOpen, setWallMenuOpen] = useState(false)
  const wallMenuOpenRef = useRef(false)
  wallMenuOpenRef.current = wallMenuOpen
  const [cabMenuOpen, setCabMenuOpen] = useState(false)
  const [drawHeight, setDrawHeight] = useState<number | null>(null)
  const [sidebarW, setSidebarW] = useState(192)
  // Phones (z_mobile/MOBILE-SPEC.md): sidebar becomes a drawer, panels a bottom sheet.
  const phone = useIsPhone()
  const [phoneSidebar, setPhoneSidebar] = useState(false)
  const [phonePanelHidden, setPhonePanelHidden] = useState(false)
  // Picking a tool or library item closes the drawer so the canvas is usable.
  const toolKey = `${mode}|${armedDef?.id ?? ''}`
  const [drawerToolKey, setDrawerToolKey] = useState(toolKey)
  if (toolKey !== drawerToolKey) { setDrawerToolKey(toolKey); setPhoneSidebar(false) }
  const [mouseWorld, setMouseWorld] = useState<Pt>({ x: 0, y: 0 })
  // Plan / elevation / 3D tab (and elevation wall + side) remembered per room in
  // localStorage, so a browser refresh reopens the same view. Section isn't
  // restored — its cut line isn't kept. Restored after mount (see below) since the
  // page is server-rendered.
  const [canvasView, setCanvasView] = useState<CanvasView>('plan')
  const [elevWallId, setElevWallId] = useState<string | null>(null)
  const [elevWallSide, setElevWallSide] = useState<'face' | 'back'>('face')
  const viewRestoredRef = useRef(false)
  useEffect(() => {
    if (!viewRestoredRef.current) return
    try {
      localStorage.setItem(`rhk.canvasView.${room.id}`, JSON.stringify({ view: canvasView, elevWallId, elevWallSide }))
    } catch { /* storage blocked */ }
  }, [room.id, canvasView, elevWallId, elevWallSide])
  // Display layer sets (z_display_layers spec): ONE active set drives plan,
  // elevation and 3D (each set carries per-view item settings). The choice is
  // remembered per user.
  const layerSetsApi = useLayerSets()
  const [layerSetPref, setLayerSetPref] = useState(() => getUserPrefs().layerSetId)
  const activeLayerSet = findLayerSet(layerSetsApi.sets, layerSetPref)
  function chooseLayerSet(id: string) {
    setLayerSetPref(id)
    setUserPrefs({ layerSetId: id })
  }
  const [showHiddenParts, setShowHiddenParts] = useState(() => getUserPrefs().showHiddenParts)
  const [aiOpen, setAiOpen] = useState(false)   // AI helper chat panel (z_ai_helper AI1)
  function toggleShowHiddenParts(v: boolean) {
    setShowHiddenParts(v)
    setUserPrefs({ showHiddenParts: v })
  }
  const [showLayerManager, setShowLayerManager] = useState(false)
  // Set being edited in the Layer Manager — previewed live on the canvas.
  const [layerPreview, setLayerPreview] = useState<LayerSet | null>(null)
  const shownLayerSet = layerPreview ?? activeLayerSet
  // Session layer overrides, never saved to the set (Layers ▸ Show grain match).
  const [layerOverrides, setLayerOverrides] = useState<Record<string, Partial<ItemSetting>>>({})
  const planLayers = useMemo(() => resolveLayerView(shownLayerSet, 'plan', layerOverrides),      [shownLayerSet, layerOverrides])
  const elevLayers = useMemo(() => resolveLayerView(shownLayerSet, 'elevation', layerOverrides), [shownLayerSet, layerOverrides])
  const layers3D   = useMemo(() => resolveLayerView(shownLayerSet, '3d'),        [shownLayerSet])
  const [jobModalTab, setJobModalTab]   = useState<JobPropertiesTab | null>(null)
  const [roomModalTab, setRoomModalTab] = useState<RoomPropertiesTab | null>(null)
  const [showObjectTree, setShowObjectTree] = useState(false)
  const [reportScope, setReportScope] = useState<ReportScope | null>(null)
  const [reportInitial, setReportInitial] = useState<ReportId | undefined>(undefined)
  const [editCabId, setEditCabId] = useState<string | null>(null)
  // Benchtop edit window (cabinet-editor style, Mark 2026-11-27) — the selected top.
  const [editBtId, setEditBtId] = useState<string | null>(null)
  const editBtIdRef = useRef<string | null>(null)
  editBtIdRef.current = editBtId
  const [viewFixtureId, setViewFixtureId] = useState<string | null>(null)
  const [editCabInitialView, setEditCabInitialView] = useState<'3d' | 'elevation' | 'joints'>('elevation')
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [benchtops, setBenchtops] = useState<BenchtopInstance[]>(initialBenchtops)
  const [splashbacks, setSplashbacks] = useState<SplashbackInstance[]>(initialSplashbacks ?? [])
  const [sbShapeId, setSbShapeId] = useState<string | null>(null)
  const [fixtures, setFixtures] = useState<RoomFixture[]>(initialFixtures ?? [])
  // CAD annotations (z_CAD_tool). F7 = CAD mode (mode 'cad'); authoring in useAnnotationTool.
  const [annotations, setAnnotations] = useState<RoomAnnotation[]>(initialAnnotations ?? [])
  // Offline queue (z_offline): changes still waiting on this device from an earlier visit
  // aren't on the server yet — lay them over what the page loaded, and send them.
  // Step 1b: the loaded versions are the clash check's baseline; the clash list is per room.
  const annotationsRef = useRef(annotations)
  useEffect(() => { annotationsRef.current = annotations }, [annotations])
  useEffect(() => {
    let live = true
    outbox.track('room_annotations', initialAnnotations ?? [])
    outbox.setLookup('room_annotations', id => annotationsRef.current.find(a => a.id === id) as unknown as Record<string, unknown> | undefined)
    void useClashes.getState().load(initRoom.id)
    void initOutbox().then(() => { if (live) setAnnotations(prev => applyPending(prev, 'room_annotations', initRoom.id)) })
    return () => { live = false; outbox.setLookup('room_annotations', null) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per room; initialAnnotations is that room's load
  }, [initRoom.id])
  const clashList = useClashes(st => st.list)
  const clashIds = useMemo(() => new Set(clashList.map(c => c.annotation_id)), [clashList])
  const planAnnotations = useMemo(() => annotations.filter(a => a.view === 'plan'), [annotations])
  // Named CAD layers (z_cad_layers): on/off, ByLayer colour and print are for the whole job.
  const [cadLayers, setCadLayers] = useState<CadLayer[]>(initialCadLayers ?? [])
  const cadLayerV = useMemo(() => cadLayerView(cadLayers), [cadLayers])
  // Offline step 2: keep this room's copy on the device current (and Take offline's warm-up).
  useRoomSnapshot({ project, room, walls, cabinets, benchtops, fixtures, annotations, cadLayers, splashbacks })
  // Current layer for new items, remembered per user per job; null / gone = General.
  const [cadLayerPick, setCadLayerPick] = useState<string | null>(() => getUserPrefs().cadLayerCurrent[initRoom.project_id] ?? null)
  const cadLayerCurrent = cadLayerPick && cadLayers.some(l => l.id === cadLayerPick && !l.is_default) ? cadLayerPick : null
  const setCadLayerCurrent = useCallback((id: string | null) => {
    setCadLayerPick(id)
    const all = { ...getUserPrefs().cadLayerCurrent }
    if (id) all[initRoom.project_id] = id; else delete all[initRoom.project_id]
    setUserPrefs({ cadLayerCurrent: all })
  }, [initRoom.project_id])
  const cadLayerOps = useCadLayerOps({ table: 'job_cad_layers', projectId: initRoom.project_id, layers: cadLayers, setLayers: setCadLayers, setAnnotations })
  const [showCadLayerManager, setShowCadLayerManager] = useState(false)
  const cadLayerColorOf = useCallback((id: string | null) => cadLayerV.color({ cad_layer_id: id }), [cadLayerV])
  const [sectionCut, setSectionCut] = useState<SectionCut | null>(null)
  // Cross section in elevation (z_section_view): cut x along the elevation + look direction; null = off.
  // A cut made on another wall re-centres on the current one.
  const [crossCut, setCrossCut] = useState<{ wallId: string; x: number; look: 1 | -1 } | null>(null)
  const [sectionDrag, setSectionDrag] = useState<{ offsetX: number; offsetY: number } | null>(null)
  // Plan reference grid (dots). Per-user, persisted to localStorage.
  const [planGrid, setPlanGridState] = useState<PlanGridPrefs>(() => getUserPrefs().planGrid)
  // Room 3D solid / wire (3D tab dropdown), remembered per user.
  const [room3DStyle, setRoom3DStyleState] = useState<ViewStyle>(() => getUserPrefs().room3DStyle)
  const [view3DMenuOpen, setView3DMenuOpen] = useState(false)
  // Phone tab bar: the ⋯ menu holding Layers / Show hidden parts / 3D style / light-dark.
  const [phoneMore, setPhoneMore] = useState(false)
  function setRoom3DStyle(v: ViewStyle) {
    setRoom3DStyleState(v)
    setUserPrefs({ room3DStyle: v })
  }
  useEffect(() => {
    if (!view3DMenuOpen) return
    const close = () => setView3DMenuOpen(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [view3DMenuOpen])
  // Snapping (shared by wall/benchtop/measure tools). Persisted to localStorage.
  const [snapSettings, setSnapSettingsState] = useState<SnapSettings>(() => getUserPrefs().snapSettings)
  const [snapResult, setSnapResult] = useState<SnapResult | null>(null)
  // Measure tool: click two snapped points to read off a distance.
  const [measureStart, setMeasureStart] = useState<Pt | null>(null)
  const [measureEnd, setMeasureEnd] = useState<Pt | null>(null)
  const [measureCursor, setMeasureCursor] = useState<Pt | null>(null)
  // Elevation-view measure + snap (parallel to plan; lives in elevation 2D space).
  const [elevSnapSettings, setElevSnapSettingsState] = useState<ElevSnapSettings>(() => getUserPrefs().elevSnapSettings)
  const [elevSnapResult, setElevSnapResult] = useState<ElevSnapResult | null>(null)
  const [elevMeasureStart, setElevMeasureStart]   = useState<Pt | null>(null)
  const [elevMeasureEnd, setElevMeasureEnd]       = useState<Pt | null>(null)
  const [elevMeasureCursor, setElevMeasureCursor] = useState<Pt | null>(null)
  const ctrlRef = useRef(false)

  const setPlanGrid = useCallback((next: PlanGridPrefs) => {
    setPlanGridState(next)
    setUserPrefs({ planGrid: next })
  }, [])
  const updateSnapSettings = useCallback((next: SnapSettings) => {
    setSnapSettingsState(next)
    setUserPrefs({ snapSettings: next })
  }, [])
  const updateElevSnapSettings = useCallback((next: ElevSnapSettings) => {
    setElevSnapSettingsState(next)
    setUserPrefs({ elevSnapSettings: next })
  }, [])

  const { captureSnapshot, handleUndo, handleRedo, wallsRef, cabinetsRef, canUndo, canRedo } =
    useCanvasHistory(walls, cabinets, benchtops, setWalls, setCabinets, setBenchtops, setSelected, fixtures, setFixtures, annotations, setAnnotations, splashbacks, setSplashbacks)

  const {
    resolvedParts, setResolvedParts,
    matColours, ebByMatId,
    applyInputColours, applyInputEdgebands,
  } = useMaterialColours(initialCabinets)

  // Opening the edit modal live re-resolves that cabinet: the page-load map
  // (dbLoadResolvedParts) rebuilds seam joints only from per-cabinet overrides —
  // construction-method joint defaults and slide hardware aren't reconstructable
  // there — so without this the modal's Top/Elevation/Side/3D under-report
  // drilling on untouched cabinets.
  useEffect(() => {
    if (!editCabId) return
    let cancelled = false
    dbResolveAndPersistCabinet(editCabId).then(resolved => {
      if (!cancelled && resolved) setResolvedParts(m => new Map(m).set(editCabId, resolved))
    })
    return () => { cancelled = true }
  }, [editCabId, setResolvedParts])

  // Per-view filtered copies of the resolved map for the room drawings — parts the
  // user hid for that view (z_display_layers/PART-HIDE-SPEC.md) are stripped. The
  // raw map is kept for the edit modal, which always shows every part.
  const planResolvedParts = useMemo(() => filterHiddenMap(resolvedParts, 'plan', showHiddenParts), [resolvedParts, showHiddenParts])
  const elevResolvedParts = useMemo(() => filterHiddenMap(resolvedParts, 'elevation', showHiddenParts), [resolvedParts, showHiddenParts])
  const crossWall = canvasView === 'elevation' && crossCut ? walls.find(w => w.id === elevWallId) ?? null : null
  const crossX = crossWall && crossCut
    ? (crossCut.wallId === crossWall.id && crossCut.x >= 0 ? Math.min(crossCut.x, crossWall.length) : crossWall.length / 2)
    : null
  const setCrossX = (x: number) => setCrossCut(c => c && elevWallId ? { ...c, wallId: elevWallId, x } : c)
  // Right-column slot the elevation is portalled into while the section fills the canvas.
  const [xsecSlot, setXsecSlot] = useState<HTMLDivElement | null>(null)
  const inXsecSlot = (el: React.ReactNode) => crossWall && xsecSlot ? createPortal(el, xsecSlot) : el
  const resolvedParts3D   = useMemo(() => filterHiddenMap(resolvedParts, '3d', showHiddenParts), [resolvedParts, showHiddenParts])

  const svgRef = useRef<SVGSVGElement>(null)
  // Retained 3D camera state — survives the Room3DScene unmount when switching to
  // elevation/plan, so returning to 3D restores the last view instead of resetting.
  const camera3DStateRef = useRef<Camera3DState | null>(null)
  // Incrementing signal drives the "Reset view" button — snaps 3D back to default.
  const [reset3DSignal, setReset3DSignal] = useState(0)
  // z_html_export H1: download the room as a self-contained 3D HTML viewer.
  // The export is taken solid (the viewer has its own Wire button) with nothing
  // selected, then the view goes back to how it was.
  // H5/H6: the button is a menu: HTML file (offline, any browser), Apple USDZ
  // (Quick Look / AR on Mac + iPhone), or a share link (copied to the clipboard).
  const [exporting3D, setExporting3D] = useState(false)
  // 2026-11-24: lives under Menu › Room › Export 3D… (a dialog, so phones get it too).
  // From plan / elevation it opens the 3D view first. A share link is shown in the
  // dialog with Copy / Share buttons: after the upload the tap that started it is too
  // old for iOS to allow a clipboard write.
  const [export3DOpen, setExport3DOpen] = useState(false)
  const [export3DLink, setExport3DLink] = useState<{ url: string; copied: boolean } | null>(null)
  async function exportRoom3D(kind: 'html' | 'usdz' | 'link') {
    if (exporting3D) return
    setExporting3D(true)
    const wasWire = room3DStyle === 'wire'
    const prevSel = selected
    let glb: Uint8Array
    try {
      if (!room3dScene.current) {
        switchView('3d')
        const t0 = Date.now()
        while (!room3dScene.current && Date.now() - t0 < 15000) await new Promise(r => setTimeout(r, 100))
        if (!room3dScene.current) throw new Error('the 3D view did not open')
        // A fresh scene: give slab photos and fixture models time to load.
        await new Promise(r => setTimeout(r, 2000))
      }
      if (wasWire) setRoom3DStyleState('solid')
      setSelected(null)
      await new Promise(r => setTimeout(r, 400))
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
      const scene = room3dScene.current
      if (!scene) throw new Error('3D view closed')
      glb = await sceneToGlb(scene)
    } catch (e) {
      setToast(`3D export failed: ${e instanceof Error ? e.message : String(e)}`)
      if (wasWire) setRoom3DStyleState('wire')
      if (prevSel) setSelected(prevSel)
      setExporting3D(false)
      return
    }
    // The scene is captured: put the app's view back before the slower steps.
    if (wasWire) setRoom3DStyleState('wire')
    if (prevSel) setSelected(prevSel)
    const job = project?.name ?? 'Job'
    const mb = (n: number) => (n / 1048576).toFixed(1)
    try {
      if (kind === 'html') {
        const html = await buildViewerHtml({
          title: `${room.name} 3D`, heading: job, sub: room.name,
          glbBase64: toBase64(glb), view: camera3DStateRef.current,
        })
        const file = exportFileName(job, room.name)
        downloadText(file, html)
        useTutorial.getState().emit('export_3d_html')
        setToast(`Saved ${file} (${mb(html.length)} MB)`)
        setExport3DOpen(false)
      } else if (kind === 'usdz') {
        const usdz = await glbToUsdz(glb)
        const file = exportFileName(job, room.name, 'usdz')
        downloadBlob(file, usdz as BlobPart, 'model/vnd.usdz+zip')
        useTutorial.getState().emit('export_3d_usdz')
        setToast(`Saved ${file} (${mb(usdz.byteLength)} MB): opens on a Mac / iPhone with a double-click`)
        setExport3DOpen(false)
      } else {
        let usdz: Uint8Array | null = null
        try { usdz = await glbToUsdz(glb) } catch (e) { console.warn('share link: USDZ skipped', e) }
        const path = await uploadShare(supabase, room.id, glb, usdz, {
          title: `${room.name} 3D`, heading: job, sub: room.name, view: camera3DStateRef.current,
        })
        const url = `${location.origin}${path}`
        let copied = false
        try { await navigator.clipboard.writeText(url); copied = true } catch { /* clipboard blocked */ }
        useTutorial.getState().emit('export_3d_link')
        if (copied) setToast('Share link copied')
        setExport3DLink({ url, copied })
        setExport3DOpen(true)
      }
    } catch (e) {
      setToast(`3D export failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setExporting3D(false)
    }
  }
  const panRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null)
  const cabDragRef = useRef<{ cabId: string; assemblyClass: AssemblyClass; wall: Wall; cabDX: number; dragOffset: number } | null>(null)
  const cabDragOriginRef = useRef<Pt | null>(null)
  const spaceRef = useRef(false)
  const shiftRef = useRef(false)
  const placingRef = useRef(false)
  const sidebarResizeRef = useRef<{ startX: number; startW: number } | null>(null)
  const marqueeStartRef = useRef<Pt | null>(null)
  // Dragging the selected wall(s): everything sitting on them (cabinets, the
  // benchtops anchored to them, wall fixtures) moves by the same delta.
  // `base` holds the pre-drag copies so each move re-applies from the start.
  const wallDragRef = useRef<{
    ids: string[]; start: Pt; startPx: Pt; active: boolean; clickedId: string
    base: { walls: Wall[]; cabs: CabinetInstance[]; bts: BenchtopInstance[]; fxs: RoomFixture[] }
  } | null>(null)
  type WallDrag = NonNullable<typeof wallDragRef.current>
  // Wall end grabber: click a selected wall's start / end dot to pick it up, the
  // end follows the cursor, click again to drop (Esc / right-click = cancel).
  // Joined walls follow live (same joint propagation as typed Start / End edits).
  const wallEndDragRef = useRef<{
    id: string; end: 'start' | 'end'; base: Wall; pre: Wall[]; active: boolean
    u?: Partial<Wall>; propagated?: { id: string; update: Partial<Wall> }[]
  } | null>(null)
  const [wallEndFollowing, setWallEndFollowing] = useState(false)
  // Thin dashed alignment lines shown while a wall end snaps to another wall.
  const [alignGuides, setAlignGuides] = useState<{ a: Pt; b: Pt }[]>([])
  // A drop that pulled walls off walls joined to them waits here for the user's choice.
  const [wallDetach, setWallDetach] = useState<{ d: WallDrag; dx: number; dy: number; pre: Wall[]; neighbours: DetachedNeighbour[]; canStretch: boolean } | null>(null)
  // Tracks whether a pointerdown actually fired on the SVG — guards against phantom
  // pointerup events that arrive when Next.js mounts the canvas mid-navigation-click.
  const svgPointerDownRef = useRef(false)
  // Set to true when pointerDown starts the draw (so the matching pointerUp doesn't finish it).
  const drawStartedThisDownRef = useRef(false)
  const drawingPanelRef = useRef<DrawingPanelHandle>(null)
  // Wall / island before the first click: typed start X / Y (Tab → WallStartPanel).
  const wallStartPanelRef = useRef<WallStartPanelHandle>(null)
  const wallStartRef = useRef<WallStart>({})
  const wallHoverRef = useRef<Pt | null>(null)
  const btDrawPanelRef = useRef<BenchtopDrawPanelHandle>(null)
  const roomSwitcherRef = useRef<RoomSwitcherHandle>(null)

  const btCatalog = useBenchtopCatalog(room, project)
  // Splashbacks (z_splashback S2): materials + CRUD.
  const sbk = useSplashbacks({
    room, project, splashbacks, setSplashbacks, benchtops,
    btRowsFor: btCatalog.scheduleRowsFor, captureSnapshot, setSelected,
  })
  // Cabinet plan frames for fixture links + overlap warnings (z_fixtures P4).
  const cabPlans = useMemo(() => cabinetPlans(cabinets, walls, centroid(walls)), [cabinets, walls])
  const fx = useFixtureInteraction({
    room, walls, fixtures, setFixtures, mode, setMode, selected, setSelected, captureSnapshot,
    benchTopAt: p => { const b = benchtopAt(benchtops, p); return b ? btInfo(b).topZ : null },
    linkAt: f => linkFor(f, cabPlans),
    clearOf: (s, body) => {
      const wall = walls.find(w => w.id === s.wall_id)
      if (!wall) return s
      // Everything solid on that wall face: cabinets (any wall — corners reach in) + other appliances.
      const items = [
        ...cabPlans.filter(p => !p.cab.is_kick_assembly).map(p => {
          const z0 = cabBottomZ(p.cab, room, p.wall)
          return { pts: p.pts, z0, z1: z0 + p.cab.dy }
        }),
        ...solidFixtures(fixtures, body.id).map(f => ({ pts: fixtureCorners(f), z0: Number(f.z) || 0, z1: (Number(f.z) || 0) + Number(f.height) })),
      ]
      const cx = centroid(walls)
      const face = wallFrame(wall, 'face', cx)
      const fp = { x: s.x, y: s.y, rotation: s.rotation, width: body.width, depth: body.depth }
      const side = offOf(face, fixtureCenter(fp)) >= 0 ? 'face' as const : 'back' as const
      // Its own band off the wall — a sink pulled forward clears what sits behind it.
      const sf = wallFrame(wall, side, cx)
      const offs = fixtureCorners(fp).map(p => offOf(sf, p))
      const occ = bandOccupancy(items, wall, side, cx, body.z, body.z + body.height, Math.max(...offs), Math.max(0, Math.min(...offs)))
      return slideClear(s, body.width, body.depth, wall, cx, occ, findFreeSlot)
    },
    onDropped: (f, cursorZ) => { void seatInOpening(f, cursorZ) },
  })

  // An appliance dropped on a cabinet with an open face cell (oven into a tower /
  // UBO opening) seats in it like cabinet contents (z_ubo U4): centred, on the
  // cell bottom, front on the face plane, re-seated on every resolve. The page-load
  // resolve map has no open cells, so resolve the cabinet once when it's missing.
  // No undo step of its own — the drop already took one.
  async function seatInOpening(f: RoomFixture, cursorZ?: number) {
    if (!f.cabinet_id || f.category === 'opening' || sitsOnCabinets(f)) return
    const plan = cabPlans.find(p => p.cab.id === f.cabinet_id)
    if (!plan) return
    let rc = resolvedParts.get(plan.cab.id)
    if (!rc?.open_zones) {
      const fresh = await dbResolveAndPersistCabinet(plan.cab.id)
      if (!fresh) return
      setResolvedParts(m => new Map(m).set(plan.cab.id, fresh))
      rc = fresh
    }
    const bottom = cabBottomZ(plan.cab, room, plan.wall)
    const zone = pickOpenZone(rc.open_zones, { width: f.width, height: f.height }, cursorZ != null ? cursorZ - bottom : undefined)
    const seat = zone && zoneSeat(rc, plan.cab, plan, zone, f.depth)
    if (!seat) return
    const patch: Partial<RoomFixture> = {
      ...linkedPose(seat, plan, f.width, f.depth), ...seat,
      cabinet_id: plan.cab.id, z: Math.round((bottom + seat.link_zone.y) * 10) / 10,
    }
    setFixtures(xs => xs.map(x => x.id === f.id ? { ...x, ...patch } : x))
    const { error } = await supabase.from('room_fixtures').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', f.id)
    if (error) console.error('seatInOpening', error)
  }
  const fixtureClashMap = useMemo(() => fixtureClashes(fixtures, cabPlans, room), [fixtures, cabPlans, room])
  const fixtureClashIds = useMemo(() => new Set(fixtureClashMap.keys()), [fixtureClashMap])
  // Doors / windows (P5) split the walls they sit in.
  // The one being carried (Move) leaves its old gap closed.
  const movingFixtureId = mode === 'place_fixture' && fx.carry?.kind === 'move' ? fx.carry.id : null
  const wallOpenings = useMemo(() => openingSpans(fixtures.filter(f => f.id !== movingFixtureId), walls, centroid(walls)),
    [fixtures, walls, movingFixtureId])
  // Free-standing appliances in the plan dimension rows (the canvas gates them by layer).
  const wallFixtureSpans = useMemo(() => {
    const rc = centroid(walls), list = fixtures.filter(f => f.id !== movingFixtureId)
    return new Map(walls.map(w => [w.id, fixtureChainSpans(list, w, rc)]))
  }, [fixtures, walls, movingFixtureId])
  // Linked fixtures go with their cabinet (P4). Watching the cabinets covers every
  // way one moves (drag, resize, panels, elevation, wall drag, undo). State follows
  // live; the DB write waits until the cabinets settle. No undo snapshot here — the
  // cabinet change already took one holding the fixtures' old poses.
  const fixtureFollowRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; pending: Map<string, Partial<RoomFixture>> }>({ timer: null, pending: new Map() })
  useEffect(() => {
    // Cabinet contents (z_ubo U4) re-seat in their open cell first — link + height
    // from the cabinet's latest resolve — so followLinks places them from the new link.
    const seats = zoneFollow(fixtures, cabPlans, resolvedParts, room)
    const seatMap = new Map(seats.map(s => [s.id, s.patch]))
    const seated = seats.length ? fixtures.map(f => seatMap.has(f.id) ? { ...f, ...seatMap.get(f.id)! } : f) : fixtures
    // + doors / windows re-seated in a wall that moved or changed thickness (P5).
    const moves: { id: string; patch: Partial<RoomFixture> }[] = [...seats, ...followLinks(seated, cabPlans), ...refitOpenings(fixtures, walls, centroid(walls))]
    // Locked mates go with whichever member moved — unless they follow a cabinet of their own.
    if (moves.length) {
      const moved = new Map<string, Partial<RoomFixture>>()
      for (const m of moves) moved.set(m.id, { ...moved.get(m.id), ...m.patch })
      for (const [id, patch] of groupFollow(fixtures, moved, m => !!m.cabinet_id)) moves.push({ id, patch })
    }
    // A deleted cabinet clears the link in the DB (on delete set null); mirror it locally.
    // Its contents (zone-seated fixtures) go with it — undo restores both from the snapshot.
    const cabIds = new Set(cabinets.map(c => c.id))
    const orphans = fixtures.filter(f => f.cabinet_id && !cabIds.has(f.cabinet_id))
    const gone = new Set(orphans.filter(f => f.link_zone).map(f => f.id))
    if (!moves.length && !orphans.length) return
    const patch = new Map<string, Partial<RoomFixture>>()
    for (const m of moves) if (!gone.has(m.id)) patch.set(m.id, { ...patch.get(m.id), ...m.patch })
    for (const f of orphans) if (!gone.has(f.id)) patch.set(f.id, { cabinet_id: null, link_x: 0, link_z: 0, link_rot: 0 })
    if (gone.size) void supabase.from('room_fixtures').delete().in('id', [...gone])
    // Syncing derived poses after a cabinet change; settles in one pass (followLinks → []).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFixtures(xs => xs.filter(x => !gone.has(x.id)).map(x => patch.has(x.id) ? { ...x, ...patch.get(x.id)! } : x))
    if (!moves.length) return
    const q = fixtureFollowRef.current
    for (const m of moves) if (!gone.has(m.id)) q.pending.set(m.id, { ...q.pending.get(m.id), ...m.patch })
    if (q.timer) clearTimeout(q.timer)
    q.timer = setTimeout(flushFixtureFollow, 400)
  }, [cabPlans, cabinets, fixtures, walls, resolvedParts, room])
  // Clearances of the selected fixture (plan): gaps to cabinets / appliances at its
  // height and to the walls; doors / windows to the wall ends and other openings.
  const selFixtureId = selected?.type === 'fixture' ? selected.id : null
  const fixtureClearance = useMemo(() => {
    const f = selFixtureId ? fixtures.find(x => x.id === selFixtureId) : undefined
    if (!f) return null
    const cx = centroid(walls)
    const wallPolys = f.category === 'opening' ? [] : walls.map(w => wallMitreCorners(w, walls, cx)).filter(p => p.length >= 3)
    const obstacles = [...stretchObstacles(f, cabPlans, fixtures, room), ...wallPolys]
    return { id: f.id, c: fixtureClearances(f, walls, cx, obstacles) }
  }, [selFixtureId, fixtures, walls, cabPlans, room])

  // Grab a fixture edge handle (plan or elevation) — P7.
  function startFixtureStretch(id: string, side: StretchSide, step = 1) {
    const f = fixtures.find(x => x.id === id)
    if (!f) return
    setCabResize(null); setContextMenu(null)
    fx.startStretch(id, side, stretchObstacles(f, cabPlans, fixtures, room), step)
  }
  function flushFixtureFollow() {
    const q = fixtureFollowRef.current
    if (q.timer) clearTimeout(q.timer)
    q.timer = null
    const batch = [...q.pending]
    q.pending.clear()
    for (const [id, u] of batch) {
      void supabase.from('room_fixtures').update({ ...u, updated_at: new Date().toISOString() }).eq('id', id)
        .then(({ error }) => { if (error) console.error(error) })
    }
  }
  useEffect(() => () => flushFixtureFollow(), [])
  // Benchtops as drawn: own cutouts + sink / cooktop cutouts from the fixtures on
  // them (z_fixtures P3). Render-only — state and saves keep the stored outline.
  const benchtopsDrawn = useMemo(() => benchtops.map(b => withFixtureCutouts(b, fixtures)), [benchtops, fixtures])
  const bt = useBenchtopInteraction({
    room, walls, cabinets,
    benchtops, setBenchtops,
    mode, zoom: view.zoom,
    svgRef, svgPointerDownRef, ctrlRef, shiftRef,
    selected,
    setSelected, setContextMenu, setMode,
    captureSnapshot,
    snapSettings, setSnapResult,
    resolvedParts: planResolvedParts,
    defaultJoinType: b => btCatalog.methodFor(b)?.default_join_type ?? 'butt',
    onOpenEdit: id => { setContextMenu(null); setSelected({ type: 'benchtop', id }); setEditBtId(id) },
  })
  const benchtopMenuOpenRef = useRef(false)
  benchtopMenuOpenRef.current = bt.benchtopMenuOpen

  // Tutorial mode (z_tutorial): feed the drawing in so lesson steps tick themselves off.
  const tutorialOn = useTutorial(s => s.enabled)
  const pickedTops = bt.btMulti.length, joinDialogOpen = bt.joinDialogIds !== null
  useEffect(() => {
    if (tutorialOn) useTutorial.getState().setCtx({
      mode, view: canvasView, walls, cabinets, benchtops, fixtures, selected,
      cabEditorOpen: editCabId !== null, pickedTops, joinDialogOpen, kickSettingsOpen: kickSettingsRunId !== null,
    })
  }, [tutorialOn, mode, canvasView, walls, cabinets, benchtops, fixtures, selected, editCabId, pickedTops, joinDialogOpen, kickSettingsRunId])

  // F4 Benchtop mode owns selection: entering it drops a cabinet / wall
  // selection, leaving it drops a benchtop one (adjusted during render, so no
  // stale panel flashes). The cabinets selected on the way in are kept as the
  // footprint for F4 → Draw in Shape Editor.
  const [selModeSide, setSelModeSide] = useState(isBenchtopMode(mode))
  const [btSeedCabIds, setBtSeedCabIds] = useState<string[]>([])
  if (selModeSide !== isBenchtopMode(mode)) {
    const bm = isBenchtopMode(mode)
    setSelModeSide(bm)
    setBtSeedCabIds(bm ? [...new Set([...multiSelect, ...(selected?.type === 'cabinet' ? [selected.id] : [])])] : [])
    if (selected && (selected.type === 'benchtop') !== bm) setSelected(null)
    if (bm && multiSelect.length) setMultiSelect([])
  }


  // Benchtop height + thickness for elevation / 3D (Phase 3b, P-g): a top SITS ON
  // the base cabinets — its underside is the base-height cascade (room → job →
  // shop) unless the top overrides it; the surface is that + its thickness.
  const btBaseHeight = resolveClassDims('base', { room, project, shop: shopDims }).dy
  const btInfo = (b: BenchtopInstance) => {
    const thick = btCatalog.thicknessFor(b)
    return { topZ: (b.height_mm ?? btBaseHeight) + thick.total, thick, defaultProfileId: btCatalog.defaultProfileIdFor(b), color: btCatalog.colourFor(b), texture: btCatalog.textureFor(b) }
  }
  // Edit edges (Phase 7b): the editing top's default tape + profile lookup, for painting.
  const edgeEditBt = bt.edgeEdit ? benchtops.find(b => b.id === bt.edgeEdit!.btId) ?? null : null
  const btEdgeAux = edgeEditBt ? {
    defaultTape: btCatalog.tapeContextFor(edgeEditBt).defaultTape,
    profileOf: (s: BenchtopSegment) => {
      const pid = effectiveProfileId(s, btCatalog.defaultProfileIdFor(edgeEditBt))
      return pid ? btCatalog.profileById[pid] : undefined
    },
  } : null
  // Right-click → Edit edges (or the panel button). The tape chip starts on the
  // schedule tape, else the first tape already on the top.
  const startEdgeEdit = (id: string) => {
    const b = benchtops.find(x => x.id === id)
    if (!b) return
    if (canvasView !== 'plan') switchView('plan')
    const ctx = btCatalog.tapeContextFor(b)
    const def = btCatalog.defaultProfileIdFor(b)
    const firstTape = btSegments(b).map(s => {
      const pid = effectiveProfileId(s, def)
      return edgeTape(s, pid ? btCatalog.profileById[pid] : undefined, ctx.defaultTape)
    }).find((t): t is string => !!t) ?? null
    bt.startEdgeEdit(id, 'profile', ctx.defaultTape ?? firstTape)
  }

  // Waterfall legs block cabinets (place / move / stretch) like another unit would.
  const wfLegs = waterfallLegs(benchtops, btInfo, btCatalog.profileById)
  // So do cabinets on other walls that reach into this wall's floor space (a
  // corner unit's depth, an L corner's return leg) — by their real outline.
  const wfOcc = (w: Wall, side: 'face' | 'back', mover: { id?: string; assembly_class: string; dy: number; dz?: number }) => [
    ...waterfallOccupancy(wfLegs, w, side, centroid(walls), room, mover),
    ...crossWallCabinetOccupancy(cabinets, walls, w, side, centroid(walls), room, mover),
    ...fixtureOccupancy(fixtures, w, side, centroid(walls), room, mover),
  ]

  // F4 → Draw in Shape Editor. Starting outline = the selected base cabinets'
  // plan outlines merged, fronts (angled facets too) pushed out by the front
  // overhang — 40 with handles, 25 with finger pulls (z_cabinet_shape 4c).
  // Falls back to their bbox, else 1200 × 600 at the middle of the view.
  async function drawBenchtopInShapeEditor() {
    const ids = new Set([...multiSelect, ...(selected?.type === 'cabinet' ? [selected.id] : []), ...btSeedCabIds])
    const cx = centroid(walls)
    const picked = cabinets.filter(c => ids.has(c.id))
    const bases = picked.filter(c => !c.is_kick_assembly && (c.assembly_class === 'base' || c.assembly_class === 'base_corner'))
    const under = (bases.length ? bases : picked).flatMap(c => {
      const w = walls.find(x => x.id === c.wall_id)
      return w ? [{ cab: c, wall: w, perp: cabWallPerp(c, w, wallInwardNormal(w, cx)) }] : []
    })
    if (under.length) {
      const oh = btFrontOverhang(await loadRoomHandleSchedule(room.id, project?.id).catch(() => ({})))
      const segs = benchtopSeedFromCabinets(under, oh)
      if (segs) {
        setMultiSelect([])
        bt.openNewInShapeEditor(segs)
        return
      }
    }
    const pts = under.flatMap(u => cabinetCorners(u.cab, u.wall, cx))
    let seed: Pt[]
    if (pts.length) {
      const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x))
      const y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y))
      seed = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
    } else {
      const c = { x: (svgSize.w / 2 - view.panX) / view.zoom, y: (svgSize.h / 2 - view.panY) / view.zoom }
      seed = [{ x: c.x - 600, y: c.y - 300 }, { x: c.x + 600, y: c.y - 300 }, { x: c.x + 600, y: c.y + 300 }, { x: c.x - 600, y: c.y + 300 }]
    }
    setMultiSelect([])
    bt.openNewInShapeEditor(seed)
  }

  // F4 → Auto-build tops (Phase 8): over the selected base cabinets, else the
  // whole room; front overhang defaults from the handle schedule.
  const [autoBuild, setAutoBuild] = useState<{ cabIds: string[]; front: number } | null>(null)
  // A new top has no method / schedule of its own: the room → job → shop default.
  const NEW_TOP = { benchtop_build_method_id: null, benchtop_schedule_id: null } as unknown as BenchtopInstance
  async function openAutoBuild() {
    const ids = new Set([...multiSelect, ...(selected?.type === 'cabinet' ? [selected.id] : []), ...btSeedCabIds])
    const cabIds = cabinets.filter(c => ids.has(c.id) && (c.assembly_class === 'base' || c.assembly_class === 'base_corner')).map(c => c.id)
    const front = btFrontOverhang(await loadRoomHandleSchedule(room.id, project?.id).catch(() => ({})))
    setMultiSelect([])
    if (!isBenchtopMode(mode)) setMode('benchtop_select')
    setAutoBuild({ cabIds, front })
    useTutorial.getState().emit('bt_autobuild_open')   // tutorial auto_tops
  }

  // F4 → Auto-build splashbacks (z_splashback S4): one piece per wall face a top
  // sits against, listed for ticking; walls already drawn are skipped.
  const [sbAuto, setSbAuto] = useState<AutoSbPiece[] | null>(null)
  function openSplashbackAutoBuild() {
    const stub = (wall_id: string, wall_side: 'face' | 'back') =>
      ({ id: '', room_id: room.id, label: null, wall_id, wall_side, segments: [], cutouts: [], offset_mm: 0, thickness_mm: null,
        opening_reveal_mm: 0, splashback_schedule_id: null, notes: null }) as unknown as SplashbackInstance
    setSbAuto(autoBuildSplashbacks({
      walls, room, cabinets, fixtures, benchtops, existing: splashbacks,
      topZ: b => btInfo(b).topZ,
      thickFor: (w, s) => sbk.infoFor(stub(w, s)).thick,
      thickOf: s => sbk.infoFor(s).thick,
    }))
    setMultiSelect([])
  }

  // ── Coordinate helpers ────────────────────────────────────────────────────

  const toWorld = useCallback((svgX: number, svgY: number): Pt => ({
    x: (svgX - view.panX) / view.zoom,
    y: (svgY - view.panY) / view.zoom,
  }), [view])

  function svgCoords(e: React.PointerEvent | PointerEvent | MouseEvent): Pt {
    const r = svgRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  // ── CAD annotations (F7, z_CAD_tool A2) ──
  const annotScale = room.annotation_scale ?? 20
  function enterCad() {
    setMode('cad'); setSelected(null); setMultiSelect([]); setContextMenu(null)
    setArmedDef(null); setArmedDraft(null); setDrawStart(null); setPlaceGhost(null)
    if (canvasView !== 'plan' && canvasView !== 'elevation') switchView('plan')
    // The CAD tools open in the sidebar under the CAD button: fold the other menus away.
    setWallMenuOpen(false); setCabMenuOpen(false); bt.setBenchtopMenuOpen(false); fx.setMenuOpen(false)
  }
  // Which drawing CAD works on (z_CAD_tool A6): the plan, or the elevation's wall + side.
  // Elevation notes: x along the elevation, y down from the floor (src/lib/annotations/owner.ts).
  const cadElevWall = canvasView === 'elevation' ? walls.find(w => w.id === elevWallId) ?? null : null
  const cadElevRoomH = cadElevWall ? (cadElevWall.height ?? room.room_dy ?? 2400) : 0
  const cadElevWallId = cadElevWall?.id ?? null
  const cadOwner = useMemo(() => cadElevWallId ? elevationOwner(cadElevWallId, elevWallSide) : PLAN_OWNER, [cadElevWallId, elevWallSide])
  const cadFrame = useMemo(() => cadElevWallId ? elevationAnnotFrame(cadElevRoomH) : IDENTITY_FRAME, [cadElevWallId, cadElevRoomH])
  const viewAnnotations = useMemo(() => annotations.filter(a => ownedBy(a, cadOwner)), [annotations, cadOwner])
  // Off CAD layers: not drawn, not snapped to, not selectable.
  const shownViewAnnotations = useMemo(() => viewAnnotations.filter(a => cadLayerV.show(a)), [viewAnnotations, cadLayerV])
  // The elevation svg's own pan / zoom (reported up) — CAD maps clicks with it.
  const [elevView, setElevView] = useState({ panX: 80, panY: 60, zoom: 1 })
  const elevSvgRef = useRef<SVGSVGElement | null>(null)
  const cadZoom = cadElevWallId ? elevView.zoom : view.zoom
  // CAD object snaps (B2): targets rebuilt when the room changes; toggles are a user pref.
  const [cadSnapSettings, setCadSnapSettingsState] = useState<CadSnapSettings>(() => getUserPrefs().cadSnap)
  const setCadSnapSettings = (s: CadSnapSettings) => { setCadSnapSettingsState(s); setUserPrefs({ cadSnap: s }) }
  // Room targets and note targets cached apart: dragging a note changes the notes every
  // move, and shouldn't rebuild every wall and cabinet.
  // Elevation room targets (A6b) come from ElevationSVG, which owns the part rects —
  // kept in a ref (read per move), so handing them over never re-renders the canvas.
  const cadSnapPlan = useMemo(() => mode !== 'cad' || canvasView !== 'plan' ? EMPTY_SNAP_GEOMETRY : planSnapGeometry({
    walls, cabinets, resolved: planResolvedParts, fixtures, benchtops, annotations: [], paperToFrame: annotScale,
    show: item => planLayers.show(item),
  }), [mode, canvasView, walls, cabinets, planResolvedParts, fixtures, benchtops, annotScale, planLayers])
  const cadSnapElevRef = useRef<SnapGeometry>(EMPTY_SNAP_GEOMETRY)
  const setCadSnapElev = useCallback((g: SnapGeometry) => { cadSnapElevRef.current = g }, [])
  const cadSnapNotes = useMemo(() => mode !== 'cad' ? EMPTY_SNAP_GEOMETRY : planSnapGeometry({
    walls: [], cabinets: [], fixtures: [], benchtops: [], annotations: shownViewAnnotations, paperToFrame: annotScale,
  }), [mode, shownViewAnnotations, annotScale])
  const cad = useAnnotationTool({
    room, annotations, setAnnotations, captureSnapshot, owner: cadOwner, frame: cadFrame, paper: annotScale, zoom: cadZoom,
    selectable: cadLayerV.show, layerId: cadLayerCurrent, layerColorOf: cadLayerColorOf,
    // The Cabinet Edit modal has its own CAD (z_item_cad): the canvas's stands down under it.
    active: mode === 'cad' && (canvasView === 'plan' || !!cadElevWallId) && !editCabId,
    toWorld: e => {
      if (cadElevWallId) {   // elevation svg: translate(pan) scale(zoom)
        const r = elevSvgRef.current!.getBoundingClientRect()
        return { x: (e.clientX - r.left - elevView.panX) / elevView.zoom, y: (e.clientY - r.top - elevView.panY) / elevView.zoom }
      }
      const r = svgRef.current!.getBoundingClientRect(); return toWorld(e.clientX - r.left, e.clientY - r.top)
    },
    snap: (p, prev, exclude, own) => {
      const room = cadElevWallId ? cadSnapElevRef.current : cadSnapPlan
      return cadSnap(p, own ? [room, cadSnapNotes, own] : [room, cadSnapNotes], cadSnapSettings, SNAP_PX / cadZoom, prev, exclude)
    },
    enterCad, exitCad: () => setMode('select'),
  })
  // A layer turned off drops its items out of the selection (z_cad_layers).
  const { selectedIds: cadSel, setSelectedIds: setCadSel } = cad
  useEffect(() => {
    const gone = annotations.filter(a => cadSel.has(a.id) && !cadLayerV.show(a))
    if (gone.length) setCadSel(new Set([...cadSel].filter(id => !gone.some(g => g.id === id))))
  }, [cadLayerV, annotations, cadSel, setCadSel])
  /** The CAD notes layer for the drawing on show (plan canvas, or the elevation's wall
   *  side): click sheet, notes, preview, live sizes, snap marker, marquee / text box ghost.
   *  Everything is in frame mm, mapped through cadFrame (identity on the plan). */
  function cadLayer(layers: LayerView) {
    const z = cadZoom, gh = cad.ghost && { a: mapPt(cadFrame, cad.ghost.a), b: mapPt(cadFrame, cad.ghost.b) }
    return <g>
      {/* CAD mode: an invisible sheet over the drawing takes the clicks (tools / marquee). */}
      {mode === 'cad' && (
        <rect x={-1e7} y={-1e7} width={2e7} height={2e7} fill="transparent"
          style={{ pointerEvents: 'all', cursor: cad.tool === 'select' ? 'default' : cad.tool === 'erase' ? 'none' : 'crosshair', touchAction: cad.tool === 'erase' ? 'none' : undefined }}
          onPointerDown={cad.onCaptureDown} onPointerMove={cad.onCaptureMove}
          onDoubleClick={cad.onCaptureDouble} onContextMenu={cad.onCaptureMenu} />
      )}
      <AnnotationLayer annotations={withFieldsFilled(cad.withEditing(viewAnnotations), cadFields)} frame={cadFrame} paper={annotScale} layers={layers} cadLayers={cadLayerV} hairline={cad.hairline} centreMarks={mode === 'cad'}
        clashIds={clashIds}
        edit={{ ...cad.editProps, hittable: cad.editProps.hittable && mode === 'cad' }} />
      {cad.drawPreview && (
        <AnnotationLayer annotations={[cad.drawPreview]} frame={cadFrame} paper={annotScale} cadLayers={cadLayerV} hairline={cad.hairline} />
      )}
      <CadMeasureOverlay live={cad.liveMeasure} frame={cadFrame} zoom={z}
        selected={mode === 'cad' && !cad.editing && cad.selected.length === 1 ? cad.selected[0] : null} />
      {cad.snapHit && <CadSnapMarker pt={mapPt(cadFrame, cad.snapHit.pt)} kind={cad.snapHit.kind} size={9 / z} />}
      {mode === 'cad' && cad.eraser && (() => {   // ER1: the eraser ring
        const c = mapPt(cadFrame, cad.eraser.at)
        return <circle cx={c.x} cy={c.y} r={cad.eraser.r * cadFrame.s} fill="rgba(244,63,94,0.12)" stroke="#f43f5e"
          strokeWidth={1 / z} style={{ pointerEvents: 'none' }} />
      })()}
      {gh && cad.ghost && (
        <rect x={Math.min(gh.a.x, gh.b.x)} y={Math.min(gh.a.y, gh.b.y)}
          width={Math.abs(gh.b.x - gh.a.x)} height={Math.abs(gh.b.y - gh.a.y)}
          fill={cad.ghost.kind === 'marquee' ? 'rgba(56,189,248,0.08)' : 'none'} stroke="#38bdf8"
          strokeWidth={1 / z} strokeDasharray={`${5 / z} ${3 / z}`} style={{ pointerEvents: 'none' }} />
      )}
    </g>
  }

  // Live {field} values (z_CAD_tool C2): drawn + printed notes show them; the editor keeps the tokens.
  const cadFields = useCadFields({ project, room, resolvedParts, fixtures, cabinets })
  // Item CAD (z_item_cad): library notes on bin fronts / cabinet codes, pinned to the job.
  const itemCad = useItemCad({ projectId: project?.id ?? null, projectCreatedAt: project?.created_at ?? null, roomId: room.id, cabinets, resolvedParts, annotations, paper: annotScale })
  const [blockSaveReq, setBlockSaveReq] = useState(0)
  // Moved cabinet / fixture labels (label_offsets; plan + elevation, printed too).
  const labelView: LabelView = canvasView === 'elevation' ? 'elev' : 'plan'
  function saveCabLabel(id: string, view: LabelView, off: LabelOff | null) {
    const cab = cabinets.find(c => c.id === id)
    if (!cab) return
    captureSnapshot()
    if (off) useTutorial.getState().emit('label_moved')
    const label_offsets = withLabelOff(cab.label_offsets, view, off)
    // Straight to the row — a label move needs no re-resolve (dbUpdateCabinet would).
    setCabinets(prev => prev.map(c => c.id === id ? { ...c, label_offsets } : c))
    void supabase.from('cabinet_instances').update({ label_offsets }).eq('id', id)
      .then(({ error }) => { if (error) console.error('[cabinet label]', error) })
  }
  function saveFixtureLabel(id: string, view: LabelView, off: LabelOff | null) {
    const f = fixtures.find(x => x.id === id)
    if (!f) return
    if (off) useTutorial.getState().emit('label_moved')
    fx.update(id, { label_offsets: withLabelOff(f.label_offsets, view, off) })
  }
  // Right-click → Move label: that label follows the mouse until a click places it.
  const [labelMoving, setLabelMoving] = useState<{ kind: 'cab' | 'fixture'; id: string } | null>(null)
  const endLabelMove = useCallback(() => setLabelMoving(null), [])
  const menuLabelMove = (() => {
    const m = contextMenu
    if (canvasView !== 'plan' && canvasView !== 'elevation') return undefined
    if (m?.fixtureId) { const id = m.fixtureId; return () => { setContextMenu(null); setLabelMoving({ kind: 'fixture', id }) } }
    if (m?.cabId) { const id = m.cabId; return () => { setContextMenu(null); setLabelMoving({ kind: 'cab', id }) } }
    return undefined
  })()
  const menuLabelReset = (() => {
    const m = contextMenu
    if (m?.fixtureId) {
      const id = m.fixtureId
      return fixtures.find(f => f.id === id)?.label_offsets?.[labelView] ? () => { setContextMenu(null); saveFixtureLabel(id, labelView, null) } : undefined
    }
    if (m?.cabId) {
      const id = m.cabId
      return cabinets.find(c => c.id === id)?.label_offsets?.[labelView] ? () => { setContextMenu(null); saveCabLabel(id, labelView, null) } : undefined
    }
    return undefined
  })()

  // Shop drawings 3D views saved from the 3D view (z_shop_drawings S8).
  function saveShopShots(shots: Shot3D[]) {
    setRoomState(prev => ({ ...prev, shop_3d_shots: shots }))
    void supabase.from('rooms').update({ shop_3d_shots: shots }).eq('id', room.id)
      .then(({ error }) => { if (error) console.error('[shop 3D views]', error) })
  }
  // Shop drawings preview edits (z_shop_drawings E1–E3): moved dimension figures are kept
  // on the room; a moved CAD note is the note itself, so the canvas follows.
  function savePrintEdits(print_edits: PrintEdits) {
    setRoomState(prev => ({ ...prev, print_edits }))
    void supabase.from('rooms').update({ print_edits }).eq('id', room.id)
      .then(({ error }) => { if (error) console.error('[print edits]', error) })
  }
  function moveAnnotationBy(id: string, dx: number, dy: number) {
    const a = annotations.find(x => x.id === id)
    if (!a) return
    captureSnapshot()
    let geom = translateGeom(a.kind, a.geom, dx, dy)
    // A note with a leader: the arrow stays on what it points at, only the text end moves.
    const lead = a.kind === 'text' ? (a.geom as TextGeom).leader : undefined
    if (lead?.length) {
      const moved = (geom as TextGeom).leader!
      geom = { ...(geom as TextGeom), leader: lead.length > 1 ? [...lead.slice(0, -1), moved[moved.length - 1]] : lead }
    }
    setAnnotations(xs => xs.map(x => x.id === id ? { ...x, geom } : x))
    void dbUpdateAnnotation(id, { geom })
  }
  function addShopShot(cam: Camera3DState, hiddenWallIds: string[]) {
    const prev = room.shop_3d_shots ?? []
    saveShopShots([...prev, { id: crypto.randomUUID(), label: `View ${prev.length + 1}`, eye: cam.pos, target: cam.target, hiddenWallIds, saved: true }])
    useTutorial.getState().emit('shop_view_saved')
  }
  function setAnnotScale(n: number) {
    setRoomState(prev => ({ ...prev, annotation_scale: n }))
    void supabase.from('rooms').update({ annotation_scale: n }).eq('id', room.id)
      .then(({ error }) => { if (error) console.error('[annotation scale]', error) })
  }
  const annotSelected = cad.selectedIds.size
  useEffect(() => {
    if (tutorialOn) useTutorial.getState().setCtx({ annotations: planAnnotations, annotSelected })
  }, [tutorialOn, planAnnotations, annotSelected])

  // ── Effects ───────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!svgRef.current) return
    const { width, height } = svgRef.current.getBoundingClientRect()
    setSvgSize({ w: width, h: height })
    if (walls.length > 0) {
      const pts = walls.flatMap(w => [{ x: w.pos_x, y: w.pos_y }, wallEnd(w)])
      const minX = Math.min(...pts.map(p => p.x)), maxX = Math.max(...pts.map(p => p.x))
      const minY = Math.min(...pts.map(p => p.y)), maxY = Math.max(...pts.map(p => p.y))
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((width * 0.6) / (maxX - minX + 500), (height * 0.6) / (maxY - minY + 500))))
      dispatchView({ type: 'set', panX: width / 2 - ((minX + maxX) / 2) * z, panY: height / 2 - ((minY + maxY) / 2) * z, zoom: z })
    } else {
      dispatchView({ type: 'set', panX: width / 2, panY: height / 2, zoom: 0.15 })
    }
  }, []) // intentionally mount-only

  useEffect(() => {
    const svg = svgRef.current; if (!svg) return
    // The plan <svg> remounts on every view switch, so re-observe the new element.
    const ro = new ResizeObserver(([e]) => { const r = e.contentRect; if (r.width > 0 && r.height > 0) setSvgSize({ w: r.width, h: r.height }) })
    ro.observe(svg); return () => ro.disconnect()
  }, [canvasView])

  useEffect(() => {
    if (canvasView !== 'plan') return
    const svg = svgRef.current; if (!svg) return
    const handler = (e: WheelEvent) => {
      e.preventDefault()
      const r = svg.getBoundingClientRect()
      const factor = wheelZoomFactor(e)
      dispatchView({ type: 'zoom', factor, svgX: e.clientX - r.left, svgY: e.clientY - r.top })
    }
    svg.addEventListener('wheel', handler, { passive: false })
    return () => svg.removeEventListener('wheel', handler)
  }, [canvasView])

  usePinchZoom(svgRef, dispatchView, canvasView === 'plan')
  useRightDragPan(svgRef, dispatchView, canvasView === 'plan')

  // Reset interaction state on every mount — handles the Next.js router cache
  // case where the component is reused with stale mode/drawStart.
  useEffect(() => {
    setMode('select')
    setDrawStart(null)
    setDrawCursor(null)
    setPlaceGhost(null)
    svgPointerDownRef.current = false
  }, [])

  // Changing wall resets to the face side, unless the switch asked for a side
  // (opening elevation on a selected back-face cabinet).
  const pendingElevSideRef = useRef<'face' | 'back' | null>(null)
  useEffect(() => {
    setElevWallSide(pendingElevSideRef.current ?? 'face')
    pendingElevSideRef.current = null
  }, [elevWallId])

  // Reopen the last canvas tab for this room (saved by the effect beside canvasView).
  useEffect(() => {
    const s = loadStoredCanvasView(room.id, walls)
    viewRestoredRef.current = true
    if (!s) return
    if (s.elevWallId) { pendingElevSideRef.current = s.elevWallSide; setElevWallId(s.elevWallId) }
    setElevWallSide(s.elevWallSide)
    setCanvasView(s.view)
  }, [room.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Drop any in-progress measurement (and snap glyph) whenever the measure tool
  // is exited — via Esc, view switch, or picking another tool.
  useEffect(() => {
    if (mode !== 'measure') {
      setMeasureStart(null); setMeasureEnd(null); setMeasureCursor(null)
      setSnapResult(null)
      setElevMeasureStart(null); setElevMeasureEnd(null); setElevMeasureCursor(null)
      setElevSnapResult(null)
    }
  }, [mode])

  // Esc is two-stage: first press cancels whatever is in progress (stretch, move,
  // draw, armed placement, menu); a press with nothing in progress deselects.
  // Read through a ref so the keydown closure (deps [selected, mode]) sees it fresh.
  const editCabIdRef = useRef<string | null>(null)
  editCabIdRef.current = editCabId
  const escBusyRef = useRef(false)
  escBusyRef.current = !!(wallEndFollowing || cabResize ||cabFollowing || cabMoveDrag || drawStart || armedDef || contextMenu || measureStart || fx.carry || fx.stretch)

  useEffect(() => {
    const isInput = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement
    const kd = (e: KeyboardEvent) => {
      if (e.key === ' ' && !isInput(e.target)) { spaceRef.current = true; e.preventDefault() }
      if (e.key === 'Shift') shiftRef.current = true
      if (e.key === 'Control') ctrlRef.current = true
      if (e.key === 'Tab' && mode === 'draw_wall' && drawStartRef.current && !isInput(e.target)) {
        e.preventDefault(); drawingPanelRef.current?.focusLength()
      }
      if (e.key === 'Tab' && (mode === 'draw_wall' || mode === 'draw_island') && !drawStartRef.current && !isInput(e.target)) {
        e.preventDefault(); wallStartPanelRef.current?.focusX()
      }
      // Chained walls: Esc ends the chain but keeps the wall tool armed;
      // a second Esc (nothing in progress) leaves the tool.
      if (e.key === 'Escape' && mode === 'draw_wall' && drawStartRef.current && wallDrawRef.current.chain && !isInput(e.target)) {
        endWallChain(); return
      }
      // Benchtop quick-draw: Tab jumps into the size fields (BenchtopDrawPanel).
      if (e.key === 'Tab' && (mode === 'draw_benchtop' || mode === 'draw_benchtop_rect' || mode === 'draw_benchtop_l' || mode === 'draw_benchtop_u' || mode === 'draw_benchtop_line') && !isInput(e.target)) {
        e.preventDefault(); btDrawPanelRef.current?.focusFirst()
      }
      // F2 opens the Wall section with Standard Wall armed; pressing it again
      // closes the section and leaves the wall tool. F4 does the same with
      // Select Tops; F3 only opens / closes its section (z_sidebar spec §7).
      if (e.key === 'F2' && !isInput(e.target)) {
        e.preventDefault()
        if (!wallMenuOpenRef.current) {
          setWallMenuOpen(true)
          if (canvasView !== 'plan') switchView('plan')
          if (mode !== 'draw_wall') onSelectMode('draw_wall')
        } else {
          setWallMenuOpen(false)
          if (mode === 'draw_wall' || mode === 'draw_island') { endWallChain(); setMode('select') }
        }
      }
      if (e.key === 'F3' && !isInput(e.target)) {
        e.preventDefault()
        setCabMenuOpen(v => !v)
      }
      if (e.key === 'F4' && !isInput(e.target)) {
        e.preventDefault()
        // F4 opens the Benchtop section with Select Tops armed; pressing it
        // again closes the section and drops back to cabinet select.
        if (!benchtopMenuOpenRef.current) {
          bt.setBenchtopMenuOpen(true)
          if (mode !== 'benchtop_select') onSelectMode('benchtop_select')
        } else {
          bt.setBenchtopMenuOpen(false)
          if (isBenchtopMode(mode)) { bt.resetDraw(); setMode('select') }
        }
      }
      // F6 Fixtures & appliances (z_fixtures). R turns a free-floating carried item;
      // M picks up the selected fixture.
      if (e.key === 'F6' && !isInput(e.target)) {
        e.preventDefault()
        fx.setMenuOpen(v => !v)
      }
      // F7 CAD annotations (z_CAD_tool): toggles CAD mode + its sidebar tools.
      if (e.key === 'F7' && !isInput(e.target) && !editCabId) {
        e.preventDefault()
        if (mode === 'cad') setMode('select'); else enterCad()
      }
      if ((e.key === 'r' || e.key === 'R') && mode === 'place_fixture' && !e.ctrlKey && !e.metaKey && !isInput(e.target)) {
        e.preventDefault(); fx.rotateCarry()
      }
      if ((e.key === 'm' || e.key === 'M') && selected?.type === 'fixture' && mode === 'select' && !e.ctrlKey && !e.metaKey && !isInput(e.target)) {
        e.preventDefault(); fx.startMove(selected.id)
      }
      if (e.key === 'a' && !isInput(e.target) && (mode === 'draw_benchtop') && bt.btDrawPoly.length > 0) {
        e.preventDefault()
        bt.toggleArcMode()
      }
      // In-plan shape edit (Phase 6): Enter saves, Ctrl+Z steps back inside the edit, Delete removes the picked corner.
      if (mode === 'edit_benchtop_shape' && !isInput(e.target)) {
        if (e.key === 'Escape') {
          e.preventDefault()
          if (bt.shapeStretch) bt.cancelStretch()            // first Esc: drop the stretch
          else if (bt.shapeEdit?.history.length) setBtSavePrompt(true)
          else bt.cancelShapeEdit()
          return
        }
        if (e.key === 'Enter') { e.preventDefault(); bt.commitShapeEdit(); return }
        if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey) && !e.shiftKey) { e.preventDefault(); bt.shapeEditUndo(); return }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault()
          const sel = bt.shapeEdit?.sel
          if (sel?.kind === 'v') bt.shapeOps.deleteCorner(sel.i)
          return
        }
      }
      // Edit shape (E3): Enter / Esc = Done (changes are already saved), Ctrl+Z steps back inside.
      if (mode === 'edit_cabinet_shape' && !isInput(e.target)) {
        if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); finishCabinetShapeEdit(); return }
        if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey) && !e.shiftKey) { e.preventDefault(); shp.undo(); return }
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return }
      }
      // Edit edges (Phase 7b): Enter saves, Esc asks if anything changed, Ctrl+Z steps back inside.
      if (mode === 'edit_benchtop_edges' && !isInput(e.target)) {
        if (e.key === 'Escape') { e.preventDefault(); if (bt.edgeEdit?.history.length) setBtSavePrompt(true); else bt.cancelEdgeEdit(); return }
        if (e.key === 'Enter') { e.preventDefault(); bt.commitEdgeEdit(); return }
        if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey) && !e.shiftKey) { e.preventDefault(); bt.edgeEditUndo(); return }
      }
      if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey) && !e.shiftKey && !isInput(e.target)) { e.preventDefault(); void handleUndo() }
      if (((e.key === 'y' || e.key === 'Y') && (e.ctrlKey || e.metaKey) && !isInput(e.target)) || ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey) && e.shiftKey && !isInput(e.target))) { e.preventDefault(); void handleRedo() }
      if (e.key === 'Escape' && !isInput(e.target)) fx.cancel()
      if (e.key === 'Escape') { if (!escBusyRef.current && !isInput(e.target) && (mode === 'select' || mode === 'benchtop_select')) setSelected(null); setCabResize(null); setCabFollowing(null); setCabMoveDrag(null); setMultiSelect([]); setMode(isBenchtopMode(mode) && mode !== 'benchtop_select' ? 'benchtop_select' : 'select'); setArmedDef(null); setArmedDraft(null); setDrawStart(null); setDrawCursor(null); setPlaceGhost(null); setContextMenu(null); setMarquee(null); marqueeStartRef.current = null; bt.resetDraw(); setDeleteWallPending(null); setDeleteCabsPending(null); fx.cancelStretch(); setMeasureStart(null); setMeasureEnd(null); setMeasureCursor(null); setSnapResult(null) }
      // Enter opens the cabinet editor for the single selected cabinet (user pref).
      // Skipped while a field / button / select has focus so Enter keeps its usual job there.
      if (e.key === 'Enter' && selected?.type === 'cabinet' && mode === 'select' && !editCabIdRef.current
          && (canvasView === 'plan' || canvasView === 'elevation') && !e.ctrlKey && !e.metaKey && !e.altKey
          && !isInput(e.target) && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLSelectElement || (e.target instanceof HTMLElement && e.target.isContentEditable))
          && getUserPrefs().cabinetEnterEdit) {
        e.preventDefault(); setContextMenu(null); setEditCabId(selected.id); return
      }
      // Enter opens the benchtop edit window for the selected top (F4 Benchtop mode).
      if (e.key === 'Enter' && selected?.type === 'benchtop' && (mode === 'benchtop_select' || mode === 'select') && !editBtIdRef.current && !bt.btMulti.length
          && !e.ctrlKey && !e.metaKey && !e.altKey
          && !isInput(e.target) && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLSelectElement || (e.target instanceof HTMLElement && e.target.isContentEditable))) {
        e.preventDefault(); setContextMenu(null); setEditBtId(selected.id); return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isInput(e.target)) {
        if (mode === 'draw_benchtop' && e.key === 'Backspace') { bt.undoVertex(); return }
        if (selected?.type === 'cabinet') handleDeleteCabinet(selected.id)
        if (selected?.type === 'wall') handleDeleteWall(selected.id)
        if (selected?.type === 'benchtop') void bt.handleDeleteBenchtop(selected.id)
        if (selected?.type === 'fixture') void fx.remove(selected.id)
        if (selected?.type === 'splashback') void sbk.remove(selected.id)
      }
    }
    const ku = (e: KeyboardEvent) => {
      if (e.key === ' ') spaceRef.current = false
      if (e.key === 'Shift') shiftRef.current = false
      if (e.key === 'Control') ctrlRef.current = false
    }
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku)
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku) }
  }, [selected, multiWalls, mode, canvasView, bt.shapeEdit, bt.shapeStretch, editCabId])

  // Right-click while a cabinet / fixture is on the cursor (not yet placed) cancels
  // it, same as Esc. Capture phase so no wall/cabinet context menu opens underneath.
  useEffect(() => {
    if (!mode.startsWith('place_')) return
    const onCtx = (e: MouseEvent) => {
      e.preventDefault(); e.stopPropagation()
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    }
    window.addEventListener('contextmenu', onCtx, true)
    return () => window.removeEventListener('contextmenu', onCtx, true)
  }, [mode])

  // Copy / cut / paste cabinets via keyboard (works for single or multi-select).
  // Separate from the keydown effect above so it re-binds with fresh selection /
  // clipboard / cabinet state rather than the stale [selected]-only closure.
  useEffect(() => {
    const isField = (t: EventTarget | null) =>
      t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement ||
      (t instanceof HTMLElement && t.isContentEditable)
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      if (isField(e.target)) return
      const k = e.key.toLowerCase()
      // Highlighted text (the AI chat, a report) copies as text, not the selected cabinets.
      if ((k === 'c' || k === 'x') && (window.getSelection()?.toString() ?? '').trim()) return
      if (k === 'c') {
        if (getSelectedCabinets().length) { e.preventDefault(); copySelectedCabinets() }
      } else if (k === 'x') {
        if (getSelectedCabinets().length) { e.preventDefault(); void cutSelectedCabinets() }
      } else if (k === 'v') {
        if (clipboardGroup.length && mode === 'select') { e.preventDefault(); startGroupPaste() }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, multiSelect, clipboardGroup, mode, cabinets, walls, room])

  // ── Actions ───────────────────────────────────────────────────────────────

  function handleDeleteWall(id: string) {
    setDeleteWallPending(multiWalls.length >= 2 && multiWalls.includes(id) ? multiWalls : [id])
    setContextMenu(null)
  }

  async function confirmDeleteWall() {
    if (!deleteWallPending) return
    captureSnapshot()
    const ids = deleteWallPending
    setDeleteWallPending(null)
    setWalls(ws => ws.filter(w => !ids.includes(w.id)))
    setCabinets(cs => cs.filter(c => !(c.wall_id && ids.includes(c.wall_id))))
    // Benchtops anchored to the wall go with it, like its cabinets (undo restores them).
    setBenchtops(bs => bs.filter(b => !(b.wall_id && ids.includes(b.wall_id))))
    // Splashbacks too (the DB cascades them with the wall).
    setSplashbacks(ss => ss.filter(x => !ids.includes(x.wall_id)))
    setSelected(null); setMultiWalls([])
    // Cabinets must be deleted first — wall delete fails with FK violation if they exist
    await supabase.from('cabinet_instances').delete().in('wall_id', ids)
    await supabase.from('benchtop_instances').delete().in('wall_id', ids)
    for (const id of ids) await dbDeleteWall(id)
  }

  const handleUpdateWall = useCallback(async (id: string, u0: Partial<Wall>) => {
    const currentWalls = wallsRef.current
    const old = currentWalls.find(w => w.id === id)
    // A shaped nib (z_nib_wall N4) moves its outline with its start point.
    let u = u0
    if (old?.outline?.length && !('outline' in u0) && (u0.pos_x != null || u0.pos_y != null)) {
      const dx = (u0.pos_x ?? old.pos_x) - old.pos_x, dy = (u0.pos_y ?? old.pos_y) - old.pos_y
      if (dx || dy) u = { ...u0, outline: old.outline.map(p => ({ x: p.x + dx, y: p.y + dy })) }
    }
    const propagated = old && isEndpointUpdate(u)
      ? computeJointUpdates(currentWalls, id, old, { ...old, ...u })
      : []

    setWalls(ws => {
      let next = ws.map(w => w.id === id ? { ...w, ...u } : w)
      for (const { id: pid, update } of propagated) {
        next = next.map(w => w.id === pid ? { ...w, ...update } : w)
      }
      return next
    })

    // When soffit_height changes, reposition wall-class cabinets on this wall
    if ('soffit_height' in u && old) {
      const updatedWall = { ...old, ...u } as Wall
      const wallH = updatedWall.height ?? room.room_dy ?? 2400
      const soffit = updatedWall.soffit_height ?? room.soffit_height
      const wcTop = soffit != null
        ? wallH - soffit
        : room.wall_cabinet_top ?? 2100
      const affected = cabinetsRef.current.filter(c =>
        c.wall_id === id && (c.assembly_class === 'wall' || c.assembly_class === 'wall_corner')
      )
      if (affected.length > 0) {
        const cabUpdates = affected.map(c => ({ id: c.id, pos_z: Math.max(0, wcTop - c.dy) }))
        setCabinets(cs => cs.map(c => {
          const upd = cabUpdates.find(cu => cu.id === c.id)
          return upd ? { ...c, pos_z: upd.pos_z } : c
        }))
        await Promise.all(cabUpdates.map(({ id: cid, pos_z }) => dbUpdateCabinet(cid, { pos_z })))
      }
    }

    await dbUpdateWall(id, u)
    await Promise.all(propagated.map(({ id: pid, update }) => dbUpdateWall(pid, update)))
  }, [room])

  // Apply a kick-run mutation to the canvas: add/remove the standalone kick
  // assembly cabinet, patch its geometry, and merge re-resolved members.
  const applyKickMutation = useCallback((m: KickRunMutation) => {
    if (m.addedAssembly) {
      const asm = m.addedAssembly
      setCabinets(cs => cs.some(c => c.id === asm.id) ? cs : [...cs, asm])
    }
    if (m.assemblyPatch) {
      const { id, u } = m.assemblyPatch
      setCabinets(cs => cs.map(c => c.id === id ? { ...c, ...u } : c))
    }
    if (m.memberPatches && m.memberPatches.length > 0) {
      const byId = new Map(m.memberPatches.map(p => [p.id, p.u]))
      setCabinets(cs => cs.map(c => byId.has(c.id) ? { ...c, ...byId.get(c.id)! } : c))
    }
    if (m.removedCabinetIds.length > 0) {
      setCabinets(cs => cs.filter(c => !m.removedCabinetIds.includes(c.id)))
      setResolvedParts(rp => { const next = new Map(rp); for (const rid of m.removedCabinetIds) next.delete(rid); return next })
    }
    if (m.resolved.size > 0) {
      setResolvedParts(rp => { const next = new Map(rp); for (const [cid, rc] of m.resolved) next.set(cid, rc); return next })
      for (const cid of m.resolved.keys()) { applyInputColours(cid); applyInputEdgebands(cid) }
    }
  }, [applyInputColours, applyInputEdgebands])

  const { handleJoinKicks, handleDetachKickSingle, handleSeparateKicks } = useKickRunOps({
    cabinets, walls, room, setCabinets, applyKickMutation, setContextMenu,
  })
  const { grainMatchMenuItems } = useGrainMatch({ roomId: room.id, walls, cabinets, setCabinets, setContextMenu, setToast })

  // Library, shop and job settings can be edited on other routes while these
  // module-level caches stay warm (client-side nav never reloads the module), so
  // start every canvas session from a clean cascade.
  useEffect(() => { invalidateResolverCaches() }, [])

  // One-time self-heal: migrate any kick-run members detached under the old model
  // (kick still on the cabinet) to the current kick-less-carcase model.
  const migratedLegacyKicksRef = useRef(false)
  useEffect(() => {
    if (migratedLegacyKicksRef.current) return
    migratedLegacyKicksRef.current = true
    dbMigrateLegacyKickMembers(room.id).then(m => { if (m) applyKickMutation(m) }).catch(e => console.error('legacy kick migrate', e))
  }, [room.id, applyKickMutation])

  // Under panel (z_floating F7/F8): one BUP / WUP under the picked base cabinets
  // or overheads, between their outer gables, and a bottom scribe of its
  // thickness on each — a plain SCRBT on the cabinet, visible in Case Scribes.
  // Fronts run down over its edge.
  async function handleAddUnderPanel(ids: string[]) {
    setContextMenu(null)
    const kickOf = (c: CabinetInstance) => c.has_toekick && !c.rule_overrides?.FLOAT
      ? Number(getCachedInput(c.id)?.rules?.TOEH ?? 0) : 0
    const run = underPanelRun(cabinets.filter(c => ids.includes(c.id)), room, walls, kickOf)
    if (typeof run === 'string') { setToast(run); return }
    const wall = walls.find(w => w.id === run.anchor.wall_id)
    const { data: def } = await supabase.from('cabinet_definitions').select('*')
      .eq('name', UNDER_PANEL_DEF[run.kind]).eq('is_library_item', true).limit(1).maybeSingle()
    if (!wall || !def) { setToast(`No ${UNDER_PANEL_DEF[run.kind]} under panel in the library.`); return }
    const t = getCachedInput(run.anchor.id)?.exposed_material?.DZ ?? 18
    captureSnapshot()
    const draft = { ...buildDraftFromDefinition(def as CabinetDefinition), dy: t, dz: run.dz, pos_z: run.z }
    await placeFromDraft(draft, wall, run.anchor.pos_x, run.anchor.pos_y, cabWallSide(run.anchor, wall) === 'back', run.dx, false)
    for (const c of run.carcasses) void handleUpdateCabinet(c.id, { rule_overrides: { ...(c.rule_overrides ?? {}), SCRBT: t } })
    setToast(`Under panel added — ${run.carcasses.length} cabinet${run.carcasses.length > 1 ? 's' : ''} scribed up ${t}`)
  }

  // Both open the confirm modal; confirmDeleteCabinets does the work.
  function handleDeleteCabinet(id: string) {
    setDeleteCabsPending([id])
    setContextMenu(null)
  }

  function handleDeleteMultipleCabinets(ids: string[]) {
    if (!ids.length) return
    setDeleteCabsPending(ids)
    setContextMenu(null)
  }

  async function confirmDeleteCabinets() {
    if (!deleteCabsPending) return
    const ids = deleteCabsPending
    setDeleteCabsPending(null)
    captureSnapshot()
    setCabinets(cs => cs.filter(c => !ids.includes(c.id)))
    setSelected(null)
    setMultiSelect([])
    setContextMenu(null)
    // An under panel's scribe goes with it (z_floating F7).
    const kept = cabinets.filter(c => !ids.includes(c.id))
    for (const p of cabinets.filter(c => ids.includes(c.id) && isUnderPanel(c)))
      for (const c of carcassesOverPanel(p, kept)) void handleUpdateCabinet(c.id, { rule_overrides: withoutScribe(c.rule_overrides) })
    // Sequential so concurrent reconciles of the same run don't race.
    for (const id of ids) {
      const mut = await dbDeleteCabinet(id)
      for (const did of ids) mut.resolved.delete(did)   // drop any still-pending deletes
      applyKickMutation(mut)
    }
  }

  // In-flight cabinet updates by id — the neighbour writes below wait for them so a
  // full resolve still reading the DB can't overwrite their result.
  const cabUpdatesInFlight = useRef(new Map<string, Promise<unknown>>())
  const handleUpdateCabinet = useCallback(async (id: string, u: Partial<CabinetInstance>) => {
    setCabinets(cs => cs.map(c => c.id === id ? { ...c, ...u } : c))
    // Drop stale resolved geometry immediately on dimension changes so the cabinet shows a
    // clean simple-rect at the new size rather than mismatched old panel coords while re-resolving.
    if ('dx' in u || 'dy' in u || 'dz' in u || 'rule_overrides' in u) {
      setResolvedParts(m => { const next = new Map(m); next.delete(id); return next })
    }
    const pending = dbUpdateCabinet(id, u)
    cabUpdatesInFlight.current.set(id, pending)
    const resolved = await pending.finally(() => { if (cabUpdatesInFlight.current.get(id) === pending) cabUpdatesInFlight.current.delete(id) })
    if (resolved) { setResolvedParts(m => new Map(m).set(id, resolved)); applyInputColours(id); applyInputEdgebands(id) }
    // NB: once a kick run is joined, the standalone kick assembly is fully
    // independent — moving or resizing a member cabinet does NOT re-fit it. The
    // assembly only changes when you move/resize it directly, or when the run is
    // dissolved (explicit Separate, or a delete dropping it below 2 members).
  }, [])

  // Auto-detected face neighbours (z_doorFace_module §Neighbours): after any edit,
  // each cabinet whose detected left / right neighbour that edit changed (placed,
  // moved, resized, a neighbour added or removed) takes the new one — it picks
  // the side reveals. Cabinets the edit didn't touch keep what they were drawn
  // with, so opening a job never rewrites it (as-built).
  const neighboursSeen = useRef<Map<string, NeighbourPair> | null>(null)
  const writeNeighbours = useCallback((id: string, n: NeighbourPair) => {
    void (cabUpdatesInFlight.current.get(id) ?? Promise.resolve()).catch(() => {})
      .then(() => handleUpdateCabinet(id, { left_neighbour_type: n.left, right_neighbour_type: n.right }))
  }, [handleUpdateCabinet])
  const detectedNeighbours = useMemo(() => detectNeighbours(cabinets, walls, room), [cabinets, walls, room])
  useEffect(() => {
    const now = detectedNeighbours
    const seen = neighboursSeen.current
    neighboursSeen.current = now
    if (!seen) return
    for (const [id, n] of now) {
      const was = seen.get(id)
      if (was && was.left === n.left && was.right === n.right) continue
      const c = cabinets.find(x => x.id === id)
      if (c && (c.left_neighbour_type !== n.left || c.right_neighbour_type !== n.right)) writeNeighbours(id, n)
    }
  }, [cabinets, detectedNeighbours, writeNeighbours])
  // Rangehood holes in an under panel (z_rangehood R6): when a rangehood cabinet
  // on its wall is placed, moved, resized, re-scribed, deleted or its hole edited,
  // the panel re-resolves (after those saves land) to re-cut the hole under it.
  const panelLinkSeen = useRef<Map<string, string> | null>(null)
  useEffect(() => {
    const now = new Map(cabinets.filter(isUnderPanel).map(p => [p.id, panelLinkSignature(p, cabinets)] as const))
    const seen = panelLinkSeen.current
    panelLinkSeen.current = now
    if (!seen) return
    for (const [id, sig] of now) {
      if (!seen.has(id) || seen.get(id) === sig) continue   // a new panel resolves itself
      void Promise.all([...cabUpdatesInFlight.current.values()].map(p => p.catch(() => {})))
        .then(() => dbResolveAndPersistCabinet(id))
        .then(r => { if (r) setResolvedParts(m => new Map(m).set(id, r)) })
    }
  }, [cabinets])
  // Cabinet panel → "Detect neighbours for the whole room": re-detect every
  // cabinet in the room, drawn before auto-detection or not.
  function detectRoomNeighbours() {
    const changed = [...detectedNeighbours].filter(([id, n]) => {
      const c = cabinets.find(x => x.id === id)
      return c && (c.left_neighbour_type !== n.left || c.right_neighbour_type !== n.right)
    })
    if (changed.length) captureSnapshot()
    for (const [id, n] of changed) writeNeighbours(id, n)
    setToast(changed.length ? `Neighbours updated on ${changed.length} cabinet${changed.length > 1 ? 's' : ''}` : 'Neighbours already up to date')
  }

  // Edit shape (z_cabinet_shape_edit E3): right-click a cabinet → Edit shape.
  const shp = useCabinetShapeEdit({ cabinets, onUpdate: handleUpdateCabinet, captureSnapshot })
  function startCabinetShapeEdit(cabId: string, layer: ShapeEditLayer = 'cabinet') {
    setContextMenu(null)
    const cab = cabinets.find(c => c.id === cabId)
    if (!(layer === 'kick' ? kickShapeEditable(cab) : shapeEditable(cab)) || !shp.start(cabId, layer)) return
    if (canvasView !== 'plan') switchView('plan')
    setSelected(null); setMultiSelect([]); setCabResize(null)
    setMode('edit_cabinet_shape')
  }
  function finishCabinetShapeEdit(cancel = false) {
    const id = cancel ? shp.cancel() : shp.done()
    setMode('select')
    if (id && cabinets.some(c => c.id === id)) setSelected({ type: 'cabinet', id })
  }
  // CAD tools on the outline (E4b): snaps skip the edited cabinet's own (old) outline.
  const roomCentroid = useMemo(() => centroid(walls), [walls])
  const shapeSnapRoom = useMemo(() => mode !== 'edit_cabinet_shape' || !shp.edit ? EMPTY_SNAP_GEOMETRY : planSnapGeometry({
    walls, cabinets: cabinets.filter(c => c.id !== shp.edit!.cabId), resolved: planResolvedParts, fixtures, benchtops, annotations: [], paperToFrame: annotScale,
  }), [mode, shp.edit, walls, cabinets, planResolvedParts, fixtures, benchtops, annotScale])
  const shapeCad = useShapeCad({
    shp, cabinets, walls, roomRef: roomCentroid, room, paper: annotScale, zoom: view.zoom,
    active: mode === 'edit_cabinet_shape' && canvasView === 'plan',
    toWorld: e => { const r = svgRef.current!.getBoundingClientRect(); return toWorld(e.clientX - r.left, e.clientY - r.top) },
    snap: (p, prev, exclude, own) => cadSnap(p, own ? [shapeSnapRoom, own] : [shapeSnapRoom], cadSnapSettings, SNAP_PX / view.zoom, prev, exclude),
    onExit: () => finishCabinetShapeEdit(),
  })
  /** Edit shape's plan layer: the coloured outline (draw only), the CAD sheet, the
   *  outline as a CAD line (grips, side drag), previews, snap marker. In the Select
   *  tool a click also picks the edge / corner under it for the side panel. */
  function shapeEditLayer() {
    const e = shp.edit, c = e && cabinets.find(x => x.id === e.cabId), w = c && walls.find(x => x.id === c.wall_id)
    if (!e || !c || !w) return null
    const sc = shapeCad.cad, z = view.zoom
    const gh = sc.ghost
    return (
      <g onPointerDownCapture={ev => {
        if (sc.tool !== 'select' || ev.button !== 0 || !svgRef.current) return
        const r = svgRef.current.getBoundingClientRect()
        shp.setSel(shapeEditPickAt(shapeEditGeo(e, c, w, roomCentroid), toWorld(ev.clientX - r.left, ev.clientY - r.top), 10 / z))
      }}>
        <CabinetShapeEditPlan edit={e} cab={c} wall={w} roomRef={roomCentroid} zoom={z} onPick={shp.setSel} onHover={shp.setHover} passive />
        <rect x={-1e7} y={-1e7} width={2e7} height={2e7} fill="transparent"
          style={{ pointerEvents: 'all', cursor: sc.tool === 'select' ? 'default' : 'crosshair' }}
          onPointerDown={sc.onCaptureDown} onPointerMove={sc.onCaptureMove}
          onDoubleClick={sc.onCaptureDouble} onContextMenu={sc.onCaptureMenu} />
        <AnnotationLayer annotations={shapeCad.annotations} frame={IDENTITY_FRAME} paper={annotScale} edit={sc.editProps} />
        {sc.drawPreview && <AnnotationLayer annotations={[sc.drawPreview]} frame={IDENTITY_FRAME} paper={annotScale} />}
        <CadMeasureOverlay live={sc.liveMeasure} frame={IDENTITY_FRAME} zoom={z} selected={sc.selected.length === 1 ? sc.selected[0] : null} />
        {sc.snapHit && <CadSnapMarker pt={sc.snapHit.pt} kind={sc.snapHit.kind} size={9 / z} />}
        {gh && (
          <rect x={Math.min(gh.a.x, gh.b.x)} y={Math.min(gh.a.y, gh.b.y)} width={Math.abs(gh.b.x - gh.a.x)} height={Math.abs(gh.b.y - gh.a.y)}
            fill="rgba(56,189,248,0.08)" stroke="#38bdf8" strokeWidth={1 / z} strokeDasharray={`${5 / z} ${3 / z}`} style={{ pointerEvents: 'none' }} />
        )}
      </g>
    )
  }
  // Leave the edit if its cabinet goes away or the view leaves the plan.
  useEffect(() => {
    if (mode !== 'edit_cabinet_shape') return
    if (!shp.edit || canvasView !== 'plan' || !cabinets.some(c => c.id === shp.edit!.cabId)) finishCabinetShapeEdit()
  })

  // Bulkheads on "height to ceiling" (z_bulkhead) follow their wall's ceiling /
  // soffit / wall-cab top — room or wall edits, or a move to another wall.
  useEffect(() => {
    for (const c of cabinets) {
      if (!c.bulkhead?.auto_h) continue
      const h = bulkheadAutoHeight(walls.find(w => w.id === c.wall_id), room, c.bulkhead)
      if (h > 0 && Math.abs(h - c.dy) >= 0.5) void handleUpdateCabinet(c.id, { dy: h })
    }
  }, [cabinets, walls, room, handleUpdateCabinet])

  // Floating shelves (z_floating_shelf): height = the built thickness (layers ×
  // the exposed board), which only the resolver knows — follow it.
  useEffect(() => {
    for (const c of cabinets) {
      if (!c.float_shelf) continue
      const h = floatShelfThickness(resolvedParts.get(c.id))
      if (h > 0 && Math.abs(h - c.dy) >= 0.05) void handleUpdateCabinet(c.id, { dy: h })
    }
    // Island back panels (z_island_back_panel): depth = the exposed board.
    for (const c of cabinets) {
      if (!c.back_panel) continue
      const t = resolvedParts.get(c.id)?.case_parts.find(p => p.part_key === 'ibp:1')?.DZ ?? 0
      if (t > 0 && Math.abs(t - c.dz) >= 0.05) void handleUpdateCabinet(c.id, { dz: t })
    }
  }, [cabinets, resolvedParts, handleUpdateCabinet])

  function commitResize() {
    if (!cabResize) return
    captureSnapshot()
    const { cabId, dim, side, liveValue, livePosX, livePosY } = cabResize
    const update: Partial<CabinetInstance> = { [dim]: liveValue }
    if (side === 'left' && livePosX !== undefined) {
      update.pos_x = livePosX
      update.pos_y = livePosY
    }
    setCabResize(null)
    void handleUpdateCabinet(cabId, update)
  }

  async function placeCabinet(wall: Wall, pos_x: number, pos_y: number, cls: AssemblyClass, isEP = false, islandFlip = false, dxOverride?: number) {
    captureSnapshot()
    const dims = DEFAULT_DIMS[cls] ?? DEFAULT_DIMS.base
    // Height/depth cascade room → job → shop → system constant; width stays intrinsic.
    const { dy, dz } = resolveClassDims(cls, { room, project, shop: shopDims })
    const data: Omit<CabinetInstance, 'id' | 'created_at' | 'updated_at'> = {
      room_id: room.id, wall_id: wall.id, cabinet_definition_id: null,
      label: nextLabel(cabinets, isEP ? 'ep' : cls), assembly_class: cls,
      pos_x, pos_y, pos_z: 0, rotation: islandFlip ? wall.angle + 180 : wall.angle,
      dx: dxOverride != null && dxOverride > 0 ? Math.round(dxOverride) : dims.dx,
      dy, dz,
      has_carcass: !isEP, has_internal: !isEP, has_face: true,
      has_toekick: cls === 'base' || cls === 'tall' || cls === 'base_corner' || cls === 'tall_corner',
      construction_method_id: null, top_type: 'front_rail', toe_type: 'ladder',
      left_neighbour_type: 'wall', right_neighbour_type: 'wall',
      exposed_interior: false, rule_overrides: {}, material_overrides: {},
      toekick_overrides: {}, drawerbox_overrides: {}, hardware_overrides: {},
      face_grid: null, internal_grid: null, carcase_joints: {}, schema_version: '0.4', notes: null,
    }
    const cabinet = await dbInsertCabinet(data)
    if (cabinet) {
      setCabinets(cs => [...cs, cabinet])
      setSelected({ type: 'cabinet', id: cabinet.id })
      dbResolveAndPersistCabinet(cabinet.id).then(resolved => {
        if (resolved) { setResolvedParts(m => new Map(m).set(cabinet.id, resolved)); applyInputColours(cabinet.id); applyInputEdgebands(cabinet.id) }
      })
    }
  }

  // Library placement — snapshots a definition into a new instance via the service
  // layer. Position/label/neighbour logic mirrors placeCabinet exactly; dxOverride
  // applies the gap-fit width like the legacy path.
  // Build an editable draft instance from a library definition (id '__draft', not in
  // the DB). The right-hand CabinetPanel edits this; placement inserts it.
  function buildDraftFromDefinition(def: CabinetDefinition): CabinetInstance {
    // A kit definition (z_wot K3) drops its whole set — remember it for placeFromDraft.
    if (parseKit(def.kit)) kitDefsRef.current.set(def.id, def)
    // Resolve the class's cascade height/depth so an unpreserved definition adopts
    // this room/job's standards; preserved axes keep the definition's frozen size.
    const { dy, dz } = resolveClassDims(def.assembly_class, { room, project, shop: shopDims })
    const data = buildInstanceFromDefinition(def, {
      room_id: room.id, wall_id: '', label: def.name, pos_x: 0, pos_y: 0, rotation: 0,
      cascade_dy: dy, cascade_dz: dz,
    })
    return { ...data, id: '__draft', created_at: '', updated_at: '' }
  }

  // Place the (possibly edited) armed draft. Follows the insert → setCabinets →
  // async-resolve pattern so the cabinet renders immediately.
  // snapshot=false when the caller already took one (Insert that narrows its host).
  async function placeFromDraft(draft: CabinetInstance, wall: Wall, pos_x: number, pos_y: number, islandFlip = false, dxOverride?: number, snapshot = true) {
    // An armed draft places once. A second click / double-click landing before the
    // armed state clears (elevation has no placing guard; a kit takes a moment
    // before it shows) would otherwise drop a duplicate in the same spot.
    if (placedDraftsRef.current.has(draft)) return
    placedDraftsRef.current.add(draft)
    const kitDef = draft.cabinet_definition_id ? kitDefsRef.current.get(draft.cabinet_definition_id) : undefined
    if (kitDef) return placeKitFromDraft(kitDef, draft, wall, pos_x, pos_y, islandFlip)
    if (snapshot) captureSnapshot()
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, created_at, updated_at, ...rest } = draft
    const data: Omit<CabinetInstance, 'id' | 'created_at' | 'updated_at'> = {
      ...rest,
      room_id: room.id, wall_id: wall.id,
      label: nextLabel(cabinets, draft.assembly_class),
      pos_x, pos_y, rotation: islandFlip ? wall.angle + 180 : wall.angle,
      dx: dxOverride != null && dxOverride > 0 ? Math.round(dxOverride) : draft.dx,
    }
    // Bulkhead (z_bulkhead): fills from the wall-cab top up to this wall's ceiling.
    if (data.bulkhead?.auto_h) {
      const h = bulkheadAutoHeight(wall, room, data.bulkhead)
      if (h > 0) data.dy = h
    }
    // Floating shelf (z_floating_shelf): underside at this wall's overhead bottom.
    if (data.float_shelf) {
      const z = wallCabTop(wall, room) - resolveClassDims('wall', { room, project, shop: shopDims }).dy
      data.pos_z = Math.max(0, Math.round(z))
    }
    // Angled corner filler (z_angled_filler A3): drop into the nearer inside
    // corner of the wall, angle + hand from the wall joined there. Its box comes
    // from the shape, never a gap fit.
    if (draft.footprint?.preset === 'angled_filler') {
      data.dx = draft.dx
      if (!islandFlip) {
        const wd = wallDir(wall)
        const snap = angledFillerSnap(draft, wall, walls, centroid(walls), (pos_x - wall.pos_x) * wd.x + (pos_y - wall.pos_y) * wd.y)
        if (snap) Object.assign(data, snap)
        else setToast('No angled inside corner at this wall — placed as drawn (set the wall angle in Shape)')
      }
    }
    const cabinet = await dbInsertCabinet(data)
    if (cabinet) {
      setCabinets(cs => [...cs, cabinet])
      setSelected({ type: 'cabinet', id: cabinet.id })
      // Copy the definition's custom parts first, then resolve (so their formulas evaluate).
      const parts = cabinet.cabinet_definition_id
        ? dbInsertDefinitionParts(cabinet.cabinet_definition_id, cabinet.id)
        : Promise.resolve()
      parts.then(() => dbResolveAndPersistCabinet(cabinet.id)).then(resolved => {
        if (resolved) { setResolvedParts(m => new Map(m).set(cabinet.id, resolved)); applyInputColours(cabinet.id); applyInputEdgebands(cabinet.id) }
        if (resolved) void spawnContents(cabinet, resolved)
      })
    }
  }

  // Kit placement (z_wot K3): every member as its own cabinet, one undo step.
  async function placeKitFromDraft(def: CabinetDefinition, draft: CabinetInstance, wall: Wall, pos_x: number, pos_y: number, back: boolean) {
    const kit = parseKit(def.kit)
    if (!kit) return
    captureSnapshot()
    const wd = wallDir(wall)
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, created_at, updated_at, ...selfDraft } = draft
    // Returns once the set is on the canvas (the placement ghost clears then);
    // parts, drilling and resolves carry on in the background.
    let shown!: () => void
    const onCanvas = new Promise<void>(res => { shown = res })
    const done = dbPlaceKit({
      kit, selfDef: def, selfDraft: { ...selfDraft, room_id: room.id, wall_id: wall.id },
      room, dims: { room, project, shop: shopDims }, wall, ref: centroid(walls),
      t0: (pos_x - wall.pos_x) * wd.x + (pos_y - wall.pos_y) * wd.y, back,
      nextLabel: (added, cls) => nextLabel([...cabinets, ...added], cls),
      // Show the set as soon as it's inserted; each member fills in as it resolves.
      onInserted: added => {
        shown()
        if (!added.length) return
        setCabinets(cs => [...cs, ...added])
        const self = added.find(c => c.cabinet_definition_id === def.id) ?? added[0]
        setSelected({ type: 'cabinet', id: self.id })
      },
      onResolved: (cabinet, resolved) => {
        if (!resolved) return
        setResolvedParts(m => new Map(m).set(cabinet.id, resolved))
        applyInputColours(cabinet.id); applyInputEdgebands(cabinet.id)
        void spawnContents(cabinet, resolved)
      },
    }).then(({ errors }) => {
      if (errors.length) setToast(`${def.name}: ${errors.join(' · ')}`)
    }).catch(e => { console.error('placeKit', e); setToast(`${def.name}: placement failed`) })
      .finally(() => shown())
    await Promise.race([onCanvas, done])
  }

  // Swap a linked fixture for another catalogue item (cabinet edit modal, z_ubo
  // U5). A seated one keeps its front on the face plane (link_z shifts by the
  // depth change); the follow effect re-places it from the link.
  async function handleSwapFixture(id: string, item: FixtureCatalogItem) {
    const f = fixtures.find(x => x.id === id)
    if (!f || f.catalog_id === item.id) return
    captureSnapshot()
    const patch: Partial<RoomFixture> = {
      ...bodyFromCatalog(item), catalog_id: item.id,
      ...(f.link_zone ? { link_z: Math.round((f.link_z + f.depth / 2 - Number(item.depth) / 2) * 10) / 10 } : {}),
    }
    setFixtures(prev => prev.map(x => x.id === id ? { ...x, ...patch } : x))
    const { error } = await supabase.from('room_fixtures').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) setToast(`Swap failed: ${error.message}`)
  }

  // Default contents (z_ubo U4): the definition's fixtures, linked to the new
  // cabinet — e.g. the oven seated in a UBO's open row. Part of the placement's
  // undo step (the snapshot taken before the insert holds no fixtures for it).
  async function spawnContents(cabinet: CabinetInstance, resolved: ResolvedCabinet) {
    const plan = cabinetPlans([cabinet], walls, centroid(walls))[0]
    if (!plan) return
    const spawned = await dbSpawnDefinitionContents(cabinet, resolved, plan, room,
      p => { const b = benchtopAt(benchtops, p); return b ? btInfo(b).topZ : null })
    if (spawned.length) setFixtures(prev => [...prev, ...spawned])
  }

  // Swap a placed cabinet for a library definition in place (right-click → Replace).
  // Keeps wall, anchor, rotation, notes, neighbour types, width + height (each optional) and the
  // label (when the class is unchanged); everything else — construction, faces,
  // internals, depth — comes from the definition exactly as a fresh placement.
  // A kick-run member stays in its run as a kick-less raised carcase. Inserts the new
  // row BEFORE deleting the old one so the run never drops below its member count;
  // the old row's per-part overrides/custom parts go with it (they belong to the old
  // part set).
  async function handleReplaceCabinet(cabId: string, definitionId: string, keepWidth: boolean, keepHeight: boolean) {
    const old = cabinets.find(c => c.id === cabId)
    if (!old || old.is_kick_assembly) return
    const def = await dbLoadCabinetDefinition(definitionId)
    if (!def) { setToast('Replace failed — library cabinet not found'); return }
    captureSnapshot()
    const sameClass = def.assembly_class === old.assembly_class
    const { dy, dz } = resolveClassDims(def.assembly_class, { room, project, shop: shopDims })
    const data = buildInstanceFromDefinition(def, {
      room_id: room.id, wall_id: old.wall_id ?? '',
      label: sameClass && old.label ? old.label : nextLabel(cabinets, def.assembly_class),
      pos_x: old.pos_x, pos_y: old.pos_y, rotation: old.rotation,
      dx: keepWidth ? old.dx : undefined,
      cascade_dy: dy, cascade_dz: dz,
      left_neighbour_type: old.left_neighbour_type ?? undefined, right_neighbour_type: old.right_neighbour_type ?? undefined,
    })
    data.wall_id = old.wall_id
    data.notes = old.notes
    data.grain_match_group_id = old.grain_match_group_id ?? null
    if (keepHeight) data.dy = old.dy
    if (sameClass) data.pos_z = old.pos_z
    const floorKick = (def.assembly_class === 'base' || def.assembly_class === 'tall')
      && def.has_toekick && def.toe_type !== 'leg' && def.toe_type !== 'none'
    if (old.kick_run_id && floorKick) {
      const kickH = cabinets.find(c => c.is_kick_assembly && c.kick_run_id === old.kick_run_id)?.dy ?? (old.pos_z || 0)
      data.kick_run_id = old.kick_run_id
      data.has_toekick = false
      data.dy = keepHeight ? old.dy : Math.max(1, data.dy - kickH)   // member dy is already kick-less
      data.pos_z = old.pos_z
    }
    const cabinet = await dbInsertCabinet(data)
    if (!cabinet) { setToast('Replace failed — see console'); return }
    setCabinets(cs => cs.map(c => c.id === old.id ? cabinet : c))
    setResolvedParts(m => { const next = new Map(m); next.delete(old.id); return next })
    setSelected({ type: 'cabinet', id: cabinet.id })
    setMultiSelect(ms => ms.filter(id => id !== old.id))
    const mut = await dbDeleteCabinet(old.id)
    mut.resolved.delete(old.id)
    applyKickMutation(mut)
    await dbInsertDefinitionParts(def.id, cabinet.id)
    const resolved = await dbResolveAndPersistCabinet(cabinet.id)
    if (resolved) { setResolvedParts(m => new Map(m).set(cabinet.id, resolved)); applyInputColours(cabinet.id); applyInputEdgebands(cabinet.id) }
    // The old cabinet's contents went with it (follow effect); the new one brings its own.
    if (resolved) await spawnContents(cabinet, resolved)
    setToast(`Replaced ${cabinet.label ?? 'cabinet'} with “${def.name}”`)
  }

  // Right-click → Insert › <library item> › Left / Right side: place the item butted
  // against the cabinet's side (left/right as seen from its front, so swapped for a
  // back-side cabinet). Same type (corners folded) → it takes the cabinet's height,
  // depth and elevation; a kick-run member's kick-less box is extended back to the
  // floor so a kick / to-floor item gets its full height. When that side is short of
  // room (hard against a wall end, corner or neighbour) the cabinet narrows by the
  // shortfall — moving its own side in — and the item fills the space it gave up;
  // one undo step for both.
  async function handleInsertDefinitionAdjacent(cabId: string, definitionId: string, side: 'left' | 'right') {
    const host = cabinets.find(c => c.id === cabId)
    const wall = host && walls.find(w => w.id === host.wall_id)
    if (!host || !wall) return
    const def = await dbLoadCabinetDefinition(definitionId)
    if (!def) { setToast('Insert failed — library item not found (Edit insert list… to refresh)'); return }
    const draft = buildDraftFromDefinition(def)
    if (foldClass(def.assembly_class) === foldClass(host.assembly_class) && !draft.footprint?.preset) {
      draft.dz = host.dz
      if (host.kick_run_id) { draft.dy = host.dy + (host.pos_z || 0); draft.pos_z = 0 }
      else { draft.dy = host.dy; draft.pos_z = host.pos_z }
    }
    const wallSide = cabWallSide(host, wall)
    const back = wallSide === 'back'
    const lowT = (side === 'left') !== back
    const t = cabT(host, wall)
    const end = t + host.dx
    const others = cabinets
      .filter(c => c.id !== host.id && c.wall_id === wall.id && !c.is_kick_assembly && cabsBlock(draft, c, wall, room) && cabWallSide(c, wall) === wallSide)
      .map(c => ({ t: cabT(c, wall), dx: c.dx })).concat(wfOcc(wall, wallSide, draft))
    // Free run on that side, up to the nearest neighbour / wall end.
    const gap = lowT
      ? t - Math.max(0, ...others.filter(o => o.t < t).map(o => Math.min(o.t + o.dx, t)))
      : Math.min(wall.length, ...others.filter(o => o.t + o.dx > end).map(o => Math.max(o.t, end))) - end
    const short = Math.max(0, Math.round((draft.dx - gap) * 10) / 10)
    const name = host.label ?? 'this cabinet'
    let t0 = lowT ? t - draft.dx : end
    if (short > 0.5) {
      if (host.footprint?.preset) { setToast(`No room for ${def.name} on the ${side} of ${name} (shaped cabinets aren't narrowed)`); return }
      if (host.dx - short < 100) { setToast(`No room for ${def.name} on the ${side} of ${name} — it would leave the cabinet under 100 mm`); return }
      captureSnapshot()
      const newT = lowT ? t + short : t
      const p = slideAlongWall(host, wall, newT)
      await handleUpdateCabinet(host.id, { dx: host.dx - short, pos_x: p.x, pos_y: p.y })
      t0 = lowT ? t - gap : end - short
      setToast(`${name} narrowed ${short} mm to fit ${def.name}`)
    }
    const a = wallAnchorPoint(wall, t0, back, centroid(walls), cabGap(host))
    await placeFromDraft(draft, wall, a.x, a.y, back, undefined, !(short > 0.5))
  }

  // Drop a library definition onto the plan canvas at the drop point (drag-and-drop
  // placement). Self-contained: converts the screen point to world coords, snaps to
  // the nearest wall + gap, and places via the same draft path as click placement.
  async function dropDefinitionAt(definitionId: string, clientX: number, clientY: number) {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return
    const wp = toWorld(clientX - rect.left, clientY - rect.top)
    const def = await dbLoadCabinetDefinition(definitionId)
    if (!def) return
    const draft = buildDraftFromDefinition(def)
    const raw = nearestWall(wp, walls, draft.dx, Infinity)
    if (!raw) return
    const wd = wallDir(raw.wall)
    const desired = (raw.pos_x - raw.wall.pos_x) * wd.x + (raw.pos_y - raw.wall.pos_y) * wd.y
    const gc = centroid(walls)
    const inward = wallInwardNormal(raw.wall, gc)
    const flip = (wp.x - raw.wall.pos_x) * inward.x + (wp.y - raw.wall.pos_y) * inward.y < 0
    const side = flip ? 'back' : 'face'
    const occupied = cabinets
      .filter(c => c.wall_id === raw.wall.id && !c.is_kick_assembly && cabsBlock(draft, c, raw.wall, room) && cabWallSide(c, raw.wall) === side)
      .map(c => ({ t: cabT(c, raw.wall), dx: c.dx })).concat(wfOcc(raw.wall, side, draft))
    const fit = fitFreeSlot(desired, draft.dx, raw.wall.length, occupied)
    const a = wallAnchorPoint(raw.wall, fit.t, flip, gc)
    await placeFromDraft(draft, raw.wall, a.x, a.y, flip, fit.dx)
  }

  // Unified placement descriptor for the current mode: the armed definition when
  // mode === 'place_definition', otherwise the legacy class-based modes. dx/dy are the
  // ghost footprint; definitionId routes the placement to the library path.
  function currentPlaceInfo() {
    return placeInfoFor(mode, armedDef)
  }

  async function pasteCabinet(wall: Wall, pos_x: number, pos_y: number, sideFlip = false) {
    if (!clipboard) return
    captureSnapshot()
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, created_at, updated_at, ...rest } = clipboard
    const cabinet = await dbInsertCabinet({ ...rest, grain_match_group_id: null, room_id: room.id, wall_id: wall.id, label: nextLabel(cabinets, clipboard.assembly_class), pos_x, pos_y, rotation: sideFlip ? wall.angle + 180 : wall.angle })
    if (cabinet) {
      setCabinets(cs => [...cs, cabinet])
      setSelected({ type: 'cabinet', id: cabinet.id })
      dbCopyCabinetChildren(id, cabinet.id).then(() => dbResolveAndPersistCabinet(cabinet.id)).then(resolved => {
        if (resolved) { setResolvedParts(m => new Map(m).set(cabinet.id, resolved)); applyInputColours(cabinet.id); applyInputEdgebands(cabinet.id) }
      })
    }
  }

  // ── Keyboard copy / cut / paste (single or multi cabinet) ───────────────────

  function getSelectedCabinets(): CabinetInstance[] {
    if (multiSelect.length >= 2) return cabinets.filter(c => multiSelect.includes(c.id))
    if (selected?.type === 'cabinet') {
      const c = cabinets.find(x => x.id === selected.id)
      return c ? [c] : []
    }
    return []
  }

  function copySelectedCabinets() {
    const cabs = getSelectedCabinets()
    if (cabs.length) setClipboardGroup(cabs)
  }

  async function cutSelectedCabinets() {
    const cabs = getSelectedCabinets()
    if (!cabs.length) return
    setClipboardGroup(cabs)
    captureSnapshot()
    const ids = cabs.map(c => c.id)
    setCabinets(cs => cs.filter(c => !ids.includes(c.id)))
    setSelected(null); setMultiSelect([])
    // Sequential so concurrent reconciles of the same kick run don't race.
    for (const id of ids) {
      const mut = await dbDeleteCabinet(id)
      for (const did of ids) mut.resolved.delete(did)
      applyKickMutation(mut)
    }
  }

  const cabWallT = (c: CabinetInstance) => {
    const w = walls.find(x => x.id === c.wall_id)
    return w ? cabT(c, w) : 0
  }
  // How far a cabinet stands off its wall (z_wot K1) — moves and pastes keep it.
  function cabGap(c: CabinetInstance): number {
    const w = walls.find(x => x.id === c.wall_id)
    return w ? cabWallGap(c, w, centroid(walls)) : 0
  }

  // Ctrl+V → enter the click-to-place ghost paste. The lead (leftmost) copied
  // cabinet follows the pointer as an outline; on click the whole buffer is
  // stamped down relative to it (see pasteGroupAt). Single cabinet reuses the
  // existing single-cabinet paste flow.
  function startGroupPaste() {
    if (clipboardGroup.length === 0) return
    const sorted = [...clipboardGroup].sort((a, b) => cabWallT(a) - cabWallT(b))
    setClipboardGroup(sorted)
    setClipboard(sorted[0])
    setMode('paste')
  }

  // Stamp the whole keyboard buffer onto `wall`, anchored at the drop point and
  // preserving each cabinet's spacing relative to the lead cabinet. Each lands in
  // the nearest free slot so they don't overlap existing cabinets.
  async function pasteGroupAt(wall: Wall, anchorPosX: number, anchorPosY: number, flip: boolean) {
    if (clipboardGroup.length === 0) return
    captureSnapshot()
    const wd = wallDir(wall)
    const anchorT = (anchorPosX - wall.pos_x) * wd.x + (anchorPosY - wall.pos_y) * wd.y
    const baseT = cabWallT(clipboardGroup[0])
    const side = flip ? 'back' : 'face'
    const cxp = centroid(walls)
    const added: CabinetInstance[] = []
    let working = [...cabinets]
    for (const src of clipboardGroup) {
      const desired = anchorT + (cabWallT(src) - baseT)
      const occupied = working
        .filter(c => c.wall_id === wall.id && !c.is_kick_assembly && cabsBlock(src, c, wall, room) && cabWallSide(c, wall) === side)
        .map(c => ({ t: cabT(c, wall), dx: c.dx })).concat(wfOcc(wall, side, src))
      const t = findFreeSlot(desired, src.dx, wall.length, occupied)
      const { x: pos_x, y: pos_y } = wallAnchorPoint(wall, t, flip, cxp, cabGap(src))
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, created_at, updated_at, ...rest } = src
      const cab = await dbInsertCabinet({ ...rest, grain_match_group_id: null, room_id: room.id, wall_id: wall.id, label: nextLabel(working, src.assembly_class), pos_x, pos_y, rotation: flip ? wall.angle + 180 : wall.angle })
      if (cab) {
        working = [...working, cab]
        added.push(cab)
        dbCopyCabinetChildren(id, cab.id).then(() => dbResolveAndPersistCabinet(cab.id)).then(resolved => {
          if (resolved) { setResolvedParts(m => new Map(m).set(cab.id, resolved)); applyInputColours(cab.id); applyInputEdgebands(cab.id) }
        })
      }
    }
    if (added.length) {
      setCabinets(cs => [...cs, ...added])
      setSelected({ type: 'cabinet', id: added[0].id })
      setMultiSelect(added.length >= 2 ? added.map(c => c.id) : [])
    }
  }

  /** Wall/island angle snap: Shift = 5°, else the tool's step (0 = free). */
  function wallAngleSnap(start: Pt, pt: Pt): Pt {
    const step = shiftRef.current ? 5 : wallDraw.angleStep
    return step > 0 ? snapAngle(start, pt, step) : pt
  }

  function onUpdateDrawPreview(length: number, angle: number) {
    if (!drawStart) return
    const rad = (angle * Math.PI) / 180
    setDrawCursor({ x: drawStart.x + length * Math.cos(rad), y: drawStart.y + length * Math.sin(rad) })
  }

  async function onPlaceFromPanel(length: number, angle: number) {
    if (!drawStart || length < MIN_WALL_LEN) return
    captureSnapshot()
    const data: Omit<Wall, 'id' | 'created_at'> = {
      room_id: room.id,
      name: `Wall ${walls.length + 1}`,
      sort_order: walls.length, length, angle,
      pos_x: drawStart.x, pos_y: drawStart.y,
      thickness: drawThickness, height: drawHeight,
      soffit_height: drawSoffit,
      wall_type: 'standard',
    }
    const saved = await dbSaveWall(data)
    if (saved) { setWalls(ws => [...ws, saved]); setSelected({ type: 'wall', id: saved.id }) }
    const rad = (angle * Math.PI) / 180
    afterWallPlaced({ x: drawStart.x + length * Math.cos(rad), y: drawStart.y + length * Math.sin(rad) }, !!saved)
  }

  /** After a standard wall is placed: chain mode starts the next wall from its
   *  end (closing on the chain's first point ends it); otherwise the draw ends. */
  function afterWallPlaced(end: Pt, ok: boolean) {
    const first = chainStartRef.current
    if (ok && mode === 'draw_wall' && wallDraw.chain && !(first && dist(first, end) < 1)) {
      setDrawStart(end); setDrawCursor(end); setChainCount(n => n + 1)
      return
    }
    endWallChain()
  }

  /** Start a wall / island at p (a click, or Enter on the typed start X / Y). */
  function startWallAt(p: Pt) {
    wallStartRef.current = {}
    setDrawStart(p); setDrawCursor(p)
    chainStartRef.current = p; setChainCount(0)
  }

  /** Drop the pending start point (wall tool stays armed). */
  function endWallChain() {
    chainStartRef.current = null
    setChainCount(0)
    setDrawStart(null); setDrawCursor(null); setSnapResult(null)
  }

  /** Right-click / panel cancel: ends a chain in progress, else leaves the tool. */
  function cancelWallDraw() {
    if (mode === 'draw_wall' && wallDraw.chain && drawStart) { endWallChain(); return }
    endWallChain(); setMode('select')
  }

  // ── Dev automation bridge ─────────────────────────────────────────────────
  // Dev-only scripting surface for browser automation (window.__canvasApi).
  // Routes through the same handlers as the UI so labels, cascades, snapshots
  // and resolution behave identically to hand placement. Offsets are mm from
  // the wall's start point along its angle ("from left end").
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      const findWall = (ref: string) => {
        const w = walls.find(x => x.id === ref || x.name.toLowerCase() === ref.toLowerCase())
        if (!w) throw new Error(`Wall not found: ${ref} (have: ${walls.map(x => x.name).join(', ') || 'none'})`)
        return w
      }
      const wallOffsetPos = (w: Wall, offset: number) => {
        const rad = (w.angle * Math.PI) / 180
        return { pos_x: w.pos_x + offset * Math.cos(rad), pos_y: w.pos_y + offset * Math.sin(rad) }
      }
      const api = {
        async drawWall(opts: { x: number; y: number; length: number; angle?: number; thickness?: number; height?: number | null }) {
          captureSnapshot()
          const data: Omit<Wall, 'id' | 'created_at'> = {
            room_id: room.id,
            name: `Wall ${walls.length + 1}`,
            sort_order: walls.length, length: opts.length, angle: opts.angle ?? 0,
            pos_x: opts.x, pos_y: opts.y,
            thickness: opts.thickness ?? drawThickness, height: opts.height ?? drawHeight,
            soffit_height: null,
            wall_type: 'standard',
          }
          const saved = await dbSaveWall(data)
          if (!saved) throw new Error('drawWall: insert failed')
          setWalls(ws => [...ws, saved])
          return { id: saved.id, name: saved.name, length: saved.length, angle: saved.angle }
        },
        // back: on the wall's back face (island back) — offset is still the left end along the wall.
        async placeCabinet(opts: { def: string; wall: string; offset: number; dx?: number; back?: boolean }) {
          const w = findWall(opts.wall)
          const { data: defRow } = await supabase.from('cabinet_definitions').select('*').ilike('name', opts.def).limit(1).maybeSingle()
          if (!defRow) throw new Error(`Definition not found: ${opts.def}`)
          const draft = buildDraftFromDefinition(defRow as CabinetDefinition)
          // Anchored as the UI does (pos at the low end along the wall), on the outer face.
          const { x: pos_x, y: pos_y } = opts.back
            ? wallAnchorPoint(w, opts.offset, true, centroid(walls))
            : (p => ({ x: p.pos_x, y: p.pos_y }))(wallOffsetPos(w, opts.offset))
          await placeFromDraft(draft, w, pos_x, pos_y, !!opts.back, opts.dx)
          return { placed: opts.def, wall: w.name, offset: opts.offset, dx: opts.dx ?? draft.dx }
        },
        async updateCabinet(ref: string, patch: { dx?: number; dy?: number; dz?: number; offset?: number; pos_z?: number }) {
          const cab = cabinets.find(c => c.id === ref || c.label?.toLowerCase() === ref.toLowerCase())
          if (!cab) throw new Error(`Cabinet not found: ${ref}`)
          const u: Partial<CabinetInstance> = {}
          if (patch.dx != null) u.dx = patch.dx
          if (patch.dy != null) u.dy = patch.dy
          if (patch.dz != null) u.dz = patch.dz
          if (patch.pos_z != null) u.pos_z = patch.pos_z   // elevation from floor (floating shelves, under panels)
          if (patch.offset != null) {
            const w = walls.find(x => x.id === cab.wall_id)
            if (!w) throw new Error(`Cabinet ${cab.label} is not on a wall`)
            Object.assign(u, wallOffsetPos(w, patch.offset))
          }
          await handleUpdateCabinet(cab.id, u)
          return { updated: cab.label, ...u }
        },
        // Right-click → Add under panel on these cabinets (z_floating F7/F8).
        async addUnderPanel(refs: string[]) {
          const ids = refs.map(ref => cabinets.find(c => c.id === ref || c.label?.toLowerCase() === ref.toLowerCase())?.id)
          if (ids.some(id => !id)) throw new Error(`Cabinet not found in: ${refs.join(', ')}`)
          await handleAddUnderPanel(ids as string[])
          return { added: refs }
        },
        // Right-click → Join kicks: one kick assembly across the cabinet's straight run.
        async joinKicks(ref: string) {
          const cab = cabinets.find(c => c.id === ref || c.label?.toLowerCase() === ref.toLowerCase())
          if (!cab) throw new Error(`Cabinet not found: ${ref}`)
          await handleJoinKicks(cab.id)
          return { joined: cab.label }
        },
        // Right-click a run member → Separate kicks: dissolve its run, each cabinet gets its kick back.
        async separateKicks(ref: string) {
          const cab = cabinets.find(c => c.id === ref || c.label?.toLowerCase() === ref.toLowerCase())
          if (!cab?.kick_run_id) throw new Error(`Not in a kick run: ${ref}`)
          await handleSeparateKicks(cab.id)
          return { separated: cab.label }
        },
        // Right-click → Detach kick: one cabinet's kick as its own kick assembly.
        async detachKick(ref: string) {
          const cab = cabinets.find(c => c.id === ref || c.label?.toLowerCase() === ref.toLowerCase())
          if (!cab) throw new Error(`Cabinet not found: ${ref}`)
          await handleDetachKickSingle(cab.id)
          return { detached: cab.label }
        },
        // Right-click a joined kick → Kick split… (opens the modal for its run).
        kickSplit(ref: string) {
          const cab = cabinets.find(c => c.id === ref || c.label?.toLowerCase() === ref.toLowerCase())
          if (!cab?.kick_run_id) throw new Error(`Not in a kick run: ${ref}`)
          setKickSettingsRunId(cab.kick_run_id)
          return { run: cab.kick_run_id }
        },
        // Open the cabinet edit modal — same path as double-clicking the cabinet
        // in the plan (lets headless tests reach the Part/Shape editors).
        openCabinet(ref: string) {
          const cab = cabinets.find(c => c.id === ref || c.label?.toLowerCase() === ref.toLowerCase())
          if (!cab) throw new Error(`Cabinet not found: ${ref}`)
          setEditCabId(cab.id)
          return { opened: cab.label, id: cab.id }
        },
        // Open the benchtop edit window — same path as right-click a top → Edit….
        openBenchtop(ref: string) {
          const b = benchtops.find(x => x.id === ref || x.label?.toLowerCase() === ref.toLowerCase())
          if (!b) throw new Error(`Benchtop not found: ${ref}`)
          setSelected({ type: 'benchtop', id: b.id })
          setEditBtId(b.id)
          return { opened: b.label, id: b.id }
        },
        // Plan Edit shape (z_cabinet_shape_edit E3), as right-click → Edit shape.
        editShape(ref: string) {
          const cab = cabinets.find(c => c.id === ref || c.label?.toLowerCase() === ref.toLowerCase())
          if (!cab) throw new Error(`Cabinet not found: ${ref}`)
          startCabinetShapeEdit(cab.id)
          return { editing: cab.label, id: cab.id, editable: shapeEditable(cab) }
        },
        // Full resolved cabinet (parts, seams, hinges) for headless inspection.
        async getResolved(ref: string) {
          const cab = cabinets.find(c => c.id === ref || c.label?.toLowerCase() === ref.toLowerCase())
          if (!cab) throw new Error(`Cabinet not found: ${ref}`)
          return await dbResolveAndPersistCabinet(cab.id, { awaitPersist: true })
        },
        async getIssues() {
          const out = []
          for (const c of cabinets) {
            // awaitPersist: headless callers close the page right after this
            // returns — a background persist would be killed mid delete+insert.
            const resolved = await dbResolveAndPersistCabinet(c.id, { awaitPersist: true })
            out.push({
              id: c.id, label: c.label, class: c.assembly_class,
              dims: `${c.dx}x${c.dy}x${c.dz}`,
              errors: resolved?.errors ?? [], warnings: resolved?.warnings ?? [],
            })
          }
          return out
        },
        getState() {
          return {
            room: { id: room.id, name: room.name },
            walls: walls.map(w => ({ id: w.id, name: w.name, length: w.length, angle: w.angle, x: w.pos_x, y: w.pos_y })),
            cabinets: cabinets.map(c => {
              const w = walls.find(x => x.id === c.wall_id)
              const rad = w ? (w.angle * Math.PI) / 180 : 0
              const offset = w ? Math.round((c.pos_x - w.pos_x) * Math.cos(rad) + (c.pos_y - w.pos_y) * Math.sin(rad)) : null
              return { id: c.id, label: c.label, wall: w?.name ?? null, offset, dx: c.dx, dy: c.dy, dz: c.dz, class: c.assembly_class }
            }),
            fixtures: fixtures.map(f => ({
              id: f.id, name: f.label || f.name, mount: f.mount, x: f.x, y: f.y, rotation: f.rotation, width: f.width, depth: f.depth,
              cabinet: cabinets.find(c => c.id === f.cabinet_id)?.label ?? null, clash: fixtureClashMap.get(f.id)?.map(c => c.label) ?? [],
            })),
          }
        },
        // Same path as the Fixture panel's fields (x / y / rotation re-link to the cabinet under it).
        async updateFixture(id: string, patch: Partial<Pick<RoomFixture, 'x' | 'y' | 'rotation' | 'z' | 'width' | 'depth' | 'height'>>) {
          await fx.update(id, patch)
        },
        // Plan names printed on top of each other (e.g. WUP under panel over a WC):
        // the non-under-panel name steps back toward the wall, inside its cabinet.
        // Saved as label_offsets.plan — same as dragging it. Hand-moved names are left.
        declutterPlanLabels(opts?: { scale?: number; dryRun?: boolean }) {
          const moves = declutterPlanLabels(cabinets, walls, { scale: opts?.scale })
          if (!opts?.dryRun) for (const m of moves) saveCabLabel(m.id, 'plan', m.off)
          return moves
        },
      }
      ;(window as unknown as { __canvasApi?: typeof api }).__canvasApi = api
    }
  })

  // ── Pointer handlers ──────────────────────────────────────────────────────

  function onPointerDown(e: React.PointerEvent) {
    if (!svgRef.current) return
    svgPointerDownRef.current = true
    setContextMenu(null); setOpenMenu(null)
    const svgP = svgCoords(e)
    const wp = toWorld(svgP.x, svgP.y)
    if (e.button === 1 || (e.button === 0 && spaceRef.current)) {
      e.preventDefault()
      panRef.current = { startX: e.clientX, startY: e.clientY, panX: view.panX, panY: view.panY }
      svgRef.current.setPointerCapture(e.pointerId)
      return
    }
    if (e.button !== 0) return
    if (cabFollowing) return
    // Carrying a fixture: the drop happens on pointer-up (useFixtureInteraction).
    if (mode === 'place_fixture') { e.preventDefault(); svgRef.current.setPointerCapture(e.pointerId); return }
    // Benchtop draw tools finish on pointer-up (useBenchtopInteraction). Cutouts
    // and joins act on the selected benchtop, so they must not deselect here.
    if (mode === 'draw_benchtop' || mode === 'draw_benchtop_rect' || mode === 'draw_benchtop_l' || mode === 'draw_benchtop_u' || mode === 'draw_benchtop_line'
      || mode === 'draw_benchtop_cutout_rect' || mode === 'draw_benchtop_cutout_circle' || mode === 'draw_benchtop_join'
      || mode === 'move_benchtop') {
      e.preventDefault()
      return
    }
    // Benchtop mode: a press that reaches the canvas missed every top (tops stop
    // propagation; walls / cabinets are click-through) → deselect.
    if (mode === 'benchtop_select') {
      e.preventDefault()
      setSelected(null)
      return
    }
    // Shape edit: a press off the handles only clears the corner / edge pick.
    if (mode === 'edit_benchtop_shape') {
      e.preventDefault()
      // While a stretch follows the mouse this click places it (on pointer-up).
      if (!bt.shapeStretch) bt.setShapeSel(null)
      return
    }
    // Edit shape: edges / corners take their own clicks; a press elsewhere clears the pick.
    if (mode === 'edit_cabinet_shape') { e.preventDefault(); shp.setSel(null); return }
    // Edit edges: clicks land on the edges (plan overlay); a press elsewhere does nothing.
    if (mode === 'edit_benchtop_edges') { e.preventDefault(); return }
    if (mode === 'measure') { e.preventDefault(); return }
    if (mode === 'draw_wall' || mode === 'draw_island') {
      e.preventDefault()
      if (!drawStart) {
        const snapped = computeSnap(wp, { walls, cabinets, benchtops }, snapSettings, SNAP_PX / view.zoom).pt
        startWallAt(wallStartPoint(snapped, wallStartRef.current))   // a typed X / Y wins
        drawStartedThisDownRef.current = true
      }
      return
    }
    if (mode === 'draw_section') {
      e.preventDefault()
      if (!drawStart) {
        setDrawStart(wp); setDrawCursor(wp)
        drawStartedThisDownRef.current = true
      }
      return
    }
    if (currentPlaceInfo() || mode === 'paste') { svgRef.current.setPointerCapture(e.pointerId); return }
    commitResize()
    setSelected(null)
    setMultiSelect([])
    marqueeStartRef.current = wp
    svgRef.current?.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: React.PointerEvent) {
    const svgP = svgCoords(e)
    const wp = toWorld(svgP.x, svgP.y)
    setMouseWorld(wp)
    // Snap glyph is recomputed by the snapping branches below; default to none.
    // (No-op re-render when already null, so this is cheap on every move.)
    setSnapResult(null)

    if (panRef.current) {
      dispatchView({ type: 'pan', dx: e.clientX - panRef.current.startX - (view.panX - panRef.current.panX), dy: e.clientY - panRef.current.startY - (view.panY - panRef.current.panY) })
      panRef.current.startX = e.clientX; panRef.current.startY = e.clientY
      panRef.current.panX = view.panX; panRef.current.panY = view.panY
      return
    }

    if (sectionDrag && sectionCut) {
      const newX1 = wp.x + sectionDrag.offsetX
      const newY1 = wp.y + sectionDrag.offsetY
      const ddx = sectionCut.x2 - sectionCut.x1, ddy = sectionCut.y2 - sectionCut.y1
      setSectionCut({ ...sectionCut, x1: newX1, y1: newY1, x2: newX1 + ddx, y2: newY1 + ddy })
      return
    }

    if (bt.handlePointerMove(wp)) return
    if (fx.stretchMove({ p: wp })) return
    if (fx.handlePointerMove(wp, shiftRef.current)) return

    if (mode === 'measure') {
      const snap = computeSnap(wp, { walls, cabinets, benchtops }, snapSettings, SNAP_PX / view.zoom,
        measureStart, { ortho: ctrlRef.current, ortho45: shiftRef.current })
      setSnapResult(snap.kind ? snap : null)
      setMeasureCursor(snap.pt)
      return
    }

    if (mode === 'draw_wall' || mode === 'draw_island') {
      const snap = computeSnap(wp, { walls, cabinets, benchtops }, snapSettings, SNAP_PX / view.zoom)
      let end = snap.pt
      if (drawStart && snap.kind == null) {
        end = wallAngleSnap(drawStart, end)
      }
      const t = wallStartRef.current
      if (!drawStart) { wallHoverRef.current = end; end = wallStartPoint(end, t) }   // typed start X / Y hold
      setSnapResult(snap.kind && !(!drawStart && t.x != null && t.y != null) ? snap : null)
      setDrawCursor(end)
      return
    }
    if (mode === 'draw_section') {
      let end = wp
      if (drawStart && shiftRef.current) end = snapAngle(drawStart, end, 45)
      setDrawCursor(end)
      return
    }

    function wallFlipFor(w: Wall): boolean {
      const cx = centroid(walls)
      const inward = wallInwardNormal(w, cx)
      return (wp.x - w.pos_x) * inward.x + (wp.y - w.pos_y) * inward.y < 0
    }

    // Cursor's along-wall position (unclamped). The floating ghost is drawn
    // centred on the cursor, so landings are centred on this too.
    function cursorT(w: Wall): number {
      const wd = wallDir(w)
      return (wp.x - w.pos_x) * wd.x + (wp.y - w.pos_y) * wd.y
    }

    if (mode === 'paste' && clipboard) {
      const raw = nearestWall(wp, walls, clipboard.dx, WALL_SNAP_PX / view.zoom)
      if (!raw) { setPlaceGhost(null); return }
      const desired = cursorT(raw.wall) - clipboard.dx / 2
      const flip = wallFlipFor(raw.wall)
      const side = flip ? 'back' : 'face'
      const occupied = cabinets.filter(c => c.wall_id === raw.wall.id && !c.is_kick_assembly && cabsBlock(clipboard, c, raw.wall, room) && cabWallSide(c, raw.wall) === side).map(c => ({ t: cabT(c, raw.wall), dx: c.dx })).concat(wfOcc(raw.wall, side, clipboard))
      const t = findFreeSlot(desired, clipboard.dx, raw.wall.length, occupied)
      const cxp = centroid(walls)
      const a = wallAnchorPoint(raw.wall, t, flip, cxp)
      setPlaceGhost({ wall: raw.wall, pos_x: a.x, pos_y: a.y, islandFlip: flip, freePos: wp })
      return
    }

    const clsInfo = currentPlaceInfo()
    if (clsInfo) {
      // No distance limit — the ghost floats at the cursor and always snaps to the nearest
      // wall, matching the elevation-view placement feel (carry-in-hand + snap landing).
      const raw = nearestWall(wp, walls, clsInfo.dx, Infinity)
      if (!raw) { setPlaceGhost(null); return }
      const flip = wallFlipFor(raw.wall)
      const side = flip ? 'back' : 'face'
      const occupied = cabinets.filter(c => c.wall_id === raw.wall.id && !c.is_kick_assembly && cabsBlock({ assembly_class: clsInfo.cls, dy: clsInfo.dy, rule_overrides: { UNDER_PANEL: clsInfo.under } }, c, raw.wall, room) && cabWallSide(c, raw.wall) === side).map(c => ({ t: cabT(c, raw.wall), dx: c.dx })).concat(wfOcc(raw.wall, side, { assembly_class: clsInfo.cls, dy: clsInfo.dy, dz: clsInfo.dz }))
      // Fit into the available gap: shrink the new cabinet's width if the gap is
      // narrower than the default, rather than overlapping the neighbour.
      // fitFreeSlot centres on the cursor point itself.
      const fit = fitFreeSlot(cursorT(raw.wall), clsInfo.dx, raw.wall.length, occupied)
      const cxp = centroid(walls)
      const a = wallAnchorPoint(raw.wall, fit.t, flip, cxp)
      setPlaceGhost({ wall: raw.wall, pos_x: a.x, pos_y: a.y, islandFlip: flip, freePos: wp, fitDx: fit.dx })
      return
    }

    if (wallEndDragRef.current) {
      const d = wallEndDragRef.current
      if (!d.active) { captureSnapshot(); d.active = true }
      const b = d.base, dir = wallDir(b), be = wallEnd(b)
      const S = { x: b.pos_x, y: b.pos_y }
      const dragged = d.end === 'end' ? be : S
      // Snap targets: other walls' line ends + face corners. Walls joined at the
      // dragged end move with it, so they're left out. Ctrl = no snap.
      const tol = 8 / view.zoom
      const refs: Pt[] = ctrlRef.current ? [] : d.pre
        .filter(w => w.id !== b.id && !(dist({ x: w.pos_x, y: w.pos_y }, dragged) < 1 || dist(wallEnd(w), dragged) < 1))
        .flatMap(w => [{ x: w.pos_x, y: w.pos_y }, wallEnd(w), ...wallCorners(w)])
      const guides: { a: Pt; b: Pt }[] = []
      let u: Partial<Wall>
      if (shiftRef.current) {
        // Free: the dragged end follows the cursor; the other end stays put.
        // Snaps onto a point, else lines up in X and / or Y with one.
        let p = { x: Math.round(wp.x), y: Math.round(wp.y) }
        const hit = refs.find(r => dist(r, p) < tol)
        if (hit) p = { ...hit }
        else {
          const rx = refs.filter(r => Math.abs(r.x - p.x) < tol).sort((a, c) => Math.abs(a.x - p.x) - Math.abs(c.x - p.x))[0]
          const ry = refs.filter(r => Math.abs(r.y - p.y) < tol).sort((a, c) => Math.abs(a.y - p.y) - Math.abs(c.y - p.y))[0]
          if (rx) p.x = rx.x
          if (ry) p.y = ry.y
          if (rx) guides.push({ a: rx, b: { ...p } })
          if (ry) guides.push({ a: ry, b: { ...p } })
        }
        const from = d.end === 'end' ? S : p
        const to   = d.end === 'end' ? p : be
        const len = Math.hypot(to.x - from.x, to.y - from.y)
        if (len < 10) return
        u = { length: Math.round(len * 10) / 10, angle: Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI }
        if (d.end === 'start') { u.pos_x = p.x; u.pos_y = p.y }
      } else {
        // Along the wall's own line: length only. Snaps where the end lines up
        // square-on with another wall's end or face corner (parallel alignment).
        let t = Math.round((wp.x - S.x) * dir.x + (wp.y - S.y) * dir.y)
        let best: { r: Pt; tr: number } | null = null
        for (const r of refs) {
          const tr = (r.x - S.x) * dir.x + (r.y - S.y) * dir.y
          if (Math.abs(tr - t) < tol && (!best || Math.abs(tr - t) < Math.abs(best.tr - t))) best = { r, tr }
        }
        if (best) t = Math.round(best.tr * 10) / 10
        if (d.end === 'end') u = { length: Math.max(10, t) }
        else {
          t = Math.min(t, b.length - 10)
          u = { pos_x: S.x + t * dir.x, pos_y: S.y + t * dir.y, length: b.length - t }
        }
        if (best) guides.push({ a: best.r, b: { x: S.x + t * dir.x, y: S.y + t * dir.y } })
      }
      setAlignGuides(guides)
      const propagated = computeJointUpdates(d.pre, b.id, b, { ...b, ...u })
      d.u = u; d.propagated = propagated
      setWalls(d.pre.map(w => {
        if (w.id === b.id) return { ...w, ...u }
        const p = propagated.find(x => x.id === w.id)
        return p ? { ...w, ...p.update } : w
      }))
      return
    }

    if (wallDragRef.current) {
      const d = wallDragRef.current
      // Same 3px dead zone as cabinet drags so a click never nudges a wall.
      if (!d.active && dist(svgP, d.startPx) < 3) return
      if (!d.active) { captureSnapshot(); d.active = true }
      let dx = wp.x - d.start.x, dy = wp.y - d.start.y
      if (ctrlRef.current) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0 }   // Ctrl = ortho
      applyWallDrag(d, dx, dy, false)
      return
    }

    if (marqueeStartRef.current && mode === 'select') {
      setMarquee({ x1: marqueeStartRef.current.x, y1: marqueeStartRef.current.y, x2: wp.x, y2: wp.y })
    }

    if (cabDragRef.current && mode === 'select') {
      // Require 3 screen pixels of movement before activating drag — prevents accidental
      // micro-drags when clicking quickly.
      if (!cabDragOriginRef.current || dist(svgP, cabDragOriginRef.current) >= 3) {
        const { cabId, assemblyClass, wall, cabDX, dragOffset } = cabDragRef.current
        const wd = wallDir(wall)
        const cursorT = (wp.x - wall.pos_x) * wd.x + (wp.y - wall.pos_y) * wd.y
        const dragCab = cabinets.find(c => c.id === cabId)
        // Clamp on the stretch of wall the cabinet stands on (an angled corner
        // filler's other leg stands past the wall's end — z_angled_filler).
        const sp = dragCab ? cabWallSpan(dragCab, wall, cabWallPerp(dragCab, wall, wallInwardNormal(wall, centroid(walls)))) : { lo: 0, hi: cabDX }
        const desired = Math.max(-sp.lo, Math.min(wall.length - sp.hi, cursorT - dragOffset))
        const dragSide = dragCab ? cabWallSide(dragCab, wall) : 'face'
        const occupied = cabinets.filter(c => c.id !== cabId && c.wall_id === wall.id && !c.is_kick_assembly && cabsBlock(dragCab ?? { assembly_class: assemblyClass, dy: 9999 }, c, wall, room) && cabWallSide(c, wall) === dragSide).map(c => ({ t: cabT(c, wall), dx: c.dx })).concat(wfOcc(wall, dragSide, dragCab ?? { assembly_class: assemblyClass, dy: 9999 }))
        // Ctrl = force placement: land exactly at the cursor, ignoring other cabinets.
        const t = ctrlRef.current ? desired : slideToFreeSlot(desired + sp.lo, sp.hi - sp.lo, wall.length, occupied, dragCab ? cabT(dragCab, wall) + sp.lo : undefined) - sp.lo
        const cxp = centroid(walls)
        const a = wallAnchorPoint(wall, t, dragSide === 'back', cxp, dragCab ? cabGap(dragCab) : 0)
        setCabDrag({ id: cabId, pos_x: a.x, pos_y: a.y })
      }
    }

    if (cabFollowing && mode === 'select') {
      const { id, assemblyClass } = cabFollowing
      const cab = cabinets.find(c => c.id === id)
      if (cab) {
        // No distance limit — ghost always snaps to nearest wall regardless of cursor position
        const raw = nearestWall(wp, walls, cab.dx, Infinity)
        if (raw) {
          const desired = cursorT(raw.wall) - cab.dx / 2
          // Side the cabinet will land on (cursor side of the wall) — not its current
          // rotation, which is meaningless against a different wall.
          const flip = wallFlipFor(raw.wall)
          const moveSide = flip ? 'back' : 'face'
          const occupied = cabinets.filter(c => c.id !== id && c.wall_id === raw.wall.id && !c.is_kick_assembly && cabsBlock(cab, c, raw.wall, room) && cabWallSide(c, raw.wall) === moveSide).map(c => ({ t: cabT(c, raw.wall), dx: c.dx })).concat(wfOcc(raw.wall, moveSide, cab))
          // Same-wall move → keep it on the drag side (no bounce-back); cross-wall → free slot.
          const origT = raw.wall.id === cab.wall_id ? cabT(cab, raw.wall) : undefined
          const inw = wallInwardNormal(raw.wall, centroid(walls))
          const sp = cabWallSpan(cab, raw.wall, flip ? { x: -inw.x, y: -inw.y } : inw)
          // Ctrl = force placement (still on the wall), ignoring other cabinets.
          const t = ctrlRef.current
            ? Math.max(-sp.lo, Math.min(raw.wall.length - sp.hi, desired))
            : slideToFreeSlot(Math.max(0, desired + sp.lo), sp.hi - sp.lo, raw.wall.length, occupied, origT != null ? origT + sp.lo : undefined) - sp.lo
          const cxp = centroid(walls)
          const a = wallAnchorPoint(raw.wall, t, flip, cxp, cabGap(cab))
          setCabMoveDrag({ id, wall: raw.wall, pos_x: a.x, pos_y: a.y, islandFlip: flip, freePos: wp })
        }
      }
    }

    if (cabResize && mode === 'select') {
      const { side, wall, perp, startCabT, startCabEndT, cabId } = cabResize
      const wd = wallDir(wall)
      const resizingCab = cabinets.find(c => c.id === cabId)
      const resizingCls = resizingCab?.assembly_class ?? 'base'
      const resizingSide = resizingCab ? cabWallSide(resizingCab, wall) : 'face'
      // Neighbours on the same wall side used for collision clamping. A kick
      // assembly is a plinth that sits in front of the cabinets it spans, so it
      // resizes freely (clamped only by the wall) — never by the units it overlaps.
      const neighbours = resizingCab?.is_kick_assembly ? [] : cabinets
        .filter(c => c.id !== cabId && c.wall_id === wall.id && !c.is_kick_assembly && cabsBlock(resizingCab ?? { assembly_class: resizingCls, dy: 9999 }, c, wall, room) && cabWallSide(c, wall) === resizingSide)
        .map(c => ({ t: cabT(c, wall), dx: c.dx })).concat(wfOcc(wall, resizingSide, resizingCab ?? { assembly_class: resizingCls, dy: 9999 }))
      if (side === 'right') {
        const cursorT = (wp.x - wall.pos_x) * wd.x + (wp.y - wall.pos_y) * wd.y
        // Hard limit: left edge of nearest neighbour to the right
        const rightBound = neighbours
          .filter(o => o.t > startCabT + 1)
          .reduce((min, o) => Math.min(min, o.t), wall.length)
        const newDx = Math.max(MIN_STRETCH, Math.min(rightBound - startCabT, cursorT - startCabT))
        setCabResize(r => r ? { ...r, liveValue: Math.round(newDx) } : r)
      } else if (side === 'left') {
        const cursorT = (wp.x - wall.pos_x) * wd.x + (wp.y - wall.pos_y) * wd.y
        // Hard limit: right edge of nearest neighbour to the left
        const leftBound = neighbours
          .filter(o => o.t + o.dx < startCabEndT - 1)
          .reduce((max, o) => Math.max(max, o.t + o.dx), 0)
        const newT = Math.max(leftBound, Math.min(startCabEndT - MIN_STRETCH, cursorT))
        const newDx = startCabEndT - newT
        // Shift the anchor along the wall (keeps a back-side cabinet on the outer face).
        const base = resizingCab ? { x: resizingCab.pos_x, y: resizingCab.pos_y, t: cabT(resizingCab, wall) } : { x: wall.pos_x, y: wall.pos_y, t: 0 }
        setCabResize(r => r ? { ...r, liveValue: Math.round(newDx), livePosX: base.x + (newT - base.t) * wd.x, livePosY: base.y + (newT - base.t) * wd.y } : r)
      } else {
        const cab = cabinets.find(c => c.id === cabId)
        if (cab) {
          const cursorPerp = (wp.x - cab.pos_x) * perp.x + (wp.y - cab.pos_y) * perp.y
          const newDz = Math.max(MIN_STRETCH, Math.min(2000, cursorPerp))
          setCabResize(r => r ? { ...r, liveValue: Math.round(newDz) } : r)
        }
      }
    }
  }

  async function onPointerUp(e: React.PointerEvent) {
    // Discard any pointerup that has no matching pointerdown on this SVG.
    // This prevents phantom events from navigation clicks creating walls/cabinets.
    if (!svgPointerDownRef.current) return
    svgPointerDownRef.current = false

    if (panRef.current) { panRef.current = null; return }
    if (e.button !== 0) return
    if (sectionDrag) { setSectionDrag(null); return }
    if (cabFollowing) return

    const svgP = svgCoords(e)
    const wp = toWorld(svgP.x, svgP.y)

    if (wallDragRef.current) {
      const d = wallDragRef.current
      wallDragRef.current = null
      if (!d.active) {
        // Plain click on a member of the set → just that wall.
        setSelected({ type: 'wall', id: d.clickedId }); setMultiWalls([])
        return
      }
      let dx = wp.x - d.start.x, dy = wp.y - d.start.y
      if (ctrlRef.current) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0 }
      dx = Math.round(dx); dy = Math.round(dy)
      // Pre-drag walls: state already holds the live-moved copies.
      const pre = walls.map(w => d.base.walls.find(b => b.id === w.id) ?? w)
      const neighbours = (dx || dy) ? detachedNeighbours(pre, d.ids) : []
      if (neighbours.length) {
        await applyWallDrag(d, dx, dy, false)
        const canStretch = neighbours.every(n => stretchNeighbour(pre.find(w => w.id === n.id)!, n, dx, dy))
        setWallDetach({ d, dx, dy, pre, neighbours, canStretch })
        return
      }
      await applyWallDrag(d, dx, dy, true)
      return
    }

    if (await bt.handlePointerUp(wp)) return
    if (fx.stretch) return   // committed by the click (onSVGClick), like a cabinet resize
    if (await fx.handlePointerUp(wp, shiftRef.current)) return

    if (mode === 'measure') {
      const snap = computeSnap(wp, { walls, cabinets, benchtops }, snapSettings, SNAP_PX / view.zoom,
        measureStart, { ortho: ctrlRef.current, ortho45: shiftRef.current })
      if (!measureStart || measureEnd) {
        // Begin a fresh measurement (first click, or click after one is complete).
        setMeasureStart(snap.pt); setMeasureEnd(null); setMeasureCursor(snap.pt)
      } else {
        setMeasureEnd(snap.pt)
      }
      return
    }

    if (mode === 'draw_wall' || mode === 'draw_island') {
      if (drawStartedThisDownRef.current) { drawStartedThisDownRef.current = false; return }
      const isIsland = mode === 'draw_island'
      if (drawStart && !placingRef.current) {
        placingRef.current = true
        const snap = computeSnap(wp, { walls, cabinets, benchtops }, snapSettings, SNAP_PX / view.zoom)
        let end = snap.pt
        if (snap.kind == null) {
          end = wallAngleSnap(drawStart, end)
        }
        const adjStart = drawStart
        const adjEnd   = end
        const len = dist(adjStart, adjEnd)
        if (len >= MIN_WALL_LEN) {
          captureSnapshot()
          const angle = toDeg(Math.atan2(adjEnd.y - adjStart.y, adjEnd.x - adjStart.x))
          const data: Omit<Wall, 'id' | 'created_at'> = {
            room_id: room.id,
            name: isIsland ? `Island ${walls.filter(w => w.wall_type === 'island').length + 1}` : `Wall ${walls.length + 1}`,
            sort_order: walls.length, length: len, angle,
            pos_x: adjStart.x, pos_y: adjStart.y,
            thickness: isIsland ? 0 : drawThickness, height: drawHeight,
            soffit_height: isIsland ? null : drawSoffit,
            wall_type: isIsland ? 'island' : 'standard',
          }
          const saved = await dbSaveWall(data)
          if (saved) { setWalls(ws => [...ws, saved]); setSelected({ type: 'wall', id: saved.id }) }
          if (isIsland) { setDrawStart(null); setDrawCursor(null) }
          else afterWallPlaced(adjEnd, !!saved)
        } else {
          // A click on the start point (e.g. double-click) finishes the chain.
          endWallChain()
        }
        placingRef.current = false
      }
      return
    }

    if (mode === 'draw_section') {
      if (drawStartedThisDownRef.current) { drawStartedThisDownRef.current = false; return }
      if (drawStart && !placingRef.current) {
        placingRef.current = true
        let end = wp
        if (shiftRef.current) end = snapAngle(drawStart, end, 45)
        const len = dist(drawStart, end)
        if (len >= 20) {
          setSectionCut({ x1: drawStart.x, y1: drawStart.y, x2: end.x, y2: end.y, lookDir: 1 })
          switchView('section')
        }
        setDrawStart(null); setDrawCursor(null)
        placingRef.current = false
      }
      return
    }

    if (mode === 'paste') {
      let ghost = placeGhost
      if (!ghost && clipboard) {
        const raw = nearestWall(wp, walls, clipboard.dx, WALL_SNAP_PX / view.zoom)
        if (raw) {
          const wd2 = wallDir(raw.wall)
          const desired = (wp.x - raw.wall.pos_x) * wd2.x + (wp.y - raw.wall.pos_y) * wd2.y - clipboard.dx / 2
          const pasteFlip = (() => {
            const cx2 = centroid(walls)
            const inw = wallInwardNormal(raw.wall, cx2)
            return (wp.x - raw.wall.pos_x) * inw.x + (wp.y - raw.wall.pos_y) * inw.y < 0
          })()
          const pasteSide = pasteFlip ? 'back' : 'face'
          const occupied = cabinets.filter(c => c.wall_id === raw.wall.id && !c.is_kick_assembly && cabsBlock(clipboard, c, raw.wall, room) && cabWallSide(c, raw.wall) === pasteSide).map(c => ({ t: cabT(c, raw.wall), dx: c.dx })).concat(wfOcc(raw.wall, pasteSide, clipboard))
          const t = findFreeSlot(desired, clipboard.dx, raw.wall.length, occupied)
          ghost = { wall: raw.wall, pos_x: raw.wall.pos_x + t * wd2.x, pos_y: raw.wall.pos_y + t * wd2.y, islandFlip: pasteFlip }
        }
      }
      if (ghost && clipboard) {
        if (clipboardGroup.length > 1) await pasteGroupAt(ghost.wall, ghost.pos_x, ghost.pos_y, ghost.islandFlip ?? false)
        else await pasteCabinet(ghost.wall, ghost.pos_x, ghost.pos_y, ghost.islandFlip)
        setMode('select'); setPlaceGhost(null)
      }
      return
    }

    const clsInfo = currentPlaceInfo()
    if (clsInfo) {
      if (placeGhost && !placingRef.current) {
        placingRef.current = true
        if (clsInfo.definitionId && armedDraft) {
          await placeFromDraft(armedDraft, placeGhost.wall, placeGhost.pos_x, placeGhost.pos_y, placeGhost.islandFlip, placeGhost.fitDx)
        } else {
          await placeCabinet(placeGhost.wall, placeGhost.pos_x, placeGhost.pos_y, clsInfo.cls, clsInfo.ep, placeGhost.islandFlip, placeGhost.fitDx)
        }
        setPlaceGhost(null); setMode('select'); setArmedDef(null); setArmedDraft(null)
        placingRef.current = false
      }
      return
    }

    if (cabDragRef.current) {
      const { cabId } = cabDragRef.current
      cabDragRef.current = null; cabDragOriginRef.current = null
      if (cabDrag) {
        const origCab = cabinets.find(c => c.id === cabId)
        const moved = !origCab ||
          Math.abs(cabDrag.pos_x - origCab.pos_x) + Math.abs(cabDrag.pos_y - origCab.pos_y) > 2
        setCabDrag(null)
        if (moved) {
          captureSnapshot()
          await handleUpdateCabinet(cabId, { pos_x: cabDrag.pos_x, pos_y: cabDrag.pos_y })
        }
      }
      return
    }

    if (marqueeStartRef.current) {
      const start = marqueeStartRef.current
      marqueeStartRef.current = null
      setMarquee(null)
      const widthPx = Math.abs(wp.x - start.x) * view.zoom
      const heightPx = Math.abs(wp.y - start.y) * view.zoom
      if (widthPx > 5 || heightPx > 5) {
        const minX = Math.min(start.x, wp.x), maxX = Math.max(start.x, wp.x)
        const minY = Math.min(start.y, wp.y), maxY = Math.max(start.y, wp.y)
        const inBox = (p: Pt) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY
        // Walls fully inside the box take the selection (a box round a room
        // means the walls); otherwise it picks the cabinets it encloses.
        const wallIds = walls.filter(w => inBox({ x: w.pos_x, y: w.pos_y }) && inBox(wallEnd(w))).map(w => w.id)
        if (wallIds.length) {
          setSelected({ type: 'wall', id: wallIds[0] })
          setMultiWalls(wallIds.length >= 2 ? wallIds : [])
          return
        }
        const cxpt = centroid(walls)
        const ids = cabinets.filter(cab => {
          const wall = walls.find(w => w.id === cab.wall_id)
          if (!wall) return false
          const basePerp = wallInwardNormal(wall, cxpt)
          const perp = cabWallPerp(cab, wall, basePerp)
          // Full enclosure: every corner of the cabinet must be inside the box.
          return cabinetCornerPts(cab, wall, perp).every(p =>
            p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY)
        }).map(c => c.id)
        if (ids.length >= 2) {
          setMultiSelect(ids)
          setSelected({ type: 'cabinet', id: ids[0] })
        } else if (ids.length === 1) {
          setSelected({ type: 'cabinet', id: ids[0] })
          setMultiSelect([])
        }
      }
    }
  }

  // Translate the dragged walls and what sits on them from their pre-drag
  // copies. Live moves only touch state; `persist` writes the final delta.
  // Joints to walls outside the drag are left where they are (they come apart).
  async function applyWallDrag(d: NonNullable<typeof wallDragRef.current>, dx: number, dy: number, persist: boolean) {
    const { base } = d
    const wMap = new Map(base.walls.map(w => [w.id, { pos_x: w.pos_x + dx, pos_y: w.pos_y + dy }]))
    const cMap = new Map(base.cabs.map(c => [c.id, { pos_x: c.pos_x + dx, pos_y: c.pos_y + dy }]))
    const fn = translateFn(dx, dy)
    const bMap = new Map(base.bts.map(b => [b.id, transformBenchtop(b, fn)]))
    const xMap = new Map(base.fxs.map(x => [x.id, { x: x.x + dx, y: x.y + dy }]))
    setWalls(ws => ws.map(w => wMap.has(w.id) ? { ...w, ...wMap.get(w.id)! } : w))
    setCabinets(cs => cs.map(c => cMap.has(c.id) ? { ...c, ...cMap.get(c.id)! } : c))
    setBenchtops(bs => bs.map(b => bMap.has(b.id) ? { ...b, ...bMap.get(b.id)! } : b))
    setFixtures(xs => xs.map(x => xMap.has(x.id) ? { ...x, ...xMap.get(x.id)! } : x))
    if (!persist || (!dx && !dy)) return
    await Promise.all([
      ...[...wMap].map(([id, u]) => dbUpdateWall(id, u)),
      ...[...cMap].map(([id, u]) => dbUpdateCabinet(id, u)),
      // Direct writes: the hooks' update helpers each take their own undo
      // snapshot, which would split one drag into several undo steps.
      ...[...bMap].map(async ([id, u]) => { const { error } = await supabase.from('benchtop_instances').update(u).eq('id', id); if (error) console.error(error) }),
      ...[...xMap].map(async ([id, u]) => { const { error } = await supabase.from('room_fixtures').update({ ...u, updated_at: new Date().toISOString() }).eq('id', id); if (error) console.error(error) }),
    ])
  }

  // Wall end grabber: drop (save) or cancel (put the walls back).
  async function dropWallEnd() {
    const d = wallEndDragRef.current
    wallEndDragRef.current = null
    setWallEndFollowing(false); setAlignGuides([])
    if (!d?.active || !d.u) return
    await Promise.all([
      dbUpdateWall(d.base.id, d.u),
      ...(d.propagated ?? []).map(({ id, update }) => dbUpdateWall(id, update)),
    ])
  }
  function cancelWallEnd() {
    const d = wallEndDragRef.current
    wallEndDragRef.current = null
    setWallEndFollowing(false); setAlignGuides([])
    if (d?.active) setWalls(d.pre)
  }
  // While an end is picked up, the next click anywhere on the canvas drops it
  // (captured before walls / cabinets see it); right-click or Esc cancels.
  useEffect(() => {
    if (!wallEndFollowing) return
    const inSvg = (t: EventTarget | null) => !!(t instanceof Node && svgRef.current?.contains(t))
    const down = (e: PointerEvent) => {
      if (!inSvg(e.target)) return
      e.stopPropagation(); e.preventDefault()
      if (e.button === 0) void dropWallEnd()
      else if (e.button === 2) cancelWallEnd()
    }
    const swallow = (e: MouseEvent) => { if (inSvg(e.target)) { e.stopPropagation(); e.preventDefault() } }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); cancelWallEnd() } }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('click', swallow, true)
    window.addEventListener('contextmenu', swallow, true)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('click', swallow, true)
      window.removeEventListener('contextmenu', swallow, true)
      window.removeEventListener('keydown', key, true)
    }
  })

  // Typed move from the wall panels — same as dropping a drag of these walls by
  // (dx, dy): everything on them comes along, and joined walls left behind ask
  // detach / stretch / move all.
  async function moveWallsBy(ids: string[], dx: number, dy: number) {
    dx = Math.round(dx * 10) / 10; dy = Math.round(dy * 10) / 10
    if (!ids.length || (!dx && !dy)) return
    captureSnapshot()
    const d: WallDrag = {
      ids, start: { x: 0, y: 0 }, startPx: { x: 0, y: 0 }, active: true, clickedId: ids[0],
      base: {
        walls: walls.filter(w => ids.includes(w.id)),
        cabs: cabinets.filter(c => c.wall_id && ids.includes(c.wall_id)),
        bts: benchtops.filter(b => b.wall_id && ids.includes(b.wall_id)),
        fxs: fixtures.filter(x => x.wall_id && ids.includes(x.wall_id)),
      },
    }
    const pre = walls
    const neighbours = detachedNeighbours(pre, ids)
    if (neighbours.length) {
      await applyWallDrag(d, dx, dy, false)
      const canStretch = neighbours.every(n => stretchNeighbour(pre.find(w => w.id === n.id)!, n, dx, dy))
      setWallDetach({ d, dx, dy, pre, neighbours, canStretch })
      return
    }
    await applyWallDrag(d, dx, dy, true)
  }

  async function resolveWallDetach(choice: WallDetachChoice) {
    const p = wallDetach
    if (!p) return
    setWallDetach(null)
    const { d, dx, dy, pre } = p
    if (choice === 'cancel') { await applyWallDrag(d, 0, 0, false); return }
    if (choice === 'detach') { await applyWallDrag(d, dx, dy, true); return }
    if (choice === 'move_all') {
      // Put the drag back, then move the whole joined group from its pre-drag state.
      await applyWallDrag(d, 0, 0, false)
      const ids = connectedWallIds(pre, d.ids)
      const orig = <T extends { id: string }>(list: T[], base: T[]) => list.map(x => base.find(b => b.id === x.id) ?? x)
      const cabs = orig(cabinets, d.base.cabs), bts = orig(benchtops, d.base.bts), fxs = orig(fixtures, d.base.fxs)
      const all: WallDrag = { ...d, ids, base: {
        walls: pre.filter(w => ids.includes(w.id)),
        cabs: cabs.filter(c => c.wall_id && ids.includes(c.wall_id)),
        bts: bts.filter(b => b.wall_id && ids.includes(b.wall_id)),
        fxs: fxs.filter(x => x.wall_id && ids.includes(x.wall_id)),
      } }
      await applyWallDrag(all, dx, dy, true)
      if (ids.length >= 2) { setSelected({ type: 'wall', id: d.clickedId }); setMultiWalls(ids) }
      return
    }
    // stretch: moved walls go where they were dropped; each joined wall's
    // joined end follows, and what sits on it turns with it about its free end.
    await applyWallDrag(d, dx, dy, true)
    const writes: PromiseLike<unknown>[] = []
    for (const n of p.neighbours) {
      const w = pre.find(x => x.id === n.id)!
      const r = stretchNeighbour(w, n, dx, dy)
      if (!r) continue
      const cab = (c: CabinetInstance) => { const q = r.fn({ x: c.pos_x, y: c.pos_y }); return { pos_x: q.x, pos_y: q.y, rotation: c.rotation + r.turn } }
      const fixt = (x: RoomFixture) => { const q = r.fn({ x: x.x, y: x.y }); return { x: q.x, y: q.y, rotation: x.rotation + r.turn } }
      const cMap = new Map(cabinets.filter(c => c.wall_id === w.id).map(c => [c.id, cab(c)]))
      const bMap = new Map(benchtops.filter(b => b.wall_id === w.id).map(b => [b.id, transformBenchtop(b, r.fn)]))
      const xMap = new Map(fixtures.filter(x => x.wall_id === w.id).map(x => [x.id, fixt(x)]))
      setWalls(ws => ws.map(x => x.id === w.id ? { ...x, ...r.update } : x))
      setCabinets(cs => cs.map(c => cMap.has(c.id) ? { ...c, ...cMap.get(c.id)! } : c))
      setBenchtops(bs => bs.map(b => bMap.has(b.id) ? { ...b, ...bMap.get(b.id)! } : b))
      setFixtures(xs => xs.map(x => xMap.has(x.id) ? { ...x, ...xMap.get(x.id)! } : x))
      writes.push(dbUpdateWall(w.id, r.update))
      for (const [id, u] of cMap) writes.push(dbUpdateCabinet(id, u))
      for (const [id, u] of bMap) writes.push(supabase.from('benchtop_instances').update(u).eq('id', id).then(({ error }) => { if (error) console.error(error) }))
      for (const [id, u] of xMap) writes.push(supabase.from('room_fixtures').update({ ...u, updated_at: new Date().toISOString() }).eq('id', id).then(({ error }) => { if (error) console.error(error) }))
    }
    await Promise.all(writes)
  }

  function onWallPointerDown(e: React.PointerEvent, wallId: string) {
    const clickable = mode !== 'draw_wall' && mode !== 'draw_island' && mode !== 'paste' && mode !== 'edit_cabinet_shape' && !currentPlaceInfo()
    if (!clickable || e.button !== 0 || spaceRef.current) return
    e.stopPropagation()
    // Moving a cabinet → leave the click to onSVGClick, which drops it. An island's
    // hit line is where its cabinets land, so the drop click nearly always hits it.
    if (cabFollowing) return
    svgPointerDownRef.current = true
    setContextMenu(null); setOpenMenu(null)
    setCabResize(null)
    setMultiSelect([])
    // Pressing a wall that's already selected (alone or in the set) arms a drag.
    const inSet = multiWalls.length >= 2 && multiWalls.includes(wallId)
    if (!e.shiftKey && (inSet || (selected?.type === 'wall' && selected.id === wallId))) {
      const ids = inSet ? multiWalls : [wallId]
      const svgP = svgCoords(e)
      wallDragRef.current = {
        ids, start: toWorld(svgP.x, svgP.y), startPx: svgP, active: false, clickedId: wallId,
        base: {
          walls: walls.filter(w => ids.includes(w.id)),
          cabs: cabinets.filter(c => c.wall_id && ids.includes(c.wall_id)),
          bts: benchtops.filter(b => b.wall_id && ids.includes(b.wall_id)),
          fxs: fixtures.filter(x => x.wall_id && ids.includes(x.wall_id)),
        },
      }
      svgRef.current?.setPointerCapture(e.pointerId)
      return
    }
    // Shift+click adds / removes a wall from the multi-wall selection.
    if (e.shiftKey && selected?.type === 'wall') {
      const cur = multiWalls.length ? multiWalls : [selected.id]
      const next = cur.includes(wallId) ? cur.filter(id => id !== wallId) : [...cur, wallId]
      if (next.length === 0) { setSelected(null); setMultiWalls([]); return }
      setSelected({ type: 'wall', id: next.includes(wallId) ? wallId : next[0] })
      setMultiWalls(next.length >= 2 ? next : [])
      return
    }
    setSelected({ type: 'wall', id: wallId })
    setMultiWalls([])
  }

  function onCabinetPointerDown(e: React.PointerEvent, cab: CabinetInstance) {
    if (mode !== 'select' || e.button !== 0) return
    e.stopPropagation()
    // Moving a cabinet → clicking on any cabinet (usually the moving one itself,
    // on a small move) drops it rather than cancelling the move.
    if (cabFollowing) { void commitCabMove(); return }
    // stopPropagation blocks the SVG onPointerDown, so set this ref here —
    // otherwise onPointerUp's phantom-event guard exits early and the drag save never fires.
    svgPointerDownRef.current = true
    setContextMenu(null); setOpenMenu(null)
    commitResize()
    // More than one cabinet under the pointer → list them, select on pick.
    if (!shiftRef.current) {
      const ids = cabinetsAtPoint(e.clientX, e.clientY)
      // Splashback bands sit under the cabinets on the wall face — list them too.
      const sbIds = splashbacksAtPoint(e.clientX, e.clientY)
      if (ids.length > 1 || sbIds.length) { setCabPickHover(null); setCabPicker({ ids, sbIds, x: e.clientX, y: e.clientY }); return }
    }
    setSelected({ type: 'cabinet', id: cab.id })

    if (shiftRef.current) {
      setMultiSelect(prev => {
        const base = prev.length === 0 && selected?.type === 'cabinet' ? [selected.id] : prev
        return base.includes(cab.id) ? base.filter(id => id !== cab.id) : [...base, cab.id]
      })
      return
    }

    setMultiSelect([])
  }

  function onCabinetCrosshairClick(e: React.MouseEvent, cab: CabinetInstance) {
    if (mode !== 'select') return
    e.stopPropagation()
    if (cabFollowing) {
      // Already moving a cabinet → this click drops it (Esc cancels).
      void commitCabMove()
    } else {
      setCabResize(null); setMultiSelect([])
      setSelected({ type: 'cabinet', id: cab.id })
      // Seed ghost immediately at cabinet's current position so it's visible before any cursor movement.
      // islandFlip carries the back-side flag (for both islands and standard walls) so a seeded
      // back cabinet keeps its orientation if committed before the cursor moves.
      const wall = walls.find(w => w.id === cab.wall_id)
      if (wall) {
        const islandFlip = cabWallSide(cab, wall) === 'back'
        setCabMoveDrag({ id: cab.id, wall, pos_x: cab.pos_x, pos_y: cab.pos_y, islandFlip })
      }
      setCabFollowing({ id: cab.id, assemblyClass: cab.assembly_class })
    }
  }

  async function onSVGClick(e: React.MouseEvent) {
    if (cabResize) { commitResize(); return }
    if (fx.stretch) { void fx.commitStretch(); return }
    if (!cabFollowing) return
    await commitCabMove()
  }

  // Drop the crosshair-moved cabinet at its landing spot. Called by ANY click while
  // following — a small move leaves the cursor over the cabinet itself (or its
  // crosshair), and those clicks must drop it, not cancel. No-op drops just end.
  async function commitCabMove() {
    if (!cabFollowing) return
    const { id } = cabFollowing
    const move = cabMoveDrag
    setCabFollowing(null)
    setCabMoveDrag(null)
    if (!move) return
    const { wall, pos_x, pos_y, islandFlip } = move
    const cab = cabinets.find(c => c.id === id)
    const newRotation = islandFlip ? wall.angle + 180 : wall.angle
    const moved = !cab || cab.wall_id !== wall.id ||
      Math.hypot(pos_x - cab.pos_x, pos_y - cab.pos_y) > 0.01 ||
      ((cab.rotation - newRotation) % 360 + 360) % 360 !== 0
    if (!moved) return
    captureSnapshot()
    await handleUpdateCabinet(id, { wall_id: wall.id, pos_x, pos_y, rotation: newRotation })
  }

  function onCabinetContextMenu(e: React.MouseEvent, cabId: string) {
    e.preventDefault(); e.stopPropagation()
    if (mode === 'edit_cabinet_shape') return
    // Stacked cabinets: the selected (or a multi-selected) one under the pointer
    // gets the menu, not just the top-drawn one.
    const under = cabinetsAtPoint(e.clientX, e.clientY)
    const selId = selected?.type === 'cabinet' ? selected.id : null
    const keep = (selId && under.includes(selId) ? selId : null) ?? under.find(id => multiSelect.includes(id))
    if (keep) cabId = keep
    if (!multiSelect.includes(cabId)) setMultiSelect([])
    setSelected({ type: 'cabinet', id: cabId })
    setContextMenu({ x: e.clientX, y: e.clientY, cabId })
  }

  function onBlankWallContextMenu(e: React.MouseEvent, wallId: string, wallT: number) {
    setContextMenu({ x: e.clientX, y: e.clientY, elevWallId: wallId, elevWallT: wallT })
  }

  const { handleInsertAdjacent, handleSplitCabinet, handleInsertCabinetAtElevT } = useCabinetOps({
    cabinets, walls, room, captureSnapshot,
    setCabinets, setSelected, setResolvedParts, setSplitCabId,
    applyInputColours, applyInputEdgebands,
    handleUpdateCabinet, placeCabinet,
  })

  function onCabinetDoubleClick(e: React.MouseEvent, cabId: string) {
    e.stopPropagation()
    if (!getUserPrefs().cabinetDoubleClickEdit) return
    setContextMenu(null)
    setEditCabId(cabId)
  }

  function onCabMarkerClick(e: React.MouseEvent, cab: CabinetInstance, side: 'left' | 'right' | 'front', wall: Wall, perp: { x: number; y: number }) {
    if (mode !== 'select') return
    e.stopPropagation()
    setContextMenu(null); setOpenMenu(null)
    setSelected({ type: 'cabinet', id: cab.id })
    // Commit any existing resize before starting a new one
    commitResize()
    const t = cabT(cab, wall)
    const dim: 'dx' | 'dz' = side === 'front' ? 'dz' : 'dx'
    setCabResize({
      cabId: cab.id, dim, side, wall, perp,
      startCabT: t, startCabEndT: t + cab.dx,
      liveValue: dim === 'dx' ? cab.dx : cab.dz,
    })
  }

  function onSectionLinePointerDown(e: React.PointerEvent) {
    if (!sectionCut || e.button !== 0) return
    e.stopPropagation()
    svgPointerDownRef.current = true
    const svgP = svgCoords(e)
    const wp = toWorld(svgP.x, svgP.y)
    setSectionDrag({ offsetX: sectionCut.x1 - wp.x, offsetY: sectionCut.y1 - wp.y })
    svgRef.current?.setPointerCapture(e.pointerId)
  }

  function onResizePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault()
    sidebarResizeRef.current = { startX: e.clientX, startW: sidebarW }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function onResizePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!sidebarResizeRef.current) return
    setSidebarW(Math.max(120, Math.min(480, sidebarResizeRef.current.startW + e.clientX - sidebarResizeRef.current.startX)))
  }
  function onResizePointerUp() { sidebarResizeRef.current = null }

  const { handleEqualizeWidths, handleAlignLeft, handleAlignRight } = useMultiSelectOps({
    multiSelect, cabinets, walls, room, handleUpdateCabinet, setContextMenu,
  })

  // ── Project / Room save handlers ──────────────────────────────────────────

  function reResolveAllCabinets() {
    // Room/job settings feed the cascade every cabinet resolves through, so the
    // shared cascade cache must go before anything re-resolves.
    invalidateResolverCaches()
    for (const cab of cabinets) {
      dbResolveAndPersistCabinet(cab.id).then(resolved => {
        if (resolved) {
          setResolvedParts(m => new Map(m).set(cab.id, resolved))
          applyInputColours(cab.id)
          applyInputEdgebands(cab.id)
        }
      })
    }
  }

  // The AI helper changed, added or deleted these cabinets on the server
  // (z_ai_helper AI2/AI3): take the saved rows (an id with no row was deleted) and
  // re-resolve, with the caches dropped so nothing resolves stale.
  async function reloadCabinetsFromServer(ids: string[]) {
    invalidateResolverCaches()
    const { data } = await supabase.from('cabinet_instances').select('*').in('id', ids)
    const all = (data ?? []) as CabinetInstance[]
    // A job-wide colour reaches other rooms too: only this room's rows come onto the canvas.
    const rows = new Map(all.filter(c => c.room_id === room.id).map(c => [c.id, c]))
    const gone = new Set(ids.filter(id => !all.some(c => c.id === id)))
    setCabinets(cs => [
      ...cs.filter(c => !gone.has(c.id)).map(c => rows.get(c.id) ?? c),
      ...[...rows.values()].filter(r => !cs.some(c => c.id === r.id)),
    ])
    if (gone.size) {
      setResolvedParts(m => { const next = new Map(m); for (const id of gone) next.delete(id); return next })
      setSelected(s => s?.type === 'cabinet' && gone.has(s.id) ? null : s)
      setMultiSelect(ms => ms.filter(id => !gone.has(id)))
    }
    for (const id of rows.keys()) {
      dbResolveAndPersistCabinet(id).then(resolved => {
        if (resolved) { setResolvedParts(m => new Map(m).set(id, resolved)); applyInputColours(id); applyInputEdgebands(id) }
      })
    }
  }

  // Someone else's AI change (or Undo) in this room shows here without a reload
  // (z_ai_helper): new / undone ai_batches rows arrive over Realtime (RLS applies).
  // Cabinets reload in place; walls, fixtures, notes and set-up need a page reload.
  const reloadFromAiRef = useRef(reloadCabinetsFromServer)
  reloadFromAiRef.current = reloadCabinetsFromServer
  useEffect(() => {
    type Entry = { kind?: string; cabinet_id?: string }
    const onBatch = (row: { entries?: Entry[] } | null) => {
      const entries = row?.entries ?? []
      const ids = [...new Set(entries.map(e => e.cabinet_id).filter((x): x is string => !!x))]
      if (ids.length) void reloadFromAiRef.current(ids)
      if (entries.some(e => e.kind === 'wall' || e.kind === 'fixture' || e.kind === 'markup' || e.kind === 'props'))
        setToast('The AI changed walls, fixtures, notes or room set-up here — reload the page to see them')
    }
    let ch: ReturnType<typeof supabase.channel> | null = null
    let live = true
    // Row events are filtered by RLS as the joining user: the socket must carry the
    // user's JWT before the join, or it joins as anon and gets nothing (as presence.ts).
    void supabase.realtime.setAuth().then(() => {
      if (!live) return
      ch = supabase.channel(`ai-batches-${room.id}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ai_batches', filter: `room_id=eq.${room.id}` },
          p => onBatch(p.new as { entries?: Entry[] }))
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ai_batches', filter: `room_id=eq.${room.id}` },
          p => { if ((p.new as { undone_at?: string | null }).undone_at) onBatch(p.new as { entries?: Entry[] }) })
        .subscribe()
    })
    return () => { live = false; if (ch) void supabase.removeChannel(ch) }
  }, [room.id])

  async function handleUpdateProject(updates: Partial<Project>) {
    if (!project) return
    setProjectState(prev => prev ? { ...prev, ...updates } : prev)
    const { error } = await supabase.from('projects').update(updates).eq('id', project.id)
    if (error) { console.error('Failed to save project:', error); return }
    reResolveAllCabinets()
  }

  async function handleUpdateRoom(updates: Partial<Room>) {
    setRoomState(prev => ({ ...prev, ...updates }))
    const { error } = await supabase.from('rooms').update(updates).eq('id', room.id)
    if (error) { console.error('Failed to save room:', error); return }
    reResolveAllCabinets()
  }

  // ── Derived ───────────────────────────────────────────────────────────────

  const selectedWall      = selected?.type === 'wall'      ? walls.find(w => w.id === selected.id) ?? null      : null
  const multiWallObjs = multiWalls.length >= 2 ? walls.filter(w => multiWalls.includes(w.id)) : []
  const selectedCab       = selected?.type === 'cabinet'   ? cabinets.find(c => c.id === selected.id) ?? null   : null
  const selectedBenchtop  = selected?.type === 'benchtop'  ? benchtops.find(b => b.id === selected.id) ?? null  : null
  const selectedFixture   = selected?.type === 'fixture'   ? fixtures.find(f => f.id === selected.id) ?? null   : null
  const selectedSplashback = selected?.type === 'splashback' ? splashbacks.find(x => x.id === selected.id) ?? null : null
  // Splashbacks draw in elevation: the tool brings the elevation up.
  useEffect(() => {
    // switchView drops the mode to select — put the tool back after it.
    if (mode === 'draw_splashback' && canvasView !== 'elevation') { switchView('elevation'); setMode('draw_splashback') }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- switchView is stable enough; only on mode change
  }, [mode])
  // Splashback material for any room of the job (reports: drawings + supply sheet).
  const sbInfoFor = useCallback((rm: Room, bts: BenchtopInstance[]) => sbk.forRoom(rm, bts, btCatalog.forRoom(rm).scheduleRowsFor),
    [sbk.forRoom, btCatalog.forRoom])
  // Plan bands on the wall face (z_splashback S2).
  const splashbackBands = useMemo(() => {
    const rc = centroid(walls)
    return splashbacks.flatMap(x => {
      const w = walls.find(wl => wl.id === x.wall_id)
      // The band + any returns (S3) — one entry per polygon, same id.
      return w ? sbPlanPolys(x, w, rc, sbk.infoFor(x).thick).map(pts => ({ id: x.id, pts })) : []
    })
  }, [splashbacks, walls, sbk.infoFor])
  // Click a fixture; Shift adds / removes it from the multi-pick (like cabinets).
  function pickFixture(id: string, shift = false) {
    setMultiSelect([]); setCabResize(null); setContextMenu(null)
    if (!shift) { setFixtureMulti([]); setSelected({ type: 'fixture', id }); return }
    const base = fixtureMulti.length ? fixtureMulti : selected?.type === 'fixture' ? [selected.id] : []
    const next = base.includes(id) ? base.filter(x => x !== id) : [...base, id]
    setFixtureMulti(next)
    const lead = next.includes(id) ? id : next[next.length - 1]
    setSelected(lead ? { type: 'fixture', id: lead } : null)
  }
  // Right-click keeps the multi-pick when it's on one of them (the anchor for Align).
  function fixtureMenu(id: string, x: number, y: number) {
    setMultiSelect([]); setCabResize(null)
    if (!fixtureMulti.includes(id)) setFixtureMulti([])
    setSelected({ type: 'fixture', id })
    setContextMenu({ x, y, fixtureId: id })
  }
  // Drawn lit: the multi-pick, plus whatever the selected fixture is locked with.
  const fixtureHighlight = useMemo(() => {
    const ids = new Set(fixtureMulti)
    if (selected?.type === 'fixture') for (const id of lockMates(fixtures, selected.id)) ids.add(id)
    return ids
  }, [fixtureMulti, selected, fixtures])
  function alignFixtures(anchorId: string, mode: AlignMode) {
    const anchor = fixtures.find(f => f.id === anchorId)
    if (!anchor) return
    const others = fixtures.filter(f => fixtureMulti.includes(f.id) && f.id !== anchorId)
    const patches = alignPatches(anchor, others, mode)
    if (patches.size) void fx.updateMany(patches)
  }
  // Selected top measured against its anchor wall face (panel sizes / ends).
  // While shaping in plan (Phase 6) it follows the working outline, so the overhang is live.
  const selectedBtPos = (() => {
    const aw = selectedBenchtop && walls.find(w => w.id === selectedBenchtop.wall_id)
    if (!selectedBenchtop || !aw) return null
    const segs = bt.shapeEdit?.btId === selectedBenchtop.id ? bt.shapeEdit.segs : btSegments(selectedBenchtop)
    return btPosition(segs, wallFrame(aw, selectedBenchtop.wall_side, centroid(walls)))
  })()
  // Overhang past the base cabinets on the anchor wall + side (an island top
  // spans both sides, so islands count either side), as along-wall spans.
  const selectedBtOverhang = (() => {
    const aw = selectedBenchtop && walls.find(w => w.id === selectedBenchtop.wall_id)
    if (!selectedBenchtop || !aw || !selectedBtPos) return null
    const under = cabinets
      .filter(c => c.wall_id === aw.id && !c.is_kick_assembly && (c.assembly_class === 'base' || c.assembly_class === 'base_corner')
        && (aw.wall_type === 'island' || cabWallSide(c, aw) === selectedBenchtop.wall_side))
      .map(c => ({ t: cabT(c, aw), dx: c.dx, dz: c.dz }))
    return btOverhangs(selectedBtPos, under)
  })()

  // The benchtop side bar — on the canvas, and as the right-hand panel of the benchtop
  // edit window (BenchtopEditModal). In the window, actions that work on the plan
  // (move, draw a join / cut-out, Edit edges, Shape Editor) close it first.
  const renderBenchtopPanel = (b: BenchtopInstance, inModal: boolean, onResolved?: () => void) => {
    const plan = (fn: () => void) => () => {
      if (inModal) setEditBtId(null)
      if (canvasView !== 'plan') switchView('plan')
      fn()
    }
    return (
    <BenchtopPanel
      benchtop={b}
      onUpdate={bt.handleUpdateBenchtop}
      onDelete={bt.handleDeleteBenchtop}
      onClose={inModal ? () => setEditBtId(null) : () => setSelected(null)}
      filletRadius={bt.filletRadius}
      setFilletRadius={bt.setFilletRadius}
      onMirrorH={bt.handleMirrorH}
      onMirrorV={bt.handleMirrorV}
      onOffset={bt.handleOffset}
      onRotate={bt.handleRotateByAngle}
      onDeleteCutout={bt.handleDeleteCutout}
      onDrawCutoutRect={plan(() => setMode('draw_benchtop_cutout_rect'))}
      onDrawCutoutCircle={plan(() => setMode('draw_benchtop_cutout_circle'))}
      profiles={btCatalog.profiles}
      method={btCatalog.methodFor(b)}
      onEditShape={id => { if (inModal) setEditBtId(null); bt.openShapeEditor(id) }}
      onDrawJoin={plan(() => { bt.resetDraw(); setMode('draw_benchtop_join') })}
      onDeleteJoin={bt.handleDeleteJoin}
      onSetJoinType={bt.handleSetJoinType}
      walls={walls}
      position={selectedBtPos}
      wallLength={walls.find(w => w.id === b.wall_id)?.length ?? null}
      overhang={selectedBtOverhang}
      onStretch={bt.handleStretch}
      baseHeight={btBaseHeight}
      thickness={btCatalog.thicknessFor(b)}
      onSetPosition={bt.handleSetPosition}
      onReanchor={bt.handleReanchor}
      onMove={plan(() => bt.startMoveBenchtop())}
      tapes={btCatalog.tapes}
      tapeCtx={btCatalog.tapeContextFor(b)}
      onEditEdges={id => { if (inModal) setEditBtId(null); startEdgeEdit(id) }}
      edgesChanged={bt.edgesChangedId === b.id}
      onResolved={() => { bt.setEdgesChangedId(null); onResolved?.() }}
      topMaterialId={role => btCatalog.topOverrideFor(b.id, role)}
      onSetTopMaterial={(role, id) => btCatalog.setTopOverride(b.id, role, id)}
    />
    )
  }

  const multiSelectCabs = multiSelect.length >= 2 ? cabinets.filter(c => multiSelect.includes(c.id)) : []
  const canEqualize = multiSelectCabs.length >= 2 && new Set(multiSelectCabs.map(c => c.wall_id)).size === 1

  const cursor = spaceRef.current ? 'grab'
    : sectionDrag ? 'grabbing'
    : (mode === 'draw_wall' || mode === 'draw_island' || mode === 'draw_section' || mode === 'measure' || mode === 'draw_benchtop' || mode === 'draw_benchtop_rect' || mode === 'draw_benchtop_l' || mode === 'draw_benchtop_line' || mode === 'draw_benchtop_join' || mode === 'move_benchtop') ? 'crosshair'
    : (currentPlaceInfo() || mode === 'paste') ? 'cell'
    : (cabResize || wallEndFollowing) ? 'crosshair'
    : 'default'

  function fitToWalls() {
    if (!svgRef.current) return
    const { width, height } = svgRef.current.getBoundingClientRect()
    if (walls.length > 0) {
      const pts = walls.flatMap(w => [{ x: w.pos_x, y: w.pos_y }, wallEnd(w)])
      const minX = Math.min(...pts.map(p => p.x)), maxX = Math.max(...pts.map(p => p.x))
      const minY = Math.min(...pts.map(p => p.y)), maxY = Math.max(...pts.map(p => p.y))
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(width * 0.7 / (maxX - minX + 600), height * 0.7 / (maxY - minY + 600))))
      dispatchView({ type: 'set', panX: width / 2 - ((minX + maxX) / 2) * z, panY: height / 2 - ((minY + maxY) / 2) * z, zoom: z })
    } else {
      dispatchView({ type: 'set', panX: width / 2, panY: height / 2, zoom: 0.15 })
    }
  }

  // Phones: the mount-time fit above runs before the phone layout is known (the first
  // render is the desktop layout, sidebar and all, so the plan area is a narrow strip) and
  // left the room tiny and off to one side. Fit again once the phone layout is in place.
  const phoneFitDone = useRef(false)
  useEffect(() => {
    if (!phone || phoneFitDone.current) return
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => { phoneFitDone.current = true; if (canvasView === 'plan') fitToWalls() })
    })
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the phone layout switches on
  }, [phone])

  // Room → Centre Room (CV's "Center Room"): fit the plan to everything drawn —
  // walls at full thickness, cabinets, benchtops and fixtures — and centre it.
  function centreRoom() {
    if (canvasView !== 'plan') {
      switchView('plan')
      requestAnimationFrame(() => requestAnimationFrame(centrePlan))
      return
    }
    centrePlan()
  }
  function centrePlan() {
    if (!svgRef.current) return
    const { width, height } = svgRef.current.getBoundingClientRect()
    const cx = centroid(walls)
    const pts: Pt[] = [
      ...walls.flatMap(w => wallMitreCorners(w, walls, cx)),
      ...cabPlans.flatMap(p => p.pts),
      ...benchtops.flatMap(b => b.polygon),
      ...fixtures.flatMap(f => fixtureCorners(f)),
    ]
    // CAD notes on the plan (spec block etc.), with their {fields} filled so text widths are real.
    const notes = annotationsBounds(withFieldsFilled(planAnnotations, cadFields), annotScale)
    if (notes) pts.push({ x: notes.minX, y: notes.minY }, { x: notes.maxX, y: notes.maxY })
    const ok = pts.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
    if (!ok.length) { fitToWalls(); return }
    // Pad for dimension lines and labels drawn outside the walls.
    const pad = 400
    const minX = Math.min(...ok.map(p => p.x)) - pad, maxX = Math.max(...ok.map(p => p.x)) + pad
    const minY = Math.min(...ok.map(p => p.y)) - pad, maxY = Math.max(...ok.map(p => p.y)) + pad
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(width * 0.8 / (maxX - minX), height * 0.8 / (maxY - minY))))
    dispatchView({ type: 'set', panX: width / 2 - ((minX + maxX) / 2) * z, panY: height / 2 - ((minY + maxY) / 2) * z, zoom: z })
  }

  function onSelectMode(m: Mode) {
    // Re-clicking a benchtop tool drops back to Benchtop mode, not Select.
    setMode(prev => prev === m ? (isBenchtopMode(m) && m !== 'benchtop_select' ? 'benchtop_select' : 'select') : m)
    setArmedDef(null); setArmedDraft(null)
    setDrawStart(null); setPlaceGhost(null)
  }

  // F6: arm a catalogue fixture (re-click the armed one to stop).
  function armFixture(item: FixtureCatalogItem) {
    setArmedDef(null); setArmedDraft(null); setDrawStart(null); setPlaceGhost(null)
    if (mode === 'place_fixture' && fx.carry?.kind === 'place' && fx.carry.item.id === item.id) { fx.cancel(); return }
    // Places in plan or in the elevation you're on (3D / section → plan).
    if (canvasView !== 'plan' && canvasView !== 'elevation') switchView('plan')
    fx.arm(item)
  }

  // Arm a library definition for placement (click in the sidebar). Re-clicking the
  // armed definition cancels. Replaces arming a class-based Mode.
  function armDefinition(def: CabinetDefinition) {
    if (mode === 'place_definition' && armedDef?.id === def.id) {
      setArmedDef(null); setArmedDraft(null); setMode('select')
    } else {
      setArmedDef({ id: def.id, assembly_class: def.assembly_class, dx: def.default_dx, dy: def.default_dy, dz: def.default_dz, name: def.name, under: !!def.rule_overrides?.UNDER_PANEL || !!def.float_shelf })
      setArmedDraft(buildDraftFromDefinition(def))
      setMode('place_definition')
    }
    setDrawStart(null); setPlaceGhost(null)
  }

  // Edits from the right-hand CabinetPanel patch the draft. Dimension changes also
  // sync the lightweight armedDef so the placement ghost reflects the new size.
  async function patchDraft(_id: string, patch: Partial<CabinetInstance>) {
    setArmedDraft(d => d ? { ...d, ...patch } : d)
    setArmedDef(a => {
      if (!a) return a
      const next = { ...a }
      if (typeof patch.dx === 'number') next.dx = patch.dx
      if (typeof patch.dy === 'number') next.dy = patch.dy
      if (typeof patch.dz === 'number') next.dz = patch.dz
      return next
    })
  }

  function cancelArm() {
    setArmedDef(null); setArmedDraft(null); setMode('select'); setPlaceGhost(null)
  }

  function switchView(v: CanvasView) {
    // A selected cabinet opens its own wall (and side — back-face cabinets show the
    // wall's back elevation); a selected wall opens that wall; otherwise keep the
    // last wall viewed.
    const selCab = v === 'elevation' && selected?.type === 'cabinet' ? cabinets.find(c => c.id === selected.id) : undefined
    const selCabWall = selCab ? walls.find(w => w.id === selCab.wall_id) : undefined
    if (selCab && selCabWall) {
      const side = cabWallSide(selCab, selCabWall)
      if (selCabWall.id !== elevWallId) pendingElevSideRef.current = side
      setElevWallId(selCabWall.id)
      setElevWallSide(side)
    } else if (v === 'elevation' && selectedWall) {
      setElevWallId(selectedWall.id)
    } else if (v === 'elevation' && elevWallId === null) {
      setElevWallId(selectedWall?.id ?? walls[0]?.id ?? null)
    }
    if (v !== 'plan') {
      setMode('select'); setDrawStart(null); setPlaceGhost(null); setContextMenu(null)
    }
    setCanvasView(v)
  }

  const modeHint =
    mode === 'draw_splashback' ? 'Splashback: click a benchtop for the default size, or drag a rectangle on the wall · Esc = cancel'
    : mode === 'draw_benchtop_rect'? (!bt.btRectStart ? 'Click first corner · Shift=45° · Ctrl=ortho' : 'Click opposite corner to finish · Esc=cancel · Ctrl=ortho')
    : mode === 'draw_benchtop_line' ? (bt.btLinePts.length === 0 ? 'Line + offset: click the start of the back line on the wall · Shift = 45° · Ctrl = ortho · Esc = cancel' : bt.btLinePts.length === 1 ? 'Click the end of the back line · Tab = type length / angle' : 'Pull the depth off the line and click (snaps to cabinet fronts) · Tab = type the depth')
    : mode === 'draw_benchtop_l' ? (bt.btLPoints.length === 0 ? 'L-shape: click start of first leg · Ctrl=ortho · Esc=cancel' : bt.btLPoints.length === 1 ? 'Click inner corner · Ctrl=ortho' : 'Click end of second leg to complete L-shape')
    : mode === 'draw_benchtop_u' ? (['U-shape: click start of arm 1 · Ctrl=ortho · Esc=cancel', 'Click inner corner 1', 'Click inner corner 2', 'Click end of arm 2'][bt.btUPoints.length] ?? 'Click end of arm 2')
    : mode === 'draw_benchtop_cutout_rect' ? (!bt.btCutoutStart ? 'Cutout: click first corner of rectangle · Esc=cancel' : 'Click opposite corner to finish cutout')
    : mode === 'benchtop_select' && bt.btMulti.length >= 2 ? `${bt.btMulti.length} benchtops picked · right-click one = Join benchtops · Shift-click = add / remove · click = pick one`
    : mode === 'benchtop_select' ? 'Benchtop mode: click a benchtop to select · Shift-click = pick several (then right-click = Join) · right-click = Edit… / Edit shape / Edit edges · double-click or Enter = edit window · cabinets are locked · F4 / Esc = back to cabinets'
    : mode === 'edit_benchtop_shape' ? (bt.shapeStretch ? 'Stretch: move the mouse (snaps) · click to place · or type the size in the panel · Esc = cancel the stretch'
      : 'Edit shape: click a line to stretch it · drag a line to move it · click a corner for X / Y · Shift-click a line = add corner · Enter = save · Esc = finish · Ctrl+Z = undo')
    : mode === 'edit_cabinet_shape' ? 'Edit shape: click an edge / corner dot to set its type or join · click the outline, then drag a corner or a side to reshape · Box = draw a new outline · L/R/F/G/H/J = tools · Enter / Esc = done · Ctrl+Z = undo'
    : mode === 'edit_benchtop_edges' ? 'Edit edges: pick a chip in the panel, then click edges on the plan · click again = take it off · Alt-click = default · Enter = save · Esc = finish · Ctrl+Z = undo'
    : mode === 'move_benchtop' ? (!bt.btMoveBase ? 'Move benchtop: click a base point (snaps) · Esc=cancel' : 'Click the point to move it to · Ctrl=ortho · Esc=cancel')
    : mode === 'draw_benchtop_join' ? (!bt.btJoinStart ? 'Join line: click a point on the benchtop edge · Esc=cancel' : 'Click the opposite edge to finish the join · Ctrl=ortho')
    : mode === 'draw_benchtop_cutout_circle' ? (!bt.btCutoutStart ? 'Cutout: click centre of circle · Esc=cancel' : 'Click to set radius and finish cutout')
    : mode === 'draw_benchtop'   ? (bt.btArcMode
        ? (!bt.btArcMidpoint ? 'Arc mode: click a point ON the arc curve' : 'Arc mode: click the arc endpoint')
        : bt.btDrawPoly.length === 0 ? 'Click first vertex · Shift=45° · Ctrl=ortho · A=arc · Esc=cancel'
        : bt.btDrawPoly.length < 3 ? `${bt.btDrawPoly.length} ${bt.btDrawPoly.length === 1 ? 'vertex' : 'vertices'} · Backspace=undo · Shift=45° · Ctrl=ortho · A=arc`
        : `${bt.btDrawPoly.length} vertices · click near first vertex to close · Backspace=undo · A=arc`)
    : mode === 'measure' && canvasView === '3d' ? 'Measure: hover a face · click it, then click a second face · parallel faces give the square gap · click again = new · right-click = clear · Esc = exit'
    : mode === 'measure'         ? (() => {
        const start = canvasView === 'elevation' ? elevMeasureStart : measureStart
        const end   = canvasView === 'elevation' ? elevMeasureEnd   : measureEnd
        return !start || end ? 'Measure: click first point · snaps to corners · Ctrl=ortho · Esc=exit' : 'Click second point · Ctrl=ortho · Shift=45° · right-click=clear'
      })()
    : mode === 'draw_section'     ? (!drawStart ? 'Click to set start of section cut · Esc=cancel' : 'Click to finish · Shift=45° snap · Esc=cancel')
    : mode === 'draw_wall'       ? (!drawStart ? 'Click to set start point · Tab = type start X / Y · snap rings show existing endpoints' : (wallDraw.chain ? 'Click to place & continue · click first point to close · double-click / Esc = finish · Shift = 5° snap' : 'Click to finish · Shift = 5° snap · or type in panel →'))
    : mode === 'draw_island'     ? (!drawStart ? 'Click to set island start · Tab = type start X / Y · Shift = 5° snap · Right-click = cancel' : 'Click to finish island · cabinets snap to either side')
    : mode === 'place_base'        ? 'Click near a wall to place base cabinet · Esc or right-click = cancel'
    : mode === 'place_wall_unit'   ? 'Click near a wall to place wall unit · Esc or right-click = cancel'
    : mode === 'place_tall'        ? 'Click near a wall to place tall cabinet · Esc or right-click = cancel'
    : mode === 'place_end_panel'   ? 'Click near a wall to place end panel · Esc or right-click = cancel'
    : mode === 'place_base_corner' ? 'Click near a wall to place base corner cabinet · Esc or right-click = cancel'
    : mode === 'place_wall_corner' ? 'Click near a wall to place wall corner unit · Esc or right-click = cancel'
    : mode === 'place_tall_corner' ? 'Click near a wall to place tall corner cabinet · Esc or right-click = cancel'
    : mode === 'place_definition'  ? `Click near a wall to place ${armedDef?.name ?? 'cabinet'} · Esc or right-click = cancel`
    : mode === 'paste'             ? `Click near a wall to paste ${clipboard?.label ?? 'cabinet'} · Esc = cancel`
    : null

  const selectionInfo =
    multiSelect.length >= 2                             ? `${multiSelect.length} cabinets selected · right-click to equalize widths`
    : fixtureMulti.length >= 2                          ? `${fixtureMulti.length} fixtures selected · Shift+click to add/remove · right-click the one to align to · Lock together`
    : multiWallObjs.length >= 2                         ? `${multiWallObjs.length} walls selected · drag to move · Shift+click to add/remove · Delete = remove`
    : selected?.type === 'wall'       && selectedWall       ? `${selectedWall.name} · ${Math.round(selectedWall.length)}mm · ${Math.round(selectedWall.angle)}°`
    : selected?.type === 'cabinet'    && selectedCab        ? `${selectedCab.assembly_class.replace(/_/g,' ')} · ${selectedCab.label ?? '—'} · ${selectedCab.dx}×${selectedCab.dy}×${selectedCab.dz}`
    : selected?.type === 'benchtop'   && selectedBenchtop   ? `Benchtop · ${selectedBenchtop.label ?? '—'} · ${selectedBenchtop.polygon.length} vertices · anchored to ${walls.find(w => w.id === selectedBenchtop.wall_id)?.name ?? '—'} · double-click to edit shape + edge profiles · move it from the panel (Position / Move…) · Delete = remove`
    : null

  const menus = buildMenus({
    canUndo, canRedo, handleUndo, handleRedo,
    selected, cabinets, clipboard, setClipboard, setMode, setPlaceGhost,
    handleDeleteCabinet, handleDeleteWall,
    dispatchView, svgSize, fitToWalls, centreRoom, switchView,
    openLayerManager: () => setShowLayerManager(true),
    grainMatchShown: (canvasView === 'plan' ? planLayers : elevLayers).show('grain_match'),
    toggleGrainMatch: () => {
      const on = (canvasView === 'plan' ? planLayers : elevLayers).show('grain_match')
      setLayerOverrides(o => ({ ...o, grain_match: { visible: !on } }))
    },
    planGrid, setPlanGrid,
    setJobModalTab, setRoomModalTab,
    openReportModal: (s: ReportScope) => { setReportInitial(undefined); setReportScope(s) },
    openShopDrawings: () => { setReportInitial('shop_drawings'); setReportScope('room') },
    openObjectTree: () => setShowObjectTree(true),
    openRoomSwitcher: () => roomSwitcherRef.current?.openSwitcher(),
    openAddRoom: () => roomSwitcherRef.current?.openAdd(),
    openExport3D: () => { setExport3DLink(null); setExport3DOpen(true) },
    projectId: project?.id ?? null,
    tutorialOn,
    setTutorialOn: on => useTutorial.getState().setEnabled(on),
  })

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="h-dvh flex flex-col bg-gray-950 text-white overflow-hidden touch-no-select">

      {offlineCopy && <OfflineCopyBanner roomId={room.id} savedAt={offlineCopy.savedAt} />}
      <CanvasMenubar
        projectName={project?.name ?? 'Untitled'}
        roomName={room.name}
        openMenu={openMenu}
        setOpenMenu={setOpenMenu}
        menus={menus}
        compact={phone}
      />

      {/* Room › Export 3D… (z_html_export): share link / HTML file / Apple USDZ. */}
      {export3DOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-3"
          onPointerDown={e => e.stopPropagation()}
          onClick={() => { if (!exporting3D) setExport3DOpen(false) }}>
          <div data-tour="export-3d-html" onClick={e => e.stopPropagation()}
            className="w-[min(24rem,100%)] rounded-lg border border-gray-600 bg-gray-800 shadow-2xl text-gray-100">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-700">
              <div className="text-sm font-semibold">Export 3D · {room.name}</div>
              <button onClick={() => setExport3DOpen(false)} disabled={exporting3D} aria-label="Close"
                className="w-8 h-8 -mr-2 rounded text-gray-400 hover:text-white hover:bg-gray-700 disabled:opacity-40">✕</button>
            </div>
            {exporting3D ? (
              <div className="px-4 py-8 text-center text-sm text-gray-300">Exporting the 3D model…</div>
            ) : export3DLink ? (
              <div className="p-4 space-y-3">
                <div className="text-xs text-gray-300">
                  {export3DLink.copied ? 'Share link copied. Paste it into an email or text.' : 'Share link ready. Copy it or share it.'}
                  {' '}Anyone with the link can see this model only.
                </div>
                <input readOnly value={export3DLink.url} onFocus={e => e.currentTarget.select()}
                  className="w-full rounded border border-gray-600 bg-gray-900 px-2 py-2 text-base sm:text-xs text-gray-100" />
                <div className="flex gap-2">
                  <button data-tour="export-3d-copy"
                    onClick={() => {
                      const url = export3DLink.url
                      navigator.clipboard.writeText(url)
                        .then(() => { setExport3DLink({ url, copied: true }); setToast('Share link copied') })
                        .catch(() => setToast('Could not copy: press and hold the link to copy it'))
                    }}
                    className="flex-1 rounded bg-blue-600 hover:bg-blue-500 px-3 py-2 text-sm font-medium">Copy link</button>
                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                    <button
                      onClick={() => { void navigator.share({ title: `${room.name} 3D`, url: export3DLink.url }).catch(() => { /* cancelled */ }) }}
                      className="flex-1 rounded bg-gray-700 hover:bg-gray-600 border border-gray-500 px-3 py-2 text-sm font-medium">Share…</button>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-1">
                {([
                  ['link', '🔗 Share link', 'Uploads the model and gives you a web link. Opens in any browser, Mac, iPhone, Windows. Best for clients.', 'export-3d-link'],
                  ['html', '⬇ HTML file', 'One file with Wire / Doors / Reset view. Works offline. Mac: open it in Safari, not the preview.', 'export-3d-file'],
                  ['usdz', '⬇ Apple USDZ file', 'Opens on a Mac or iPhone (Quick Look), AR on iPhone / iPad. No buttons.', 'export-3d-usdz'],
                ] as const).map(([k, label, hint, tour]) => (
                  <button key={k} data-tour={tour} onClick={() => { void exportRoom3D(k) }}
                    className="block w-full text-left px-4 py-2.5 hover:bg-gray-700 active:bg-gray-700">
                    <div className="text-sm font-medium">{label}</div>
                    <div className="text-xs text-gray-400 leading-snug">{hint}</div>
                  </button>
                ))}
                <div className="px-4 pt-2 pb-3 text-[11px] text-gray-500 leading-snug border-t border-gray-700 mt-1">
                  {canvasView === '3d'
                    ? 'Exports what the 3D view shows now, and opens at this view.'
                    : 'The 3D view opens first, then the export is taken from it.'}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* View tab bar */}
      <div className={phone
        ? 'flex-none h-10 bg-gray-900 border-b border-gray-800 flex items-center gap-1 px-1 shrink-0 relative z-30'
        : 'flex-none h-8 bg-gray-900 border-b border-gray-800 flex items-center px-3 shrink-0 relative z-30'}>
        {phone && (
          <button onClick={() => setPhoneSidebar(o => !o)} title="Tools" aria-label="Tools" aria-expanded={phoneSidebar}
            className={`flex-none w-9 h-8 rounded-lg flex items-center justify-center border transition-colors ${phoneSidebar ? 'bg-blue-600 border-blue-500 text-white' : 'bg-gray-800/50 border-gray-700 text-gray-300 active:bg-gray-800'}`}>
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <path d="M4 6h12M4 10h12M4 14h12" />
            </svg>
          </button>
        )}
        {/* Desktop: tabs centred between two equal flex sides (not absolute), so a long
            right-hand group pushes them left instead of sitting on top of them. */}
        {!phone && <div className="flex-1 min-w-0" />}
        <div className={phone ? 'flex items-center gap-0.5 min-w-0' : 'flex-none flex items-center gap-1 whitespace-nowrap'}>
          {(['plan', 'elevation', 'section', '3d'] as CanvasView[]).map(v => (
            <button key={v} data-tour={`view-${v}`} onClick={() => switchView(v)}
              className={`${phone ? 'px-2.5 py-1.5 text-sm' : 'px-3 py-1 text-xs'} rounded transition-colors ${
                canvasView === v
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
              }`}>
              {v === 'plan' ? 'Plan' : v === 'elevation' ? (phone ? 'Elev' : 'Elevation') : v === 'section' ? (phone ? 'Sect' : 'Section') : room3DStyle === 'wire' ? (phone ? 'Wire' : '3D · Wire') : '3D'}
            </button>
          ))}
          {/* 3D style dropdown: solid / wire (see-through parts). Phones: in the ⋯ menu. */}
          {!phone && <div className="relative -ml-1" onPointerDown={e => e.stopPropagation()}>
            <button
              onClick={() => setView3DMenuOpen(o => !o)}
              title="3D view style"
              className={`px-1.5 py-1 text-xs rounded transition-colors ${
                canvasView === '3d'
                  ? 'bg-blue-600 text-white hover:bg-blue-500'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
              }`}
            >
              ▾
            </button>
            {view3DMenuOpen && (
              <div className="absolute left-0 top-full mt-1 z-50 bg-gray-800 border border-gray-600 rounded shadow-xl py-1 min-w-[130px]">
                {([['solid', 'Solid view'], ['wire', 'Wire view']] as const).map(([v, label]) => (
                  <button key={v}
                    onClick={() => { setRoom3DStyle(v); setView3DMenuOpen(false); if (canvasView !== '3d') switchView('3d') }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left text-gray-200 hover:bg-gray-700"
                  >
                    <span className="w-3 text-blue-400">{room3DStyle === v ? '✓' : ''}</span>
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>}
          {canvasView === '3d' && !phone && (
            <button
              onClick={() => setReset3DSignal(s => s + 1)}
              title="Reset 3D view"
              className="ml-2 px-2 py-1 text-xs rounded transition-colors bg-gray-700 text-gray-100 hover:bg-gray-600 border border-gray-500"
            >
              ⟲ Reset view
            </button>
          )}
        </div>
        <div className={`flex items-center ${phone ? 'ml-auto gap-1 min-w-0' : 'flex-1 justify-end gap-2 whitespace-nowrap pl-2'}`}>
          {canvasView === '3d' && phone && (
            <button onClick={() => setReset3DSignal(s => s + 1)} title="Reset 3D view"
              className="px-2 py-1 text-xs rounded bg-gray-700 text-gray-100 border border-gray-500">⟲</button>
          )}
          {!phone && (canvasView === 'plan' || canvasView === 'elevation' || canvasView === '3d') && (
            <button
              onClick={() => onSelectMode('measure')}
              className={`px-2 py-0.5 text-xs rounded transition-colors ${
                mode === 'measure'
                  ? 'bg-amber-500 text-white'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800 border border-gray-700'
              }`}
            >
              📏 Measure
            </button>
          )}
          {/* Phone: ruler button in plan, elevation and 3D. Plan / elevation: tap a point, tap a
              second; 3D: tap face, tap face, long-press clears. Tap the button again to exit. */}
          {phone && canvasView !== 'section' && (
            <button onClick={() => onSelectMode('measure')} title="Measure" aria-label="Measure" aria-pressed={mode === 'measure'}
              className={`flex-none w-9 h-8 rounded-lg flex items-center justify-center border transition-colors ${
                mode === 'measure' ? 'bg-amber-500 border-amber-400 text-white' : 'bg-gray-800/50 border-gray-700 text-gray-300 active:bg-gray-800'}`}>
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2.5" y="6.5" width="15" height="7" rx="1.2" />
                <path d="M5.5 6.5v2.5M8.5 6.5v3.5M11.5 6.5v2.5M14.5 6.5v3.5" />
              </svg>
            </button>
          )}
          {canvasView === 'plan' && !phone && (
            <button
              onClick={() => onSelectMode('draw_section')}
              className={`px-2 py-0.5 text-xs rounded transition-colors ${
                mode === 'draw_section'
                  ? 'bg-amber-500 text-white'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800 border border-gray-700'
              }`}
            >
              Section Cut
            </button>
          )}
          {!phone && canvasView !== 'section' && (<>
            <span className="text-[10px] text-gray-600 uppercase tracking-wider select-none">Layers</span>
            <select
              title="Layers"
              value={activeLayerSet?.id ?? ''}
              onChange={e => {
                if (e.target.value === '__manage__') { setShowLayerManager(true); return }
                chooseLayerSet(e.target.value)
              }}
              className={`text-xs bg-gray-800 border border-gray-700 text-gray-300 rounded px-2 focus:outline-none focus:border-blue-500 cursor-pointer ${phone ? 'py-1.5 max-w-[6.5rem] min-w-0' : 'py-0.5'}`}
            >
              {!activeLayerSet && <option value="">{layerSetsApi.loading ? 'Loading…' : 'Default'}</option>}
              {layerSetsApi.sets.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
              <option value="__manage__">Manage layers…</option>
            </select>
            {/* Override for per-part view hides (z_display_layers/PART-HIDE-SPEC.md). */}
            <label title="Draw parts that were hidden per view (Hide in ticks, cabinet editor → Parts tab)"
              className={`flex items-center gap-1 text-xs cursor-pointer select-none ${showHiddenParts ? 'text-orange-300' : 'text-gray-500 hover:text-gray-300'}`}>
              <input type="checkbox" checked={showHiddenParts} onChange={e => toggleShowHiddenParts(e.target.checked)}
                className="accent-orange-500 w-3 h-3" />
              {phone ? 'Hidden' : 'Show hidden parts'}
            </label>
          </>)}
          <button
            onClick={() => { setAiOpen(o => !o); if (!aiOpen) useTutorial.getState().emit('ai_chat_open') }}
            title="Ask the AI helper about this room" aria-label="Ask AI" aria-pressed={aiOpen}
            className={phone
              ? `flex-none w-9 h-8 rounded-lg flex items-center justify-center border transition-colors ${aiOpen ? 'bg-blue-600 border-blue-500 text-white' : 'bg-gray-800/50 border-gray-700 text-gray-300 active:bg-gray-800'}`
              : `px-2 py-0.5 text-xs rounded transition-colors ${aiOpen ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800 border border-gray-700'}`}
          >
            {phone ? '✨' : '✨ Ask AI'}
          </button>
          {/* Light / dark menus (globals.css "Job canvas light mode"); the drawing follows the layer set. */}
          {!phone && <span data-canvas-theme className="flex items-center" title="Light / dark menus — pick an inverted layer set (e.g. Line drawing white) for a white drawing">
            <ThemeToggle />
          </span>}
          {/* Phone: everything that isn't a view tab lives in one ⋯ menu, so the bar never
              overlaps (z_mobile/MOBILE-SPEC.md 5). The empty span keeps the light-mode CSS
              hook ([data-canvas-theme]) in the page while the menu is shut. */}
          {phone && (
            <div className="relative flex-none" onPointerDown={e => e.stopPropagation()}>
              <span data-canvas-theme hidden />
              <button onClick={() => setPhoneMore(o => !o)} title="Layers and view options" aria-label="Layers and view options" aria-expanded={phoneMore}
                className={`w-9 h-8 rounded-lg flex items-center justify-center border transition-colors ${phoneMore ? 'bg-blue-600 border-blue-500 text-white' : 'bg-gray-800/50 border-gray-700 text-gray-300 active:bg-gray-800'}`}>
                <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor"><circle cx="4" cy="10" r="1.7" /><circle cx="10" cy="10" r="1.7" /><circle cx="16" cy="10" r="1.7" /></svg>
              </button>
              {phoneMore && (<>
                <div className="fixed inset-0 z-40" onClick={() => setPhoneMore(false)} />
                <div className="absolute right-0 top-full mt-1.5 z-50 w-64 max-h-[70dvh] overflow-y-auto rounded-lg border border-gray-600 bg-gray-800 shadow-xl py-1 text-[15px] text-gray-100">
                  {canvasView !== 'section' && (<>
                    <div className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Layers</div>
                    {!activeLayerSet && <div className="px-3 py-2 text-gray-400">{layerSetsApi.loading ? 'Loading…' : 'Default'}</div>}
                    {layerSetsApi.sets.map(s => (
                      <button key={s.id} onClick={() => { chooseLayerSet(s.id); setPhoneMore(false) }}
                        className="w-full flex items-center gap-2 px-3 py-2.5 text-left active:bg-gray-700">
                        <span className="w-4 flex-none text-blue-400">{activeLayerSet?.id === s.id ? '✓' : ''}</span>
                        <span className="truncate">{s.name}</span>
                      </button>
                    ))}
                    <button onClick={() => { setShowLayerManager(true); setPhoneMore(false) }}
                      className="w-full flex items-center gap-2 px-3 py-2.5 text-left text-gray-300 active:bg-gray-700">
                      <span className="w-4 flex-none" />Manage layers…
                    </button>
                    <label className="flex items-center gap-2 px-3 py-2.5 border-t border-gray-700 active:bg-gray-700">
                      <input type="checkbox" checked={showHiddenParts} onChange={e => toggleShowHiddenParts(e.target.checked)}
                        className="accent-orange-500 w-4 h-4 flex-none" />
                      <span className={showHiddenParts ? 'text-orange-300' : ''}>Show hidden parts</span>
                    </label>
                  </>)}
                  <div className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400 border-t border-gray-700">3D view</div>
                  {([['solid', 'Solid view'], ['wire', 'Wire view']] as const).map(([v, label]) => (
                    <button key={v} onClick={() => { setRoom3DStyle(v); setPhoneMore(false); if (canvasView !== '3d') switchView('3d') }}
                      className="w-full flex items-center gap-2 px-3 py-2.5 text-left active:bg-gray-700">
                      <span className="w-4 flex-none text-blue-400">{room3DStyle === v ? '✓' : ''}</span>
                      {label}
                    </button>
                  ))}
                  <div className="flex items-center justify-between gap-3 px-3 py-2.5 border-t border-gray-700">
                    <span>Light / dark menus</span>
                    <ThemeToggle />
                  </div>
                </div>
              </>)}
            </div>
          )}
        </div>
      </div>

      {(canvasView === 'plan' || !!cadElevWallId) && <CadContextMenu cad={cad} annotations={viewAnnotations} zoom={cadZoom} onSaveBlock={() => setBlockSaveReq(n => n + 1)} cadLayers={cadLayers} />}
      {cad.editing && (canvasView === 'plan' || !!cadElevWallId) && (
        <AnnotTextEditor key={cad.editing.draft.id} editing={cad.editing} frame={cadFrame} paper={annotScale} zoom={cadZoom}
          toClient={p => {
            const v = cadElevWallId ? elevView : view
            const r = (cadElevWallId ? elevSvgRef.current : svgRef.current)!.getBoundingClientRect()
            return { x: r.left + p.x * v.zoom + v.panX, y: r.top + p.y * v.zoom + v.panY }
          }}
          onChange={cad.setEditText} onCommit={cad.commitEdit} onCancel={cad.cancelEdit} />
      )}

      <div className="flex flex-1 overflow-hidden relative">
        <ClashPanel annotations={annotations} setAnnotations={setAnnotations} captureSnapshot={captureSnapshot}
          select={ids => cad.setSelectedIds(new Set(ids))} />
        {aiOpen && (
          <AiChatPanel projectId={room.project_id} roomId={room.id} roomName={room.name} phone={phone}
            selectedIds={getSelectedCabinets().map(c => c.id)} selectedLabels={getSelectedCabinets().map(c => c.label ?? '?')}
            onChanged={ids => void reloadCabinetsFromServer(ids)} onClose={() => setAiOpen(false)} />
        )}

        {/* Phone: the sidebar is a drawer over the canvas (kept mounted so its menus keep state). */}
        {phone && phoneSidebar && <div className="absolute inset-0 z-30 bg-black/40" onPointerDown={() => setPhoneSidebar(false)} />}
        <div className={phone ? `absolute inset-y-0 left-0 z-40 shadow-2xl ${phoneSidebar ? 'flex' : 'hidden'}` : 'contents'}>
        <CanvasSidebar
          room={room}
          onOpenRoomProperties={() => setRoomModalTab('details')}
          roomSwitcherRef={roomSwitcherRef}
          mode={mode}
          onSelectMode={onSelectMode}
          armedDefinitionId={armedDef?.id ?? null}
          onArmDefinition={armDefinition}
          armedDraft={mode === 'place_definition' ? armedDraft : null}
          matColours={matColours}
          ebByMatId={ebByMatId}
          libRefresh={libRefresh}
          wallMenuOpen={wallMenuOpen}
          setWallMenuOpen={setWallMenuOpen}
          cabMenuOpen={cabMenuOpen}
          setCabMenuOpen={setCabMenuOpen}
          benchtopMenuOpen={bt.benchtopMenuOpen}
          setBenchtopMenuOpen={bt.setBenchtopMenuOpen}
          onDrawBenchtopInShapeEditor={drawBenchtopInShapeEditor}
          onAutoBuildBenchtops={() => void openAutoBuild()}
          onAutoBuildSplashbacks={openSplashbackAutoBuild}
          fixtureMenuOpen={fx.menuOpen}
          setFixtureMenuOpen={fx.setMenuOpen}
          armedFixtureId={fx.carry?.kind === 'place' ? fx.carry.item.id : null}
          onArmFixture={armFixture}
          cadOn={mode === 'cad'}
          onToggleCad={() => { if (mode === 'cad') setMode('select'); else enterCad() }}
          cadPanel={(canvasView === 'plan' || canvasView === 'elevation') && (
            <CadRibbon cad={cad} viewSupported={canvasView === 'plan' || !!cadElevWallId} scale={annotScale} onScale={setAnnotScale}
              snap={cadSnapSettings} onSnap={setCadSnapSettings}
              cadLayers={{ list: cadLayers, current: cadLayerCurrent, setCurrent: setCadLayerCurrent }}
              history={{ undo: () => void handleUndo(), redo: () => void handleRedo(), canUndo: !!canUndo, canRedo: !!canRedo }} />
          )}
          clipboard={clipboard}
          sidebarW={sidebarW}
        />
        </div>

        {!phone && <div
          className="flex-none w-1 bg-gray-800 hover:bg-blue-500/60 active:bg-blue-500 cursor-col-resize transition-colors"
          style={{ touchAction: 'none' }}
          onPointerDown={onResizePointerDown}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
        />}

        {canvasView === 'plan' && (
          <>
            <div className="relative flex-1 flex min-w-0">
            <CanvasSVG
              svgRef={svgRef}
              room={room}
              planGrid={planGrid}
              walls={walls}
              cabinets={cabinets}
              view={view}
              svgSize={svgSize}
              selected={selected}
              mode={mode}
              armedDef={armedDef}
              resolvedParts={planResolvedParts}
              onCanvasDrop={dropDefinitionAt}
              layers={planLayers}
              drawStart={drawStart}
              drawCursor={drawCursor}
              drawThickness={drawThickness}
              placeGhost={placeGhost}
              clipboard={clipboard}
              clipboardGroup={clipboardGroup}
              cabDrag={cabDrag}
              cabResize={cabResize}
              multiSelect={multiSelect}
              multiWalls={multiWalls}
              marquee={marquee}
              cursor={cursor}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onCancelDraw={cancelWallDraw}
              setSelected={setSelected}
              setContextMenu={setContextMenu}
              onWallPointerDown={onWallPointerDown}
              onWallEndPointerDown={(e, wallId, end) => {
                if (mode !== 'select' || e.button !== 0) return
                e.stopPropagation()
                const base = walls.find(w => w.id === wallId)
                if (!base) return
                setContextMenu(null); setOpenMenu(null)
                wallEndDragRef.current = { id: wallId, end, base, pre: walls, active: false }
                setWallEndFollowing(true)
              }}
              alignGuides={alignGuides}
              onCabinetPointerDown={onCabinetPointerDown}
              pickHoverId={cabPicker ? cabPickHover : null}
              onCabinetCrosshairClick={onCabinetCrosshairClick}
              onCabinetContextMenu={onCabinetContextMenu}
              onCabLabelMove={(id, off) => saveCabLabel(id, 'plan', off)}
              cabLabelMoving={labelMoving?.kind === 'cab' ? labelMoving.id : null}
              onLabelMoveEnd={endLabelMove}
              onCabinetDoubleClick={onCabinetDoubleClick}
              onCabMarkerClick={onCabMarkerClick}
              cabMoveDrag={cabMoveDrag}
              cabFollowing={cabFollowing}
              onSVGClick={onSVGClick}
              benchtops={benchtopsDrawn}
              selectedBenchtopId={selectedBenchtop?.id ?? null}
              splashbackBands={splashbackBands}
              selectedSplashbackId={selectedSplashback?.id ?? null}
              onSplashbackClick={id => { setSelected({ type: 'splashback', id }); setMultiSelect([]); setCabResize(null) }}
              btDrawPoly={bt.btDrawPoly}
              btDrawCursor={bt.btDrawCursor}
              onBenchtopClick={id => { setSelected({ type: 'benchtop', id }); setMultiSelect([]) }}
              onBenchtopEdgeClick={bt.onBenchtopEdgeClick}
              onBenchtopEdgeShiftClick={bt.onBenchtopEdgeShiftClick}
              onBenchtopEdgeAltClick={bt.onBenchtopEdgeAltClick}
              onBenchtopVertexClick={bt.onBenchtopVertexClick}
              onBenchtopContextMenu={bt.onBenchtopContextMenu}
              onBtUndoVertex={bt.undoVertex}
              btDrawArcs={bt.btDrawArcs}
              btArcMode={bt.btArcMode}
              btArcMidpoint={bt.btArcMidpoint}
              btRectStart={bt.btRectStart}
              btRectCursor={bt.btRectCursor}
              onBenchtopVertexContextMenu={bt.onBenchtopVertexContextMenu}
              onBenchtopPointerDown={bt.onBenchtopPointerDown}
              btMoveBase={bt.btMoveBase}
              btMoveCursor={bt.btMoveCursor}
              btDepth={bt.btDepth}
              onBenchtopDoubleClick={id => { setContextMenu(null); setSelected({ type: 'benchtop', id }); setEditBtId(id) }}
              btShapeEdit={bt.shapeEdit}
              btEdgeHover={btEdgeHover}
              btEdgeEdit={mode === 'edit_benchtop_edges' ? bt.edgeEdit : null}
              onBtEdgePaint={(i, reset) => btEdgeAux && bt.paintEdge(i, reset, btEdgeAux)}
              onBtEdgeHover={i => setBtEdgeHover(i == null || !bt.edgeEdit ? null : { btId: bt.edgeEdit.btId, i })}
              btTapeIds={btCatalog.tapes.map(t => t.id)}
              btTapeContextFor={btCatalog.tapeContextFor}
              onShapeHandleDown={(e, kind, i) => {
                svgPointerDownRef.current = true
                svgRef.current?.setPointerCapture(e.pointerId)
                const p = svgCoords(e)
                bt.shapeHandleDown(kind, i, toWorld(p.x, p.y), { alt: e.altKey, shift: e.shiftKey })
              }}
              btJoinStart={bt.btJoinStart}
              btJoinCursor={bt.btJoinCursor}
              edgeProfiles={btCatalog.profileById}
              btDefaultProfileId={btCatalog.defaultProfileIdFor}
              btThickness={b => btCatalog.thicknessFor(b).total}
              btLPoints={bt.btLPoints}
              btLCursor={bt.btLCursor}
              btUPoints={bt.btUPoints}
              btUCursor={bt.btUCursor}
              btLinePts={bt.btLinePts}
              btLineCursor={bt.btLineCursor}
              btMultiIds={bt.btMulti}
              btCutoutStart={bt.btCutoutStart}
              btCutoutCursor={bt.btCutoutCursor}
              sectionCut={sectionCut}
              onSectionFlipLook={() => setSectionCut(c => c ? { ...c, lookDir: (-c.lookDir) as 1 | -1 } : null)}
              onSectionClear={() => setSectionCut(null)}
              onSectionLinePointerDown={onSectionLinePointerDown}
              snapResult={snapResult}
              measureStart={measureStart}
              measureEnd={measureEnd}
              measureCursor={measureCursor}
              onMeasureCancel={() => { setMeasureStart(null); setMeasureEnd(null); setMeasureCursor(null); setSnapResult(null) }}
              wallOpenings={wallOpenings}
              wallFixtureSpans={wallFixtureSpans}
              annotationsLayer={cadLayer(planLayers)}
              shapeEditLayer={mode === 'edit_cabinet_shape' ? shapeEditLayer() : undefined}
              tutorialLayer={tutorialOn && <TutorialHintsPlan zoom={view.zoom} layers={planLayers} />}
              fixturesLayer={
                <FixturesPlan
                  fixtures={fixtures}
                  ghost={mode === 'place_fixture' ? fx.ghost : null}
                  ghostBody={fx.carried && fx.ghost?.depth != null ? { ...fx.carried, depth: fx.ghost.depth } : fx.carried}
                  hiddenId={mode === 'place_fixture' && fx.carry?.kind === 'move' ? fx.carry.id : null}
                  selectedId={selected?.type === 'fixture' ? selected.id : null}
                  zoom={view.zoom}
                  layers={planLayers}
                  // Click-through while a cabinet / fixture is being stretched or moved, so the
                  // finishing click over an appliance lands on the canvas instead of selecting it.
                  interactive={mode === 'select' && !cabResize && !cabFollowing && !fx.stretch}
                  clashIds={fixtureClashIds}
                  stretching={fx.stretch ? { id: fx.stretch.id, side: fx.stretch.side } : null}
                  onStretchHandle={(id, side) => startFixtureStretch(id, side)}
                  onMoveHandle={id => { setCabResize(null); setContextMenu(null); fx.startMove(id) }}
                  clearance={mode === 'select' || fx.stretch ? fixtureClearance : null}
                  highlightIds={fixtureHighlight}
                  onPointerDown={(e, id) => pickFixture(id, e.shiftKey)}
                  onContextMenu={(e, id) => fixtureMenu(id, e.clientX, e.clientY)}
                  labelMovingId={labelMoving?.kind === 'fixture' ? labelMoving.id : null}
                  onLabelMove={(id, off) => saveFixtureLabel(id, 'plan', off)}
                  onLabelMoveEnd={endLabelMove}
                  onDoubleClick={(_e, id) => { setSelected({ type: 'fixture', id }); setViewFixtureId(id) }}
                />
              }
            />
              {!phone && <SnapToolbar settings={snapSettings} onChange={updateSnapSettings} kinds={SNAP_KINDS} meta={SNAP_KIND_META} />}
            </div>
            {(mode === 'draw_wall' || mode === 'draw_island') && (
              <WallDrawPanel
                mode={mode as 'draw_wall' | 'draw_island'}
                drawing={!!drawStart}
                chainCount={chainCount}
                settings={wallDraw}
                onSettings={updateWallDraw}
                height={drawHeight}
                setHeight={setDrawHeight}
                soffit={drawSoffit}
                setSoffit={setDrawSoffit}
                onFinishChain={endWallChain}
                onCancel={() => { endWallChain(); setMode('select') }}
              >
                {!drawStart && (
                  <WallStartPanel
                    ref={wallStartPanelRef}
                    cursor={drawCursor}
                    onTyped={t => {
                      wallStartRef.current = t
                      const p = wallStartPoint(wallHoverRef.current ?? drawCursor ?? { x: 0, y: 0 }, t)
                      setDrawCursor(p)
                      if (t.x != null && t.y != null) setSnapResult(null)
                    }}
                    onGone={() => { wallStartRef.current = {} }}
                    onStart={() => startWallAt(wallStartPoint(wallHoverRef.current ?? drawCursor ?? { x: 0, y: 0 }, wallStartRef.current))}
                  />
                )}
                {mode === 'draw_wall' && drawStart && (
                  <DrawingPanel
                    ref={drawingPanelRef}
                    drawStart={drawStart}
                    drawCursor={drawCursor}
                    onPlace={onPlaceFromPanel}
                    onCancel={cancelWallDraw}
                    onUpdatePreview={onUpdateDrawPreview}
                  />
                )}
              </WallDrawPanel>
            )}
            {(mode === 'draw_benchtop' || mode === 'draw_benchtop_rect' || mode === 'draw_benchtop_l' || mode === 'draw_benchtop_u' || mode === 'draw_benchtop_line') && !bt.btArcMode && (
              <BenchtopDrawPanel
                ref={btDrawPanelRef}
                mode={mode}
                anchor={bt.drawAnchor()}
                cursor={bt.drawCursor()}
                pointCount={mode === 'draw_benchtop' ? bt.btDrawPoly.length : mode === 'draw_benchtop_l' ? bt.btLPoints.length : mode === 'draw_benchtop_u' ? bt.btUPoints.length : mode === 'draw_benchtop_line' ? bt.btLinePts.length : (bt.btRectStart ? 1 : 0)}
                lineBase={mode === 'draw_benchtop_line' && bt.btLinePts.length === 2 ? [bt.btLinePts[0], bt.btLinePts[1]] : null}
                depth={bt.btDepth}
                setDepth={bt.setBtDepth}
                onPreview={bt.previewTyped}
                onPlace={v => void bt.placeTyped(v)}
                onClosePolygon={() => void bt.closePolygon()}
                onCancel={() => { bt.resetDraw(); setMode('benchtop_select') }}
              />
            )}
          </>
        )}

        {canvasView === 'elevation' && crossWall && crossCut && (
          <CrossSectionView
            walls={walls} cabinets={cabinets} room={room} wall={crossWall} side={elevWallSide}
            cutX={crossX!} look={crossCut.look}
            onCutX={x => { setCrossX(x); useTutorial.getState().emit('xsec_moved') }}
            onFlip={() => { setCrossCut(c => c ? { ...c, look: c.look === 1 ? -1 : 1 } : c); useTutorial.getState().emit('xsec_flip') }}
            onClose={() => setCrossCut(null)}
            resolvedParts={elevResolvedParts} layers={elevLayers}
            benchtops={benchtopsDrawn} btInfo={btInfo} profiles={btCatalog.profileById}
            fixtures={fixtures}
            selectedCabId={selected?.type === 'cabinet' ? selected.id : null}
            onSelectCabinet={id => { setSelected({ type: 'cabinet', id }); setMultiSelect([]); setCabResize(null) }}
          />
        )}

        {/* Cross section on: the elevation moves to the right-hand column (xsecSlot). */}
        {canvasView === 'elevation' && (!crossWall || xsecSlot) && inXsecSlot(
          <ElevationSVG
            walls={walls}
            cabinets={cabinets}
            room={room}
            elevWallId={elevWallId}
            selected={selected}
            layers={elevLayers}
            multiSelect={multiSelect}
            armedDef={armedDef}
            canEqualize={canEqualize}
            crossCutX={crossX}
            onCrossCutX={setCrossX}
            onToggleCrossSection={() => {
              if (!crossCut) useTutorial.getState().emit('xsec_on')   // tutorial cross_section
              setCrossCut(c => c ? null : elevWallId ? { wallId: elevWallId, x: -1, look: 1 } : null)
            }}
            onCrossCutDone={() => useTutorial.getState().emit('xsec_moved')}
            mode={mode}
            clipboard={clipboard}
            clipboardGroup={clipboardGroup}
            onSelectCabinet={id => { setSelected({ type: 'cabinet', id }); setMultiSelect([]); setCabResize(null) }}
            onCabinetDoubleClick={onCabinetDoubleClick}
            onSelectWall={id => { if (!isBenchtopMode(mode)) setSelected({ type: 'wall', id }) }}
            onSetElevWall={setElevWallId}
            elevWallSide={elevWallSide}
            onSetElevWallSide={setElevWallSide}
            annotationsLayer={cadElevWallId ? cadLayer(elevLayers) : undefined}
            itemCadNotes={itemCad.frontNotes} itemCadPaper={annotScale} itemCadFields={cadFields} itemCadLayers={cadLayerV}
            onViewChange={setElevView}
            onCadSnapGeometry={mode === 'cad' ? setCadSnapElev : undefined}
            svgElRef={elevSvgRef}
            onUpdateCabinet={handleUpdateCabinet}
            onPlaceAtWall={async (wall, rawX, rawY, dx) => {
              // Re-anchor to the canonical landing: back-side cabinets sit on the wall's
              // outer face (shifted by thickness). Idempotent — uses only the along-wall
              // component, so any perpendicular in the incoming point is discarded.
              const wd = wallDir(wall)
              const t = (rawX - wall.pos_x) * wd.x + (rawY - wall.pos_y) * wd.y
              const gc = centroid(walls)
              const { x: pos_x, y: pos_y } = wallAnchorPoint(wall, t, elevWallSide === 'back', gc)
              if (mode === 'paste' && clipboard) {
                if (clipboardGroup.length > 1) await pasteGroupAt(wall, pos_x, pos_y, elevWallSide === 'back')
                else await pasteCabinet(wall, pos_x, pos_y, elevWallSide === 'back')
              } else {
                const clsInfo = currentPlaceInfo()
                if (clsInfo?.definitionId && armedDraft) await placeFromDraft(armedDraft, wall, pos_x, pos_y, elevWallSide === 'back', dx)
                else if (clsInfo) await placeCabinet(wall, pos_x, pos_y, clsInfo.cls, clsInfo.ep, elevWallSide === 'back', dx)
              }
              setMode('select'); setArmedDef(null); setArmedDraft(null)
              setPlaceGhost(null)
            }}
            onCabinetContextMenu={onCabinetContextMenu}
            onBlankWallContextMenu={onBlankWallContextMenu}
            onFixtureContextMenu={(e, id) => fixtureMenu(id, e.clientX, e.clientY)}
            onCabLabelMove={(id, off) => saveCabLabel(id, 'elev', off)}
            onFixtureLabelMove={(id, off) => saveFixtureLabel(id, 'elev', off)}
            labelMoving={labelMoving}
            onLabelMoveEnd={endLabelMove}
            onShiftSelectCabinet={id => {
              setSelected({ type: 'cabinet', id })
              setMultiSelect(prev => {
                const base = prev.length === 0 && selected?.type === 'cabinet' ? [selected.id] : prev
                return base.includes(id) ? base.filter(x => x !== id) : [...base, id]
              })
            }}
            onMarqueeSelect={ids => {
              if (ids.length >= 2) {
                setMultiSelect(ids)
                setSelected({ type: 'cabinet', id: ids[0] })
              } else if (ids.length === 1) {
                setSelected({ type: 'cabinet', id: ids[0] })
                setMultiSelect([])
              }
            }}
            onEqualizeWidths={handleEqualizeWidths}
            cabResize={cabResize}
            onCabResizeStart={r => { setSelected({ type: 'cabinet', id: r.cabId }); setMultiSelect([]); setCabResize(r) }}
            onCabResizeUpdate={updates => setCabResize(r => r ? { ...r, ...updates } : r)}
            onCabResizeDone={() => setCabResize(null)}
            resolvedParts={elevResolvedParts}
            elevSnapSettings={elevSnapSettings}
            onElevSnapSettingsChange={updateElevSnapSettings}
            elevSnapResult={elevSnapResult}
            setElevSnapResult={setElevSnapResult}
            elevMeasureStart={elevMeasureStart}
            elevMeasureEnd={elevMeasureEnd}
            elevMeasureCursor={elevMeasureCursor}
            setElevMeasureStart={setElevMeasureStart}
            setElevMeasureEnd={setElevMeasureEnd}
            setElevMeasureCursor={setElevMeasureCursor}
            onDeselect={() => setSelected(null)}
            benchtops={benchtops}
            benchtopInfo={btInfo}
            waterfallOcc={wfOcc}
            edgeProfiles={btCatalog.profileById}
            onSelectBenchtop={id => { setSelected({ type: 'benchtop', id }); setMultiSelect([]); setCabResize(null) }}
            splashbacks={splashbacks}
            splashbackInfo={sbk.infoFor}
            onSelectSplashback={id => { setSelected({ type: 'splashback', id }); setMultiSelect([]); setCabResize(null) }}
            onSplashbackSegments={(id, segs) => void sbk.update(id, { segments: segs })}
            onSplashbackUpdate={(id, u) => void sbk.update(id, u)}
            onCreateSplashback={async (wallId, side, segs) => {
              const made = await sbk.create({ wall_id: wallId, wall_side: side, segments: segs })
              if (made) setMode('select')
            }}
            fixtures={movingFixtureId ? fixtures.filter(x => x.id !== movingFixtureId) : fixtures}
            fixtureClashIds={fixtureClashIds}
            onSelectFixture={(id, shift) => pickFixture(id, shift)}
            fixtureHighlight={fixtureHighlight}
            fixtureStretching={fx.stretch ? { id: fx.stretch.id, side: fx.stretch.side } : null}
            onFixtureStretchHandle={(id, side) => startFixtureStretch(id, side, 10)}
            onFixtureStretchMove={c => { fx.stretchMove(c) }}
            onFixtureStretchCommit={() => { void fx.commitStretch() }}
            fixtureGhost={fx.ghost && fx.carried ? { snap: fx.ghost, body: fx.carried, z: fx.carriedZ } : null}
            onFixtureCarryMove={p => { fx.handlePointerMove(p, false) }}
            onFixtureCarryDrop={(p, z) => { void fx.handlePointerUp(p, false, z) }}
            onFixtureMoveHandle={id => { setCabResize(null); setContextMenu(null); fx.startMove(id) }}
            onSeamClick={(cabId) => {
              setSelected({ type: 'cabinet', id: cabId })
              setMultiSelect([])
              setEditCabInitialView('joints')
              setEditCabId(cabId)
            }}
          />
        )}

        {canvasView === 'section' && (
          <SectionSVG
            walls={walls}
            cabinets={cabinets}
            room={room}
            sectionCut={sectionCut}
            onFlipLook={() => setSectionCut(c => c ? { ...c, lookDir: (-c.lookDir) as 1 | -1 } : null)}
            onClearCut={() => { setSectionCut(null); switchView('plan') }}
          />
        )}

        {canvasView === '3d' && (
          <Room3DScene
            walls={walls}
            cabinets={cabinets}
            room={room}
            selectedId={selected?.type === 'cabinet' ? selected.id : null}
            onSelectCabinet={id => { setSelected({ type: 'cabinet', id }); setMultiSelect([]) }}
            pickBenchtops={isBenchtopMode(mode)}
            measuring={mode === 'measure'}
            onDeselect={() => { setSelected(null); setMultiSelect([]) }}
            onEditCabinet={id => { setEditCabInitialView('3d'); setEditCabId(id) }}
            onDeleteCabinet={id => handleDeleteCabinet(id)}
            onReplaceCabinet={id => setReplaceCabId(id)}
            resolvedParts={resolvedParts3D}
            materialColours={matColours}
            ebByMatId={ebByMatId}
            cameraStateRef={camera3DStateRef}
            onSaveShot={addShopShot}
            resetSignal={reset3DSignal}
            layers={layers3D}
            wire={room3DStyle === 'wire'}
            bt={{
              benchtops: benchtopsDrawn, info: btInfo, profiles: btCatalog.profileById,
              selectedId: selected?.type === 'benchtop' ? selected.id : null,
              onSelect: id => { setSelected({ type: 'benchtop', id }); setMultiSelect([]) },
            }}
            sb={{
              splashbacks, infoFor: sbk.infoFor, fixtures,
              selectedId: selectedSplashback?.id ?? null,
              onSelect: id => { setSelected({ type: 'splashback', id }); setMultiSelect([]) },
            }}
            fx={{
              fixtures,
              clashIds: fixtureClashIds,
              selectedId: selected?.type === 'fixture' ? selected.id : null,
              onSelect: id => pickFixture(id),
              onContextMenu: (id, x, y) => fixtureMenu(id, x, y),
            }}
          />
        )}

        {/* In 3D the right-hand panels float over the canvas instead of taking flex
            space — otherwise selecting/deselecting resizes the WebGL canvas and the
            view jumps sideways. Plan/elevation keep the docked column (`contents`).
            Phones stack them in a drawer that slides over the canvas from the right,
            with an edge tab to hide / show it (hidden stays hidden across selections).
            The drawer slides via `right`, not a transform — a transformed ancestor
            would trap the fixed-position editors rendered inside it. */}
        <div className={phone ? 'absolute top-0 bottom-0 z-20 flex items-start transition-[right] duration-200 [&:has(>.panel-stack:empty)]:hidden' : 'contents'}
          style={phone ? { right: phonePanelHidden ? 'calc(-1 * min(18rem, 82vw))' : 0 } : undefined}>
        {phone && <PhoneDrawerTab hidden={phonePanelHidden} onToggle={() => setPhonePanelHidden(h => !h)} />}
        <div className={phone
          ? 'panel-stack h-full w-[min(18rem,82vw)] overflow-y-auto flex flex-col bg-gray-900 border-l border-gray-700 shadow-2xl [&>*]:w-full! [&>*]:shrink-0 [&>*]:border-l-0'
          : canvasView === '3d' ? 'absolute top-0 right-0 bottom-0 z-20 flex shadow-xl'
          // Cross section on: one column, the elevation on top of whichever panel is open.
          : crossWall ? 'flex-none w-72 flex flex-col min-h-0 overflow-y-auto bg-gray-900 border-l border-gray-800 [&>*]:w-full! [&>*]:shrink-0 [&>*]:border-l-0' : 'contents'}>
        {/* Cross section on: the elevation (portalled in) sits here, the section fills the canvas. */}
        {crossWall && crossCut && (
          <div className="flex-none flex flex-col border-b border-gray-800">
            <p className="px-3 py-1 text-[10px] text-gray-500 select-none">Elevation · drag the purple line along the wall</p>
            <div ref={setXsecSlot} className="flex flex-col" style={{ height: 340 }} />
          </div>
        )}
        {mode !== 'draw_wall' && mode !== 'draw_island' && multiWallObjs.length >= 2 && (canvasView === 'plan' || canvasView === 'elevation') && (
          <MultiWallPanel
            walls={multiWallObjs}
            roomHeight={room.room_dy ?? undefined}
            onUpdateMany={u => {
              captureSnapshot()
              // Islands have no thickness — leave them at 0.
              for (const w of multiWallObjs) {
                const uw = 'thickness' in u && w.wall_type === 'island' ? (({ thickness: _t, ...r }) => r)(u) : u
                if (Object.keys(uw).length) void handleUpdateWall(w.id, uw)
              }
            }}
            onUpdateWall={(id, u) => { captureSnapshot(); return handleUpdateWall(id, u) }}
            onMoveBy={(dx, dy) => moveWallsBy(multiWallObjs.map(w => w.id), dx, dy)}
            onDeleteMany={() => setDeleteWallPending(multiWalls)}
            onClear={() => { setSelected(null); setMultiWalls([]) }}
          />
        )}
        {/* CAD side panel (z_CAD_tool B2c): coordinates, the shape being drawn, the selection's numbers. */}
        {mode === 'cad' && (canvasView === 'plan' || !!cadElevWallId) && (
          <CadPanel cad={cad} annotations={viewAnnotations} paper={annotScale} walls={walls} fieldValues={cadFields} blockSaveReq={blockSaveReq} onClose={() => setMode('select')}
            cadLayers={{ layers: cadLayers, ops: cadLayerOps, current: cadLayerCurrent, setCurrent: setCadLayerCurrent, onManage: () => setShowCadLayerManager(true) }}
            elevation={cadElevWall ? `${cadElevWall.name} — ${elevWallSide === 'face' ? 'Face' : 'Back'}` : null} />
        )}
        {mode !== 'draw_wall' && mode !== 'draw_island' && selectedWall && multiWallObjs.length < 2 && (canvasView === 'plan' || canvasView === 'elevation') && (
          <WallPanel wall={selectedWall} roomHeight={room.room_dy ?? undefined} onUpdate={handleUpdateWall}
            onMoveBy={(dx, dy) => moveWallsBy([selectedWall.id], dx, dy)} onDelete={handleDeleteWall} onClose={() => setSelected(null)} />
        )}
        {selectedCab && cabResize?.cabId === selectedCab.id && (
          <CabinetResizePanel
            key={`${cabResize.cabId}-${cabResize.dim}`}
            dim={cabResize.dim}
            liveValue={cabResize.liveValue}
            onCancel={() => setCabResize(null)}
            onTabApply={v => {
              const cab = cabinets.find(c => c.id === cabResize.cabId)
              const w = walls.find(wl => wl.id === cab?.wall_id)
              if (!cab || !w) return
              const update: Partial<CabinetInstance> = { [cabResize.dim]: v }
              if (cabResize.dim === 'dx' && cabResize.side === 'left') {
                const wd = wallDir(w)
                const rightEndT = cabT(cab, w) + cab.dx
                const newT = Math.max(0, rightEndT - v)
                update.pos_x = cab.pos_x + (newT - cabT(cab, w)) * wd.x
                update.pos_y = cab.pos_y + (newT - cabT(cab, w)) * wd.y
              }
              handleUpdateCabinet(cabResize.cabId, update)
              setCabResize(r => r ? { ...r, liveValue: v } : r)
            }}
            onApply={v => {
              const cab = cabinets.find(c => c.id === cabResize.cabId)
              const w = walls.find(wl => wl.id === cab?.wall_id)
              if (!cab || !w) return
              const update: Partial<CabinetInstance> = { [cabResize.dim]: v }
              if (cabResize.dim === 'dx' && cabResize.side === 'left') {
                const wd = wallDir(w)
                const rightEndT = cabT(cab, w) + cab.dx
                const newT = Math.max(0, rightEndT - v)
                update.pos_x = cab.pos_x + (newT - cabT(cab, w)) * wd.x
                update.pos_y = cab.pos_y + (newT - cabT(cab, w)) * wd.y
              }
              captureSnapshot()
              handleUpdateCabinet(cabResize.cabId, update)
              setCabResize(null)
            }}
          />
        )}
        {/* Armed library definition → editable draft panel (takes precedence). Edits
            apply to the cabinet that will be placed; no wall yet, so wall-position is hidden. */}
        {mode === 'place_definition' && armedDraft && (
          <CabinetPanel
            key={armedDraft.cabinet_definition_id ?? armedDraft.id}
            cabinet={armedDraft}
            wall={null}
            wallCabinets={[]}
            room={room}
            onUpdate={patchDraft}
            onDelete={async () => cancelArm()}
            onClose={cancelArm}
            hideDelete
            hideWallPosition
            autoFocusWidth
          />
        )}
        {mode !== 'place_definition' && multiSelectCabs.length >= 2 && (
          <CabinetGroupPanel
            cabinets={multiSelectCabs}
            wallCabinets={new Set(multiSelectCabs.map(c => c.wall_id)).size === 1
              ? cabinets.filter(c => c.wall_id === multiSelectCabs[0].wall_id)
              : []}
            walls={walls}
            room={room}
            roomRef={centroid(walls)}
            onUpdateMany={u => { multiSelect.forEach(id => void handleUpdateCabinet(id, u)) }}
            onUpdateEach={patches => { patches.forEach(({ id, u }) => void handleUpdateCabinet(id, u)) }}
            onMoveAlongWall={deltaT => {
              const w = walls.find(wl => wl.id === multiSelectCabs[0]?.wall_id)
              if (!w || !deltaT) return
              const wd = wallDir(w)
              multiSelectCabs.forEach(c => void handleUpdateCabinet(c.id, {
                pos_x: c.pos_x + deltaT * wd.x,
                pos_y: c.pos_y + deltaT * wd.y,
              }))
            }}
            onDeleteMany={() => void handleDeleteMultipleCabinets(multiSelect)}
          />
        )}
        {mode !== 'place_definition' && multiSelectCabs.length < 2 && selectedCab && (!cabResize || cabResize.cabId !== selectedCab.id) && (
          <CabinetPanel
            key={selectedCab.id}
            cabinet={selectedCab}
            wall={walls.find(w => w.id === selectedCab.wall_id) ?? null}
            wallCabinets={cabinets.filter(c => c.wall_id === selectedCab.wall_id)}
            room={room}
            roomRef={centroid(walls)}
            onUpdate={handleUpdateCabinet}
            onDelete={handleDeleteCabinet}
            onClose={() => { setSelected(null); setCabResize(null) }}
            onDetectRoomNeighbours={detectRoomNeighbours}
            detectedNeighbours={detectedNeighbours.get(selectedCab.id)}
            onApplyNeighbours={n => { captureSnapshot(); writeNeighbours(selectedCab.id, n) }}
            autoFocusWidth
          />
        )}
        {mode === 'edit_benchtop_shape' && selectedBenchtop && bt.shapeEdit?.btId === selectedBenchtop.id && (
          <BenchtopShapeEditPanel
            benchtop={selectedBenchtop}
            edit={bt.shapeEdit}
            overhang={selectedBtOverhang}
            ops={bt.shapeOps}
            onSelect={bt.setShapeSel}
            onSave={bt.commitShapeEdit}
            onCancel={bt.cancelShapeEdit}
            onUndo={bt.shapeEditUndo}
            stretch={bt.shapeStretch}
            onStretchSize={bt.stretchToSize}
            onStretchCancel={bt.cancelStretch}
          />
        )}
        {autoBuild && (
          <BenchtopAutoBuildDialog
            walls={walls} cabinets={cabinets} fixtures={fixtures} benchtops={benchtops}
            cabIds={autoBuild.cabIds} defaultFront={autoBuild.front}
            profiles={btCatalog.profiles}
            defaultProfileId={btCatalog.defaultProfileIdFor(NEW_TOP)}
            thickness={Math.round(btCatalog.thicknessFor(NEW_TOP).total)}
            onBuild={tops => {
              setAutoBuild(null)
              // Each top sits on its cabinets (their carcass top), not the base class height (T8).
              void bt.commitAutoBuild(tops.map(t => ({ segs: t.segs, height_mm: autoTopUnderside(t.cabIds, cabinets, room, walls, btBaseHeight) })))
              useTutorial.getState().emit('bt_autobuild')
            }}
            onCancel={() => setAutoBuild(null)}
          />
        )}
        {sbAuto && (
          <SplashbackAutoBuildDialog
            pieces={sbAuto}
            onBuild={ps => {
              setSbAuto(null)
              void sbk.createMany(ps.map(p => ({ wall_id: p.wall_id, wall_side: p.wall_side, segments: p.segments, notes: 'Auto-built (S4)' })))
            }}
            onCancel={() => setSbAuto(null)}
          />
        )}
        {bt.joinDialogIds && (() => {
          const tops = bt.joinDialogIds.map(id => benchtops.find(b => b.id === id)).filter((b): b is BenchtopInstance => !!b)
          if (tops.length < 2) return null
          return (
            <BenchtopJoinDialog
              tops={tops.map((b, i) => ({ id: b.id, label: b.label || `Benchtop ${i + 1}`, segs: btSegments(b) }))}
              onJoin={choices => void bt.commitJoin(tops.map(b => b.id), choices)}
              onCancel={() => bt.setJoinDialogIds(null)}
            />
          )
        })()}
        {btSavePrompt && (
          <SaveShapePrompt
            what={mode === 'edit_benchtop_edges' ? 'edges' : 'shape'}
            onSave={() => { setBtSavePrompt(false); if (mode === 'edit_benchtop_edges') bt.commitEdgeEdit(); else bt.commitShapeEdit() }}
            onDiscard={() => { setBtSavePrompt(false); if (mode === 'edit_benchtop_edges') bt.cancelEdgeEdit(); else bt.cancelShapeEdit() }}
            onKeep={() => setBtSavePrompt(false)}
          />
        )}
        {mode === 'edit_cabinet_shape' && shp.edit && (() => {
          const c = cabinets.find(x => x.id === shp.edit!.cabId)
          return c ? <CabinetShapeEditPanel edit={shp.edit} cab={c} cad={shapeCad.cad} msg={shapeCad.msg} onApply={shp.apply} onSelect={shp.setSel} onLayer={shp.setLayer}
            onDone={() => finishCabinetShapeEdit()} onCancel={() => finishCabinetShapeEdit(true)} onUndo={shp.undo} /> : null
        })()}
        {mode === 'edit_benchtop_edges' && selectedBenchtop && bt.edgeEdit?.btId === selectedBenchtop.id && btEdgeAux && (
          <BenchtopEdgeEditPanel
            benchtop={selectedBenchtop}
            edit={bt.edgeEdit}
            frame={bt.viewFrameFor(selectedBenchtop)}
            profiles={btCatalog.profiles}
            defaultProfileId={btCatalog.defaultProfileIdFor(selectedBenchtop)}
            tapes={btCatalog.tapes}
            tapeCtx={btCatalog.tapeContextFor(selectedBenchtop)}
            legHeight={(selectedBenchtop.height_mm ?? btBaseHeight) + btCatalog.thicknessFor(selectedBenchtop).total}
            edgeThickness={btCatalog.thicknessFor(selectedBenchtop).total}
            onPaint={(i, reset) => bt.paintEdge(i, reset, btEdgeAux)}
            onApply={fn => bt.applyEdges(fn)}
            onUi={bt.setEdgeEditUi}
            onHover={i => setBtEdgeHover(i == null ? null : { btId: selectedBenchtop.id, i })}
            onSave={bt.commitEdgeEdit}
            onCancel={bt.cancelEdgeEdit}
            onUndo={bt.edgeEditUndo}
          />
        )}
        {mode !== 'place_fixture' && selectedFixture && (
          <FixturePanel
            fixture={selectedFixture}
            walls={walls}
            linkedTo={selectedFixture.cabinet_id ? (cabinets.find(c => c.id === selectedFixture.cabinet_id)?.label ?? 'cabinet') : null}
            clearance={fixtureClearance?.id === selectedFixture.id ? fixtureClearance.c : null}
            clashWith={fixtureClashMap.get(selectedFixture.id)?.map(c => c.label ?? 'cabinet')}
            onUnlink={id => void fx.unlink(id)}
            linkable={selectedFixture.cabinet_id ? null : (() => { const l = linkFor(selectedFixture, cabPlans); return l ? (cabinets.find(c => c.id === l.cabinet_id)?.label ?? 'cabinet') : null })()}
            onLink={id => { const l = linkFor(selectedFixture, cabPlans); if (l && id === selectedFixture.id) void fx.update(id, l) }}
            onUpdate={(id, patch) => void fx.update(id, patch)}
            onDelete={id => void fx.remove(id)}
            onMove={id => { if (canvasView !== 'plan' && canvasView !== 'elevation') switchView('plan'); fx.startMove(id) }}
            onTurn={(id, deg) => void fx.rotateBy(id, deg)}
            onOpen={id => setViewFixtureId(id)}
            onClose={() => setSelected(null)}
          />
        )}
        {mode !== 'place_definition' && mode !== 'edit_benchtop_shape' && mode !== 'edit_benchtop_edges' && selectedBenchtop && editBtId !== selectedBenchtop.id && renderBenchtopPanel(selectedBenchtop, false)}
        {bt.shapeEditDraft && (() => {
          const method = btCatalog.methodFor(bt.shapeEditDraft)
          return (
            <BenchtopShapeEditor
              key="new"
              isNew
              benchtop={bt.shapeEditDraft}
              benchtops={benchtops}
              walls={walls}
              cabinets={cabinets}
              profiles={btCatalog.profiles}
              defaultProfileId={method?.default_edge_profile_id ?? null}
              defaultLabel={method ? `${method.name} default` : 'Method default'}
              onSave={segs => bt.handleDraftSave(segs)}
              onClose={() => bt.setShapeEditDraft(null)}
            />
          )
        })()}
        {selectedSplashback && !sbShapeId && mode !== 'place_definition' && (
          <SplashbackPanel
            key={selectedSplashback.id}
            sb={selectedSplashback}
            info={sbk.infoFor(selectedSplashback)}
            wallName={walls.find(w => w.id === selectedSplashback.wall_id)?.name ?? 'Wall'}
            wallThick={Number(walls.find(w => w.id === selectedSplashback.wall_id)?.thickness) || 0}
            schedules={sbk.scheduleOptions}
            onUpdate={(id, u) => void sbk.update(id, u)}
            onDelete={id => void sbk.remove(id)}
            onClose={() => setSelected(null)}
            onEditShape={id => setSbShapeId(id)}
          />
        )}
        {sbShapeId && (() => {
          const editing = splashbacks.find(x => x.id === sbShapeId)
          if (!editing) return null
          return (
            <SplashbackShapeEditor
              key={editing.id}
              sb={editing}
              refInput={{ walls, cabinets, room, benchtops, btInfo, fixtures }}
              onSave={segs => void sbk.update(editing.id, { segments: segs })}
              onClose={() => setSbShapeId(null)}
            />
          )
        })()}
        {bt.shapeEditId && (() => {
          const editing = benchtops.find(b => b.id === bt.shapeEditId)
          if (!editing) return null
          const method = btCatalog.methodFor(editing)
          return (
            <BenchtopShapeEditor
              key={editing.id}
              benchtop={editing}
              benchtops={benchtops}
              walls={walls}
              cabinets={cabinets}
              profiles={btCatalog.profiles}
              defaultProfileId={method?.default_edge_profile_id ?? null}
              defaultLabel={method ? `${method.name} default` : 'Method default'}
              onSave={segs => bt.handleShapeEditorSave(editing.id, segs)}
              onClose={() => bt.setShapeEditId(null)}
            />
          )
        })()}
        </div>
        </div>

      </div>

      <footer className={`flex-none h-6 bg-gray-900 border-t border-gray-800 items-center text-[10px] text-gray-500 select-none ${phone ? 'hidden' : 'flex'}`}>
        <div className="px-3 border-r border-gray-800 font-mono whitespace-nowrap">
          X: {String(Math.round(mouseWorld.x)).padStart(5)}&nbsp;&nbsp;Y: {String(Math.round(mouseWorld.y)).padStart(5)}
        </div>
        <div className="px-3 flex-1 truncate border-r border-gray-800">
          {modeHint
            ? <span className="text-blue-400">{modeHint}</span>
            : selectionInfo
              ? <span className="text-gray-400">{selectionInfo}</span>
              : <span className="text-gray-600">Nothing selected · click to select · right-click for menu</span>
          }
        </div>
        <div className="px-3 flex items-center gap-1 whitespace-nowrap">
          <button onClick={() => dispatchView({ type: 'zoom', factor: 1/1.25, svgX: svgSize.w/2, svgY: svgSize.h/2 })}
            className="hover:text-gray-300 w-4 text-center">−</button>
          <span className="font-mono w-9 text-center">{Math.round(view.zoom * 100)}%</span>
          <button onClick={() => dispatchView({ type: 'zoom', factor: 1.25, svgX: svgSize.w/2, svgY: svgSize.h/2 })}
            className="hover:text-gray-300 w-4 text-center">+</button>
          <button onClick={fitToWalls} title="Fit to screen" className="ml-1 hover:text-gray-300">⊡</button>
        </div>
      </footer>

      {cabPicker && (
        <CabinetPickerMenu
          cabinets={cabPicker.ids.map(id => cabinets.find(c => c.id === id)).filter((c): c is CabinetInstance => !!c)}
          splashbacks={(cabPicker.sbIds ?? []).flatMap(id => {
            const s = splashbacks.find(x => x.id === id)
            return s ? [{ id, label: s.label ?? 'Splashback', size: sbk.sizeOf(s) }] : []
          })}
          clientX={cabPicker.x} clientY={cabPicker.y}
          selectedId={selected?.type === 'cabinet' || selected?.type === 'splashback' ? selected.id : null}
          onHover={setCabPickHover}
          onPick={(id, kind) => {
            setCabPicker(null); setCabPickHover(null)
            if (kind === 'splashback') { setSelected({ type: 'splashback', id }); setMultiSelect([]); return }
            setSelected({ type: 'cabinet', id }); setMultiSelect([])
            useTutorial.getState().emit('plan_cab_pick')
          }}
          onClose={() => { setCabPicker(null); setCabPickHover(null) }}
        />
      )}

      {contextMenu && (
        <CanvasContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          groups={buildContextMenuGroups({
            cabId: contextMenu.cabId,
            wallId: contextMenu.wallId,
            elevWallId: contextMenu.elevWallId,
            elevWallT: contextMenu.elevWallT,
            benchtopId: contextMenu.benchtopId,
            vertexContext: contextMenu.vertexContext,
            fixtureId: contextMenu.fixtureId,
            fixture: {
              onView:   id => { setContextMenu(null); setViewFixtureId(id) },
              onMove:   id => { setContextMenu(null); if (canvasView !== 'plan' && canvasView !== 'elevation') switchView('plan'); fx.startMove(id) },
              onTurn:   id => { setContextMenu(null); void fx.rotateBy(id, 90) },
              onDelete: id => { setContextMenu(null); setSelected(null); void fx.remove(id) },
              multi: contextMenu.fixtureId && fixtureMulti.length >= 2 && fixtureMulti.includes(contextMenu.fixtureId) ? {
                count: fixtureMulti.length,
                onAlign: mode => { const a = contextMenu.fixtureId!; setContextMenu(null); alignFixtures(a, mode) },
                onLock:  () => { setContextMenu(null); void fx.lock(fixtureMulti) },
              } : undefined,
              lockedCount: contextMenu.fixtureId && fixtures.find(f => f.id === contextMenu.fixtureId)?.lock_group
                ? lockMates(fixtures, contextMenu.fixtureId).length : 0,
              onUnlock: id => { setContextMenu(null); void fx.unlock(id) },
            },
            onDeleteBenchtop: id => void bt.handleDeleteBenchtop(id),
            onDeleteBenchtopVertex: bt.handleDeleteBenchtopVertex,
            onRoundCorner: bt.handleRoundCorner,
            onChamfer: bt.handleChamfer,
            onEditBenchtop: id => { setContextMenu(null); setSelected({ type: 'benchtop', id }); setEditBtId(id) },
            onEditBenchtopShape: id => { if (canvasView !== 'plan') switchView('plan'); bt.startShapeEdit(id) },
            onEditBenchtopEdges: startEdgeEdit,
            btJoinCount: contextMenu.benchtopId && bt.btMulti.includes(contextMenu.benchtopId) ? bt.btMulti.length : 0,
            onJoinBenchtops: bt.openJoinDialog,
            onOpenShapeEditor: id => { setContextMenu(null); bt.openShapeEditor(id) },
            canEqualize,
            clipboard,
            cabinets,
            multiSelect,
            onDeleteWall: handleDeleteWall,
            onDeleteCabinet: id => void handleDeleteCabinet(id),
            onUpdateBulkhead: (id, next) => { setContextMenu(null); captureSnapshot(); void handleUpdateCabinet(id, { bulkhead: next }) },
            onUpdateFloatShelf: (id, next) => { setContextMenu(null); captureSnapshot(); void handleUpdateCabinet(id, { float_shelf: next }) },
            onUpdateKick: (id, next) => { setContextMenu(null); captureSnapshot(); void handleUpdateCabinet(id, { rule_overrides: next as CabinetInstance['rule_overrides'] }) },
            onMoveLabel: menuLabelMove,
            onResetLabel: menuLabelReset,
            onDeleteMultiple: ids => void handleDeleteMultipleCabinets(ids),
            onInsertCabinet: (wId, t, cls) => { void handleInsertCabinetAtElevT(wId, t, cls) },
            onInsertAdjacent: (cabId, type, side) => { void handleInsertAdjacent(cabId, type, side) },
            insertFavourites: insertFavs,
            onInsertDefinition: (cabId, defId, side) => { void handleInsertDefinitionAdjacent(cabId, defId, side) },
            onEditInsertList: () => { setEditInsertList(true); useTutorial.getState().emit('insert_list_open') },   // tutorial insert_list
            onCopy: cab => {
              setClipboard(cab)
              setClipboardGroup([])
              setMode('paste')
              const raw = nearestWall(mouseWorld, walls, cab.dx, WALL_SNAP_PX / view.zoom)
              if (raw) {
                const wd = wallDir(raw.wall)
                const desired = (raw.pos_x - raw.wall.pos_x) * wd.x + (raw.pos_y - raw.wall.pos_y) * wd.y
                const copyFlip = (() => {
                  const cx2 = centroid(walls)
                  const inw = wallInwardNormal(raw.wall, cx2)
                  return (mouseWorld.x - raw.wall.pos_x) * inw.x + (mouseWorld.y - raw.wall.pos_y) * inw.y < 0
                })()
                const copySide = copyFlip ? 'back' : 'face'
                const occupied = cabinets
                  .filter(c => c.wall_id === raw.wall.id && !c.is_kick_assembly && cabsBlock(cab, c, raw.wall, room) && cabWallSide(c, raw.wall) === copySide)
                  .map(c => ({ t: cabT(c, raw.wall), dx: c.dx })).concat(wfOcc(raw.wall, copySide, cab))
                const t = findFreeSlot(desired, cab.dx, raw.wall.length, occupied)
                setPlaceGhost({ wall: raw.wall, pos_x: raw.wall.pos_x + t * wd.x, pos_y: raw.wall.pos_y + t * wd.y, islandFlip: copyFlip, freePos: mouseWorld })
              } else {
                setPlaceGhost(null)
              }
            },
            onPaste: () => { if (clipboard) { setClipboardGroup([]); setMode('paste') } },
            onEdit: id => setEditCabId(id),
            onEqualizeWidths: handleEqualizeWidths,
            onAlignLeft: handleAlignLeft,
            onAlignRight: handleAlignRight,
            onSplit: id => { setContextMenu(null); setSplitCabId(id) },
            // Height split (z_cabinet_split): start at the fixed shelf nearest mid-height
            // (else mid-height) and open the sidebar section on the cabinet.
            onSplitHeight: id => {
              setContextMenu(null)
              setSelected({ type: 'cabinet', id })
              const cab = cabinets.find(c => c.id === id)
              const cur = normaliseSplit(cab?.split)
              if (!cab || cur?.at.length) return
              const input = getCachedInput(id)
              const sug = input ? splitSuggestions(resolveCabinet(input).internal_parts) : []
              const mid = cab.dy / 2
              const at = sug.length ? sug.reduce((b, x) => (Math.abs(x.at - mid) < Math.abs(b.at - mid) ? x : b)).at : Math.round(mid)
              void handleUpdateCabinet(id, { split: { ...cur, at: [at] } })
            },
            onEditShape: canvasView === 'plan' || canvasView === '3d' || canvasView === 'elevation' ? startCabinetShapeEdit : undefined,
            onEditKickShape: canvasView === 'plan' || canvasView === '3d' || canvasView === 'elevation' ? (id: string) => startCabinetShapeEdit(id, 'kick') : undefined,
            onSaveToLibrary: isAdmin ? id => { setContextMenu(null); setSaveLibCabId(id) } : undefined,
            onReplace: id => { setContextMenu(null); setReplaceCabId(id) },
            onJoinKicks: id => { void handleJoinKicks(id) },
            onAddUnderPanel: ids => { void handleAddUnderPanel(ids) },
            grainMatchItems: canvasView === 'plan' || canvasView === 'elevation' ? grainMatchMenuItems : undefined,
            onDetachKick: id => { void handleDetachKickSingle(id) },
            onSeparateKicks: id => { void handleSeparateKicks(id) },
            onKickSettings: id => {
              setContextMenu(null)
              const rid = cabinets.find(c => c.id === id)?.kick_run_id
              if (rid) setKickSettingsRunId(rid)
            },
          })}
          onClose={() => setContextMenu(null)}
        />
      )}

      {viewFixtureId && (() => {
        const f = fixtures.find(x => x.id === viewFixtureId)
        if (!f) return null
        return (
          <FixtureViewModal
            fixture={f}
            walls={walls}
            onUpdate={(id, patch) => void fx.update(id, patch)}
            onDelete={id => void fx.remove(id)}
            onMove={id => { if (canvasView !== 'plan') switchView('plan'); fx.startMove(id) }}
            onTurn={(id, deg) => void fx.rotateBy(id, deg)}
            onClose={() => setViewFixtureId(null)}
          />
        )
      })()}

      {editBtId && selectedBenchtop && selectedBenchtop.id === editBtId && (() => {
        const b = selectedBenchtop
        const aw = walls.find(w => w.id === b.wall_id)
        return (
          <BenchtopEditModal
            benchtop={b}
            drawn={benchtopsDrawn.find(x => x.id === b.id)}
            // Floor cabinets only (base / tall) — overheads sit over the top, not under it.
            cabs={cabPlans.filter(p => !p.cab.is_kick_assembly && p.cab.assembly_class !== 'wall' && p.cab.assembly_class !== 'wall_corner')
              .map(p => ({ id: p.cab.id, label: p.cab.label ?? null, pts: p.pts }))}
            walls={walls}
            roomCx={centroid(walls)}
            roomH={aw?.height ?? room.room_dy ?? 2400}
            info={btInfo(b)}
            profiles={btCatalog.profileById}
            planLayers={planLayers} elevLayers={elevLayers}
            panel={onResolved => renderBenchtopPanel(b, true, onResolved)}
            onEdgesResolved={() => bt.setEdgesChangedId(null)}
            onClose={() => setEditBtId(null)}
          />
        )
      })()}
      {editCabId && (() => {
        const cab = cabinets.find(c => c.id === editCabId)
        if (!cab) return null
        const wall = walls.find(w => w.id === cab.wall_id) ?? null
        return (
          <CabinetEditModal
            cabinet={cab}
            wall={wall}
            wallCabinets={wall ? cabinets.filter(c => c.wall_id === wall.id) : []}
            resolvedCabinet={resolvedParts.get(cab.id)}
            initialView={editCabInitialView}
            planLayers={planLayers} elevLayers={elevLayers}
            cadCtx={{
              room, walls, annotations, setAnnotations, captureSnapshot,
              history: { undo: () => void handleUndo(), redo: () => void handleRedo(), canUndo: !!canUndo, canRedo: !!canRedo },
              scale: annotScale, onScale: setAnnotScale, snap: cadSnapSettings, onSnap: setCadSnapSettings,
              fields: cadFields, itemCad,
              // Hide / Detach (z_item_cad IC2): straight to the row, no re-resolve (like label_offsets).
              setItemCadHidden: (id, hidden) => {
                captureSnapshot()
                setCabinets(prev => prev.map(c => c.id === id ? { ...c, item_cad_hidden: hidden } : c))
                void supabase.from('cabinet_instances').update({ item_cad_hidden: hidden }).eq('id', id)
                  .then(({ error }) => { if (error) console.error('[item cad hidden]', error) })
              },
            }}
            onUpdate={handleUpdateCabinet}
            onDelete={handleDeleteCabinet}
            onClose={() => { setEditCabId(null); setEditCabInitialView('elevation') }}
            materialColours={matColours}
            ebByMatId={ebByMatId}
            onHiddenChange={(cabinetId, hidden) => setResolvedParts(m => {
              const r = m.get(cabinetId)
              if (!r) return m
              return new Map(m).set(cabinetId, { ...r, part_hide_views: hidden })
            })}
            onCustomPartsChange={(cabinetId, parts) => setResolvedParts(m => {
              const r = m.get(cabinetId)
              if (!r) return m
              return new Map(m).set(cabinetId, { ...r, custom_parts: parts as unknown as typeof r.custom_parts })
            })}
            onEdgeChange={(cabinetId, partId, edge) => setResolvedParts(m => {
              const r = m.get(cabinetId)
              if (!r) return m
              // Copy the part arrays before applyEdgeOverrides mutates them in place.
              const next = {
                ...r,
                case_parts:    r.case_parts.map(p => ({ ...p })),
                toekick_parts: r.toekick_parts.map(p => ({ ...p })),
                internal_parts: r.internal_parts.map(p => ({ ...p })),
                face_zones:    r.face_zones.map(z => ({ ...z })),
              }
              applyEdgeOverrides(next, { [partId]: edge })
              return new Map(m).set(cabinetId, next)
            })}
            fixtures={(() => {
              const plan = cabPlans.find(p => p.cab.id === cab.id)
              return plan ? fixtures.filter(f => f.cabinet_id === cab.id).map(f => fixtureLocalBox(f, plan, room)) : []
            })()}
            onFixtureSwap={handleSwapFixture}
            onFixtureRemove={async id => {
              captureSnapshot()
              setFixtures(prev => prev.filter(f => f.id !== id))
              const { error } = await supabase.from('room_fixtures').delete().eq('id', id)
              if (error) setToast(`Remove failed: ${error.message}`)
            }}
            onFixtureSelectOnCanvas={id => { setEditCabId(null); setEditCabInitialView('elevation'); setSelected({ type: 'fixture', id }) }}
          />
        )
      })()}

      {wallDetach && (
        <WallDetachModal
          movedCount={wallDetach.d.ids.length}
          neighbourNames={wallDetach.neighbours.map(n => wallDetach.pre.find(w => w.id === n.id)?.name ?? 'a wall')}
          canStretch={wallDetach.canStretch}
          onChoose={c => void resolveWallDetach(c)}
        />
      )}

      {deleteWallPending && (
        <ConfirmDeleteModal
          title={deleteWallPending.length === 1 ? 'Delete Wall' : `Delete ${deleteWallPending.length} Walls`}
          message={deleteWallPending.length === 1
            ? 'Cabinets and benchtops on this wall will also be removed.'
            : 'Cabinets and benchtops on these walls will also be removed.'}
          onConfirm={confirmDeleteWall}
          onCancel={() => setDeleteWallPending(null)}
        />
      )}

      {deleteCabsPending && (
        <ConfirmDeleteModal
          title={deleteCabsPending.length === 1 ? 'Delete Cabinet' : `Delete ${deleteCabsPending.length} Cabinets`}
          message={deleteCabsPending.length === 1
            ? 'Delete this cabinet?'
            : `Delete the ${deleteCabsPending.length} selected cabinets?`}
          onConfirm={() => void confirmDeleteCabinets()}
          onCancel={() => setDeleteCabsPending(null)}
        />
      )}

      {splitCabId && (() => {
        const cab = cabinets.find(c => c.id === splitCabId)
        if (!cab) return null
        return (
          <SplitCabinetModal
            width={cab.dx}
            onSplit={count => void handleSplitCabinet(splitCabId, count)}
            onCancel={() => setSplitCabId(null)}
          />
        )
      })()}

      {saveLibCabId && (() => {
        const cab = cabinets.find(c => c.id === saveLibCabId)
        if (!cab) return null
        return (
          <SaveToLibraryModal
            cab={cab}
            onClose={() => setSaveLibCabId(null)}
            onSaved={(_id, savedName) => { setSaveLibCabId(null); setLibRefresh(v => v + 1); setToast(`Saved “${savedName}” to library`) }}
          />
        )
      })()}

      {replaceCabId && (() => {
        const cab = cabinets.find(c => c.id === replaceCabId)
        if (!cab) return null
        return (
          <ReplaceCabinetModal
            cab={cab}
            onClose={() => setReplaceCabId(null)}
            onReplace={(defId, keepWidth, keepHeight) => { setReplaceCabId(null); void handleReplaceCabinet(cab.id, defId, keepWidth, keepHeight) }}
          />
        )
      })()}

      {editInsertList && (
        <InsertFavouritesModal
          favourites={insertFavs}
          onClose={() => setEditInsertList(false)}
          onSave={favs => { setInsertFavs(favs); saveInsertFavourites(favs); setEditInsertList(false); useTutorial.getState().emit('insert_list_save') }}
        />
      )}

      {kickSettingsRunId && (() => {
        const asm = cabinets.find(c => c.kick_run_id === kickSettingsRunId && c.is_kick_assembly)
        if (!asm) return null
        // Kick length + start from the resolved face (scribes off the ends), and the
        // member cabinet joints along it, for the seam suggestions (z_kick_join KS1).
        const faces = (resolvedParts.get(asm.id)?.toekick_parts ?? []).filter(p => p.part_key === 'kick_front_face')
        const kStart = faces.length ? Math.min(...faces.map(p => p.X)) : 0
        const kLen = faces.length ? faces.reduce((a, p) => a + p.DY, 0) : asm.dx
        const wall = walls.find(w => w.id === asm.wall_id)
        const joints = wall ? [...new Set(cabinets
          .filter(c => c.kick_run_id === kickSettingsRunId && !c.is_kick_assembly)
          .flatMap(c => { const t = cabT(c, wall) - cabT(asm, wall) - kStart; return [t, t + c.dx] })
          .map(t => Math.round(t * 10) / 10)
          .filter(t => t > 1 && t < kLen - 1))].sort((a, b) => a - b) : []
        return (
          <KickRunSettingsModal
            runId={kickSettingsRunId}
            runLength={kLen}
            joints={joints}
            faceMaterialId={faces[0]?.material_id ?? null}
            faceGrain={faces[0]?.grain_direction ?? 'vertical'}
            onClose={() => setKickSettingsRunId(null)}
            onSaved={applyKickMutation}
          />
        )
      })()}

      {toast && (
        <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[60] bg-gray-800 border border-gray-700 text-gray-100 text-sm px-4 py-2 rounded-lg shadow-xl pointer-events-none">
          {toast}
        </div>
      )}

      {showCadLayerManager && (
        <CadLayerManagerModal layers={cadLayers} ops={cadLayerOps} onClose={() => setShowCadLayerManager(false)} />
      )}
      {showLayerManager && (
        <LayerManagerPanel
          api={layerSetsApi}
          initialView={canvasView === 'section' ? 'plan' : canvasView}
          activeSetId={activeLayerSet?.id ?? null}
          onPreview={setLayerPreview}
          onUse={chooseLayerSet}
          onClose={() => { setLayerPreview(null); setShowLayerManager(false) }}
        />
      )}

      {jobModalTab && project && (
        <JobPropertiesModal
          project={project}
          initialTab={jobModalTab}
          onClose={() => setJobModalTab(null)}
          onSave={handleUpdateProject}
        />
      )}

      {roomModalTab && (
        <RoomPropertiesModal
          room={room}
          project={project}
          initialTab={roomModalTab}
          onClose={() => setRoomModalTab(null)}
          onSave={handleUpdateRoom}
        />
      )}

      {showObjectTree && (
        <ObjectTreeModal
          room={room}
          walls={walls}
          cabinets={cabinets}
          resolvedParts={resolvedParts}
          fixtures={fixtures}
          onUpdateCabinet={handleUpdateCabinet}
          onClose={() => setShowObjectTree(false)}
        />
      )}

      {reportScope && (
        <ReportsModal
          initialScope={reportScope}
          initialReport={reportInitial}
          bt3d={{ info: btInfo, profiles: btCatalog.profileById }}
          btInfoFor={rm => {
            // Another room of the job (Job Reports drawings): its own base height + top cascade.
            const base = resolveClassDims('base', { room: rm, project, shop: shopDims }).dy
            const c = btCatalog.forRoom(rm)
            return b => {
              const thick = c.thicknessFor(b)
              return { topZ: (b.height_mm ?? base) + thick.total, thick, defaultProfileId: c.defaultProfileIdFor(b), color: c.colourFor(b), texture: c.textureFor(b) }
            }
          }}
          onDeleteShopShot={id => saveShopShots((room.shop_3d_shots ?? []).filter(s => s.id !== id))}
          shopEdit={{ moveAnnotation: moveAnnotationBy, moveCabLabel: (id, off) => saveCabLabel(id, 'elev', off), savePrintEdits }}
          splashbacks={splashbacks}
          sbInfoFor={sbInfoFor}
          project={project}
          room={room}
          walls={walls}
          cabinets={cabinets}
          resolvedParts={resolvedParts}
          benchtops={benchtops}
          benchTopZ={b => btInfo(b).topZ}
          fixtures={fixtures}
          annotations={withFieldsFilled(annotations, cadFields)}
          cadLayers={cadLayerV}
          materialColours={matColours}
          ebByMatId={ebByMatId}
          layerSets={layerSetsApi.sets}
          activeLayerSetId={activeLayerSet?.id ?? null}
          onClose={() => setReportScope(null)}
        />
      )}

    </div>
  )
}
