// Custom-part orientation. A custom part stores intrinsic dims in the CV
// standard-part convention (same as every resolved part): LENGTH = dy (with
// the grain), WIDTH = dx (across the grain), THICKNESS = dz. Orientation
// decides how that flat panel sits in cabinet space (X = across, Y = up,
// Z = depth/front):
//   flat  — lies horizontal (shelf/top): length runs across X, thickness up.  [default]
//   side  — stands on its side (end panel/gable): length vertical, thickness along X.
//   front — stands facing front (filler/applied front): length vertical, thickness along Z.
// Cabinet origin = bottom-left-back; +Z toward the front.
// (2026-08-16: dy/dx semantics swapped for side/front to match the CV
// convention — DB rows migrated in the same change.)

import { rotEulerXYZ } from './jointDrilling'

export type CustomOrient = 'flat' | 'side' | 'front'

// Cabinet-space extents (ex = X/across, ey = Y/up, ez = Z/depth) for a part.
export function customExtents(orient: CustomOrient, dx: number, dy: number, dz: number) {
  switch (orient) {
    case 'side':  return { ex: dz, ey: dy, ez: dx } // thin sideways · length tall · width deep
    case 'front': return { ex: dx, ey: dy, ez: dz } // width across · length tall · thin front-to-back
    default:      return { ex: dy, ey: dz, ez: dx } // flat: length across · thin · width deep
  }
}

// Inverse of customExtents: which intrinsic field a box extent maps to. Used when
// editing a part's size from the 3D box (w = ex, h = ey, d = ez).
export function customFieldForExtent(orient: CustomOrient, ext: 'w' | 'h' | 'd'): 'dx' | 'dy' | 'dz' {
  if (orient === 'side')  return ext === 'w' ? 'dz' : ext === 'h' ? 'dy' : 'dx'
  if (orient === 'front') return ext === 'w' ? 'dx' : ext === 'h' ? 'dy' : 'dz'
  return ext === 'w' ? 'dy' : ext === 'h' ? 'dz' : 'dx' // flat
}

// Panel kind for face-colour / edge-strip geometry, derived from orientation.
// 3D grain extents for a custom part. Grain runs along DY (length) by default;
// grain_across turns it onto DX. Box extents as customExtents (w = ex, h = ey, d = ez).
export function customGrainExt(orient: CustomOrient, grainAcross: boolean): { grain: 'w' | 'h' | 'd'; thick: 'w' | 'h' | 'd' } {
  if (orient === 'side')  return { grain: grainAcross ? 'd' : 'h', thick: 'w' }
  if (orient === 'front') return { grain: grainAcross ? 'w' : 'h', thick: 'd' }
  return { grain: grainAcross ? 'd' : 'w', thick: 'h' }
}

export function customPanelKind(orient: CustomOrient): 'horizontal' | 'side' | 'face' {
  return orient === 'side' ? 'side' : orient === 'front' ? 'face' : 'horizontal'
}

// ── Turn (rotation) ───────────────────────────────────────────────────────────
// An added part can be turned like a resolved part's oax / oay / oaz override:
// degrees, XYZ Euler, about its min corner (x, y, z). Stored on the part row
// (cabinet_custom_parts.ax / ay / az).
export type CustomTurn = { ax?: number | null; ay?: number | null; az?: number | null }

/** The part's turn as a rotation-only part_pos_overrides entry (what the shared
 *  rotated-part helpers take), or undefined when it isn't turned. */
export function customRotOv(p: CustomTurn): { ox: 0; oy: 0; oz: 0; oax: number; oay: number; oaz: number } | undefined {
  const oax = Number(p.ax) || 0, oay = Number(p.ay) || 0, oaz = Number(p.az) || 0
  return oax || oay || oaz ? { ox: 0, oy: 0, oz: 0, oax, oay, oaz } : undefined
}

function hull2(points: [number, number][]): [number, number][] {
  const pts = points.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1])
  if (pts.length < 3) return pts
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: [number, number][] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: [number, number][] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  lower.pop(); upper.pop()
  return lower.concat(upper)
}

/** Silhouette of a TURNED added part on a cabinet plane — 'xy' elevation, 'xz'
 *  plan, 'zy' side — as cabinet-frame points in that plane's two axes. Null when
 *  the part isn't turned (draw its plain rect). */
export function customTurnedOutline(
  p: CustomTurn & { orientation?: CustomOrient | null; dx: number; dy: number; dz: number; x: number; y: number; z: number },
  plane: 'xy' | 'xz' | 'zy',
): [number, number][] | null {
  const ov = customRotOv(p)
  if (!ov) return null
  const { ex, ey, ez } = customExtents(p.orientation ?? 'flat', Number(p.dx), Number(p.dy), Number(p.dz))
  const pts: [number, number][] = []
  for (const sx of [0, 1]) for (const sy of [0, 1]) for (const sz of [0, 1]) {
    const [rx, ry, rz] = rotEulerXYZ(ov.oax, ov.oay, ov.oaz, sx * ex, sy * ey, sz * ez)
    const X = Number(p.x) + rx, Y = Number(p.y) + ry, Z = Number(p.z) + rz
    pts.push(plane === 'xy' ? [X, Y] : plane === 'xz' ? [X, Z] : [Z, Y])
  }
  return hull2(pts)
}

export const CUSTOM_ORIENT_LABELS: Record<CustomOrient, string> = {
  flat:  'Flat (lies horizontal)',
  side:  'Side (vertical, e.g. end panel)',
  front: 'Front (vertical, e.g. filler)',
}
