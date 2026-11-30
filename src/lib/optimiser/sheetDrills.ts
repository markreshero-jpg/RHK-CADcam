// ============================================================
// Per-sheet drilling loader shared by Stage 5 (nest preview) and
// Stage 6 (G-code). Optionally regenerates joint-drilling rows,
// reads part_operations, resolves auto_tool/drill_id to concrete
// bits, and projects every hole into sheet space.
//
// Centralising this guarantees the holes drawn on the pieces in
// Stage 5 match exactly what Stage 6 emits to G-code.
// ============================================================

import { supabase } from '@/src/lib/supabase'
import { buildSheetDrills, groupDrillOps, drillKey, onDownFace, type DrillOpRaw, type PartRef } from './drills'
import { buildSheetRoutes, groupRouteOps, expandToolSetMember, type RouteOpRaw, type RouteGeom, type ToolSetMember } from './routes'
import { resolveDrillTool, type DrillLibItem, type RouterToolItem } from './resolveDrillTools'
import { syncSeamDrillOperations } from './seamDrillSync'
import { syncMasterSlaves } from './masterSlaveSync'
import { resolveCabinetFromDB } from '@/src/lib/resolver/resolveCabinetFromDB'
import type { ResolvedCabinet } from '@/src/lib/resolver/types'
import type { NestedSheet } from './nest'
import type { SheetDrill, SheetRoute } from './gcode'
import type { OptiPart } from './types'
import { cutBlank } from './shapes'
import { handOpUpNormal, handOpOnDownFace } from './handOpFace'
import type { NestResult } from './nest'

export interface SheetDrillsResult {
  bySheet: Map<number, SheetDrill[]>
  routesBySheet: Map<number, SheetRoute[]>
  warnings: string[]
}

// Parse a cnc_tools.tool_number (text, may be 'T101') to its integer register.
const toolNum = (tn: unknown): number => { const d = String(tn ?? '').replace(/\D/g, ''); return d ? Number(d) : NaN }

// Every part_operations row of the given types on these cabinets. PostgREST caps
// a response at 1000 rows and a whole job runs to thousands of holes (RHK6581:
// 3–5k), so one .in() read silently dropped every cabinet past the cap — their
// parts nested with no drilling. Cabinets go in chunks (short URLs, parallel),
// each paged by id until a short page.
const OPS_CABS_PER_READ = 25
const OPS_PAGE = 1000
async function selectCabinetOps(select: string, cabIds: string[], types: string[]): Promise<Record<string, unknown>[]> {
  const chunks: string[][] = []
  for (let i = 0; i < cabIds.length; i += OPS_CABS_PER_READ) chunks.push(cabIds.slice(i, i + OPS_CABS_PER_READ))
  const pages = await Promise.all(chunks.map(async ids => {
    const rows: Record<string, unknown>[] = []
    for (let from = 0; ; from += OPS_PAGE) {
      const { data, error } = await supabase.from('part_operations').select(select)
        .in('source_cabinet_id', ids).in('operation_type', types)
        .order('id').range(from, from + OPS_PAGE - 1)
      if (error) throw error
      const page = (data ?? []) as unknown as Record<string, unknown>[]
      rows.push(...page)
      if (page.length < OPS_PAGE) return rows
    }
  }))
  return pages.flat()
}

// The expensive half: sync joint holes, read part_operations, resolve tools.
// Returns part-local ops grouped by stable key — independent of where parts sit
// on sheets, so it only needs re-running when the cabinet data changes, NOT on
// every nest edit. Pair with projectSheetDrills for the cheap per-sheet layout.
export interface ResolvedDrillOps {
  opsByKey: Map<string, DrillOpRaw[]>
  routesByKey: Map<string, RouteOpRaw[]>
  partByUid: Map<string, PartRef>
  warnings: string[]
}

// Cabinets whose parts can carry part_operations (benchtops can't).
export const drillCabinetIds = (parts: OptiPart[]): string[] =>
  [...new Set(parts.filter(p => p.source_table !== 'benchtop_parts').map(p => p.cabinet_instance_id))]

