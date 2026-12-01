// ============================================================
// Case Module Resolver
// Resolves all carcass parts for a cabinet instance
// ============================================================

import {
  CabinetInput, ResolvedCasePart, ConstructionRules,
  ResolverError, edgeSidesToBanding, DEFAULT_EDGING, EdgingDefaults, EdgeSides
} from './types'

/** Thickness of the back panel the interior stops at — 0 when BACK_TYPE drops
 *  the panel ('none' / 'rail'), so shelves, dividers and drawers run to the
 *  back of the box (z_ubo U1). */
export function caseBackT(cab: CabinetInput, r: ConstructionRules): number {
  return (r.BACK_TYPE ?? 'panel') === 'panel' ? (cab.back_material ?? cab.material).DZ : 0
}

/** Where the carcass floor sits (z_floating). TK is the kick lift, floorT the
 *  thickness of the carcass bottom, so the interior floor is at
 *  Y = TK + SCRBT + floorT. A floating cabinet has no kick. Bottom Type 'none'
 *  → floorT 0: dividers / fixed-shelf splits run down to the gables' bottom edge
 *  (Mark, RHK6339 J07 WC-01, 2026-11-12).
 *  `up` = BOTUP: the bottom (with the back + interior on it) set up off the
 *  gables' bottom edge so the gables can be scribed to the floor; 0 with no bottom. */
export function caseFloor(cab: CabinetInput, r: ConstructionRules): {
  TK: number; floorT: number; floating: boolean; up: number
} {
  const floating = !!r.FLOAT
  const noBottom = (cab.bottom_type ?? r.BOTTOM_TYPE ?? 'full') === 'none'
  const up = noBottom ? 0 : Math.max(0, Number(r.BOTUP) || 0)
  return { TK: floating || !cab.has_toekick ? 0 : r.TOEH, floorT: noBottom ? 0 : cab.material.DZ, floating, up }
}

/** Thickness the top takes off the interior: 0 when Top Type is 'none', so
 *  dividers run up to the gables' top edge (Mark, RHK6339 J07 WC-01, 2026-11-12). */
export function caseTopT(cab: CabinetInput, r: ConstructionRules): number {
  return (cab.top_type ?? r.TOP_TYPE) === 'none' ? 0 : cab.material.DZ
}

