// Layer item `kick_joins` (elevation): off = the boards of a kick that butt end to end
// draw as one board, so a kick made in pieces shows no join line (Mark 2026-12-04,
// RHK6339: the architect wants continuous kicks on the drawings; the kick is still cut
// in pieces — the parts list, optimiser and KICK PLAN are untouched).

export interface KickElevRect { key: string; ex: number; ey: number; ew: number; eh: number }

const BOARDS = new Set(['kick_front_face', 'kick_sub_front', 'kick_back'])

/** Merge same-kind kick boards that butt along the wall at one height. Each merged
 *  run keeps its first board's entry (widened); spreaders and returns pass through. */
export function mergeKickJoins<T extends KickElevRect>(rects: T[]): T[] {
  const out: T[] = []
  const open = new Map<string, T>()   // key → the run being grown
  const sorted = [...rects].sort((a, b) => a.ex - b.ex)
  for (const r of sorted) {
    if (!BOARDS.has(r.key)) { out.push(r); continue }
    const run = open.get(r.key)
    if (run && Math.abs(run.ex + run.ew - r.ex) < 0.6 && Math.abs(run.ey - r.ey) < 0.1 && Math.abs(run.eh - r.eh) < 0.1) {
      run.ew = r.ex + r.ew - run.ex
      continue
    }
    const next = { ...r }
    open.set(r.key, next)
    out.push(next)
  }
  return out
}