// Regenerate ONE cabinet's generated part_operations against final geometry
// (§6.2 — authoritative pass): seam/hinge/slide rows, then master/joint slaves.
// One resolve feeds both passes — each used to load + resolve + re-persist the
// cabinet itself, all DB round-trips (the resolve is ~1ms). Run in that order,
// never concurrently, so the two delete+inserts don't race on the cabinet.
async function syncCabinetDrilling(cabinetId: string): Promise<void> {
  let rp: ResolvedCabinet
  try {
    rp = await resolveCabinetFromDB(cabinetId, { quiet: true })
  } catch (e) {
    // Deleted after the nest was built — it keeps whatever rows it has.
    if (e instanceof Error && /not found/i.test(e.message)) return
    throw e
  }
  await syncSeamDrillOperations(cabinetId, rp)
  await syncMasterSlaves(cabinetId, rp)
}

// At most this many cabinets syncing at once, across every caller.
const SYNC_CONCURRENCY = 12   // DB-latency bound (~240ms a call), not CPU
let syncRunning = 0
const syncWaiting: (() => void)[] = []
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (syncRunning < SYNC_CONCURRENCY) syncRunning++
  else await new Promise<void>(r => syncWaiting.push(r))   // slot handed over on release
  try { return await fn() }
  finally { const next = syncWaiting.shift(); if (next) next(); else syncRunning-- }
}

// One drilling regeneration per cabinet per optimiser session. Started in the
// background for the nested cabinets when the nest runs (Stage 4); Stage 5 and
// Stage 6 await the same runs instead of re-syncing on entry / Generate. Kept
// per cabinet so a re-nest with an overlapping set reuses what's done, and a
// cabinet never has two delete+inserts in flight (a new run chains after one).
const cabRuns = new Map<string, Promise<void>>()
const freshCabs = new Set<string>()   // synced since the optimiser opened

// Optimiser opened (fresh snapshot): cabinets may have been edited since their
// last sync, so the next request re-syncs each one (after any still in flight).
export function resetDrillSync(): void { freshCabs.clear() }

export function syncDrillingForParts(parts: OptiPart[], opts: { force?: boolean } = {}): Promise<void> {
  return Promise.all(drillCabinetIds(parts).map(id => {
    const cur = cabRuns.get(id)
    if (cur && freshCabs.has(id) && !opts.force) return cur
    const run = (cur ?? Promise.resolve())
      .then(() => limited(() => syncCabinetDrilling(id)))
      .catch(e => console.error('[drillSync] cabinet failed, continuing:', id, e))
    cabRuns.set(id, run); freshCabs.add(id)
    return run
  })).then(() => {})
}

// The snapshot parts actually in the nest (placed or unplaced) — drilling is
// synced and read for these cabinets only, not the whole job.
export function nestedParts(parts: OptiPart[], partIndex: Record<string, { baseUid: string }>): OptiPart[] {
  const base = new Set(Object.values(partIndex).map(p => p.baseUid))
  return parts.filter(p => base.has(p.uid))
}