export function resolveCaseParts(
  cab: CabinetInput,
  r: ConstructionRules
): { parts: ResolvedCasePart[], errors: ResolverError[] } {
  const parts: ResolvedCasePart[] = []
  const errors: ResolverError[] = []

  const edging: Required<EdgingDefaults> = { ...DEFAULT_EDGING, ...(r.EDGING ?? {}) }
  const ebId = cab.interior_edgeband_id

  // ── Per-part material references ─────────────────────────────
  // All case parts currently use the primary carcass material.
  // Individual part-level overrides wire in here when supported.
  const sideMat   = cab.material
  const leftMat   = cab.left_side_material  ?? sideMat   // role 'left_side' / 'right_side' override, else carcass
  const rightMat  = cab.right_side_material ?? sideMat
  const bottomMat = cab.material
  const backMat   = cab.back_material ?? cab.material   // role 'back' override, else carcass
  const topMat    = cab.material

  // BACK_TYPE (z_ubo U1): 'none' / 'rail' drop the back panel, so nothing
  // makes room for it — backT is 0 for every offset below and the sides,
  // bottom and top run to the back. 'rail' adds the back top rail on edge.
  const backType = r.BACK_TYPE ?? 'panel'
  const hasBack  = backType === 'panel'

  // Floating (z_floating): no kick; a normal carcass bottom between the gables.
  const { TK, floating, up: botUp } = caseFloor(cab, r)

  const sideT   = sideMat.DZ
  const leftT   = leftMat.DZ
  const rightT  = rightMat.DZ
  const bottomT = bottomMat.DZ
  const backT   = caseBackT(cab, r)
  const topT    = topMat.DZ

  const DX = cab.DX   // cabinet width
  const DY = cab.DY   // cabinet height
  const DZ = cab.DZ   // cabinet depth

  if (DX <= leftT + rightT) {
    errors.push({ code: 'CASE_TOO_NARROW', message: `Cabinet DX (${DX}mm) is too narrow for side material thickness (${sideT}mm)`, part: 'case' })
    return { parts, errors }
  }

  // ── Joinery ──────────────────────────────────────────────────
  // BOTTOM_TYPE: 'full' panel, 'rails' (front + back, flat, RD deep, in the
  // bottom's place) or 'none'. Per-cabinet bottom_type overrides the method.
  const bottomType = cab.bottom_type ?? r.BOTTOM_TYPE ?? 'full'
  // A floating cabinet's gables always run through, the bottom between them.
  // No bottom → nothing for the gables to stand on, so they run to the floor line.
  const bottomJoin     = floating || bottomType === 'none' ? 'sides_outside' : r.BOTTOM_JOIN
  const bottomBackJoin = r.BOTTOM_BACK_JOIN
  const backJoin       = r.BACK_JOIN
  const topBackJoin    = r.TOP_BACK_JOIN
  const railJoin       = r.RAIL_JOIN

  // Side depth/position: when back wraps behind the sides, sides must be shallower
  // by exactly the back material thickness and offset forward so they sit in
  // front of the back panel (not overlapping it).
  const sideDepth  = backJoin === 'behind_sides' ? DZ - backT : DZ
  const sideZstart = backJoin === 'behind_sides' ? backT      : 0

  // Side vertical extent.
  // SCRBT shifts the bottom edge of the side panels up (positive) or down (negative).
  // SCRT  shifts the top  edge of the side panels down (positive) or up  (negative).
  // bottom_outside: sides must also clear the bottom panel thickness.
  // on_top_of_sides: rail sits on top of the sides, so sides stop at rail bottom face.
  const sideYstart = TK + r.SCRBT + (bottomJoin === 'bottom_outside' ? bottomT : 0)
  const sideHeight = DY - r.SCRT - sideYstart - (railJoin === 'on_top_of_sides' ? topT : 0)

  // Bottom: full-width or between sides (X/width).
  // sides_outside: bottom fits between sides, so scribes narrow it on both ends.
  const botX = bottomJoin === 'bottom_outside' ? 0  : leftT + r.SCRL
  const botW  = bottomJoin === 'bottom_outside' ? DX : DX - leftT - rightT - r.SCRL - r.SCRR

  // Bottom: depth relationship with back panel (Z/depth)
  const botZstart = bottomBackJoin === 'butts_into_back' ? r.SCRBK + backT : 0
  const botDepth  = DZ - botZstart

  // Back: between sides or wrapping full-width behind them.
  // between_sides: scribes narrow the back panel to match the bottom/shelves.
  const backX = backJoin === 'behind_sides' ? 0      : leftT + r.SCRL
  const backW  = backJoin === 'behind_sides' ? DX     : DX - leftT - rightT - r.SCRL - r.SCRR

  // Rail / top: between sides or spanning full width on top of them.
  // between_sides: scribes narrow the rail to match the bottom/shelves.
  const railX = railJoin === 'on_top_of_sides' ? 0  : leftT + r.SCRL
  const railW  = railJoin === 'on_top_of_sides' ? DX : DX - leftT - rightT - r.SCRL - r.SCRR

  // Top / back relationship: where full_top and back_rail start in Z.
  // SCRBK (scribe back) holds the top/rail forward off the rear edge so the sides
  // can be scribed to the wall without cutting into the top. The back panel sits at
  // Z = SCRBK; the top's rear edge aligns with the back's rear face (sits_over_back)
  // or its front face (otherwise), so SCRBK reduces the top depth in both cases.
  const topZstart = r.SCRBK + (topBackJoin === 'sits_over_back' ? 0 : backT)
  const topDepth  = DZ - topZstart

  // SCRT: extra material on side panels above the top rail for scribing to a soffit/ceiling.
  // The rail/top drops by SCRT so that SCRT mm of the side panels protrude above it.
  // SCRBT: extra material on side panels below the bottom panel for scribing to the floor.

  // Floating: gable tops + bottoms show, so they're taped on top of whatever
  // the method tapes (z_floating decision 3) — bottoms only when no bottom
  // scribe lifts them onto an under panel (BUP).
  const withEnds = (sides: EdgeSides, add: EdgeSides): EdgeSides =>
    floating ? [...new Set([...sides, ...add])] : sides
  const gableEnds: EdgeSides = r.SCRBT > 0 ? ['top'] : ['top', 'bottom']
  const leftEdging  = withEnds(edging.left_side,  gableEnds)
  const rightEdging = withEnds(edging.right_side, gableEnds)
  const backEdging  = edging.back

  // ── Left Side ────────────────────────────────────────────────
  parts.push({
    part_key: 'left_side',
    DX: sideDepth,
    DY: sideHeight,
    DZ: leftT,
    X:  r.SCRL,
    Y:  sideYstart,
    Z:  sideZstart,
    AX: 0, AY: 0, AZ: 0,
    material_id: leftMat.id,
    edge_band: edgeSidesToBanding(leftEdging, ebId),
  })

  // ── Right Side ───────────────────────────────────────────────
  parts.push({
    part_key: 'right_side',
    DX: sideDepth,
    DY: sideHeight,
    DZ: rightT,
    X:  DX - rightT - r.SCRR,
    Y:  sideYstart,
    Z:  sideZstart,
    AX: 0, AY: 0, AZ: 0,
    material_id: rightMat.id,
    edge_band: edgeSidesToBanding(rightEdging, ebId),
  })

  // ── Bottom ───────────────────────────────────────────────────
  if (bottomType === 'full') parts.push({
    part_key: 'bottom',
    DX: botDepth,
    DY: botW,
    DZ: bottomT,
    X:  botX,
    Y:  TK + r.SCRBT + botUp,
    Z:  botZstart,
    AX: 0, AY: 0, AZ: 0,
    material_id: bottomMat.id,
    edge_band: edgeSidesToBanding(edging.bottom, ebId),
  })
  else if (bottomType === 'rails') {
    // Two flat rails in the bottom's plane, RD deep: the front one flush with the
    // bottom's front edge (taped like the bottom), the back one at its back line.
    const RD = Math.min(r.RD, botDepth / 2)
    if (RD <= 0) {
      errors.push({ code: 'INVALID_RAIL_DEPTH', message: 'RD must be > 0 for bottom rails', part: 'bottom_front_rail' })
    } else {
      const rail = { DX: RD, DY: botW, DZ: bottomT, X: botX, Y: TK + r.SCRBT + botUp, AX: 0, AY: 0, AZ: 0, material_id: bottomMat.id }
      parts.push({ part_key: 'bottom_front_rail', ...rail, Z: botZstart + botDepth - RD, edge_band: edgeSidesToBanding(edging.bottom, ebId) })
      parts.push({ part_key: 'bottom_back_rail',  ...rail, Z: botZstart, edge_band: edgeSidesToBanding([], ebId) })
    }
  }
  // 'none' → no bottom parts

  // ── Back ─────────────────────────────────────────────────────
  // Bottom joinery shifts the back's stored Y so its 3D bottom face (p.Y + p.DZ)
  // lands at TK+SCRBT (butts_into_back) or on top of the bottom, TK+SCRBT+bottomT
  // (back_on_bottom). p.DZ is the BACK's thickness, so an 18 back on a 33 bottom
  // stores Y = bottom top − 18.
  // No bottom (Bottom Type none): nothing to stand on, so the back runs down to
  // the gables' bottom edge, TK + SCRBT (Mark, 2026-11-05, RHK6592 WC-03).
  // BOTUP lifts the bottom, and the back with it (botUp is 0 with no bottom).
  const backY = (bottomBackJoin === 'butts_into_back' || bottomType === 'none' ? TK + r.SCRBT - backT : TK + r.SCRBT + bottomT - backT) + botUp

  // Top joinery trims the back's top face by topT when the top sits over it.
  // SCRT: back panel stops at DY - SCRT (scribe material on sides above).
  // Cabinet3DView now uses p.DX directly as the rendered height of the back panel,
  // so compute it as (top face) − (bottom face in 3D).
  const backBottom3D = backY + backT     // 3D bottom face (p.Y + p.DZ)
  // BKTOP (cabinet rule, mm up from the cabinet bottom): the back stops there
  // instead, e.g. at the top of a fixed shelf to leave a pipe zone open above
  // (Mark, RHK6586 Bed 1 TC-03, 2026-11-10). 0 / unset = full height.
  // No top (Top Type none): nothing over the back, so it runs to the gables' top edge.
  const backTopFull  = DY - r.SCRT - (topBackJoin === 'sits_over_back' && (cab.top_type ?? r.TOP_TYPE) !== 'none' ? topT : 0)
  const backTop3D    = r.BKTOP && r.BKTOP > 0 ? Math.min(backTopFull, r.BKTOP) : backTopFull
  const backDX       = backTop3D - backBottom3D

  if (hasBack) parts.push({
    part_key: 'back',
    DX: backDX,
    DY: backW,
    DZ: backT,
    X:  backX,
    Y:  backY,
    Z:  r.SCRBK,
    AX: 0, AY: 0, AZ: 0,
    material_id: backMat.id,
    edge_band: edgeSidesToBanding(backEdging, ebId),
  })

  // ── Top options ───────────────────────────────────────────────
  const topType = cab.top_type ?? r.TOP_TYPE

  // Top rails (RAIL_ORIENT front / BACK_RAIL_ORIENT back): on edge — RD tall, front / back face flush with
  // the carcass front / the top's back line — or flat, RD deep. DX = RD,
  // DY = length, DZ = thickness either way; `upright` tells caseBox.
  // A BACK_TYPE 'rail' back rail always stands on edge, BKRH tall.
  const railPlace = (at: 'front' | 'back') => {
    const backRail = at === 'back' && backType === 'rail'
    const upright  = backRail || (at === 'back' ? r.BACK_RAIL_ORIENT : r.RAIL_ORIENT) === 'vertical'
    const RD       = backRail ? r.BKRH : r.RD
    return {
      DX: RD, DY: railW, DZ: topT, X: railX,
      Y: DY - r.SCRT - (upright ? RD : topT),
      Z: at === 'back' ? topZstart : DZ - (upright ? topT : r.RD),
      AX: 0, AY: 0, AZ: 0,
      ...(upright ? { upright: true } : {}),
    }
  }

  // A back rail on edge shows its lower edge (DX runs bottom → top, so that's
  // 'bottom') — taped by default. Flat, it keeps DEFAULT_EDGING (front edge). An
  // explicit EDGING.back_rail always wins.
  const backRailUpright = backType === 'rail' || r.BACK_RAIL_ORIENT === 'vertical'
  const backRailEdging = r.EDGING?.back_rail ?? (backRailUpright ? ['bottom' as const] : edging.back_rail)

  if (topType === 'full_top') {
    parts.push({
      part_key: 'full_top',
      DX: topDepth,
      DY: railW,
      DZ: topT,
      X:  railX,
      Y:  DY - r.SCRT - topT,
      Z:  topZstart,
      AX: 0, AY: 0, AZ: 0,
      material_id: topMat.id,
      edge_band: edgeSidesToBanding(edging.full_top, ebId),
    })

  } else if (topType === 'front_rail') {
    if (r.RD <= 0) {
      errors.push({ code: 'INVALID_RAIL_DEPTH', message: 'RD must be > 0 for front_rail top type', part: 'front_rail' })
    } else {
      parts.push({
        part_key: 'front_rail',
        ...railPlace('front'),
        material_id: topMat.id,
        edge_band: edgeSidesToBanding(edging.front_rail, ebId),
      })
    }

  } else if (topType === 'double_rail') {
    // Front rail
    parts.push({
      part_key: 'front_rail',
      ...railPlace('front'),
      material_id: topMat.id,
      edge_band: edgeSidesToBanding(edging.front_rail, ebId),
    })
    // Back rail: Z follows same top/back join rule as full_top
    parts.push({
      part_key: 'back_rail',
      ...railPlace('back'),
      material_id: topMat.id,
      edge_band: edgeSidesToBanding(backRailEdging, ebId),
    })
  }
  // TOP_TYPE 'none' → no top parts added

  // BACK_TYPE 'rail': the back top rail stands in for the back panel, whatever
  // the top type (double_rail already emitted it above).
  if (backType === 'rail' && topType !== 'double_rail') {
    parts.push({
      part_key: 'back_rail',
      ...railPlace('back'),
      material_id: topMat.id,
      edge_band: edgeSidesToBanding(backRailEdging, ebId),
    })
  }

  return { parts, errors }
}