export async function loadResolvedDrillOps(
  parts: OptiPart[],
  // sync: wait for these cabinets' drilling regeneration (started if not yet);
  // 'force' runs a fresh one (Stage 5 "Regenerate", after editing joints).
  opts: { sync?: boolean | 'force'; blockDiameters?: number[]; routerTools?: RouterToolItem[]; preferredPocketToolNumber?: number | null; deductEdgeband?: boolean } = {},
): Promise<ResolvedDrillOps> {
  // Benchtop parts (Phase 5) have no part_operations — their "cabinet" id is a benchtop.
  const cabIds = drillCabinetIds(parts)
  if (opts.sync && cabIds.length) await syncDrillingForParts(parts, { force: opts.sync === 'force' })

  const opRows = cabIds.length
    ? await selectCabinetOps('source_table,source_cabinet_id,source_part_key,operation_key,pos_x,pos_y,diameter,depth,repeat_count,repeat_spacing,repeat_axis,output_to_cnc,operation_type,drill_id,auto_tool,output_face,plane_kind', cabIds, ['drill'])
    : []
  const drillOps = (opRows as unknown as (DrillOpRaw & { output_to_cnc: boolean | null })[]).filter(o => o.output_to_cnc !== false)

  // Resolve auto_tool / drill_id → a concrete bit (mutates diameter/depth in place).
  const { data: drillLibRows } = await supabase.from('cnc_drills')
    .select('id,name,diameter,max_depth,rotation,drill_type,passes,point_angle,depth_to_shoulder,through_depth_adj,auto_select,select_tolerance').eq('is_active', true)
  const drillLib = (drillLibRows ?? []) as DrillLibItem[]
  const warnings = new Set<string>()
  for (const op of drillOps) {
    const r = resolveDrillTool(
      { diameter: op.diameter, depth: op.depth, drill_id: op.drill_id ?? null, auto_tool: op.auto_tool ?? false },
      drillLib, { blockDiameters: opts.blockDiameters, routerTools: opts.routerTools, preferredPocketToolNumber: opts.preferredPocketToolNumber },
    )
    op.diameter = r.diameter
    op.depth = r.depth
    op.passes = r.passes
    op.tipExtra = r.tip_extra || undefined
    op.throughAdj = r.through_adj
    op.pocket = r.mode === 'pocket' && r.router_tool_number != null && r.router_diameter != null
      ? { toolNumber: r.router_tool_number, toolDiameter: r.router_diameter, ...(r.router_cut ?? {}) }
      : null
    r.warnings.forEach(w => warnings.add(w))
  }

  const opsByKey = groupDrillOps(drillOps)

  // Route / groove ops (Phase B §3c) — the routing emit path. A route carries EITHER
  // a single router bit (router_tool_id) OR a tool-set recipe (tool_set_id, expanded
  // into its ordered member ops). No fallback: an op with neither is dropped with a
  // warning (also flagged as an error in the Part Editor). All emit on the back/
  // material-up pass for now — plane_kind is loaded but not yet acted on.
  const routesByKey = new Map<string, RouteOpRaw[]>()
  if (cabIds.length) {
    const rRows = await selectCabinetOps('source_table,source_cabinet_id,source_part_key,operation_key,operation_type,operation_action,output_face,plane_kind,pos_x,pos_y,size_dx,size_dy,offset_top_mm,offset_bottom_mm,offset_left_mm,offset_right_mm,length,width,angle_az,depth,size_dz,fill_strategy,raster_angle_deg,raster_stepover_pct,router_tool_id,tool_set_id,auto_tool,output_to_cnc',
      cabIds, ['route', 'groove'])
    type RouteRow = RouteGeom & { router_tool_id: string | null; tool_set_id: string | null; auto_tool?: boolean | null; output_to_cnc: boolean | null }
    // Finger-pull notches + reliefs are already in a gable's resolver outline, so
    // the perimeter cut takes them out in one go (z_handles H6). Their generated
    // pockets / slots only run when the part is cut as a plain rectangle (e.g. a
    // hand size override dropped its outline).
    const outlined = new Set(parts.filter(p => p.shape?.source === 'resolver').map(p => drillKey(p.source_table, p.cabinet_instance_id, p.source_part_key)))
    const notchCut = (o: RouteRow & { operation_key?: string | null }) =>
      /^fprail_(notch|relief)_/.test(o.operation_key ?? '') && outlined.has(drillKey(o.source_table, o.source_cabinet_id, o.source_part_key))
    const rawRoutes = (rRows as unknown as (RouteRow & { operation_key?: string | null })[]).filter(o => o.output_to_cnc !== false && !notchCut(o))
    if (rawRoutes.length) {
      const { data: toolRows } = await supabase.from('cnc_tools')
        .select('id,tool_number,diameter,max_depth_per_pass,base_feed_rate,plunge_feed_rate,base_spindle_speed,shape_profile').eq('active', true)
      const toolById = new Map((toolRows ?? []).map(t => [t.id as string, t]))
      // Each nested part's material routing tool (materials.cnc_tool_id), for auto-tool routes.
      const matToolByKey = new Map<string, string>()
      const matIds = [...new Set(parts.map(p => p.material_id).filter((m): m is string => !!m))]
      if (rawRoutes.some(o => o.auto_tool) && matIds.length) {
        const { data: matRows } = await supabase.from('materials').select('id,cnc_tool_id').in('id', matIds)
        const toolOfMat = new Map((matRows ?? []).filter(m => m.cnc_tool_id).map(m => [m.id as string, m.cnc_tool_id as string]))
        for (const p of parts) {
          const t = p.material_id ? toolOfMat.get(p.material_id) : undefined
          if (t) matToolByKey.set(drillKey(p.source_table, p.cabinet_instance_id, p.source_part_key), t)
        }
      }
      // Resolve a cnc_tools id → concrete router bit, or null (with a warning).
      type Bit = { toolNumber: number; toolDiameter: number; maxDepthPerPass: number | null; feed: number | null; feedFixed?: boolean; plunge: number | null; rpm: number | null; vAngleDeg: number | null; vTipDia: number | null }
      const numOrNull = (v: unknown) => v != null && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null
      const bit = (toolId: string | null, label: string): Bit | null => {
        const t = toolId ? toolById.get(toolId) : undefined
        const num = toolNum(t?.tool_number)
        const dia = t?.diameter != null ? Number(t.diameter) : NaN
        if (!Number.isFinite(num) || !Number.isFinite(dia) || dia <= 0) { warnings.add(`Route on ${label}: router tool has no number/diameter — skipped`); return null }
        // Each bit cuts at its OWN feed / plunge / spindle (cnc_tools), not the
        // material routing tool's (a 40mm shaker bit at T101's 18000rpm).
        return {
          toolNumber: num, toolDiameter: dia, maxDepthPerPass: t?.max_depth_per_pass != null ? Number(t.max_depth_per_pass) : null,
          feed: numOrNull(t?.base_feed_rate), plunge: numOrNull(t?.plunge_feed_rate), rpm: numOrNull(t?.base_spindle_speed),
          ...(() => { const sp = t?.shape_profile as { type?: string; params?: { angle_deg?: number; tip_diameter?: number } } | null | undefined
            return sp?.type === 'vbit' ? { vAngleDeg: numOrNull(sp.params?.angle_deg), vTipDia: numOrNull(sp.params?.tip_diameter) } : { vAngleDeg: null, vTipDia: null } })(),
        }
      }

      // Tool-set members for every referenced set, grouped + ordered.
      const setIds = [...new Set(rawRoutes.filter(o => o.tool_set_id).map(o => o.tool_set_id!))]
      const membersBySet = new Map<string, ToolSetMember[]>()
      if (setIds.length) {
        const { data: memRows } = await supabase.from('cnc_tool_set_operations')
          .select('tool_set_id,sort_order,operation_type,tool_id,depth_mm,width_mm,offset_top_mm,offset_bottom_mm,offset_left_mm,offset_right_mm,fill_strategy,raster_angle_deg,raster_stepover_pct,tool_position,ring_width_mm,cleanup_radius_mm,feed_rate_override,spindle_speed_override')
          .in('tool_set_id', setIds).order('sort_order')
        for (const m of (memRows ?? []) as ({ tool_set_id: string } & ToolSetMember)[]) {
          const arr = membersBySet.get(m.tool_set_id) ?? []; arr.push(m); membersBySet.set(m.tool_set_id, arr)
        }
      }

      const resolved: RouteOpRaw[] = []
      for (const o of rawRoutes) {
        const label = o.source_part_key ?? 'part'
        if (o.tool_set_id) {
          const members = membersBySet.get(o.tool_set_id) ?? []
          if (!members.length) { warnings.add(`Route on ${label}: tool set is empty — nothing to machine`); continue }
          let prevRadius: number | null = null                  // last area step's bit radius
          for (const m of members) {
            const geom = expandToolSetMember(o, m)
            if (!geom) continue                                  // e.g. a drill member — not a routing feature
            const b = bit(m.tool_id, label)
            if (!b) continue
            // Square-out cleans the corners the step before it left (its radius),
            // unless the step names its own clean-up radius.
            if (geom.corners_cleanup_r != null && !(geom.corners_cleanup_r > 0)) geom.corners_cleanup_r = prevRadius ?? 0
            if (geom.operation_type === 'route' && geom.corners_cleanup_r == null && !geom.on_line) prevRadius = b.toolDiameter / 2
            // A step may override its tool's feed / spindle.
            // The override is absolute mm/min — the material Feed % doesn't scale it.
            if (m.feed_rate_override != null && m.feed_rate_override > 0) { b.feed = Number(m.feed_rate_override); b.feedFixed = true }
            if (m.spindle_speed_override != null && m.spindle_speed_override > 0) b.rpm = Number(m.spindle_speed_override)
            resolved.push({ ...geom, ...b })
          }
        } else if (o.router_tool_id || o.auto_tool) {
          // Auto tool (generated pockets: bend pockets, rail notches, shelf slots,
          // rebates): the part material's own routing tool — the bit its outline
          // is cut with — so a board never gets another board's cutter (Mark,
          // 2026-11-05: Satin Board bend pockets ran on Whiteboard's T101). The
          // stored bit is the fallback when the material has no routing tool.
          const own = o.auto_tool ? matToolByKey.get(drillKey(o.source_table, o.source_cabinet_id, o.source_part_key)) : undefined
          const b = bit(own && toolById.has(own) ? own : o.router_tool_id, label)
          if (b) resolved.push({ ...o, ...b })
        } else {
          warnings.add(`Route on ${label}: no router tool or tool set assigned — skipped`)
        }
      }
      for (const [k, v] of groupRouteOps(resolved)) routesByKey.set(k, v)
    }
  }

  // Hand ops on the face that is down as laid (handOpFace.ts): Part Editor
  // 'Back face' on a flat panel = its underside. A custom part's frame depends
  // on its orientation, read here (only for parts that have such an op).
  // (face_front counts too: on a 'side' custom part it is the face underneath.)
  const handBack = [...drillOps, ...[...routesByKey.values()].flat()].filter(o => o.output_face == null && (o.plane_kind === 'face_back' || o.plane_kind === 'face_front'))
  if (handBack.length) {
    const customIds = [...new Set(handBack.filter(o => o.source_table === 'custom_parts' && o.source_part_key?.startsWith('custom_')).map(o => o.source_part_key!.slice(7)))]
    const orient = new Map<string, string | null>()
    if (customIds.length) {
      const { data } = await supabase.from('cabinet_custom_parts').select('id,orientation').in('id', customIds)
      for (const r of data ?? []) orient.set(`custom_${r.id}`, (r.orientation as string | null) ?? null)
    }
    for (const o of handBack) {
      const up = handOpUpNormal(o.source_table, o.source_part_key ?? '', orient.get(o.source_part_key ?? ''))
      if (handOpOnDownFace(o, up)) o.hand_down = true
    }
  }

  const partByUid = new Map<string, PartRef>(parts.map(p => {
    // Ops shift by how far the cut blank's edges came in (a shaped part's
    // banded-edge offset, O5; the tape on a rectangle's sides).
    const b = cutBlank(p, !!opts.deductEdgeband)
    return [p.uid, {
      source_table: p.source_table, cabinet_instance_id: p.cabinet_instance_id, source_part_key: p.source_part_key, w: p.w, h: p.h,
      deduct: !!opts.deductEdgeband, eb_w1: b.sx, eb_w2: b.sx2, eb_h1: b.sy,
      ...(isShaped(p) ? { shaped: true } : {}),
    }]
  }))
  return { opsByKey, routesByKey, partByUid, warnings: [...warnings] }
}

// The cheap half: project the resolved ops onto each sheet's current layout.
// Safe to call on every nest edit.
export function projectSheetDrills(sheets: NestedSheet[], ops: ResolvedDrillOps): Map<number, SheetDrill[]> {
  const bySheet = new Map<number, SheetDrill[]>()
  for (const sheet of sheets) {
    const f = sheetFaces(sheet, ops)
    bySheet.set(sheet.index, buildSheetDrills(sheet, ops.partByUid, ops.opsByKey, sheet.thickness, f.own, f.own || f.mirrored))
  }
  return bySheet
}

// A drawn / resolver outline that isn't a plain axis-aligned rectangle.
function isShaped(p: OptiPart): boolean {
  const poly = p.shape?.op_polygon
  if (!poly || poly.length < 3) return false
  const xs = [...new Set(poly.map(q => Math.round(q.x * 100)))], ys = [...new Set(poly.map(q => Math.round(q.y * 100)))]
  return !(poly.length === 4 && xs.length === 2 && ys.length === 2)
}

// Same, for routing features (grooves / routes / pockets).
export function projectSheetRoutes(sheets: NestedSheet[], ops: ResolvedDrillOps): Map<number, SheetRoute[]> {
  const bySheet = new Map<number, SheetRoute[]>()
  for (const sheet of sheets) {
    const f = sheetFaces(sheet, ops)
    bySheet.set(sheet.index, buildSheetRoutes(sheet, ops.partByUid, ops.routesByKey, f.own, sheet.thickness, f.own || f.mirrored))
  }
  return bySheet
}

export async function loadSheetDrills(
  parts: OptiPart[],
  sheets: NestedSheet[],
  opts: { sync?: boolean | 'force'; blockDiameters?: number[]; routerTools?: RouterToolItem[]; preferredPocketToolNumber?: number | null; deductEdgeband?: boolean } = {},
): Promise<SheetDrillsResult> {
  const ops = await loadResolvedDrillOps(parts, opts)
  return { bySheet: projectSheetDrills(sheets, ops), routesBySheet: projectSheetRoutes(sheets, ops), warnings: ops.warnings }
}

// 6th face nesting (two-sided spec §0): a sheet runs as program A + flip + program Z
// when any part on it has work on BOTH faces (a shaker / VJ front with hinge cups
// on its back; a gable drilled both sides). Cuts that go right through don't count
// (they're made from either face). Every other sheet is one program, as before:
// a part with work on one face only is right whichever way up it's cut.
// A mirrored part (Mirror part, turned over) with any blind work also makes the
// sheet two-sided: that work is now underneath.
export function isTwoSidedSheet(sheet: NestedSheet, ops: ResolvedDrillOps): boolean {
  const f = sheetFaces(sheet, ops)
  return f.own || f.mirrored
}

// Each part's blind work by face: up, down (generated, pre-mirrored — cut from the
// top as stored on a one-program sheet) and handDown (a hand op on the face that is
// down as laid, stored as it sits — handOpFace.ts).
function partFaces(part: PartRef, ops: ResolvedDrillOps, th: number): { up: boolean; down: boolean; handDown: boolean } {
  const key = drillKey(part.source_table, part.cabinet_instance_id, part.source_part_key)
  let up = false, down = false, handDown = false
  const see = (o: { output_face?: string | null; hand_down?: boolean }, depth: number | null | undefined) => {
    if (depth == null || !(depth > 0) || depth >= th - 1e-6) return   // through (or nothing)
    if (o.hand_down) handDown = true
    else if (onDownFace(part, o.output_face)) down = true
    else up = true
  }
  for (const d of ops.opsByKey.get(key) ?? []) see(d, d.depth)
  for (const r of ops.routesByKey.get(key) ?? []) see(r, r.depth ?? r.size_dz)
  return { up, down, handDown }
}

// own = a part's own work is on both faces (the layout convention: down-face work
// is un-mirrored and runs in Z); mirrored = a mirrored part has blind work.
// Hand ops underneath (handDown): turned over (flipHandDownParts) they come up and
// the part is one-sided again; left as laid they need program Z.
function sheetFaces(sheet: NestedSheet, ops: ResolvedDrillOps): { own: boolean; mirrored: boolean } {
  const th = sheet.thickness
  let mirrored = false
  for (const pl of sheet.placements) {
    const part = ops.partByUid.get(pl.baseUid)
    if (!part) continue
    const { up, down, handDown } = partFaces(part, ops, th)
    if (up && down) return { own: true, mirrored }
    if (handDown && !pl.mirrored) return { own: true, mirrored }
    // Turned over: up / generated down work goes underneath; hand-down work comes up.
    if (pl.mirrored && (up || down)) mirrored = true
  }
  return { own: false, mirrored }
}

// A part whose only blind work is hand ops on the face that is down as laid (the
// RHK6586 WC-09 under panel: LED pocket in the underside, rangehood hole through)
// is turned over (Mirror part) so that work is on top and the sheet stays one
// program — a 6th face pair is only for work on BOTH faces (Mark, 2026-11-15).
// True-shape parts aren't turned (a mirrored outline could foul its neighbours):
// they run as a 6th face pair. Applied to a fresh nest, like anchorSixthFace.
export function flipHandDownParts(nest: NestResult, ops: ResolvedDrillOps): NestResult {
  let changed = false
  const sheets = nest.sheets.map(sheet => {
    let sheetChanged = false
    const placements = sheet.placements.map(pl => {
      const part = ops.partByUid.get(pl.baseUid)
      if (!part || pl.mirrored || part.shaped) return pl
      const f = partFaces(part, ops, sheet.thickness)
      if (!f.handDown || f.up || f.down) return pl
      sheetChanged = true
      return { ...pl, mirrored: true }
    })
    if (!sheetChanged) return sheet
    changed = true
    return { ...sheet, placements }
  })
  return changed ? { ...nest, sheets } : nest
}
