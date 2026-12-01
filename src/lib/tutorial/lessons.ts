// ── Tutorial lessons (z_tutorial/TUTORIAL-SPEC.md) ────────────────────────────
// Each step ticks itself off when done(ctx, start) turns true. `start` is the
// drawing as it was when the lesson began in the canvas, so "add a top" means one
// more than the job already had. Only the current step is checked, so steps run
// in order. `target` is a data-tour id the panel can spotlight; `hints` are
// plan-view shapes in room mm (TutorialHintsPlan).
// Lesson + step ids are stored in userPrefs.tutorial — never rename one.

import type { Wall, CabinetInstance, BenchtopInstance, RoomFixture, RoomAnnotation } from '../types'
import { cabT, centroid, wallDir, wallEnd, wallInwardNormal, type Pt } from '../geometry'

export interface TutorialCtx {
  path:          string
  inCanvas:      boolean
  mode:          string
  view:          string
  walls:         Wall[]
  cabinets:      CabinetInstance[]
  benchtops:     BenchtopInstance[]
  fixtures:      RoomFixture[]
  selected:      { type: string; id: string } | null
  cabEditorOpen: boolean
  /** Benchtops Shift-picked in F4 mode. */
  pickedTops:    number
  joinDialogOpen: boolean
  kickSettingsOpen: boolean
  /** Report open in the Reports window (its id), null when the window is closed. */
  report:        string | null
  /** One-off actions counted by emit() — e.g. elevation_pdf, plan_pdf. */
  events:        Record<string, number>
  /** Plan CAD annotations (F7) and how many are selected. */
  annotations:   RoomAnnotation[]
  annotSelected: number
}

export const EMPTY_CTX: TutorialCtx = {
  path: '', inCanvas: false, mode: 'select', view: 'plan',
  walls: [], cabinets: [], benchtops: [], fixtures: [], selected: null,
  cabEditorOpen: false, pickedTops: 0, joinDialogOpen: false, kickSettingsOpen: false,
  report: null, events: {}, annotations: [], annotSelected: 0,
}

export type TutorialHint =
  /** Pulsing outline along a wall, with a label. */
  | { kind: 'wall'; a: Pt; b: Pt; label: string }
  /** Dashed target area (polygon), with a label at its middle. */
  | { kind: 'zone'; pts: Pt[]; label: string }

export interface TutorialStep {
  id:     string
  title:  string
  body:   string
  target?: string
  /** Only checked while in the canvas; outside it the step says to open a job. */
  canvas?: boolean
  done:   (c: TutorialCtx, start: TutorialCtx) => boolean
  hints?: (c: TutorialCtx) => TutorialHint[]
}

// Picker tree: level ▸ topic ▸ tutorial. Getting started is one flat course.
export type TutorialLevel = 'start' | 'basics' | 'intermediate' | 'advanced'
export type TutorialTopic = 'room' | 'cabinets' | 'materials' | 'benchtops' | 'appliances' | 'cad' | 'reports' | 'production'

export const TUTORIAL_LEVELS: { id: TutorialLevel; label: string; blurb: string }[] = [
  { id: 'start',        label: 'Getting started', blurb: 'In order — a whole small kitchen, start to finish.' },
  { id: 'basics',       label: 'Basics',          blurb: 'Everyday drawing jobs.' },
  { id: 'intermediate', label: 'Intermediate',    blurb: 'Joins, shapes, kicks and printing.' },
  { id: 'advanced',     label: 'Advanced',        blurb: 'Shape editing and production.' },
]

export const TUTORIAL_TOPICS: { id: TutorialTopic; label: string }[] = [
  { id: 'room',       label: 'Room' },
  { id: 'cabinets',   label: 'Cabinets' },
  { id: 'materials',  label: 'Materials & colours' },
  { id: 'benchtops',  label: 'Benchtops' },
  { id: 'appliances', label: 'Appliances & fixtures' },
  { id: 'cad',        label: 'CAD notes & markup' },
  { id: 'reports',    label: 'Reports & printing' },
  { id: 'production', label: 'Production' },
]

export interface TutorialLesson {
  id:    string
  level: TutorialLevel
  /** Sub-folder in the picker (not used by Getting started). */
  topic?: TutorialTopic
  title: string
  /** One line for the picker. */
  blurb: string
  /** Extra words the search matches (title, blurb and step titles are searched too). */
  keywords?: string
  steps: TutorialStep[]
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const isBase = (c: CabinetInstance) => c.assembly_class === 'base' || c.assembly_class === 'base_corner'
const isWallCab = (c: CabinetInstance) => c.assembly_class === 'wall' || c.assembly_class === 'wall_corner'
const bases = (c: TutorialCtx) => c.cabinets.filter(isBase)
const standardWalls = (c: TutorialCtx) => c.walls.filter(w => w.wall_type !== 'island')
const islandWalls = (c: TutorialCtx) => c.walls.filter(w => w.wall_type === 'island')
const longestWall = (c: TutorialCtx) => standardWalls(c).reduce<Wall | null>((m, w) => (!m || w.length > m.length ? w : m), null)
/** Walls that have at least one base cabinet on them — each wants its own top. */
const wallsWithBases = (c: TutorialCtx) => new Set(bases(c).map(b => b.wall_id).filter(Boolean)).size
const selectedCab = (c: TutorialCtx) => c.selected?.type === 'cabinet' ? c.cabinets.find(k => k.id === c.selected!.id) : undefined
const jointEdges = (c: TutorialCtx) => c.benchtops.reduce((n, b) => n + b.segments.filter(s => s.edge?.joint).length, 0)
const profiledEdges = (c: TutorialCtx) => c.benchtops.reduce((n, b) => n + b.segments.filter(s => s.edge?.profile_id).length, 0)
const sinks = (c: TutorialCtx) => c.fixtures.filter(f => f.category === 'sink')
/** Fixtures seated in a cabinet's opening (cabinet contents, z_ubo). */
const seated = (c: TutorialCtx) => c.fixtures.filter(f => f.cabinet_id && f.link_zone).length

/** Two standard walls joined end to start — the corner of an L. */
function cornerWalls(c: TutorialCtx): [Wall, Wall] | null {
  const ws = standardWalls(c)
  for (const a of ws) {
    const e = wallEnd(a)
    for (const b of ws) {
      if (a === b) continue
      if (Math.hypot(b.pos_x - e.x, b.pos_y - e.y) < 5) return [a, b]
    }
  }
  return null
}

/** A strip `depth` mm deep off the wall's room face, from `from` to `to` mm along it. */
function strip(w: Wall, c: TutorialCtx, from: number, to: number, depth: number): Pt[] {
  const d = wallDir(w), n = wallInwardNormal(w, centroid(c.walls))
  const p = (t: number, off: number) => ({ x: w.pos_x + d.x * t + n.x * off, y: w.pos_y + d.y * t + n.y * off })
  return [p(from, 0), p(to, 0), p(to, depth), p(from, depth)]
}

function wallHint(w: Wall | null, label: string): TutorialHint[] {
  return w ? [{ kind: 'wall', a: { x: w.pos_x, y: w.pos_y }, b: wallEnd(w), label }] : []
}

/** Span (mm along the wall) covered by the base cabinets on `w`. */
function baseSpan(w: Wall, c: TutorialCtx): [number, number] | null {
  const onWall = bases(c).filter(b => b.wall_id === w.id)
  if (!onWall.length) return null
  const lo = Math.min(...onWall.map(b => cabT(b, w)))
  const hi = Math.max(...onWall.map(b => cabT(b, w) + b.dx))
  return [Math.max(0, lo), Math.min(w.length, hi)]
}

/** The wall with the most base cabinets (the main run). */
function mainRunWall(c: TutorialCtx): Wall | null {
  const count = new Map<string, number>()
  for (const b of bases(c)) if (b.wall_id) count.set(b.wall_id, (count.get(b.wall_id) ?? 0) + 1)
  let best: Wall | null = null, bestN = 0
  for (const w of c.walls) { const n = count.get(w.id) ?? 0; if (n > bestN) { best = w; bestN = n } }
  return best
}

const kickRuns = (c: TutorialCtx) => new Set(c.cabinets.map(k => k.kick_run_id).filter(Boolean)).size
const openings = (c: TutorialCtx) => c.fixtures.filter(f => f.category === 'opening')
const ev = (c: TutorialCtx, name: string) => c.events[name] ?? 0
/** Some wall carries two or more base cabinets (a run to join kicks along). */
const hasBaseRun = (c: TutorialCtx) => {
  const n = new Map<string, number>()
  for (const b of bases(c)) if (b.wall_id) n.set(b.wall_id, (n.get(b.wall_id) ?? 0) + 1)
  return [...n.values()].some(v => v >= 2)
}
const topShapes = (c: TutorialCtx) => new Map(c.benchtops.map(b => [b.id, JSON.stringify(b.segments)]))
/** A top that existed at the start has a different outline now. */
const reshaped = (c: TutorialCtx, s: TutorialCtx) => {
  const before = topShapes(s)
  return [...topShapes(c)].some(([id, seg]) => before.has(id) && before.get(id) !== seg)
}

// Reused steps
/** Text notes (F7): point text, or a text box when it has a width. */
const notes = (c: TutorialCtx, boxed: boolean) =>
  c.annotations.filter(a => a.kind === 'text' && ((a.geom as { width?: number }).width != null) === boxed).length

const lineTool = (id = 'tool'): TutorialStep => ({
  id, title: 'Pick Line + Offset',
  body: 'Open Benchtop in the sidebar (F4) and choose Line + Offset. In Benchtop mode only tops can be selected; Esc leaves it.',
  target: 'mode-draw_benchtop_line|tool-benchtop', canvas: true, done: c => c.mode === 'draw_benchtop_line',
})

// ── Lessons ───────────────────────────────────────────────────────────────────

export const LESSONS: TutorialLesson[] = [
  // ── Getting started (a course: Next lesson runs through these in order) ──
  { id: 'job', level: 'start', keywords: 'new job project create room', title: 'Start a job', blurb: 'Create a project and open its first room.', steps: [
    { id: 'projects', title: 'Go to Projects',
      body: 'Every drawing lives in a job. Open File → Back to Projects (skip this lesson if you already have a job open to practise in).',
      target: 'menu-File', done: c => c.path === '/' },
    { id: 'new', title: 'Click New Project',
      body: 'Top right of the Projects page.', target: 'new-project',
      done: c => c.path === '/projects/new' },
    { id: 'create', title: 'Name it and create it',
      body: 'Type a project name (e.g. "Tutorial Kitchen"), leave the room as Kitchen, then click Create. The canvas opens on the new room.',
      target: 'project-name', done: c => c.inCanvas },
  ]},

  { id: 'walls', level: 'start', keywords: 'wall draw room length corner', title: 'Draw the walls', blurb: 'Draw the room with the wall tool.', steps: [
    { id: 'tool', title: 'Pick the wall tool',
      body: 'Open Wall in the left sidebar (or press F2) and choose Standard Wall.',
      target: 'mode-draw_wall|tool-wall', canvas: true, done: c => c.mode === 'draw_wall' },
    { id: 'draw', title: 'Draw two walls',
      body: 'Click where the first wall starts, then click at each corner. Type a length and press Enter for an exact size. Draw at least two walls, e.g. an L of 3600 and 2400.',
      canvas: true, done: c => c.walls.length >= 2 },
    { id: 'finish', title: 'Finish drawing',
      body: 'Press Esc (or click Select at the top of the sidebar) to stop drawing walls.',
      canvas: true, done: c => c.mode === 'select' && c.walls.length >= 2 },
  ]},

  { id: 'cabinets', level: 'start', keywords: 'cabinet place library base wall overhead upper', title: 'Place cabinets', blurb: 'Drop base and wall cabinets from the library.', steps: [
    { id: 'library', title: 'Open the cabinet library',
      body: 'Open Cabinet in the sidebar (F3), go into a base cabinet category and click a cabinet. It follows your cursor.',
      target: 'tool-cabinet', canvas: true, done: c => c.mode.startsWith('place_') && c.mode !== 'place_fixture' },
    { id: 'first', title: 'Drop it against a wall',
      body: 'Move the cabinet up to the highlighted wall — it snaps to the wall face — and click to place it.',
      canvas: true, done: (c, s) => bases(c).length > bases(s).length,
      hints: c => wallHint(longestWall(c), 'Place base cabinets along here') },
    { id: 'run', title: 'Make a run of three',
      body: 'Keep clicking to add more cabinets next to the first one — they snap to its side. Esc when you have three.',
      canvas: true, done: (c, s) => bases(c).length >= bases(s).length + 3,
      hints: c => wallHint(longestWall(c), 'Keep going along this wall') },
    { id: 'edit', title: 'Open the cabinet editor',
      body: 'Double-click one of your cabinets. The editor is where you change sizes, doors, drawers and parts. Close it when you have had a look.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'upper', title: 'Add a wall cabinet',
      body: 'Back in the library, pick a wall (overhead) cabinet and place it above your base run.',
      target: 'tool-cabinet', canvas: true,
      done: (c, s) => c.cabinets.filter(isWallCab).length > s.cabinets.filter(isWallCab).length && !c.cabEditorOpen,
      hints: c => wallHint(mainRunWall(c), 'Wall cabinets go above the bases') },
  ]},

  { id: 'benchtops', level: 'start', keywords: 'benchtop top bench worktop', title: 'Benchtops', blurb: 'Draw a top over the base cabinets.', steps: [
    lineTool(),
    { id: 'first', title: 'Draw a top over the base run',
      body: 'Click the back corners of the run along the wall, then pull out to the depth (or type it) and click.',
      canvas: true, done: (c, s) => c.benchtops.length > s.benchtops.length,
      hints: c => {
        const w = mainRunWall(c); const span = w && baseSpan(w, c)
        return w && span ? [{ kind: 'zone', pts: strip(w, c, span[0], span[1], 600), label: 'Benchtop goes here' }] : []
      } },
    { id: 'per_wall', title: 'One top per wall',
      body: 'If you have base cabinets on another wall, draw a separate top for that wall too — the "Join benchtops in a corner" tutorial shows how to join them.',
      canvas: true, done: c => c.benchtops.length >= Math.max(1, wallsWithBases(c)) },
  ]},

  { id: 'appliances', level: 'start', keywords: 'appliance dishwasher oven fridge fixture', title: 'Appliances', blurb: 'Drop a dishwasher, oven or fridge.', steps: [
    { id: 'pick', title: 'Pick an appliance',
      body: 'Open Fixtures in the sidebar (F6) and click an appliance (e.g. a dishwasher or oven). R turns it, Shift places it freely.',
      target: 'tool-fixtures', canvas: true, done: c => c.mode === 'place_fixture' },
    { id: 'drop', title: 'Drop it next to the cabinets',
      body: 'Move it to the end of your base run — it backs onto the nearest wall — and click. Esc to finish.',
      canvas: true,
      done: (c, s) => c.fixtures.filter(f => f.category === 'appliance').length > s.fixtures.filter(f => f.category === 'appliance').length,
      hints: c => {
        const w = mainRunWall(c); const span = w && baseSpan(w, c)
        if (!w || !span) return []
        const to = Math.min(w.length, span[1] + 600)
        return to - span[1] > 50 ? [{ kind: 'zone', pts: strip(w, c, span[1], to, 600), label: 'Appliance here' }] : []
      } },
  ]},

  { id: 'views', level: 'start', keywords: 'elevation 3d plan view orbit', title: 'Look at your job', blurb: 'Elevation and 3D views.', steps: [
    { id: 'elevation', title: 'Elevation view',
      body: 'Click Elevation at the top. Select a wall first to look at that wall.',
      target: 'view-elevation', canvas: true, done: c => c.view === 'elevation' },
    { id: '3d', title: '3D view',
      body: 'Click 3D. Drag to orbit, scroll to zoom.', target: 'view-3d', canvas: true, done: c => c.view === '3d' },
    { id: 'plan', title: 'Back to plan',
      body: 'Click Plan. That is the basics — pick another tutorial, or switch Tutorial mode off in the File menu.',
      target: 'view-plan', canvas: true, done: c => c.view === 'plan' },
  ]},

  // ── Benchtops ──
  { id: 'corner_join', level: 'intermediate', topic: 'benchtops', keywords: 'mitre butt joint l shape corner two tops join', title: 'Join benchtops in a corner',
    blurb: 'Two tops, one per wall, with a mitre or butt joint where they meet.', steps: [
    { id: 'corner', title: 'Have an L corner',
      body: 'You need two walls that meet at a corner. Draw them with the wall tool (F2) if this room has none.',
      canvas: true, done: c => cornerWalls(c) !== null },
    lineTool(),
    { id: 'top_a', title: 'Top along the first wall',
      body: 'Draw a top along the highlighted wall, running all the way into the corner. Click both ends of the back line, then the depth.',
      canvas: true, done: (c, s) => c.benchtops.length >= s.benchtops.length + 1,
      hints: c => { const k = cornerWalls(c); return k ? [{ kind: 'zone', pts: strip(k[0], c, 0, k[0].length, 600), label: 'Top 1 — into the corner' }] : [] } },
    { id: 'top_b', title: 'Top along the corner wall',
      body: 'Now draw a second, separate top along the other wall, also running into the corner. It overlaps the first one there — that is fine, the join sorts it out.',
      canvas: true, done: (c, s) => c.benchtops.length >= s.benchtops.length + 2,
      hints: c => { const k = cornerWalls(c); return k ? [{ kind: 'zone', pts: strip(k[1], c, 0, k[1].length, 600), label: 'Top 2 — into the corner' }] : [] } },
    { id: 'pick', title: 'Pick both tops',
      body: 'Press Esc to finish drawing (you stay in Benchtop mode). Click the first top, then Shift-click the second so both are picked.',
      canvas: true, done: c => c.pickedTops >= 2 },
    { id: 'dialog', title: 'Right-click → Join benchtops',
      body: 'Right-click one of the picked tops and choose Join benchtops (2)…',
      canvas: true, done: c => c.joinDialogOpen },
    { id: 'apply', title: 'Choose the joint and apply',
      body: 'Pick Mitre (45° across the corner) or Butt (one top runs through). The preview shows the cut. Click Apply joints (or Enter).',
      canvas: true, done: (c, s) => jointEdges(c) > jointEdges(s) && !c.joinDialogOpen },
  ]},

  { id: 'sink_cutout', level: 'basics', topic: 'benchtops', keywords: 'sink cooktop hob hole cutout cut out', title: 'Sink or cooktop cutout',
    blurb: 'Drop a sink on a benchtop so it cuts its own hole.', steps: [
    { id: 'top', title: 'Have a benchtop',
      body: 'The sink needs a top to sit in. Draw one with Benchtop → Line + Offset if this room has none.',
      canvas: true, done: c => c.benchtops.length > 0 },
    { id: 'pick', title: 'Pick a sink',
      body: 'Esc out of Benchtop mode, open Fixtures (F6) and click a sink.',
      target: 'tool-fixtures', canvas: true, done: c => c.mode === 'place_fixture' },
    { id: 'drop', title: 'Drop it on the benchtop',
      body: 'Move it over the top — it sits into it — and click. Esc to finish.',
      canvas: true, done: (c, s) => sinks(c).length > sinks(s).length },
    { id: 'check', title: 'Check the cutout',
      body: 'Click the sink. In its panel, Cut benchtop is ticked: the top gets the sink\'s cutout. Untick it to keep the top whole, or change the cutout size there.',
      canvas: true, done: c => c.selected?.type === 'fixture' && sinks(c).some(f => f.id === c.selected!.id) },
    { id: '3d', title: 'See the hole in 3D',
      body: 'Click 3D to see the sink sitting in its cutout.', target: 'view-3d', canvas: true, done: c => c.view === '3d' },
  ]},

  { id: 'edge_profiles', level: 'intermediate', topic: 'benchtops', keywords: 'edge profile bullnose pencil round arris finish edgeband tape', title: 'Edge profiles',
    blurb: 'Choose the finish on each exposed edge of a top.', steps: [
    { id: 'top', title: 'Have a benchtop',
      body: 'Draw a top first with Benchtop → Line + Offset if this room has none.',
      canvas: true, done: c => c.benchtops.length > 0 },
    { id: 'mode', title: 'Right-click a top → Edit edges',
      body: 'In Benchtop mode (F4 → Select Tops), right-click the top and choose Edit edges.',
      target: 'tool-benchtop', canvas: true, done: c => c.mode === 'edit_benchtop_edges' },
    { id: 'paint', title: 'Paint an edge and save',
      body: 'Pick a profile chip in the panel, then click the front edge of the top to paint it. Wall edges and joints can\'t take a profile. Save when done.',
      canvas: true, done: (c, s) => profiledEdges(c) > profiledEdges(s) && c.mode !== 'edit_benchtop_edges' },
  ]},

  // ── Cabinets ──
  { id: 'shaped_cabinet', level: 'intermediate', topic: 'cabinets', keywords: 'shape clipped corner angled end diagonal pie l corner footprint', title: 'Make a shaped cabinet',
    blurb: 'Clipped corner, angled end or L corner from a plain box.', steps: [
    { id: 'select', title: 'Select a base cabinet',
      body: 'Click a base cabinet in plan (place one from the library first if the room has none). Its panel opens on the right.',
      canvas: true, done: c => { const k = selectedCab(c); return !!k && isBase(k) } },
    { id: 'shape', title: 'Pick a shape',
      body: 'In the cabinet panel, find Shape and choose Clipped corner or Angled end. The plan outline changes straight away.',
      target: 'cab-shape', canvas: true, done: c => !!selectedCab(c)?.footprint },
    { id: 'tune', title: 'Set the sizes and side',
      body: 'Change the shape\'s sizes (e.g. Clip along width) and which end it is on. Then click 3D to see the parts follow the shape.',
      target: 'view-3d', canvas: true, done: c => c.view === '3d' },
  ]},

  // ── Room ──
  { id: 'island', level: 'basics', topic: 'room', keywords: 'island bench peninsula', title: 'Draw an island',
    blurb: 'An island bench with cabinets on it.', steps: [
    { id: 'tool', title: 'Pick the island tool',
      body: 'Open Wall (F2) and choose Island. An island is a line with no wall thickness that cabinets can stand on.',
      target: 'mode-draw_island|tool-wall', canvas: true, done: c => c.mode === 'draw_island' },
    { id: 'draw', title: 'Draw the island line',
      body: 'Click the start and end of the island\'s line, out in the room, then Esc.',
      canvas: true, done: (c, s) => islandWalls(c).length > islandWalls(s).length },
    { id: 'cabs', title: 'Put base cabinets on it',
      body: 'Pick a base cabinet from the library (F3) and drop it on the highlighted island line.',
      target: 'tool-cabinet', canvas: true,
      done: (c, s) => {
        const ids = new Set(islandWalls(c).map(w => w.id))
        const on = (k: TutorialCtx) => k.cabinets.filter(b => isBase(b) && b.wall_id && ids.has(b.wall_id)).length
        return on(c) > on(s)
      },
      hints: c => { const w = islandWalls(c).at(-1); return wallHint(w ?? null, 'Drop cabinets on the island') } },
  ]},

  // ── Added 2026-10-18 (append only — the lesson index is persisted) ──
  { id: 'copy_paste', level: 'basics', topic: 'cabinets', title: 'Copy and paste a cabinet',
    blurb: 'Repeat a cabinet you have already set up.', keywords: 'copy paste duplicate clone ctrl c v', steps: [
    { id: 'select', title: 'Select a cabinet',
      body: 'Click a cabinet you have already set up (place one from the library first if the room has none).',
      canvas: true, done: c => c.selected?.type === 'cabinet' },
    { id: 'copy', title: 'Copy it',
      body: 'Press Ctrl+C (or Edit → Copy Cabinet). A copy follows your cursor.',
      target: 'menu-Edit', canvas: true, done: c => c.mode === 'paste' },
    { id: 'paste', title: 'Drop the copy',
      body: 'Click against a wall or next to another cabinet to place it. Ctrl+V pastes another; Esc to finish.',
      canvas: true, done: (c, s) => c.cabinets.length > s.cabinets.length },
  ]},

  { id: 'openings', level: 'basics', topic: 'room', title: 'Doors and windows',
    blurb: 'Put a door or window in a wall.', keywords: 'door window opening archway sill head', steps: [
    { id: 'pick', title: 'Pick a door or window',
      body: 'Open Fixtures (F6), go into Doors & windows and click one.',
      target: 'tool-fixtures', canvas: true, done: c => c.mode === 'place_fixture' },
    { id: 'drop', title: 'Drop it in a wall',
      body: 'Move it onto a wall — it sits in the wall and the wall is drawn split around it — and click. Esc to finish.',
      canvas: true, done: (c, s) => openings(c).length > openings(s).length,
      hints: c => wallHint(longestWall(c), 'Drop it in a wall') },
    { id: 'size', title: 'Set its size',
      body: 'Click the opening. In its panel set the width, height and sill (windows), or move it along the wall.',
      canvas: true, done: c => c.selected?.type === 'fixture' && openings(c).some(f => f.id === c.selected!.id) },
  ]},

  { id: 'kick_runs', level: 'intermediate', topic: 'cabinets', title: 'Join kicks along a run',
    blurb: 'One continuous toe kick under a run of base cabinets.', keywords: 'kick toe kick plinth ladder join run split', steps: [
    { id: 'run', title: 'Have a run of base cabinets',
      body: 'You need two or more base cabinets side by side on one wall, with ladder kicks (the default).',
      canvas: true, done: c => hasBaseRun(c),
      hints: c => wallHint(mainRunWall(c), 'This run') },
    { id: 'join', title: 'Right-click → Join kicks in run',
      body: 'Right-click any base cabinet in the run and choose Join kicks in run. If the cabinets are different depths it asks to build the kick to the deepest one.',
      canvas: true, done: (c, s) => kickRuns(c) > kickRuns(s) },
    { id: 'look', title: 'See the kick',
      body: 'Kicks are hidden in plan by default. Select the run\'s wall and click Elevation to see one kick under the whole run.',
      target: 'view-elevation', canvas: true, done: c => c.view === 'elevation' },
    { id: 'split', title: 'Set the split length',
      body: 'Right-click the kick under the cabinets and choose Kick split… to set the longest piece the kick may be — longer runs are cut into pieces at that size. (Separate kicks undoes the join.)',
      canvas: true, done: c => c.kickSettingsOpen },
  ]},

  { id: 'print_elevations', level: 'intermediate', topic: 'reports', title: 'Print elevations',
    blurb: 'A scaled PDF, one wall per page.', keywords: 'print pdf elevation drawing report wall page scale', steps: [
    { id: 'open', title: 'Open Room Reports',
      body: 'Click Reports in the menu bar and choose Room Reports… (Job Reports… does every room).',
      target: 'menu-Reports', canvas: true, done: c => c.report !== null },
    { id: 'pick', title: 'Choose Elevation Views',
      body: 'In the list on the left, click Elevation Views.',
      target: 'report-elevation_view_v2', canvas: true, done: c => c.report === 'elevation_view_v2' },
    { id: 'download', title: 'Pick walls and download',
      body: 'Choose the paper and scale, the layer set, and click the walls you want (each is a page). Then Download PDF.',
      target: 'elev-download', canvas: true, done: (c, s) => ev(c, 'elevation_pdf') > ev(s, 'elevation_pdf') },
  ]},

  { id: 'print_plan', level: 'intermediate', topic: 'reports', title: 'Print the plan',
    blurb: 'A scaled plan view PDF that follows a layer set.', keywords: 'print pdf plan drawing report layout scale', steps: [
    { id: 'open', title: 'Open Room Reports',
      body: 'Click Reports in the menu bar and choose Room Reports…',
      target: 'menu-Reports', canvas: true, done: c => c.report !== null },
    { id: 'pick', title: 'Choose Plan View',
      body: 'In the list on the left, click Plan View.',
      target: 'report-plan_view_v2', canvas: true, done: c => c.report === 'plan_view_v2' },
    { id: 'download', title: 'Download it',
      body: 'Set the paper, scale and layer set, then Download PDF.',
      target: 'plan-download', canvas: true, done: (c, s) => ev(c, 'plan_pdf') > ev(s, 'plan_pdf') },
  ]},

  { id: 'reshape_top', level: 'advanced', topic: 'benchtops', title: 'Reshape a benchtop',
    blurb: 'Move corners, add points and curves on a top.', keywords: 'shape edit vertex corner curve arc radius notch benchtop', steps: [
    { id: 'top', title: 'Have a benchtop',
      body: 'Draw a top first with Benchtop → Line + Offset if this room has none.',
      canvas: true, done: c => c.benchtops.length > 0 },
    { id: 'mode', title: 'Right-click a top → Edit shape',
      body: 'In Benchtop mode (F4 → Select Tops), right-click the top and choose Edit shape.',
      target: 'tool-benchtop', canvas: true, done: c => c.mode === 'edit_benchtop_shape' },
    { id: 'edit', title: 'Change the outline and save',
      body: 'Drag a corner to move it, or select an edge to type its length. Save when done.',
      canvas: true, done: (c, s) => c.mode !== 'edit_benchtop_shape' && reshaped(c, s) },
  ]},

  { id: 'cnc', level: 'advanced', topic: 'production', title: 'Cut list and CNC',
    blurb: 'Send the job to the panel optimiser.', keywords: 'cnc nest nesting optimiser optimizer gcode cut list sheets production', steps: [
    { id: 'open', title: 'Production → Generate CNC…',
      body: 'Click Production in the menu bar and choose Generate CNC… The panel optimiser opens on this job.',
      target: 'menu-Production', canvas: true, done: c => c.path.endsWith('/optimiser') },
    { id: 'look', title: 'Work through the stages',
      body: 'The optimiser works stage by stage, from the parts to the sheets, the nest and the G-code. Use your browser Back button to return to the drawing.',
      done: c => c.inCanvas },
  ]},

  // Appended 2026-10-18 (z_CAD_tool A2 — plan text + text boxes).
  { id: 'cad_notes', level: 'basics', topic: 'cad', title: 'Notes on the plan (F7 CAD)',
    blurb: 'Add text and text boxes that print on the plan.',
    keywords: 'cad f7 annotation annotate note notes text label textbox text box markup ribbon comment write colour', steps: [
    { id: 'open', title: 'Turn on CAD mode',
      body: 'Press F7, or click CAD in the left sidebar. The CAD tools open in the sidebar, right under the CAD button. CAD notes go on the Plan for now.',
      target: 'tool-cad', canvas: true, done: c => c.mode === 'cad' },
    { id: 'text', title: 'Place a note',
      body: 'Pick Text in the CAD tools (or press T) and click on the plan where the note goes. Type it; Enter starts a new line. Click away or press Ctrl+Enter to finish.',
      target: 'cad-text', canvas: true, done: (c, s) => notes(c, false) > notes(s, false) },
    { id: 'box', title: 'Draw a text box',
      body: 'Pick Text box (or press B) and drag out a box. Its text wraps to that width. Type a note and click away.',
      target: 'cad-textbox', canvas: true, done: (c, s) => notes(c, true) > notes(s, true) },
    { id: 'select', title: 'Select a note',
      body: 'Pick Select (or press S) and click one of your notes. Drag it to move it, or drag the handle to rotate it. Double-click to change the words.',
      target: 'cad-select', canvas: true, done: c => c.annotSelected > 0 },
    { id: 'style', title: 'Change its look',
      body: 'With the note selected, pick a colour in the CAD tools, or change the size, bold, background or border. Whatever you pick becomes the default for your next note.',
      target: 'cad-colour', canvas: true, done: (c, s) => ev(c, 'annot_style') > ev(s, 'annot_style') },
    { id: 'finish', title: 'Leave CAD mode',
      body: 'Press F7 again, or Esc until the CAD tools close. Plan notes print on the Plan View report; notes drawn on an elevation print on that wall\'s page of the Elevation Views report and on its shop-drawing sheet. Tick Annotation colours on either report to print them in colour.',
      canvas: true, done: c => c.mode !== 'cad' },
  ]},

  // Appended 2026-10-18 (z_ubo U1–U6 — cabinets that come with fixtures inside).
  { id: 'ubo_oven', level: 'intermediate', topic: 'appliances', title: 'Under-bench oven cabinet',
    blurb: 'Place a UBO — it comes with the oven already in it.',
    keywords: 'ubo oven under bench underbench housing appliance cabinet contents fixture inside swap save library', steps: [
    { id: 'pick', title: 'Pick the UBO cabinet',
      body: 'Open Cabinet in the sidebar (F3), go into Appliances and click UBO. It follows your cursor like any cabinet.',
      target: 'tool-cabinet', canvas: true, done: c => c.mode.startsWith('place_') && c.mode !== 'place_fixture' },
    { id: 'drop', title: 'Place it on a wall',
      body: 'Drop it against a wall in your base run. A moment after it lands, the oven appears in its opening, sitting on the oven shelf with its front flush with the panels.',
      canvas: true, done: (c, s) => seated(c) > seated(s),
      hints: c => wallHint(mainRunWall(c) ?? longestWall(c), 'Put the oven cabinet in this run') },
    { id: 'edit', title: 'Open the cabinet editor',
      body: 'Double-click the UBO. The oven shows inside the cabinet in the 3D, Elevation, Top and Side tabs. There is no back panel, just a rail at the top back.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'oven', title: 'Click the oven',
      body: 'In the 3D or Elevation tab, click the oven. Its card lets you swap it for another oven, remove it, or jump to it on the canvas.',
      canvas: true, done: (c, s) => ev(c, 'cab_fixture_pick') > ev(s, 'cab_fixture_pick') },
    { id: 'close', title: 'Close the editor',
      body: 'Close the editor. Resize or move the UBO and the oven goes with it; delete it and the oven goes too. Set up your own appliance cabinet the same way (drop fixtures onto a cabinet), then use Save to library and it comes out with them.',
      canvas: true, done: c => !c.cabEditorOpen },
  ]},

  // Appended 2026-10-19 (z_wot K3/K4 — the oven tower drops as a set of cabinets).
  { id: 'wot_tower', level: 'intermediate', topic: 'appliances', title: 'Wall oven tower',
    blurb: 'Place a WOT — end panels, drawers, oven and the cupboard above, all in one go.',
    keywords: 'wot oven tower tall wall oven combi microwave steam cleats end panel tepk d2-ll w2d under panel scribe off wall kit set appliance', steps: [
    { id: 'pick', title: 'Pick WOT or WOT-COMBI',
      body: 'Open Cabinet in the sidebar (F3), go into Appliances and click WOT (oven with an open microwave box) or WOT-COMBI (oven with an integrated microwave or combi above).',
      target: 'tool-cabinet', canvas: true, done: c => c.mode.startsWith('place_') && c.mode !== 'place_fixture' },
    { id: 'drop', title: 'Place it on a wall',
      body: 'Drop it against a wall. It lands as five cabinets: a TEPK either side, a D2-LL with a full top at 650, the oven on its cleats, and a W2D over it with an under panel, set out off the wall so its doors meet the panel fronts.',
      canvas: true, done: (c, s) => c.cabinets.length >= s.cabinets.length + 5,
      hints: c => wallHint(longestWall(c), 'Put the oven tower on this wall') },
    { id: 'w2d', title: 'Select the cupboard above',
      body: 'Click the W2D at the top. Under Wall position, Off wall shows how far it stands off the wall. Change it there if your panels are a different depth.',
      canvas: true, done: c => !!c.selected && c.cabinets.find(x => x.id === c.selected!.id)?.assembly_class === 'wall' },
    { id: 'core', title: 'Look at the oven cleats',
      body: 'Double-click the oven core between the panels. The cleats, shelf and back panel are its parts; each cleat has its two 5 mm fixing holes and an "Edge in black" comment.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-10-19 (right-click → Insert list of library items).
  { id: 'insert_list', level: 'basics', topic: 'cabinets', title: 'Insert end panels and fillers',
    blurb: 'Right-click a cabinet → Insert → WEP → Left side, and choose what that menu offers.',
    keywords: 'insert right click end panel filler wep bep bepk bfk wf tepk side left right beside adjacent edit insert list favourites menu', steps: [
    { id: 'edit', title: 'Right-click a cabinet → Insert → Edit insert list…',
      body: 'Right-click any cabinet and hover Insert. At the bottom, click Edit insert list….',
      canvas: true, done: (c, s) => ev(c, 'insert_list_open') > ev(s, 'insert_list_open') },
    { id: 'tick', title: 'Tick the items you insert most',
      body: 'Search (e.g. "EP" or "filler") and tick things like WEP, BEPK, BFK and WF, then Save. The list is kept in this browser.',
      canvas: true, done: (c, s) => ev(c, 'insert_list_save') > ev(s, 'insert_list_save') },
    { id: 'insert', title: 'Insert one beside a cabinet',
      body: 'Right-click a wall cabinet → Insert → WEP → Left side. It butts against that side and takes the cabinet’s height, depth and elevation. If the cabinet is hard against a wall or another cabinet, it narrows by the panel’s thickness to make room. Items for other cabinet types are under Insert → Other.',
      canvas: true, done: (c, s) => c.cabinets.length > s.cabinets.length },
  ]},

  { id: 'auto_tops', level: 'basics', topic: 'benchtops', title: 'Auto-build benchtops',
    blurb: 'Let the app put a top over every run of base cabinets, with joints at the corners.',
    keywords: 'auto build automatic benchtop tops overhang corner mitre butt joint island gap waterfall profile', steps: [
    { id: 'bases', title: 'Have some base cabinets',
      body: 'Place a few base cabinets (F3) — ideally a run on two walls meeting in a corner.',
      canvas: true, done: c => bases(c).length >= 2 },
    { id: 'open', title: 'Benchtop → Auto-build tops…',
      body: 'Open Benchtop in the sidebar (F4) and choose Auto-build tops…. Select some cabinets first to build over just those; otherwise it covers the whole room.',
      target: 'tool-benchtop-autobuild|tool-benchtop', canvas: true, done: (c, s) => ev(c, 'bt_autobuild_open') > ev(s, 'bt_autobuild_open') },
    { id: 'answer', title: 'Answer the questions and click through',
      body: 'Set the front and open-end overhangs, how wide a gap to bridge (a freestanding dishwasher), Mitre or Butt corners, waterfall ends (island ends or every open end) and the edge profile. Next → shows each top (skip it or change its overhangs) and each corner (pick the joint). Build now skips ahead; Esc cancels.',
      canvas: true, done: (c, s) => ev(c, 'bt_autobuild') > ev(s, 'bt_autobuild') && c.benchtops.length > s.benchtops.length },
    { id: 'check', title: 'Check the result',
      body: 'Each top is a separate benchtop anchored to its wall, with joint edges (red) where they meet. Right-click one → Edit shape or Edit edges to adjust it. Ctrl+Z undoes the whole build.',
      canvas: true, done: c => c.selected?.type === 'benchtop' },
  ]},

  // Appended 2026-10-20 (z_access_control Phase 3 — live online presence).
  { id: 'who_online', level: 'basics', topic: 'production', title: 'See who’s online',
    blurb: 'Admins: see who has the app open right now, and which job they’re in.',
    keywords: 'online who logged in signed in users presence active admin tester settings', steps: [
    { id: 'open', title: 'Settings → Users',
      body: 'From the job list, open Settings and pick Users (admins only). A green dot next to an email means that person has the app open right now. The Online column says which job and room (or page) each of their open tabs is on, and updates live as they move around. Hover a line to see when that tab was opened.',
      done: (c, s) => ev(c, 'users_view') > ev(s, 'users_view') },
  ]},

  // Appended 2026-10-20 (fixtures: appliances seat in a cabinet's open opening).
  { id: 'oven_in_opening', level: 'intermediate', topic: 'appliances', title: 'Drop an oven into a tower opening',
    blurb: 'An oven dropped on a tall cabinet with an open space sits itself in that opening.',
    keywords: 'oven tower opening open zone seat microwave compact tall cabinet appliance drop right click 3d', steps: [
    { id: 'pick', title: 'Pick an oven',
      body: 'Open Fixtures in the sidebar (F6) and click an oven (or a microwave). You need a tall cabinet on the canvas with an open space in its front.',
      target: 'tool-fixtures', canvas: true, done: c => c.mode === 'place_fixture' },
    { id: 'drop', title: 'Drop it on the cabinet',
      body: 'Drop it over the cabinet. It moves into the opening on its own: centred, sitting on the shelf, front flush with the doors. In elevation, drop it over the opening you want; in plan it picks the one it fits best (an oven goes in the oven space, a microwave in the smaller one). Change the cabinet’s height or kick and it stays in the opening. If it fits no opening it just sits where you dropped it.',
      canvas: true, done: (c, s) => seated(c) > seated(s) },
    { id: 'menu', title: 'Right-click it in 3D',
      body: 'Switch to 3D and right-click the oven. You get the same menu as in plan: View 3D / elevations, Move, Turn 90° and Delete.',
      canvas: true, done: c => c.selected?.type === 'fixture' },
  ]},

  // Appended 2026-10-20 (z_floating — wall-hung cabinets with no kick).
  { id: 'floating_vanity', level: 'intermediate', topic: 'cabinets', title: 'Make a floating vanity',
    blurb: 'Hang a base cabinet off the floor with no kick, with taped gable ends.',
    keywords: 'floating vanity wall hung no kick bathroom bottom under panel BUP edge tape gable underside elevation off floor', steps: [
    { id: 'place', title: 'Place a base cabinet',
      body: 'Place a base cabinet (F3). Anything from Base, or a starting point from the Vanity section. If it’s in a kick run, detach it first.',
      canvas: true, done: (c, s) => c.cabinets.length > s.cabinets.length },
    { id: 'float', title: 'Tick Floating',
      body: 'Select it. In the cabinet panel, tick Floating (wall-hung, no kick). The kick goes, the box keeps its size, and it hangs 300 off the floor (change that in Elevation from floor). It keeps its carcass bottom, between the gables. The gable tops and bottoms are taped, and the doors finish flush with the carcass bottom.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.rule_overrides?.FLOAT) },
    { id: 'bottom', title: 'Optional: sit it on an under panel',
      body: 'For an exposed panel under the whole run, Shift-click the cabinets (not the end panels), right-click one → Add under panel. It places a BUP between the end panels, at carcass depth, and gives each cabinet a bottom scribe of the panel thickness (Scribe Bottom, under Case Scribes). The fronts still run down over the panel edge. Delete the BUP and the scribes go with it. Overheads work the same way (WUP). To keep a vanity as a starting point, right-click → Save to library and pick the Vanity section.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.rule_overrides?.UNDER_PANEL) },
  ]},

  // Appended 2026-10-21 (group panel — shared Off wall field).
  { id: 'group_off_wall', level: 'intermediate', topic: 'cabinets', title: 'Move a group off the wall',
    blurb: 'Select several cabinets on one wall and set how far they all stand off it.',
    keywords: 'group multi select shift click several cabinets off wall distance gap move together clearance', steps: [
    { id: 'select', title: 'Select the cabinets',
      body: 'Click a cabinet, then Shift-click the others on the same wall. The right-hand panel changes to "N cabinets selected".',
      canvas: true, done: c => c.selected?.type === 'cabinet' },
    { id: 'offwall', title: 'Change Off wall',
      body: 'Under Clearance, Off wall shows how far they stand off the wall — it only appears when they’re all the same distance off. Type a new value and they all move out (or back) together, each keeping its place along the wall.',
      canvas: true, done: (c, s) => c.cabinets.some(cab => { const o = s.cabinets.find(x => x.id === cab.id); return !!o && (o.pos_x !== cab.pos_x || o.pos_y !== cab.pos_y) }) },
  ]},

  // Appended 2026-10-21 (elevation height chain for raised cabinets + bench / basin dims).
  { id: 'bench_basin_heights', level: 'intermediate', topic: 'reports', title: 'Bench and basin heights in elevation',
    blurb: 'Read how high a vanity hangs, and dimension the bench and basin heights.',
    keywords: 'elevation dimension height bench benchtop basin vanity floating off floor layer chain', steps: [
    { id: 'elevation', title: 'Open the elevation',
      body: 'Select the wall with the vanity and click Elevation. The height chain on the left starts at the floor: for a floating cabinet it shows the gap under it (300), then the cabinet height, then the rest of the wall.',
      target: 'view-elevation', canvas: true, done: c => c.view === 'elevation' },
    { id: 'bench', title: 'Bench and basin heights',
      body: 'Outside the height chain are two dimensions from the floor: one to the top of the benchtop, and one to the rim of a basin standing on it. They need a benchtop drawn on that wall. Undermount sinks don’t get the second one.',
      canvas: true, done: c => c.view === 'elevation' },
    { id: 'layer', title: 'Turn them on or off',
      body: 'Open Layers → Dimensions and untick Bench & basin heights to hide them. The setting is per layer set, so a print layer set can show them while your working set hides them. The Elevation Views report follows the layer set you pick there.',
      target: 'menu-Layers', canvas: true, done: c => c.view === 'elevation' },
  ]},

  // Appended 2026-10-21 (z_CAD_tool phase C — CAD blocks + live fields).
  { id: 'cad_spec_block', level: 'intermediate', topic: 'cad', title: 'Drop in the spec block',
    blurb: 'Insert the finishes spec block on the plan; its fields fill in from the job.',
    keywords: 'cad block blocks spec specification finishes schedule notes fields template save library benchtop fronts handles runners hinges', steps: [
    { id: 'open', title: 'Turn on CAD mode',
      body: 'Open the Plan and press F7. The CAD panel opens on the right.',
      target: 'tool-cad', canvas: true, done: c => c.mode === 'cad' },
    { id: 'insert', title: 'Insert the Spec block',
      body: 'In the CAD panel, under CAD blocks, click Spec block. It drops in to the right of the walls, clear of the dimensions and any other notes, and stays selected so you can drag it.',
      canvas: true, done: (c, s) => notes(c, true) > notes(s, true) },
    { id: 'fields', title: 'Fields fill themselves in',
      body: 'Words in curly brackets, like {benchtop} or {runners}, are fields: they show this job’s values and change when the job does. Double-click the block to edit it. Type extra words next to a field (e.g. the stone colour after {benchtop}), or click a field in the Fields list to add one where the cursor is.',
      canvas: true, done: c => c.mode === 'cad' },
    { id: 'save', title: 'Save your own blocks',
      body: 'Select any notes or markup (a north arrow, a standard note), right-click and choose Save as CAD block…, then name it. Every user gets it in their CAD blocks list.',
      canvas: true, done: c => c.mode === 'cad' },
  ]},
  { id: 'shop_drawings', level: 'intermediate', topic: 'reports', title: 'Print shop drawings',
    blurb: 'One PDF for the room: plan + elevations, one scale, company title block.', keywords: 'shop drawings pdf print plan elevation title block sheet package client', steps: [
    { id: 'open', title: 'Production → Shop Drawings…',
      body: 'Click Production in the menu bar and choose Shop Drawings…. It opens the room\'s reports on the Shop Drawings package.',
      target: 'menu-Production', canvas: true, done: c => c.report === 'shop_drawings' },
    { id: 'sheets', title: 'Pick scale, paper and sheets',
      body: 'Sheets print at the scale picked at the top (1:20 on A3 is usual); a sheet can have its own scale from the box beside its name. Tick the sheets you want: the plan and each wall. If a sheet won\'t fit, it\'s named in the warning: pick bigger paper or a larger scale number.',
      canvas: true, done: c => c.report === 'shop_drawings' },
    { id: 'download', title: 'Download the PDF',
      body: 'Click Download PDF. Each page has its heading, the drawing at true scale, and your company title block (Settings → Company) with Sheet n of N.',
      target: 'shop-download', canvas: true, done: (c, s) => ev(c, 'shop_pdf') > ev(s, 'shop_pdf') },
  ]},

  // Appended 2026-10-21 (fixtures: shift-pick, align, lock together).
  { id: 'fixture_align_lock', level: 'intermediate', topic: 'appliances', title: 'Line up and lock a basin and tap',
    blurb: 'Shift-click fixtures, line them up with one of them, then lock them so they move together.',
    keywords: 'fixture multi select shift click align centre centres edges height lock group unlock basin tap sink move together', steps: [
    { id: 'pick', title: 'Shift-click two fixtures',
      body: 'In plan or elevation, click a basin, then Shift+click its tap. Both light up. Shift+click one again to drop it from the pick.',
      canvas: true, done: c => c.selected?.type === 'fixture' },
    { id: 'align', title: 'Right-click the one to line up with',
      body: 'Right-click the basin and open Align 1 to this. The basin stays put and the tap moves: Centres along the wall puts the tap over the basin; front-to-back, left / right edges and same height work the same way.',
      canvas: true, done: c => c.selected?.type === 'fixture' },
    { id: 'lock', title: 'Lock them together',
      body: 'With both still picked, right-click and choose Lock 2 together. Now move, nudge or turn either one and the other comes too. If the basin follows its vanity, so does the tap. Click one later and its locked partner lights up. To split them, right-click and choose Unlock.',
      canvas: true, done: c => c.fixtures.some(f => !!f.lock_group) },
  ]},

  { id: 'shop_3d_view', level: 'intermediate', topic: 'reports', title: 'Add a 3D view to the shop drawings',
    blurb: 'Save your own 3D angle for the Shop Drawings 3D sheet.', keywords: 'shop drawings 3d view angle camera save perspective sheet', steps: [
    { id: 'open', title: 'Go to 3D',
      body: 'Click 3D. Orbit to the angle you want; right-click a wall area to hide walls that are in the way.',
      target: 'view-3d', canvas: true, done: c => c.view === '3d' },
    { id: 'save', title: 'Right-click → Save view for shop drawings',
      body: 'Right-click empty space and choose Save view for shop drawings. It keeps this angle and the walls you have hidden.',
      canvas: true, done: (c, s) => ev(c, 'shop_view_saved') > ev(s, 'shop_view_saved') },
    { id: 'print', title: 'It prints with the 3D views',
      body: 'Production → Shop Drawings…: your view is in the 3D views row (✕ removes it). Small rooms put 4 views on a sheet, bigger rooms 2.',
      target: 'menu-Production', canvas: true, done: c => c.report === 'shop_drawings' },
    { id: 'render', title: 'Try it in colour (trial)',
      body: 'Reports → Room Reports… → 3D Colour Render shows the same views shaded in the job colours, one per page. Untick a view to leave it out; Re-render after changing the room.',
      canvas: true, done: () => true },
  ]},
  { id: 'move_label', level: 'basics', topic: 'cabinets', title: 'Move a cabinet or fixture name',
    blurb: 'Move a name clear of other lines on plan or elevation; the PDFs follow.', keywords: 'label name move drag position text cabinet fixture plan elevation reset', steps: [
    { id: 'menu', title: 'Right-click → Move label',
      body: 'Right-click a cabinet or fixture and choose Move label. Its name gets an orange dashed box.',
      canvas: true, done: () => true },
    { id: 'place', title: 'Move the mouse, click to place',
      body: 'The name follows the mouse — click to drop it there (Esc or right-click cancels). Plan and elevation each keep their own spot, and the Plan / Elevation / Shop Drawings PDFs print it there.',
      canvas: true, done: (c, s) => ev(c, 'label_moved') > ev(s, 'label_moved') },
    { id: 'reset', title: 'Right-click → Reset label position',
      body: 'To put a name back where it started, right-click the item and choose Reset label position.',
      canvas: true, done: () => true },
  ]},
  { id: 'centre_room', level: 'basics', topic: 'room', title: 'Centre the room on screen',
    blurb: 'Lost the drawing? Room → Centre Room brings the whole job back to the middle.', keywords: 'center centre room zoom fit screen lost view pan extents', steps: [
    { id: 'centre', title: 'Room → Centre Room',
      body: 'Open the Room menu and choose Centre Room. The plan zooms out to fit everything in the room — walls, cabinets, benchtops, fixtures and CAD notes like the spec block — and centres it. From an elevation or 3D it goes back to plan first.',
      target: 'menu-Room', canvas: true, done: () => true },
  ]},

  // Appended 2026-10-22 (z_floating_shelf — FLSHLF).
  { id: 'floating_shelf', level: 'intermediate', topic: 'cabinets', title: 'Add a floating shelf',
    blurb: 'A thick glued-up shelf on a hidden cleat, with seen sides and the cleat slot set per shelf.',
    keywords: 'floating shelf FLSHLF thick glue up build up double triple strips cleat rebate pocket slot seen side wide tape edge open shelves', steps: [
    { id: 'place', title: 'Place FLSHLF',
      body: 'Press F3 and open Wall → Open Shelves. Pick FLSHLF and click a wall. Its underside starts level with the bottom of the overheads. It sits at its own height, so change Elevation from floor to put it anywhere, even below the overheads. It doesn’t push other cabinets along the wall.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.float_shelf) },
    { id: 'seen', title: 'Tick the seen sides',
      body: 'Select it. Under Floating shelf, tick Seen left / Seen right for any end you can see (or right-click → Floating shelf). A seen end gets the wide tape and no cleat slot, and the back slot stops 30 short of it. An unseen end gets a slot for a side cleat. The front and underside are always seen.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.float_shelf?.seen_left || !!cab.float_shelf?.seen_right) },
    { id: 'build', title: 'Pick the build',
      body: 'Double is two boards of the exposed colour glued together (2 × 16.5 = 33). Triple build-up adds a middle layer of strips: front and back rails, side strips and cross strips. It keeps the weight down. Triple solid is three full boards. The height follows the board thickness. Rebate depth (30) and height (10 into each board) set the cleat slot. The cleats are listed for hand cutting and never go to the CNC. Every board is marked “build up then edge”.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.float_shelf && cab.float_shelf.build !== 'double') },
  ]},

  // Appended 2026-10-22 (HANGING_RAIL_OVAL accessory, RHK6581 Bed 2).
  { id: 'hanging_rail', level: 'intermediate', topic: 'cabinets', title: 'Add a hanging rail',
    blurb: 'Put a 30 × 15 oval robe rail under a shelf.', keywords: 'hanging rail robe wardrobe oval hang coat accessory internals', steps: [
    { id: 'open', title: 'Open the cabinet',
      body: 'Double-click a robe cupboard to open it, and go to the internals.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'add', title: 'Add → Hanging rail',
      body: 'Click the opening under the shelf, then Add → Hanging rail. The rail runs wall to wall, centred in the depth, 60 under the top of the opening. Lock its height to put it somewhere else. It’s hardware, so it never goes to the CNC or the cut list.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-10-24 (z_island_back_panel — IBPF / IBPK).
  { id: 'island_back_panel', level: 'intermediate', topic: 'cabinets', title: 'Add an island back panel',
    blurb: 'Clad the back of an island run in the exposed board, split at the sheet width.',
    keywords: 'island back panel IBPF IBPK floor kick sheet width grain split join exposed end panels', steps: [
    { id: 'place', title: 'Place IBPF or IBPK on the island back',
      body: 'Press F3 and open Base → End Panels. Pick IBPF (runs to the floor) or IBPK (stands on the kick), then click the back side of the island line. Set its width to cover the run, end panels included. Its depth follows the exposed board, and its height follows the base cabinets.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.back_panel) },
    { id: 'sheet', title: 'Set the sheet width',
      body: 'Select it. Under Island back panel, Sheet width (1200) is the widest piece the board allows. A wider panel splits into equal pieces with the grain running up, e.g. 2500 makes 3 × 833. Every edge is taped, joins included. The bottom edge is taped only when it stands on the kick. Switch To floor / To kick here too.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.back_panel && (cab.back_panel.sheet_w !== 1200 || cab.back_panel.mount === 'kick')) },
  ]},

  // Appended 2026-10-24 (z_curved_end C7 — BHCRVFIXP; z_bulkhead B7 — shadowline split).
  { id: 'curved_bulkhead', level: 'advanced', topic: 'cabinets', title: 'Put a curved bulkhead over a curved end',
    blurb: 'Carry a curved end up to the ceiling with a curved bulkhead, with a shadow gap above the cupboards.',
    keywords: 'curved bulkhead BHCRVFIXP curved end TCRVFIXP radius ceiling shadowline split shadow gap rail MDF 10 ribs', steps: [
    { id: 'place', title: 'Place BHCRVFIXP over the curved end',
      body: 'Press F3 and open Wall → Bulkheads. Pick BHCRVFIXP and click it over a curved end (e.g. a TCRVFIXP), the same width. It hangs from the ceiling and fills down to the wall-cabinet top, like a straight bulkhead.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.bulkhead && !!cab.curved_end) },
    { id: 'match', title: 'Match the curve below',
      body: 'Select it. In the curved end section, set the same curve side and Radius as the curved end below, and give it the same depth, so it runs up as one curve. It’s built the same way: face board pocketed to bend, top and bottom formers, fixing panel and back. Ribs default to 0; untick Auto to type a count (any curved end). Put a straight BH (front Flush with overhead doors) beside it; its face board butts into the straight bulkhead.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.bulkhead && !!cab.curved_end && cab.curved_end.R !== 150) },
    { id: 'split', title: 'Tick Shadowline split',
      body: 'In the bulkhead section, tick Shadowline split on both bulkheads. A 60-wide MDF 10mm rail goes under each, 10 back from the face, and the bulkhead builds above it, so a 10 shadow shows over the cupboards. On the curved bulkhead the rail follows the front, the curve and the side. Change the rail width, setback or board there.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.bulkhead?.split?.on) },
  ]},

  // Appended 2026-10-24 (per-class face reveals in Job / Room Properties).
  { id: 'class_reveals', level: 'intermediate', topic: 'room', title: 'Set face reveals per cabinet type',
    blurb: 'Base, wall and tall reveals come from the cabinet builder; change one type for a job or a room.',
    keywords: 'reveal reveals gap face door top bottom end base wall tall job room properties construction cabinet builder override', steps: [
    { id: 'set', title: 'Change a reveal for one cabinet type',
      body: 'Open Job Properties → Cabinet Standards → Construction Methods (or Room Properties → Construction). Under Face Reveals each row has a Base, Wall and Tall column, filled from the cabinet builder. Type a new value in one column, e.g. Wall top reveal 0, and Save. Blue means overridden; clear the field to follow the builder (or the job, in a room) again. The Overrides tab lists them.',
      canvas: true, done: (c, s) => ev(c, 'class_reveals_saved') > ev(s, 'class_reveals_saved') },
  ]},

  // Appended 2026-10-25 (z_cabinet_split — height split at a fixed shelf).
  { id: 'cabinet_height_split', level: 'intermediate', topic: 'cabinets', title: 'Split a tall cabinet in height',
    blurb: 'Make a tall unit in two pieces, cut at a fixed shelf so the upper sides drop over a 3 mm lip.',
    keywords: 'split height cut tall two pieces sections fixed shelf lip 3mm sides back carry under stair upper lower', steps: [
    { id: 'split', title: 'Right-click → Split cabinet height',
      body: 'Right-click a tall cabinet with fixed shelves and pick Split cabinet height. It cuts the sides and back 3 mm below the top of the fixed shelf nearest the middle: the shelf stays with the lower section, 3 mm proud, and the upper sides drop over it. Doors stay full height. A red SPLIT line shows the cut in elevation.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.split?.at?.length) },
    { id: 'move', title: 'Move the cut',
      body: 'With the cabinet selected, the sidebar’s Height split section lists the cut (height from the cabinet bottom and off the floor). Click a Shelf button to cut at another fixed shelf, type a height, or drag the red line in elevation — it snaps to the shelves. + Add cut makes a third section; Remove split joins it back up.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.split?.at?.length) },
    { id: 'parts', title: 'Check the pieces',
      body: 'The cut list and the cabinet sheet show the sides and back as (split bottom) and (split top) pieces — (split mid) between two cuts — and the labels carry a SPLIT - BOTTOM / MID / TOP comment. Each piece keeps its own shelf and top holes. Nothing is drilled across the cut — it’s fixed by hand.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.split?.at?.length) },
  ]},

  // Appended 2026-10-25 (fixed shelf → back construction holes).
  { id: 'fixed_shelf_back_joint', level: 'advanced', topic: 'production', title: 'Fixed shelf holes into the back',
    blurb: 'Fixed shelves screw through the back as well as the gables — set or change that joint.',
    keywords: 'fixed shelf back construction holes screws dynamic joint drilling back edge construction method', steps: [
    { id: 'open', title: 'Open the construction method',
      body: 'Go to Library → Construction Methods, pick a method and open its Joints section. Under Fixed Shelf there is now a Back edge row beside Side supports.',
      done: c => c.path.startsWith('/library/construction-methods') },
    { id: 'joint', title: 'Pick the back joint (or leave it)',
      body: 'Left blank, the back edge uses the same joint as the sides, so fixed shelves get the same holes through the back as through the gables. Pick a different joint to drill the back another way. Holes only go in when the shelf sits hard against the back: a shelf with a back setback, or a cabinet with no back, gets none. To turn it off for one cabinet, select the back (or the shelf) in the cabinet edit modal and click ✕ on its Fixed Shelf row to suppress it.',
      done: c => c.path.startsWith('/library/construction-methods') },
  ]},

  // Appended 2026-10-25 (z_material_colours MC8 — job colours + board colours).
  { id: 'job_colours', level: 'basics', topic: 'materials', title: 'Pick the job colours',
    blurb: 'Board + colour for doors, exposed panels and interior, per base / wall / tall.',
    keywords: 'colour color material board finish doors drawers exposed interior laminex polytec woodmatt grain job room', steps: [
    { id: 'open', title: 'Open the job’s materials',
      body: 'Click Job in the menu bar → Cabinet Standards, then the Material Schedules tab. The Materials grid at the top is the job’s main picks: Doors / drawers, Interior and Exposed, each for Base, Wall and Tall cabinets.',
      target: 'menu-Job', canvas: true, done: (c, s) => ev(c, 'job_materials_tab') > ev(s, 'job_materials_tab') },
    { id: 'board', title: 'Pick a board',
      body: 'In the Base column, pick a board for Doors / drawers or Exposed — e.g. PT Woodmatt 16mm. A board with colours shows a second box in amber: "choose colour". Until you choose, the cabinets use the board’s default colour and show a "colour not chosen" warning (also in the CNC nest). A blank Doors / drawers cell keeps the Doors tab colour.',
      canvas: true, done: (c, s) => ev(c, 'mat_board_pick') > ev(s, 'mat_board_pick') },
    { id: 'colour', title: 'Pick its colour',
      body: 'Choose the colour in the second box — e.g. Boston Oak Woodmatt. It turns blue: that exact colour is now the job’s pick, and it nests on its own sheets.',
      canvas: true, done: (c, s) => ev(c, 'mat_colour_pick') > ev(s, 'mat_colour_pick') },
    { id: 'copy', title: 'Same colour on wall and tall',
      body: 'For a one-colour job, click "Copy to wall & tall →" under the base pick. Interior is its own row — usually Whiteboard, change it for a grey interior.',
      canvas: true, done: (c, s) => ev(c, 'mat_copy_classes') > ev(s, 'mat_copy_classes') },
    { id: 'save', title: 'Save, then look in 3D',
      body: 'Click Save — every cabinet updates to the new colours. Then click 3D: grained colours show grain lines. One room different? Room → Properties → Materials overrides any cell for that room.',
      target: 'view-3d', canvas: true, done: (c, s) => ev(c, 'props_saved') > ev(s, 'props_saved') && c.view === '3d' },
  ]},

  { id: 'board_colours', level: 'intermediate', topic: 'materials', title: 'Add colours to a board',
    blurb: 'One board in the library, its colours listed under it.',
    keywords: 'colour color library board stock materials laminex polytec default tape edgeband grain back face', steps: [
    { id: 'open', title: 'Open Board Stock',
      body: 'Go to Library → Materials. The Board Stock tab lists boards only; a chip shows how many colours each has.',
      done: c => c.path.startsWith('/library/materials') },
    { id: 'add', title: 'Add a colour',
      body: 'Click a board (e.g. PT Woodmatt 16mm) — its Colours panel opens under the form. Type a colour name and click + Add colour. Thickness, CNC settings and sheet size come from the board; edit those on the board and every colour follows.',
      done: (c, s) => ev(c, 'board_colour_added') > ev(s, 'board_colour_added') },
    { id: 'set', title: 'Set it up',
      body: 'Set the face colour swatch, tick Grain for a timber grain, pick its matching tape, and its $/sheet. Back blank = same as face. The Default radio is the colour used when a job picks the board without a colour. Changes save as you leave each field.',
      done: (c, s) => ev(c, 'board_colour_added') > ev(s, 'board_colour_added') },
  ]},

  // Appended 2026-10-25 (z_handles H9 / D17 — linear strip handles).
  { id: 'linear_handles', level: 'intermediate', topic: 'cabinets', title: 'Linear strip handles',
    blurb: 'A 35 strip of the door colour along every front, sharknose underneath, screwed from the back.',
    keywords: 'linear handle strip g handle sharknose finger pull door material full length length override shorten lengthen screws holes', steps: [
    { id: 'schedule', title: 'Pick the strip handle schedule',
      body: 'Job → Cabinet Standards → Material Schedules (or Room → Properties for one room): set Handles to "Linear sharknose strip 35". Base doors and drawers get a strip flush with their top edge, tall doors a full-height strip on the non-hinged edge, overheads stay push-to-open. Save.',
      target: 'menu-Job', canvas: true, done: (c, s) => ev(c, 'props_saved') > ev(s, 'props_saved') },
    { id: 'look', title: 'See the strips',
      body: 'Click Elevation. Each strip is the door’s own colour, 35 wide, standing on the face, with its screw holes (from the back of the door, max 350 apart). The cut list names them Linear Handle 1, 2… with the sharknose edge to saw; tape is on the top edge and both ends.',
      target: 'view-elevation', canvas: true, done: c => c.view === 'elevation' },
    { id: 'length', title: 'Shorten or lengthen one',
      body: 'Double-click a cabinet → Fronts, click a door or drawer front, and under Handle type a Length. It turns amber (an override) — ↺ puts it back to full length. A shorter strip keeps to the non-hinged side on doors, centres on drawers, and hangs from the top on tall doors; the second box moves it in. Handle holes → Don’t drill turns the screw holes off, like any handle.',
      canvas: true, done: (c, s) => ev(c, 'handle_length_set') > ev(s, 'handle_length_set') },
  ]},

  // Appended 2026-10-25 (z_section_view X7 — cross section in elevation).
  { id: 'cross_section', level: 'basics', topic: 'room', title: 'Cross section through a wall',
    blurb: 'Slide a cut line along an elevation and see every part it passes through, side-on.',
    keywords: 'section cut side view profile depth slice elevation', steps: [
    { id: 'elev', title: 'Open an elevation',
      body: 'Click Elevation and pick a wall with cabinets on it.',
      target: 'view-elevation', canvas: true, done: c => c.view === 'elevation' },
    { id: 'on', title: 'Turn on Cross section',
      body: 'Click Cross section in the elevation toolbar (next to Section). The side-on cut fills the canvas: the wall hatched, and every cabinet part, kick, front, benchtop, hinge, handle, runner and fixture (sinks, appliances) the cut passes through in its true shape, coloured like the elevation. The elevation moves to the right-hand column with a purple dashed line across the wall where the cut is.',
      canvas: true, done: (c, s) => ev(c, 'xsec_on') > ev(s, 'xsec_on') },
    { id: 'drag', title: 'Slide the line',
      body: 'Drag the purple line along the wall in the right-hand elevation (or type a distance in the At box) and watch the cut change. In the section, scroll to zoom in, drag to move around, double-click to fit it again. Hover a shape to see which cabinet and part it is; click it to select that cabinet.',
      canvas: true, done: (c, s) => ev(c, 'xsec_moved') > ev(s, 'xsec_moved') },
    { id: 'flip', title: 'Look the other way',
      body: 'Click Flip. The arrow shows which end of the wall you are looking toward: → has the wall on the left, ← has it on the right. The cut follows the elevation layer set: change the layer set (or an item colour) and the section changes with it. Close puts the elevation back in the canvas.',
      canvas: true, done: (c, s) => ev(c, 'xsec_flip') > ev(s, 'xsec_flip') },
  ]},
  { id: 'cad_appliance_block', level: 'intermediate', topic: 'cad', title: 'Appliance + sink spec block',
    blurb: 'List the sinks, taps and appliances placed in the room on the plan.',
    keywords: 'cad block spec appliances sink sinks tap taps tapware oven cooktop rangehood dishwasher fixtures schedule model', steps: [
    { id: 'open', title: 'Turn on CAD mode',
      body: 'Open the Plan and press F7. The CAD panel opens on the right.',
      target: 'tool-cad', canvas: true, done: c => c.mode === 'cad' },
    { id: 'insert', title: 'Insert the Appliance spec block',
      body: 'Under CAD blocks, click Appliance spec block. It drops in to the right of the walls, below the finishes Spec block if there is one.',
      canvas: true, done: (c, s) => notes(c, true) > notes(s, true) },
    { id: 'fields', title: 'It lists what you placed',
      body: 'Each section fills from the fixtures in the room: name, brand, model no. and W x D x H, with "2 x" for repeats. If the sink or tap is only a stand-in, type what to show in the fixture’s Label (e.g. "Sink TBC by client"); ✕ Remove override under the field puts the model back. Place or swap a fixture and the block follows. Fridges, freezers and microwaves each get their own section. A section with nothing placed (no fridge, say) hides itself, heading too; type a line under a heading to keep it for something that isn’t placed as a fixture.',
      canvas: true, done: c => c.mode === 'cad' },
  ]},

  // Appended 2026-10-25 (z_accessories — Accessories library, hanging rails).
  { id: 'accessories_library', level: 'intermediate', topic: 'cabinets', title: 'Hanging rails from the library',
    blurb: 'Keep your robe rails (and their supports) in Library → Materials → Accessories and pick one per rail.',
    keywords: 'accessories accessory hanging rail robe wardrobe oval supports end support centre pillar library misc', steps: [
    { id: 'tab', title: 'Open the Accessories tab',
      body: 'Go to Library → Materials and click Accessories. Rails are Category "Hanging rail": W and H are the profile size the rail is drawn at (oval 15 × 30), Bar mm the length you buy, Colour how it shows in 3D. Supports are their own rows ("Rail support") — pick them in a rail’s End support / Centre support. Tick Default on the rail most jobs use.',
      done: c => c.path.startsWith('/library/materials') },
    { id: 'pick', title: 'Pick a rail in a cupboard',
      body: 'Open a robe cupboard, go to the internals and click its hanging rail (or Add → Hanging rail). The Rail select says Default (the ticked rail) — pick another rail to change just this one. The rail takes that rail’s size and colour.',
      canvas: true, done: (c, s) => ev(c, 'rail_product_set') > ev(s, 'rail_product_set') },
  ]},
  // Appended 2026-10-25 (z_accessories A6 / A8 — rail supports + end support drilling).
  { id: 'rail_supports', level: 'intermediate', topic: 'cabinets', title: 'Hanging rail supports and drilling',
    blurb: 'Rails place their own end supports and centre pillars; end supports prick their screw holes in the gables.',
    keywords: 'hanging rail supports end support end pillar centre pillar drilling joint gable prick holes robe wardrobe', steps: [
    { id: 'supports', title: 'Set a rail’s supports',
      body: 'Open a robe cupboard, go to the internals and click its hanging rail. Each end gets an End support (screwed to the gable) unless you pick End pillar — use that for an open end or where another rail runs the other way — or None. Centre pillars are added one per 1000 of rail; type a number to override. A rail with pillars hangs with its centre 50 below the shelf so the pillars fit as sold. The rail is cut 5 short at each end support. Move the rail up or down and the supports go with it. The rail and supports draw from their library models (Finista chrome).',
      canvas: true, done: (c, s) => ev(c, 'rail_supports_set') > ev(s, 'rail_supports_set') },
    { id: 'drill', title: 'End support holes',
      body: 'With “Drill end support holes” ticked, each end support pricks two holes 32 apart, one above the other, 1 deep into the gable — 10 up from the bottom of the 42 support (4 and 36 above the rail bottom). Turn on Drilling in the 3D view to see them. The pattern is the “Finista end support” joint in Library → Joints; change it there and every rail follows.',
      canvas: true, done: (c, s) => ev(c, 'rail_supports_set') > ev(s, 'rail_supports_set') },
  ]},
  // Appended 2026-10-25 (z_item_cad IC1 — CAD drawn on a cabinet, item CAD in the library).
  { id: 'item_cad', level: 'intermediate', topic: 'cad', title: 'Notes that come with a cabinet (item CAD)',
    blurb: 'Draw a note on a cabinet in its edit window, e.g. PULLOUT BIN, and move it to the library so every bin front shows it.',
    keywords: 'item cad cabinet notes library bin front pullout pull out bin label elevation edit window f7 attach code', steps: [
    { id: 'open', title: 'Open the cabinet, Elevation tab, CAD',
      body: 'Double-click a bin cabinet to open its edit window. On the Elevation tab press F7 (or click CAD next to Measure). The CAD tools open on the left, the CAD panel on the right.',
      canvas: true, done: (c, s) => ev(c, 'item_cad_on') > ev(s, 'item_cad_on') },
    { id: 'draw', title: 'Draw the note on the front',
      body: 'Pick the Text tool (T) and click on the bin front, then type PULLOUT BIN and press Ctrl+Enter. Notes drawn here belong to this cabinet only, and show on the room elevation with it. While typing, click {bin} under This cabinet in the Fields list to add the bin’s name (e.g. Nikpol Teramo 74L): each cabinet shows its own bin. {code}, {w}, {h} and {d} work the same way.',
      canvas: true, done: (c, s) => ev(c, 'item_cad_on') > ev(s, 'item_cad_on') },
    { id: 'move', title: 'Move it to the library',
      body: 'Select the note (Ctrl+A selects them all), then in the Item CAD bar click Bin front (all cabinets). Now every cabinet with a bin front draws it, sitting in the same place on the front at any width. The dashed blue boxes show where library notes can attach. Pick the cabinet code button instead to attach it to that cabinet type only.',
      canvas: true, done: (c, s) => ev(c, 'item_cad_moved') > ev(s, 'item_cad_moved') },
    { id: 'jobs', title: 'One cabinet, the library, and older jobs',
      body: 'For one cabinet only: Hide here stops it drawing the library notes (Show here brings them back), and Detach copies them onto the cabinet so you can change them for this job. For everyone: Edit brings the library notes back onto this cabinet to change, then Move to library again; Remove takes them out of the library. Jobs already drawn keep the notes they had: library changes never change an old job by themselves.',
      canvas: true, done: (c, s) => ev(c, 'item_cad_moved') > ev(s, 'item_cad_moved') },
  ]},

  // Appended 2026-10-25 (z_handles H5c / D18 — cabinet-wide handle position).
  { id: 'cabinet_handle_position', level: 'intermediate', topic: 'cabinets', title: 'Move every handle on a cabinet',
    blurb: 'Set how far the handles sit from the edge for one whole cabinet, without touching each door.',
    keywords: 'handle position offset inset move down up from edge from side cabinet all doors drawers override schedule', steps: [
    { id: 'set', title: 'Edit position',
      body: 'Click a cabinet. In the right-hand panel, under Handle schedule, click ▸ Edit position. Type a From grip edge (e.g. 80) — every door and drawer handle on this cabinet moves to 80 from its grip edge (top on base and tall, bottom on wall). From side moves door handles in from the non-hinged edge; drawers stay centred. The box turns amber; ↺ goes back to the schedule.',
      canvas: true, done: (c, s) => ev(c, 'cab_handle_pos_set') > ev(s, 'cab_handle_pos_set') },
    { id: 'see', title: 'See it',
      body: 'Double-click the cabinet → Face: the handles are drawn on the fronts. Click one door and set its own From grip edge in the Handle block to move just that door — a door’s own setting beats the cabinet’s.',
      canvas: true, done: (c, s) => ev(c, 'cab_handle_pos_set') > ev(s, 'cab_handle_pos_set') },
  ]},

  // Appended 2026-10-25 (z_part_shape_editor OPTIMISER-PHASE-PLAN O7 — edgeband length report).
  { id: 'edgeband_length', level: 'intermediate', topic: 'reports', title: 'Edgeband metres and cost',
    blurb: 'How many metres of each tape a room or job takes, with waste and cost.',
    keywords: 'edgeband edge band tape metres meters length cost price waste order report abs', steps: [
    { id: 'open', title: 'Open Room Reports',
      body: 'Click Reports in the menu bar and choose Room Reports… (Job Reports… adds up every room).',
      target: 'menu-Reports', canvas: true, done: c => c.report !== null },
    { id: 'pick', title: 'Choose Edgeband Length',
      body: 'In the list on the left, click Edgeband Length. Each tape gets a line with its Finish (a matching tape shows the board colour it goes on, from Job / Room Properties → Materials), parts, finished metres, metres with waste, $/m and cost, then a per-cabinet breakdown. It reads the saved parts the optimiser cuts, so save after changing cabinets. Shaped parts count their banded outline, arcs included.',
      target: 'report-edgeband_length', canvas: true, done: c => c.report === 'edgeband_length' },
    { id: 'print', title: 'Set waste and print',
      body: 'Type the Waste % at the top (it is remembered on this computer, default 10). A tape with no price shows — : set its $/m in Library → Materials → Edge banding. "Tape not set" means a banded edge with no tape chosen. Click Print / PDF.',
      target: 'edgeband-waste', canvas: true, done: (c, s) => ev(c, 'edgeband_print') > ev(s, 'edgeband_print') },
  ]},

  // Appended 2026-10-26 (plan view — pick one of several stacked cabinets).
  { id: 'plan_cabinet_picker', level: 'basics', topic: 'cabinets', title: 'Pick a cabinet that’s under another',
    blurb: 'Where cabinets overlap in plan, choose which one you meant from a list.',
    keywords: 'select pick click overlap stacked under below overhead wall base kick choose list plan', steps: [
    { id: 'pick', title: 'Click where cabinets overlap',
      body: 'In the plan, click a spot where an overhead sits over a base (or a kick under its run). A list pops up with every cabinet under the pointer, top-drawn first: its name, kind and width × depth. Point at a row to see that cabinet light up orange, then click the row to select it. Esc or a click elsewhere closes the list. Shift-click still adds the top cabinet to a multi-select without the list.',
      canvas: true, done: (c, s) => ev(c, 'plan_cab_pick') > ev(s, 'plan_cab_pick') },
  ]},

  // Appended 2026-10-26 (z_section_view R1 — return cabinets cut side-on in the elevation).
  { id: 'return_sections', level: 'basics', topic: 'room', title: 'See the corner cabinets side-on',
    blurb: 'An elevation shows the cabinets on the walls at each end, cut through at this wall’s cabinet depth.',
    keywords: 'return wall corner side on end view section cut tall pantry elevation adjoining next wall', steps: [
    { id: 'elev', title: 'Open an elevation with a corner',
      body: 'Click Elevation and pick a wall that has cabinets on the wall joined to its end (e.g. bases on this wall, talls running into the corner on the next).',
      target: 'view-elevation', canvas: true, done: c => c.view === 'elevation' },
    { id: 'look', title: 'The return cabinets, side-on',
      body: 'In the corner, beside the hatched return wall, the next wall’s cabinets show side-on as a plain outline of each part: everything from the wall out to where this wall’s cabinets come to (their depth: 600-deep bases show the return up to 600). Gables, back, top, bottom, shelves, door and drawer edges, kick and benchtop all show (no hinges or runners); a cabinet that starts past that depth isn’t drawn. They can’t be clicked; select those cabinets on their own wall. They print on the elevation report and the shop drawings too.',
      canvas: true, done: c => c.view === 'elevation' },
    { id: 'layer', title: 'Turn them off',
      body: 'In the Layers drop-down pick Manage layers…, open the Elevation view’s Room group and untick Return cabinet sections to hide them (on screen and in prints that use that layer set). Their parts also follow their own items: untick Doors and the door edges go too.',
      canvas: true, done: c => c.view === 'elevation' },
  ]},

  // Appended 2026-10-26 (z_edgeband_edit EB1 + EB2 — edge banding on the 3D parts).
  { id: 'edgeband_edit', level: 'basics', topic: 'cabinets', title: 'Edge band the parts in 3D',
    blurb: 'See which edges are taped on the cabinet’s parts and change them by clicking the edges.',
    keywords: 'edge banding edgeband tape taped untaped edges paint brush part 3D cabinet edit modal finished edge', steps: [
    { id: 'one', title: 'One part: right-click it',
      body: 'Double-click a cabinet to open it, go to 3D (turn Wire off), and right-click a part. Its four edges show on the part: cyan = taped, rose = no tape (white under the mouse). Click the part menu away, then click an edge to tape or untape it; the Top / Bottom / Left / Right ticks in the part panel follow.',
      canvas: true, done: (c, s) => ev(c, 'edgeband_part_edge') > ev(s, 'edgeband_part_edge') },
    { id: 'paint', title: 'Every part at once',
      body: 'Press Edge banding (bottom right of the 3D view), or right-click a part → Edit edge banding (all parts). Every board part shows its edges. The bar at the top picks what a click does: Toggle flips the edge, Edge tapes it, No edge removes the tape.',
      canvas: true, done: (c, s) => ev(c, 'edgeband_paint') > ev(s, 'edgeband_paint') },
    { id: 'brush', title: 'Paint edges',
      body: 'Click edges to paint them; Shift+click does all four edges of that part. Each click saves straight away and survives rebuilds. Drag to turn the cabinet as usual. Done (or Esc) finishes; hardware and parts with a drawn shape have no edges to click.',
      canvas: true, done: (c, s) => ev(c, 'edgeband_paint_edge') > ev(s, 'edgeband_paint_edge') },
  ]},

  // Appended 2026-10-26 (z_display_layers — wall layers: walls / wall_fill / wall_names).
  { id: 'wall_layers', level: 'basics', topic: 'room', title: 'Wall lines, hatching and names',
    blurb: 'Choose how walls draw in each view: hatch, cross-hatch or solid fill, line colour and weight, or hide them.',
    keywords: 'wall hatch hatching cross-hatch crosshatch solid fill infill poche wall lines outline wall names layer set plan elevation', steps: [
    { id: 'open', title: 'Open the Room group',
      body: 'In the Layers drop-down pick Manage layers…, choose the Plan tab and scroll to the Room group. Walls is the outline of each wall, Wall fill is the infill, Wall names is the name in the wall.',
      target: 'menu-Layers', canvas: true, done: c => c.view === 'plan' },
    { id: 'fill', title: 'Pick the fill',
      body: 'On the Wall fill row, the last drop-down picks Solid, Hatch or Cross-hatch (Default = solid on screen, hatch on the Plan View report). The colour swatch colours it on screen; prints stay black. Untick Wall fill for empty walls, or untick Walls to drop the outline (you can still click the wall to select it). Save the set.',
      canvas: true, done: c => c.view === 'plan' },
    { id: 'elev', title: 'Elevation and reports',
      body: 'On the Elevation tab the same three items drive the cut return walls at each end of an elevation (fill default hatch) and the wall’s outline. The Plan View and Elevation Views reports and shop drawings follow the layer set you pick in their toolbar, so a print set can hatch the walls while your working set keeps them solid.',
      canvas: true, done: c => c.view === 'elevation' },
  ]},

  // Appended 2026-10-27 (elevation — pick a cabinet behind a fixture, or stacked cabinets).
  { id: 'elev_stack_picker', level: 'basics', topic: 'cabinets', title: 'Pick the cabinet behind an appliance',
    blurb: 'In elevation, an integrated dishwasher covers its cabinet — choose which one you meant from a list.',
    keywords: 'select pick click integrated dishwasher appliance fixture panel behind under stacked elevation choose list', steps: [
    { id: 'pick', title: 'Click the appliance in elevation',
      body: 'In elevation, click an integrated dishwasher (or anywhere a fixture sits over a cabinet, or cabinets overlap). A list pops up with the fixtures first, then the cabinets under the pointer. Point at a row to light it up, click it to select. Pick the cabinet to edit its panel. Esc or a click elsewhere closes the list; shift-click still multi-selects without it.',
      canvas: true, done: (c, s) => ev(c, 'elev_stack_pick') > ev(s, 'elev_stack_pick') },
  ]},

  { id: 'benchtop_quote', level: 'intermediate', topic: 'reports', title: 'Send benchtops to the stonemason',
    blurb: 'A plan of just the walls, tops, edges and appliances, plus a schedule — for a stone quote.',
    keywords: 'benchtop stone mason stonemason quote report plan edge profile cutout schedule layer set', steps: [
    { id: 'layer', title: 'Look at it on the canvas',
      body: 'In Plan, pick the Benchtops layer set from the layer set dropdown in the header. You see the walls, each top with its name and edge lengths, the edge profile codes, sinks / hobs / appliances and your CAD notes, with no cabinets. Fix anything that looks wrong before you print.',
      canvas: true, done: () => true },
    { id: 'open', title: 'Open Room Reports',
      body: 'Click Reports in the menu bar and choose Room Reports…',
      target: 'menu-Reports', canvas: true, done: c => c.report !== null },
    { id: 'pick', title: 'Choose Benchtop Quote',
      body: 'In the list on the left, click Benchtop Quote. It starts on the Benchtops layer set; each top shows its name, overall size (length × depth) and edge lengths; the schedule (size, area, edges per profile, cutouts) is under the drawing.',
      target: 'report-benchtop_quote', canvas: true, done: c => c.report === 'benchtop_quote' },
    { id: 'download', title: 'Download and send',
      body: 'Set the paper and scale, then Download PDF. Page 1 is the plan, page 2 the schedule. Email it to the stonemason.',
      target: 'plan-download', canvas: true, done: (c, s) => ev(c, 'plan_pdf') > ev(s, 'plan_pdf') },
  ]},

  // Appended 2026-10-27 (z_takeoff — hardware pick list + quoting takeoff).
  { id: 'takeoff_reports', level: 'intermediate', topic: 'reports', title: 'Hardware pick list and takeoff',
    blurb: 'A per-room hardware list for the floor to pick, and a takeoff (cabinets, sheets, tape, hardware) for the quote.',
    keywords: 'hardware pick list picking stickers sticker cut length hinges runners slides handles bins rails takeoff take off quote quoting sheets sheet count nest edgetape edgeband count base wall tall end panels fillers bulkheads finger pull', steps: [
    { id: 'open', title: 'Open Job Reports',
      body: 'Click Reports in the menu bar and choose Job Reports… (Room Reports… gives just this room).',
      target: 'menu-Reports', canvas: true, done: c => c.report !== null },
    { id: 'pick', title: 'Hardware Pick List',
      body: 'Click Hardware Pick List. Each room lists every hinge, hinge plate, runner (in pairs), bin, handle, hanging rail, rail support and adjustable shelf support (one per pin hole under a shelf) with its qty, a tick box and the cabinets it goes in, then the job totals. It reads the saved cabinets, so removed parts drop out. Print / PDF runs the rooms on down the page, each with a Picked by line and never split across two pages; tick Page per room to give every room its own page. Cut stickers (n) opens the sticker print window, the same as Optimiser → Labels: one sticker per cut piece (each hanging rail and linear handle strip, with its cabinet and cut length), with the label size, printer and offset on the left and a preview on the right. Pick rooms, types or sticker numbers (3, 7-9) to reprint just some, then Print or Download PDF.',
      target: 'report-hardware_pick', canvas: true, done: c => c.report === 'hardware_pick' },
    { id: 'takeoff', title: 'Takeoff',
      body: 'Click Takeoff. Per room: base / wall / tall cabinet counts (with the codes), then end panels, fillers, bulkheads, shadowlines, floating shelves and finger-pull fronts on their own lines; sheets per material from nesting that room on its own (Sheet equiv. = part area in sheets, for part-sheet pricing); edgetape metres with the waste % from Edgeband Length; and the hardware totals. The Job totals add the rooms up; Cut together shows the sheets if the whole job were nested at once. A yellow line means a part is too big for any sheet and isn’t counted.',
      target: 'report-takeoff', canvas: true, done: c => c.report === 'takeoff' },
    { id: 'print', title: 'Print it',
      body: 'Click Print / PDF and key the numbers into the quoting system.',
      canvas: true, done: (c, s) => ev(c, 'takeoff_print') > ev(s, 'takeoff_print') },
  ]},

  // Appended 2026-10-27 (z_grain_match G1–G5 — grain-matched fronts).
  { id: 'grain_match', level: 'intermediate', topic: 'production', title: 'Grain match a bank of fronts',
    blurb: 'Cut a run of drawer fronts or doors so the timber grain runs on from one to the next, vertical or horizontal.',
    keywords: 'grain match matched matching woodgrain timber veneer drawer bank fronts doors horizontal vertical grain direction GM1 nest block optimiser sheet label', steps: [
    { id: 'make', title: 'Pick the cabinets and right-click',
      body: 'Grained fronts only make sense on a woodgrain colour. In plan or elevation, Shift-click the cabinets whose fronts should match: a drawer bank, or a run of doors. All of them must be on one wall, on the same side. Right-click one of them → Grain match → Vertical ↕ or Horizontal ↔. The group is named GM1 (then GM2…) and the direction is the grain for all its fronts. Finger-pull rails and linear handles never join.',
      canvas: true, done: (c, s) => ev(c, 'grain_match_create') > ev(s, 'grain_match_create') },
    { id: 'look', title: 'Check it in elevation',
      body: 'Go to Elevation and choose Layers → Show grain match. Each group\'s fronts are tinted in its own colour with a GM1 ↕ / GM2 ↔ tag; plan shows a coloured bar along the matched fronts. Horizontal groups draw their grain across the fronts here, in prints and in 3D. The menu item only changes what you see now; to print the marks, tick Grain match (Fronts group) in Manage layers….',
      target: 'view-elevation', canvas: true, done: c => c.view === 'elevation' },
    { id: 'edit', title: 'Change the direction, add or remove',
      body: 'Right-click a matched cabinet: the Grain match GM1 item lets you Switch to horizontal / vertical, Add the other Shift-picked cabinets to GM1, Remove this cabinet, or Remove GM1. A copy you paste is never in a group; Replace keeps the group.',
      canvas: true, done: (c, s) => ev(c, 'grain_match_direction') > ev(s, 'grain_match_direction') || ev(c, 'grain_match_create') > ev(s, 'grain_match_create') + 1 },
    { id: 'nest', title: 'Nest it',
      body: 'Production → Generate CNC…, then go to Nesting and run it. Each group nests as one block, laid out as the fronts hang on the wall (rows, columns and order kept) with the cutter gap between them, so the grain runs on across the block. A block too big for one sheet is split at cabinet boundaries and Nesting says so in an amber line.',
      target: 'menu-Production', done: c => c.path.endsWith('/optimiser') },
    { id: 'sheet', title: 'On the sheets',
      body: 'In Nesting and Editing each block has a dashed outline in its group colour and a GM1 tag. In Editing, dragging any matched front drags the whole block, and Move to sheet takes the whole block. A matched front can\'t be rotated on its own. Deleting or cutting one out breaks it from the block (a notice says so). Click a front to see "Grain match GM1 · 3 of 6", its place in the group, left to right then top to bottom.',
      done: c => c.path.endsWith('/optimiser') },
  ]},

  // Appended 2026-10-27 (z_bulkhead B8 — angled bulkhead ends).
  { id: 'bulkhead_angled_end', level: 'intermediate', topic: 'cabinets', title: 'End a bulkhead at an angled wall',
    blurb: 'Where a run ends against a wall that isn\'t square (e.g. 45°), cut the bulkhead\'s end to the wall so it doesn\'t cross it.',
    keywords: 'bulkhead angled end 45 degree wall angle scribe fascia outline overlap BH', steps: [
    { id: 'angle', title: 'Type the end angle',
      body: 'Select the bulkhead (BH). Size its width to where its front face meets the angled wall. In the bulkhead section, type the wall\'s angle (e.g. 45) in Left end angle ° or Right end angle °. The plan outline now runs along the wall, the fascia end is cut to the wall, and the cleat behind stops at the wall. An angled end has no return. Type 0 to put it back square.',
      canvas: true, done: c => c.cabinets.some(cab => !!(cab.bulkhead?.left?.angle || cab.bulkhead?.right?.angle)) },
  ]},
  { id: 'kick_returns', level: 'intermediate', topic: 'cabinets', title: 'Return the kick into an appliance opening',
    blurb: 'Stop the kick either side of a dishwasher (or any opening to the floor) and turn a face-board return back to the wall at each end.',
    keywords: 'kick return toe kick dishwasher opening end gap stop kick face TOERETL TOERETR', steps: [
    { id: 'split', title: 'Stop the kick at the opening',
      body: 'The kick must not run under the opening. If the cabinets either side share a joined kick, shorten that kick (select KICK n, set its width to end at the opening) and give the cabinet on the other side its own kick (or join that side separately).',
      canvas: true, done: c => c.cabinets.some(cab => cab.has_toekick) },
    { id: 'return', title: 'Tick the return',
      body: 'Select the kick on each side of the opening (the KICK n assembly for a joined run, or the cabinet for its own kick). Under Kick Returns tick Left or Right — the end facing the opening (or right-click › Kick › Left / Right return, like a bulkhead return). A face board turns back to the wall, mitred 45° to the kick face, and the inner boards stop short of it. Kick Grain (sidebar or right-click › Kick) sets the face + return grain: vertical by default, horizontal to run it along the kick.',
      canvas: true, done: c => c.cabinets.some(cab => !!((cab.rule_overrides as Record<string, unknown> | null)?.TOERETL || (cab.rule_overrides as Record<string, unknown> | null)?.TOERETR)) },
  ]},
  { id: 'floating_shelf_radius', level: 'intermediate', topic: 'cabinets', title: 'Round a floating shelf corner',
    blurb: 'Give a floating shelf a radius on its front-left or front-right corner — shown in plan and 3D and cut on the boards.',
    keywords: 'floating shelf FLSHLF radius round corner curve R300 front corner ledge', steps: [
    { id: 'radius', title: 'Type the corner radius',
      body: 'Select the floating shelf (FLSHLF). Under Floating shelf › Front corner radius, type a radius for Left or Right (e.g. 300). The top and bottom boards are cut to it (optimiser, sheets, G-code), and the plan and 3D show the round. Up to the shelf depth; 0 puts it back square. On a triple build the middle layer stays square — trim it by hand.',
      canvas: true, done: c => c.cabinets.some(cab => !!(cab.float_shelf?.radius_l || cab.float_shelf?.radius_r)) },
  ]},

  // Appended 2026-10-28 (z_display_layers — dim_elev_wall_height).
  { id: 'elev_wall_height', level: 'basics', topic: 'room', title: 'Wall height dimension',
    blurb: 'The floor-to-ceiling height, the outermost dimension on the left of every elevation.',
    keywords: 'wall height ceiling floor to ceiling overall height dimension elevation layer', steps: [
    { id: 'look', title: 'Floor to ceiling',
      body: 'Open an elevation. The outermost dimension on the left, past the height chain and the bench heights, is the wall from the floor to the ceiling (the wall’s own height, else the room height). It prints on the Elevation Views report and the shop drawings too.',
      target: 'view-elevation', canvas: true, done: c => c.view === 'elevation' },
    { id: 'layer', title: 'Turn it off or restyle it',
      body: 'It’s on in every layer set. To change that, pick Manage layers… in the Layers drop-down, Elevation tab, Dimensions group: untick Wall height, or change its colour, weight or offset (the offset moves it further out).',
      target: 'menu-Layers', canvas: true, done: c => c.view === 'elevation' },
  ]},

  // Appended 2026-10-28 (z_cad_layers — named CAD layers).
  { id: 'cad_layers', level: 'intermediate', topic: 'cad', title: 'CAD layers: Electrical, Plumbing, Site notes…',
    blurb: 'Put notes and markup on named layers, then turn a whole layer off, recolour it or keep it off the prints.',
    keywords: 'cad layers layer named electrical plumbing gas site notes construction on off hide show colour bylayer print no print current move', steps: [
    { id: 'list', title: 'The layer list',
      body: 'Press F7. At the top of the CAD panel on the right is this job’s layer list, copied from the shop list the first time the job opened. Each row has an eye (on / off), a colour, the name and a printer (prints or not). Click the eye on a layer: everything on it disappears, for everyone on this job and in the reports. Click it again to bring it back.',
      target: 'cad-layers', canvas: true, done: (c, s) => ev(c, 'cad_layer_toggle') > ev(s, 'cad_layer_toggle') },
    { id: 'current', title: 'Draw on a layer',
      body: 'Click a layer’s name (or pick it in Layer on the CAD tools, left) to make it the current layer: new notes, lines and dimensions go on it. Colour shows ByLayer, so they take the layer’s colour. Pick a colour swatch to give one item its own colour instead; ByLayer puts it back.',
      target: 'cad-layer', canvas: true, done: (c, s) => ev(c, 'cad_layer') > ev(s, 'cad_layer') },
    { id: 'move', title: 'Move items to another layer',
      body: 'Select items, then pick a layer in the Layer box on the left, or right-click → Move to layer. Ctrl+Z undoes it.',
      target: 'cad-layer', canvas: true, done: (c, s) => ev(c, 'cad_layer') > ev(s, 'cad_layer') },
    { id: 'manage', title: 'Add, rename, no-print',
      body: 'Manage layers… (under the list) adds, renames, recolours, reorders and deletes this job’s layers; deleting one moves its items to General. Click a printer to keep a layer off the reports but still on screen (Construction starts that way, for working lines). Add from shop list brings in shop layers added since this job started. The shop list itself is in Settings → CAD Layers (admins).',
      target: 'cad-layers', canvas: true, done: c => c.mode === 'cad' },
  ]},

  // Appended 2026-10-28 (Matt Grey Dragon Pro + per-drawer runner pick).
  { id: 'drawer_runner_pick', level: 'intermediate', topic: 'cabinets', title: 'Pick a different runner for one drawer',
    blurb: 'Matt Grey Dragon Pro only comes in 400–500 long. Shallow drawers need a Silk White runner: pick it on the drawer.',
    keywords: 'runner slide drawer dragon pro matt grey silk white colour schedule override no slide fits shallow 300 350', steps: [
    { id: 'schedule', title: 'Matt Grey for the job',
      body: 'In Job Properties (or Room Properties), set Slides to DTC Dragon Pro – Matt Grey. Every drawer then gets a grey runner, the longest that fits the depth. Grey isn\'t made in 300 or 350, so a drawer too shallow for a 400 runner shows "No slide fits" in the cabinet\'s Errors.',
      canvas: true, done: c => c.cabinets.length > 0 },
    { id: 'force', title: 'Force a runner on the drawer',
      body: 'Open that cabinet, select the drawer front in the face grid and find Runner (under Drawer type). Auto shows what the schedule picked. Choose another runner, e.g. Dragon Pro 350x127 Silk White, and the drawer uses that one instead. The box, drilling and 3D colour follow it. Back to Auto lets the schedule pick again. A forced runner isn\'t checked against the depth or height, so pick one that fits.',
      canvas: true, done: c => c.cabinets.some(cab => ((cab.face_grid as { zones?: { drawer_type_config?: { slide_product_id?: string } }[] } | null)?.zones ?? []).some(z => !!z.drawer_type_config?.slide_product_id)) },
  ]},
  { id: 'spec_carcass_lines', level: 'basics', topic: 'reports', title: 'Read the carcass lines on the spec block',
    blurb: 'The spec block’s CARCASS section lists the cabinet boxes: an Internal line, and an External line only when a box is built in the exposed colour.',
    keywords: 'spec block specifications carcass internal external colour carcass_internal carcass_external field odd cabinet BC WC TC', steps: [
    { id: 'read', title: 'Internal and External',
      body: 'In a spec block, {carcass} fills in two lines. Internal is the board the cabinet boxes are made of; a cabinet whose box was changed to another board is named in brackets (e.g. “(BC-03: Diamond Grey)”). External only appears when a box itself is in the exposed colour — an open cabinet with an exposed interior, or a finished gable — and names those cabinets. End panels, fillers and bulkheads are never listed here. Use {carcass_internal} / {carcass_external} to put the lines anywhere on their own.',
      canvas: true, done: () => true },
  ]},

  // Appended 2026-10-29 (z_handles D19 joined finger rails + D20 knock-in blocks).
  { id: 'finger_rail_runs', level: 'intermediate', topic: 'production', title: 'Finger-pull rails and knock-in blocks',
    blurb: 'Finger-pull rails are cut as one length across a run of cabinets. Each rail is held by knock-in blocks, which you can see in 3D.',
    keywords: 'finger pull rail fingerpull backing rail join run 2400 split knock in block nylon furnware ccp sink on edge vertical rail optimiser', steps: [
    { id: 'join', title: 'One rail across the run',
      body: 'Cabinets that touch, with their fronts at the same height and depth, share their finger-pull rails. In the optimiser the rails join into one part: the cabinet column reads e.g. BC-02/BC-03/BC-04 and the comment says "Joined rail". A run over 2400 splits where two cabinets meet. A gap between cabinets, or a front at a different height, starts a new rail.',
      canvas: true, done: () => true },
    { id: 'blocks', title: 'See the blocks in 3D',
      body: 'Each rail end that sits in a gable or divider is held by a knock-in nylon block. The block\'s peg goes in the drilled Ø10 hole and it screws into the back of the rail. In 3D the blocks sit just behind the rails, and Wire shows them best. Layers → Hardware → Finger rail blocks turns them off. A sink cabinet with its top rails on edge has no blocks on its top finger rail: the on-edge front rail holds it, so there are no holes there either.',
      canvas: true, done: () => true },
    { id: 'strip', title: 'Cut at 80, trim, then tape',
      body: 'The machine doesn\'t cut narrow strips well, so every finger-pull rail is cut 80 wide. Each one\'s comment (on the cut list and label) says what to do, e.g. "Cut 80 wide, trim to 38, then tape 2 long edges = 40". The top rail is taped on one long edge, the one away from the benchtop. Every other rail is taped on both. The tape is the doors\' tape.',
      canvas: true, done: () => true },
  ]},

  // Appended 2026-10-29 (auto-detected face neighbours + Reveals in the cabinet sidebar).
  { id: 'cabinet_reveals', level: 'intermediate', topic: 'cabinets', title: 'Check and change a cabinet\'s reveals',
    blurb: 'Side reveals follow what\'s beside each cabinet, picked up automatically; override any reveal on one cabinet.',
    keywords: 'reveal reveals gap door drawer face neighbour neighbours auto detect left right top bottom end panel wall cabinet sidebar override', steps: [
    { id: 'auto', title: 'Neighbours are picked up for you',
      body: 'Place two base cabinets side by side and select one. In the sidebar\'s Reveals section, Neighbours shows Auto (Cabinet) on the side that touches the other cabinet, and Wall, End panel or Freestanding on the other. Beside a cabinet the side reveal is the builder\'s cabinet reveal (1); beside anything else it\'s the end reveal (2). Moving, resizing, adding or deleting a cabinet updates the ones it touches.',
      canvas: true, done: c => c.cabinets.some(cab => cab.left_neighbour_type === 'cabinet' || cab.right_neighbour_type === 'cabinet') },
    { id: 'override', title: 'Override a reveal on one cabinet',
      body: 'The grey numbers are what the cabinet gets from the builder, job and room. Type over one, e.g. Top 0 or Left 3, to set it on this cabinet only. Clear the box to inherit again. Left and Right set that side whatever is beside it. Door gap is between doors side by side; Row gap is between rows of drawers or doors.',
      canvas: true, done: c => c.cabinets.some(cab => ['REVT', 'REVB', 'REVSL', 'REVSR', 'GAPC', 'GAPR'].some(k => typeof (cab.rule_overrides ?? {})[k] === 'number')) },
    { id: 'lock', title: 'Lock a neighbour, or re-detect a room',
      body: 'If Auto picks the wrong thing, choose the neighbour from the Left or Right list to lock it; Auto goes back to detecting. Cabinets drawn before auto-detection keep their old neighbours until edited. Click Detect neighbours for the whole room to update them all at once (Ctrl+Z undoes it).',
      canvas: true, done: () => true },
  ]},

  // Appended 2026-10-29 (drawer front marker pricks, z_handles D22).
  { id: 'drawer_markers', level: 'intermediate', topic: 'production', title: 'Drawer front marker holes',
    blurb: 'Each drawer front is pricked with its number on the back, so the shop knows the order and the bottom edge without the label.',
    keywords: 'drawer front marker prick hole number order bottom label cabinet vision cnc back face 5mm', steps: [
    { id: 'what', title: 'What gets drilled',
      body: 'Every drawer front gets small 5 mm holes, 1 deep, in its back face: 1 hole on the top front, 2 on the next, 3 on the one below, and so on. They sit 15 up from the bottom edge, the first 60 in from the left (as you look at the cabinet), the rest 10 apart running inward. Each column of drawers counts from its own top. Open a drawer front in the Part Editor and flip to the back to see them.',
      canvas: true, done: () => true },
    { id: 'off', title: 'Turn them off for a job',
      body: 'Job Properties → Cabinet Standards → Hardware Schedules → Drawer Front Markers. Pick "Don\'t prick drawer front markers" and save. The next optimiser run leaves them off.',
      canvas: true, done: () => true },
  ]},

  // Appended 2026-10-29 (optimiser Stage 7 — part labels).
  { id: 'part_labels', level: 'advanced', topic: 'production', title: 'Print part labels',
    blurb: 'Print a label for every nested part from the optimiser, on a label printer or A4 sheets.',
    keywords: 'label labels print printer sticker part number cabinet vision zebra brother dymo a4 optimiser stage 7 nest saved run reopen reprint snapshot', steps: [
    { id: 'open', title: 'Go to Labels & Cut Sheets (Stage 7)',
      body: 'Production → Generate CNC…, run the Nesting stage, then click Labels & Cut Sheets at the top (stage 7). The Labels tab gives every nested part one label: job, room, cabinet type, part, board, colour, edging, comment, Cab #, sheet and part number, the cut size, and a picture of the part with its taped edges (thick lines) and holes. Part numbers start at 1 on each sheet. The comment box only shows when the part has a comment. Parts too big for any sheet (and parts you took off the sheets in Stage 5) still get labels: pick the Hand cut button under Which labels — they read Sheet No: Hand, numbered 1…, with no holes in the picture.',
      target: 'menu-Production', done: c => c.path.endsWith('/optimiser') },
    { id: 'size', title: 'Pick the label size and printer',
      body: 'Choose a label size (102 × 48 is the Cabinet Vision size; Custom… takes any size) and the printer type. Label printer prints one label per page. A4 sheet tiles them with cut guides. The preview on the right updates as you change things, and your choices are remembered on this computer.',
      done: c => c.path.endsWith('/optimiser') },
    { id: 'print', title: 'Print',
      body: 'Click Print and pick your label printer in the print dialog. Set the paper size to the label size and the scale to 100% / Actual size. If the print sits off the label, nudge it with Offset (mm right, mm down). To reprint a few, click the other sheets off and type part numbers like 3, 7-9. Download PDF saves the same labels.',
      done: c => c.path.endsWith('/optimiser') },
    { id: 'sheets', title: 'Cut sheets',
      body: 'Click the Cut sheets tab. Each nested sheet prints on its own A4 landscape page: each part’s cut outline (finger-pull notches included), its number, cabinet, part and cut size, the drilling as red circles, and grain-match blocks boxed in their colour. A parts list follows. Sheet numbers restart for each material (Whiteboard sheets 1–10, then LX Elegant Oak 1–5), the same on the NC file names and labels. Click sheets off to print only some; untick Drilling or Parts list to leave them out.',
      done: c => c.path.endsWith('/optimiser') },
    { id: 'reopen', title: 'Reprint later: Saved runs',
      body: 'Every time you generate G-code (Stage 6) the run is saved with a number per job, e.g. RHK6570-R3. The number is in every NC file name (RHK6570_R3_Whiteboard16_01.anc), in the program header (RUN RHK6570-R3 …), on the cut sheets and as Run No on the labels — so files on the server lead back to their run. Download all also saves a run file (RHK6570-R3.rhkrun) next to the programs: a backup copy. Stage 1 → Open run file… loads it, and puts the run back in Saved runs if it was deleted. Left the optimiser before printing? Open the optimiser again; under Saved runs on Stage 1 click Reopen. It goes straight to Labels & Cut Sheets with the same sheets, part numbers and holes, and Stage 6 has the same programs to download. ✕ deletes a run you no longer need.',
      done: c => c.path.endsWith('/optimiser') },
  ]},

  // Appended 2026-10-30 (optimiser Stage 5 — measure tool).
  { id: 'opti_measure', level: 'advanced', topic: 'production', title: 'Measure on a nested sheet',
    blurb: 'Measure between holes, part corners and edges on a sheet in the optimiser before you cut.',
    keywords: 'measure measuring tape distance dimension check hole centre centre boring drilling corner edge snap optimiser stage 5 edit sheet', steps: [
    { id: 'open', title: 'Go to the edit stage (Stage 5)',
      body: 'Production → Generate CNC…, run the Nesting stage, then click the edit stage (stage 5). Leave Drilling ✓ on so the boring holes show — hidden holes are not snapped to.',
      target: 'menu-Production', done: c => c.path.endsWith('/optimiser') },
    { id: 'measure', title: 'Click two points',
      body: 'Click 📏 Measure above the sheet (or press M). The cursor turns to a cross and snaps as you move: a circle with a cross is a boring-hole centre (anywhere inside a big hole picks its centre), a square is a part corner, a triangle is a point on a part or sheet edge, an × is a free point. Click the first point, then the second. The line shows the straight distance and the ΔX / ΔY along the sheet. Zoom in (mouse wheel) to pick between holes that sit close together.',
      done: c => c.path.endsWith('/optimiser') },
    { id: 'clear', title: 'Measure again, or finish',
      body: 'A third click starts a new measure. Esc or right-click clears it. Click 📏 Measure again (or press M) to go back to dragging parts. Changing sheet clears the measure.',
      done: c => c.path.endsWith('/optimiser') },
  ]},

  // Appended 2026-10-30 (z_dividers V5 — half-check crossings, RHK6595 WC-10).
  { id: 'half_check', level: 'intermediate', topic: 'cabinets', title: 'Cubbies with half-checked shelves',
    blurb: 'Build an egg-crate cubby / wine-rack grid: full-height dividers and full-width shelves notched where they cross.',
    keywords: 'half check halving egg crate cubby cubbies wine rack grid notch slot divider shelf crossing internals drilling ends', steps: [
    { id: 'grid', title: 'Build the grid',
      body: 'Double-click the cupboard and go to the internals. Add fixed shelves to make the rows, then click each row and add dividers to make the columns (or columns first, then shelves in each). Leave the bay sizes unlocked so the cubbies come out equal.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'tick', title: 'Tick Half-check crossings',
      body: 'Click any shelf or divider in the grid and tick Half-check crossings. The dividers now run the full height and the shelves the full width. Where they cross, each is notched through the board: shelves from the back, dividers from the front. Each notch is the other board’s thickness + 0.2 wide, and runs 5 past the middle of the depth so the router’s corner radius never stops the joint closing.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'fix', title: 'Drilled at the ends',
      body: 'Half-checked shelves and dividers drill at their ends like any fixed shelf or divider: shelves into the gables and divisions, dividers into the top and bottom, using the joints set in the Cabinet Builder. The crossings themselves are never drilled. The notches show in 3D and on the cut sheets, and the CNC cuts them with the part outline.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-10-30 (cabinet edit modal 3D — explode slider).
  { id: 'explode_3d', level: 'basics', topic: 'cabinets', title: 'Exploded view of a cabinet',
    blurb: 'Pull a cabinet apart in its 3D view to see how the parts go together.',
    keywords: 'explode exploded view apart parts 3d cabinet edit slider assembly see inside', steps: [
    { id: 'open', title: 'Open the cabinet in 3D',
      body: 'Double-click a cabinet and click the 3D tab.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'slide', title: 'Drag Explode',
      body: 'Drag the Explode slider (bottom right). Every part slides out from the middle of the cabinet: gables sideways, top up, bottom down, back away, fronts forward. Holes, hinges and handles go with their part. Click a part to inspect it as usual. Double-click the slider to put it back together.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-10-30 (z_joints C1 — Lamello Cabineo 12 concealed joint).
  { id: 'cabineo', level: 'intermediate', topic: 'cabinets', title: 'Concealed joints: Lamello Cabineo',
    blurb: 'Swap the screw holes on one joint for hidden Cabineo 12 connectors, e.g. an exposed end or a back.',
    keywords: 'lamello cabineo concealed hidden joint connector screw pocket no holes outside exposed end back swap 5mm dynamic holes', steps: [
    { id: 'open', title: 'Open the cabinet’s joints',
      body: 'Double-click the cabinet and click the Joints tab. Each row is one joint, e.g. Bottom → Left gable.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'pick', title: 'Pick Lamello Cabineo 12',
      body: 'On the joint you want hidden, change 5mm Dynamic Holes to Lamello Cabineo 12 - inside (pocket on the face that looks into the cabinet — a bottom’s top, a top’s underside, a back’s front) or Lamello Cabineo 12 - outside (the other face). The joint keeps the same spacing as 5mm Dynamic Holes: 50 in from each end, no more than 280 apart. Change it back any time.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'what', title: 'What gets machined',
      body: 'The panel whose edge butts in gets the Cabineo pocket: three overlapping Ø15 circles, 11 deep, 3.6 / 14.8 / 26 in from that edge (the CNC routes them with a router bit). The panel it butts into gets a Ø5 hole 12 deep — not through — 5 off the pocket face. Fit the Cabineo collar-on-surface. The panel with the pocket needs to be 16 thick or more. In the 3D tab each Cabineo is drawn in its pocket (Layers → Joint fittings turns them off). The connector is in Library → Materials → Accessories (category Connector).',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-10-30 (z_item_cad IC3a — CAD on the Side + Top tabs, printed on cabinet sheets).
  { id: 'item_cad_side_top', level: 'intermediate', topic: 'cad', title: 'Details on the side or top of a cabinet',
    blurb: 'Draw a dimensioned detail on a cabinet’s Side or Top view, e.g. the bi-fold track, keep it with the cabinet code and print it on the cabinet sheets.',
    keywords: 'item cad side top view detail dimension cabinet sheet print bifold bi-fold track w2d/bf t2d/bf library code f7', steps: [
    { id: 'open', title: 'Side tab, CAD',
      body: 'Double-click a cabinet (e.g. a W2D/BF bi-fold) to open its edit window. Click the Side tab (or Top) and press F7, or click CAD next to Measure. Each tab has its own drawing: notes on the Side tab stay on the side view. The CAD panel shows where you are: Side = X from the cabinet’s back, Z up from its bottom; Top = X from the left, Y from the back.',
      canvas: true, done: (c, s) => ev(c, 'item_cad_on') > ev(s, 'item_cad_on') },
    { id: 'dim', title: 'Dimension it',
      body: 'Zoom in on what you want to show (the scroll wheel zooms). The dimension tools snap to the carcass panels, the doors and the bi-fold track’s outline, so a detail like "track 22.7 behind the door" picks up the real edges. Add text with the Text tool (T).',
      canvas: true, done: (c, s) => ev(c, 'item_cad_on') > ev(s, 'item_cad_on') },
    { id: 'library', title: 'Keep it with the cabinet code',
      body: 'Select the notes (Ctrl+A), then in the Item CAD bar click the cabinet code button (e.g. W2D/BF (this code)). Every cabinet of that code now draws them on its Side (or Top) view, at any size. Hide here, Detach, Edit and Remove work as on the Elevation tab.',
      canvas: true, done: (c, s) => ev(c, 'item_cad_moved') > ev(s, 'item_cad_moved') },
    { id: 'print', title: 'Print it',
      body: 'Reports → Room Reports… → Cabinet Sheets: each cabinet’s Front, Side and Plan views print their CAD notes (the CAD notes button at the top turns them off). The notes print at their paper size whatever the view’s scale.',
      canvas: true, done: c => c.report === 'cabinet_sheets' },
  ]},

  // Appended 2026-10-31 (raked / vaulted wall tops, walls.top_profile — RHK9999 BBQ wall).
  { id: 'raked_wall', level: 'intermediate', topic: 'room', title: 'Raked (vaulted) wall tops',
    blurb: 'Make a wall’s top slope, e.g. 2614 at one end rising to 3900, instead of one flat height.',
    keywords: 'raked vaulted sloped slope pitched cathedral ceiling wall top height profile gable', steps: [
    { id: 'select', title: 'Select the wall',
      body: 'In Plan, click the wall. Its panel opens on the right.',
      canvas: true, done: c => c.selected?.type === 'wall' },
    { id: 'profile', title: 'Type the raked top',
      body: 'In Raked top, type each point as distance from the wall start : height, with commas between, e.g. 0:2614, 5225:3900. The top runs straight between the points and stays flat past the first and last one, so that example rises from 2614 at the start to 3900 at 5225, then runs flat to the end. Press Enter. The wall’s Height becomes the highest point. Clear the box to make it flat again.',
      canvas: true, done: c => c.walls.some(w => (w.top_profile?.length ?? 0) >= 2) },
    { id: 'see', title: 'Check it',
      body: 'Click Elevation: the wall outline follows the slope, on the screen and on the printed elevations. Click 3D to see the wall cut to the same shape.',
      target: 'view-elevation', canvas: true, done: c => c.view === 'elevation' },
  ]},

  // Appended 2026-11-01 (z_cnc_tools T1 — Cabinet Vision tool fields + diagrams).
  { id: 'cnc_tool_fields', level: 'advanced', topic: 'production', title: 'Tool and drill machining settings',
    blurb: 'Spin direction, through-cut depth, drill depth to shoulder, the H length offset and auto-select, each with a diagram.',
    keywords: 'cnc tool drill router spin direction rotation clockwise anticlockwise through depth overshoot break through spoilboard shoulder tip point angle h register length offset g43 auto select tolerance pocket cabinet vision', steps: [
    { id: 'tools', title: 'Settings → CNC Tool Setup',
      body: 'Open Settings, then CNC Tool Setup, and click a tool to open it. Under Machining behaviour each setting has a diagram that redraws as you change it. Spin direction is for reference only. Through-cut extra depth is how far the tool goes into the spoilboard when it cuts parts out (leave it blank to use the machine setting). Length offset (H) shows the register the program will call; it comes from the tool number and can’t be typed. Auto-select: untick ball, V and shaker bits so they are never used to rout out a hole the drills can’t make.',
      done: (c, s) => ev(c, 'cnc_tools_view') > ev(s, 'cnc_tools_view') },
    { id: 'drills', title: 'Settings → Drill Library',
      body: 'Open Drill Library and click a drill. Through-hole extra depth is how far the bit goes past the board on a through hole. Depth measured to shoulder drills a blind hole deeper by the point length, so the full diameter reaches the depth (it uses the point angle). Auto-select picks this bit for any hole within ± the tolerance of its size; untick it and the bit is only used when a hole names it.',
      done: (c, s) => ev(c, 'cnc_drills_view') > ev(s, 'cnc_drills_view') },
  ]},

  // Appended 2026-11-01 (z_doorFace_module VJ cascade — VJ qty / spacing per job, room, cabinet, door).
  { id: 'vj_layout', level: 'intermediate', topic: 'cabinets', title: 'Spread VJ lines your way',
    blurb: 'Set how many VJ lines a door gets and how far apart, for the whole job, a room, a cabinet or one door.',
    keywords: 'vj v-joint v groove lines boards board spacing qty quantity count pitch edge gap direction vertical horizontal door profile spread', steps: [
    { id: 'job', title: 'Job or room default',
      body: 'Open Job Properties (or Room Properties) → Doors. Under VJ lines: type Spacing only for as many boards as fit, centred (the leftover goes to the two end boards). Type Qty only for that many lines with equal boards. Type both for that many lines at that spacing, centred. Edge gap keeps lines away from the door edges; Direction turns them vertical or horizontal. Blank = the door profile’s own (100 apart from the edge). Save.',
      done: (c, s) => ev(c, 'props_saved') > ev(s, 'props_saved') },
    { id: 'cabinet', title: 'One cabinet',
      body: 'Click a cabinet with VJ doors. In its panel on the right, VJ lines works the same way; blank boxes show what the room / job gives it in grey.',
      canvas: true, done: c => c.selected?.type === 'cabinet' },
    { id: 'door', title: 'One door',
      body: 'Double-click the cabinet, open the Face Grid tab and click a VJ door. VJ lines (this front) overrides just that door. Qty and spacing go together: a door with only Qty set gets equal boards even if the job set a spacing. The CNC, the elevation and the 3D all use the same lines. To line boards up across a pair of doors, use grain match.',
      canvas: true, done: (c, s) => ev(c, 'vj_layout_set') > ev(s, 'vj_layout_set') },
  ]},

  // Appended 2026-11-01 (z_cnc_tools T2 — tool-set steps to match Cabinet Vision; glass doors).
  { id: 'tool_set_steps', level: 'advanced', topic: 'production', title: 'Tool sets: shaker and glass doors',
    blurb: 'Build a tool set step by step like Cabinet Vision: own depth per step, square out corners, tool centre on the line, glass rebate band, cut right through.',
    keywords: 'tool set step shaker glass door rebate square off out corner clean up centre line v chamfer vj depth through cut ring band cabinet vision cnc', steps: [
    { id: 'shaker', title: 'Settings → CNC Tool Sets → Shaker Door',
      body: 'Open Settings, CNC Tool Sets and pick Shaker Door. It runs like the Cabinet Vision shaker: 1 the 40mm bit clears the panel (spiral out), 2 the 6mm runs one lap on the line, 3 square_off with the 2mm squares out just the four corners (0.4 deeper), 4 the V bit chamfers 1mm with its centre on the line. Click ▸ on a step to see its settings. Each step’s own Depth wins over the door profile’s depth.',
      done: (c, s) => ev(c, 'tool_sets_view') > ev(s, 'tool_sets_view') },
    { id: 'options', title: 'The step options',
      body: 'Tool on the line: edge inside the line (normal) or centre on it (V chamfer, VJ). square_off cleans the corner radius the step before it left; type a Clean-up radius to set it yourself. Ring width on a pocket clears only that band in from the edge. Offsets inset the step (negative grows it outward). A depth over the board thickness cuts right through. Each tool uses its own feed and rpm from CNC Tool Setup, unless the step has a Feed or Spindle override.',
      done: (c, s) => ev(c, 'tool_sets_view') > ev(s, 'tool_sets_view') },
    { id: 'glass', title: 'Glass doors',
      body: 'The Glass door profile (Settings → Doors) cuts everything from the back with the Glass Door tool set: a 15.9 × 6.35 rebate for 6mm glass, the rebate corners squared with the 6mm, then the opening cut right through. Glass-only sheets cut face down like any other sheet. A sheet with shaker or VJ doors as well gets the 6th face pair (program A then Z), so both faces are cut right.',
      done: (c, s) => ev(c, 'tool_sets_view') > ev(s, 'tool_sets_view') },
    { id: 'section', title: 'See it in section',
      body: 'Above the steps, Section through a sample door shows what the set does: the door edge on the left, the line 60 in, each step’s cut shaded in its colour with its tool drawn in place. Click ▸ on a step to draw its tool solid. Change Board to see a different thickness (a through cut follows it). The corner plan beside it shows the radius each step leaves in an inside corner, e.g. R20 → R3 → R1 for the shaker.',
      done: (c, s) => ev(c, 'tool_sets_view') > ev(s, 'tool_sets_view') },
    { id: 'glass_order', title: 'Order the glass',
      body: 'A tool set with a Glass thickness (Glass Door: 6mm, 1.5 clearance each side) marks its doors as glass doors. Reports → Glass Order lists the glass to order — panes grouped by size and thickness with their cabinets — then each room’s glass doors with door, opening and glass sizes. Glass = opening + the rebate both sides − 2 × clearance. Print it for the glazier.',
      canvas: true, done: c => c.report === 'glass_order' },
  ]},

  // Appended 2026-11-01 (per-front door profile override — glass in any material).
  { id: 'glass_any_material', level: 'intermediate', topic: 'cabinets', title: 'Glass doors in Laminex, Polytec or any material',
    blurb: 'Keep the door’s own style (material, colour, tape) and switch just its machining to Glass.',
    keywords: 'glass door laminex polytec melamine profile override face grid shaker vj material colour rebate', steps: [
    { id: 'open', title: 'Open the door',
      body: 'Double-click the cabinet, open the Face Grid tab and click the door you want glass in.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'profile', title: 'Profile → Glass',
      body: 'Under Door style, set Profile to Glass. The door keeps its style’s board, colour and edge tape (Laminex, Polytec, 2pac…) and gets the glass machining from the back: rebate, squared corners, opening cut through. Click Same on every door of this cabinet to do the pair. Blank = the style’s own profile. The glass size goes on Reports → Glass Order. Board doors: the routed opening and rebate are bare board — edge or paint them by hand.',
      canvas: true, done: (c, s) => ev(c, 'door_profile_set') > ev(s, 'door_profile_set') },
  ]},

  // Appended 2026-11-01 (z_handles D23 "No handle" + per-drawer Box raise).
  { id: 'no_handle', level: 'intermediate', topic: 'cabinets', title: 'A front with no handle',
    blurb: 'For a front opened from underneath or behind: no grip, no finger gap, no holes.',
    keywords: 'no handle handleless finger pull grip open from underneath desk drawer face grid', steps: [
    { id: 'open', title: 'Open the front',
      body: 'Double-click the cabinet, open the Face Grid tab and click the drawer front or door.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'none', title: 'Handle → No handle',
      body: 'Under Handle pick No handle. That front gets no grip, no finger gap and no handle holes, and nothing goes on the hardware list for it. The cabinet’s other fronts keep the schedule handle. Pick “— schedule —” to put the handle back.',
      canvas: true, done: (c, s) => ev(c, 'no_handle_set') > ev(s, 'no_handle_set') },
  ]},

  { id: 'drawer_box_raise', level: 'intermediate', topic: 'cabinets', title: 'Raise or drop one drawer box',
    blurb: 'Move one drawer’s runners and box up or down, e.g. down 16.5 when the cabinet has no bottom.',
    keywords: 'drawer box raise drop lower runner height no bottom carcass removed face grid', steps: [
    { id: 'open', title: 'Open the drawer',
      body: 'Double-click the cabinet, open the Face Grid tab and click the drawer front.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'raise', title: 'Box raise',
      body: 'Under Runner, type into Box raise (mm) and press Enter: + lifts, − drops. The runners, the box and the front-fixing holes all move together, so the front still lines up. A drop can take the box below the cabinet floor, which is meant for a cabinet whose bottom you have removed (−16.5 for a 16.5 bottom). A raise uses up front height, so a taller box may stop fitting (see the Errors tab). Clear the box to go back to 0.',
      canvas: true, done: (c, s) => ev(c, 'box_raise_set') > ev(s, 'box_raise_set') },
  ]},

  // Appended 2026-11-01 (z_faced_doors — mirror doors).
  { id: 'faced_doors', level: 'intermediate', topic: 'cabinets', title: 'Mirror doors (faced doors)',
    blurb: 'A Whiteboard door cut on the CNC with a bought-in 4mm mirror stuck on its face.',
    keywords: 'mirror door glass facing faced whiteboard bathroom linen bought in glazier glass order', steps: [
    { id: 'blank', title: 'The faced blank',
      body: 'Go to Library → Doors → Blanks and open “16mm Whiteboard + 4mm Mirror”. Under Facing (bought in) it has a name (4mm Mirror) and a thickness (4). Any blank with a facing thickness is a faced door: the board is cut on the CNC as normal, and the facing is ordered cut to the same size and stuck on its face. The front counts board + facing, so a 600 overall cupboard with mirror doors is a 577.5 carcass (16.5 + 4 + 2 buffer).',
      done: c => c.path.startsWith('/library/doors') },
    { id: 'use', title: 'Put mirror doors on a room',
      body: 'Open the room, then Room → Doors and set the Tall (or Base / Wall) style to “Mirror Door”. The doors show a mirror face in 3D, the door part gets the comment “4MM MIRROR FACED - stick on after” in the optimiser, and every mirror is listed with its size on Reports → Glass Order (Type = 4mm Mirror) for the glazier.',
      canvas: true, done: c => !!c.report?.includes('glass') },
  ]},

  // Appended 2026-11-01 (shop drawings: scale per sheet + drag on the page).
  { id: 'shop_sheet_scale_move', level: 'intermediate', topic: 'reports', title: 'Shop drawings: scale per sheet, move a drawing',
    blurb: 'Give one sheet its own scale and drag a drawing to where you want it on the page.',
    keywords: 'shop drawings scale per sheet page 1:25 1:50 move drag position centre layout plan elevation', steps: [
    { id: 'open', title: 'Production → Shop Drawings…',
      body: 'Open the room’s Shop Drawings. The scale at the top is the package scale: every sheet uses it unless you change that sheet.',
      target: 'menu-Production', canvas: true, done: c => c.report === 'shop_drawings' },
    { id: 'scale', title: 'Pick a scale for one sheet',
      body: 'In the Sheets row each sheet has a small scale box beside its name. Pick 1:25 (or any scale) on a big wall: only that page changes, and its heading and title block show its own scale. Pick the first option (the package scale) to put it back. The Download button says “mixed scales” when they differ.',
      canvas: true, done: c => c.report === 'shop_drawings' },
    { id: 'move', title: 'Drag the drawing on the page',
      body: 'Drag a drawing in the page preview to move it, e.g. to make room for notes. The PDF prints it exactly there. Double-click it to put it back in the middle. Drag it past the page edge and it gets an amber outline and is named in the warning. Scales and positions are remembered for the room on this computer.',
      canvas: true, done: (c, s) => ev(c, 'shop_pdf') > ev(s, 'shop_pdf') },
  ]},

  // Appended 2026-11-01 (door / drawer front routes in 3D).
  { id: 'front_routes_3d', level: 'intermediate', topic: 'reports', title: 'See door routes in 3D and the prints',
    blurb: 'Routes and pockets drawn on a door show cut into it in 3D, the colour render and the shop-drawing 3D.',
    keywords: 'door route routes pocket groove drawer front 3d render shop drawings profile shaker part editor front routes layer', steps: [
    { id: 'draw', title: 'Draw a route on a door',
      body: 'Open a cabinet, double-click a door or drawer front to open it in the Part Editor, and draw a pocket / route or a groove on its front face.',
      canvas: true, done: c => !!c.selected },
    { id: 'see', title: 'Look at it in 3D',
      body: 'Switch to 3D: the route is cut into the front. Its door style’s profile (shaker frame, V-grooves) shows as lines on the face too. If you can’t see the cuts, open Layers and tick Front routes (Fronts group) for 3D. It’s separate from Drilling / machining, so you get the routes without every hinge and joint bore.',
      canvas: true, done: c => c.view === '3d' },
    { id: 'print', title: 'Print it',
      body: 'Reports → 3D Colour Render and the Shop Drawings 3D sheets draw the same cuts and door profile lines. The shop drawings use their own 3D layer set, so Front routes needs to be on there too (it is unless a set turns it off).',
      canvas: true, done: c => c.report === 'shop_drawings' || c.report === 'render_3d' },
  ]},

  // Appended 2026-11-01 (Save As on every Download).
  { id: 'save_as_downloads', level: 'basics', topic: 'reports', title: 'Choose where a download is saved',
    blurb: 'Download opens a Save As window so PDFs and CNC files go straight to the job folder.',
    keywords: 'download save as folder file explorer location where pdf gcode nc labels cut sheets job folder', steps: [
    { id: 'one', title: 'Download one report',
      body: 'Open Reports → Shop Drawings (or any report) and click Download. A Save As window opens straight away with the file name filled in: pick the folder (e.g. the job folder), rename it if you like, and click Save. The PDF is then built and saved there. Cancel saves nothing. The window opens in the folder you used last time.',
      canvas: true, done: (c, s) => ev(c, 'shop_pdf') > ev(s, 'shop_pdf') },
    { id: 'many', title: 'Several rooms or files at once',
      body: 'Job Reports → Download N rooms: with One PDF ticked you get one Save As; without it you pick a folder once and every room’s PDF goes into it. The optimiser’s Download all G-code works the same way (one folder for all the NC files + the run file). This needs Chrome or Edge; other browsers download to Downloads as before.',
      canvas: true, done: c => c.report === 'shop_drawings' },
  ]},

  // Appended 2026-11-01 (set back SQ edge finger pull, z_handles D24).
  { id: 'setback_finger_pull', level: 'intermediate', topic: 'cabinets', title: 'Set back SQ edge finger pull',
    blurb: 'Square-edged fronts with the backing rail set back so fingers reach behind the front.',
    keywords: 'set back setback square edge finger pull rail sharknose lx pt colour handle schedule backing rail base', steps: [
    { id: 'schedule', title: 'Pick the schedule',
      body: 'Room (or Job) Properties → Handles: pick “Set Back SQ Edge Finger Pull”. Every front in the room gets a finger gap with a square top edge (no bevel). One front can be changed on its own in Face Grid → Handle. Then switch to 3D to see the rails.',
      canvas: true, done: c => c.view === '3d' },
    { id: 'rail', title: 'What gets made',
      body: 'Behind each gap: a rail 10 taller than a sharknose rail, set 16.5 back from the gable front, plus a flat base piece in front of it that closes the pocket. Both sit in one notch through the gables. An on-edge front rail behind the top one is pushed back and cut down to 50. Change the 16.5 / 10 / 50 in the Finger Pull Rails rules.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-11-02 (Reports Print button + print presets).
  { id: 'report_print_presets', level: 'basics', topic: 'reports', title: 'Print reports and use print presets',
    blurb: 'Send shop drawings and the other drawing reports straight to the printer, and set paper, scale and layer sets in one click.',
    keywords: 'print printer printing preset presets paper size scale layer set shop drawings plan elevation benchtop quote cabinet sheets 3d render page per room', steps: [
    { id: 'open', title: 'Open a drawing report',
      body: 'Click Reports → Room Reports… and pick Shop Drawings (Plan View, Benchtop Quote, Elevation Views, Cabinet Sheets and 3D Colour Render work the same).',
      target: 'menu-Reports', canvas: true, done: c => c.report === 'shop_drawings' },
    { id: 'preset', title: 'Pick a print preset',
      body: 'The Print presets row under the toolbar lists the presets for this report. Click one to set its paper size, scale and layer sets (Plan / Elevations / 3D on shop drawings) together; the one in use is highlighted. Hover a preset to see what it sets. + Save current saves what the report is set to now under a name; × deletes one. Presets are shared by the whole shop. Hardware Pick List and Takeoff presets set Page per room.',
      canvas: true, done: c => c.report !== null },
    { id: 'print', title: 'Print it',
      body: 'Click Print next to Download PDF. It builds the same PDF and opens the print dialog instead of saving a file. In Job Reports, Print N rooms puts every ticked room into one print job.',
      canvas: true, done: (c, s) => ev(c, 'report_print') > ev(s, 'report_print') },
  ]},

  // Appended 2026-11-02 (nib walls, z_nib_wall N1).
  { id: 'nib_wall', level: 'intermediate', topic: 'room', title: 'Nib walls',
    blurb: 'A short wall stub off a main wall, e.g. a divider between talls and a vanity recess, shown on that wall’s elevation.',
    keywords: 'nib wall stub divider partition recess alcove pier elevation wall type', steps: [
    { id: 'draw', title: 'Draw the stub',
      body: 'Press F2 and draw a short wall starting ON the main wall’s inside face and going straight out into the room (e.g. 500 long). Its start must sit on the face line.',
      target: 'mode-draw_wall|tool-wall', canvas: true, done: c => c.mode === 'draw_wall' },
    { id: 'type', title: 'Make it a nib',
      body: 'Select the new wall and set Type → Nib in the Wall panel. It is drawn 90 thick centred on its line, is left out of the room outline, and a cabinet butted against it treats it as a wall (fillers, scribes).',
      canvas: true, done: c => c.walls.some(w => w.wall_type === 'nib') },
    { id: 'elev', title: 'See it on the elevation',
      body: 'Switch to Elevation and pick the main wall. The nib shows as a hatched cut strip at its spot, full height, with the cabinets either side on the same view. A nib has no elevation tab of its own.',
      target: 'view-elevation', canvas: true, done: c => c.view === 'elevation' && c.walls.some(w => w.wall_type === 'nib') },
  ]},

  // Appended 2026-11-02 (front-to-back hanging rail, RHK6581 Bed 2).
  { id: 'hanging_rail_depth', level: 'intermediate', topic: 'cabinets', title: 'Run a hanging rail front to back',
    blurb: 'For a shallow robe: the rail runs from the back to the front instead of side to side.',
    keywords: 'hanging rail front to back shallow robe wardrobe oval depth end on accessory internals', steps: [
    { id: 'open', title: 'Open the cabinet',
      body: 'Double-click the robe cupboard, go to the internals and click its hanging rail (or add one with Add → Hanging rail).',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'tick', title: 'Tick Front to back',
      body: 'Tick Front to back (fit by hand). The rail turns to run from the back to the front, centred across the opening, 20 off the back and 20 off the front (change Off back / front). It has no supports and no drilling: you fit it and drill the holes by hand. The hardware list takes its length front to back.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-11-02 (z_rangehood R4 — part cut-outs).
  { id: 'part_cutouts', level: 'intermediate', topic: 'cabinets', title: 'Cut a hole or notch in a part',
    blurb: 'A rangehood hole, a plumbing notch or a power point cut-out, cut on the CNC.',
    keywords: 'cut out cutout hole notch rangehood flue plumbing pipe power point pocket shaped part bottom top shelf under panel', steps: [
    { id: 'open', title: 'Pick the part',
      body: 'Double-click the cabinet, go to the 3D tab and click the part: the bottom, the top, a rail, a shelf, or a flat added part such as an under panel. A Cut-outs box shows under the part’s details. Other parts (gables, backs, doors) don’t take cut-outs yet.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'add', title: '+ Hole or + Notch',
      body: 'A hole is cut inside the part: rectangle, rounded (Radius) or circle, through, or a pocket if you give it a Depth. A notch opens to an edge (pick back / front / left / right) and changes the part’s shape. Shelves take notches only. Type W × D, then where it sits: X from left / centre / right and Y from front / centre / back, plus an offset. Any field takes a formula, e.g. cab.w - 100. The picture shows the part from above, front at the bottom; anything that can’t be cut shows a ⚠ line and is left off.',
      canvas: true, done: (c, s) => ev(c, 'cutout_set') > ev(s, 'cutout_set') },
    { id: 'check', title: 'Check it',
      body: 'The 3D view shows the cut once it saves. The optimiser nests the part as a shaped part and cuts the hole or notch. A cut-out goes with the cabinet when you copy it or Save it to the library.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-11-02 (per-front colour, RHK6478 Laundry).
  { id: 'front_colour', level: 'intermediate', topic: 'cabinets', title: 'Give one cabinet a different door colour',
    blurb: 'E.g. a Chalk vanity drawer in a room of 2pac bases, or 2pac doors on a wall unit among Chalk overheads.',
    keywords: 'door colour style front drawer front different colour mixed finish per door override face grid', steps: [
    { id: 'open', title: 'Pick the front',
      body: 'Double-click the cabinet, open the Face Grid tab and click the door, drawer front or false panel.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'style', title: 'Door style, then Colour',
      body: 'Set Door style to the range you want (e.g. Laminex 16mm Colour). A Colour box shows under it with that range’s colours: pick one. Left on “the style’s default”, the front takes the style’s own default colour, not the room’s colour (that belongs to the room’s range). Panels, fillers and kicks still follow the room colour: change those parts’ board by hand if they need to match.',
      canvas: true, done: c => c.cabinets.some(cab => ((cab.face_grid as { zones?: { door_colour_id?: string | null }[] } | null)?.zones ?? []).some(z => !!z.door_colour_id)) },
  ]},

  // Appended 2026-11-02 (z_bulkhead B9 part-width bottom return, RHK6581 WIR).
  { id: 'bulkhead_soffit_part', level: 'intermediate', topic: 'cabinets', title: 'Close the underside of a bulkhead over a doorway',
    blurb: 'A bottom return (soffit) under just part of a bulkhead, e.g. the open space over a door.',
    keywords: 'bulkhead bottom return soffit underside doorway door opening part width from to', steps: [
    { id: 'on', title: 'Tick Bottom return',
      body: 'Select the bulkhead. In the Bulkhead section tick Bottom return. On its own it runs the full width.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.bulkhead?.bottom?.on) },
    { id: 'span', title: 'Set Bottom from / to',
      body: 'Type Bottom from / to in mm from the bulkhead’s left end, e.g. 0 and 1170 to cover a doorway and run 100 onto the cupboard past it. It is butted behind the fascia, and its ends are taped.',
      canvas: true, done: c => c.cabinets.some(cab => cab.bulkhead?.bottom?.to != null || cab.bulkhead?.bottom?.from != null) },
  ]},

  // Appended 2026-11-02 (Bottom type: full / rails / none).
  { id: 'bottom_type', level: 'basics', topic: 'cabinets', title: 'Rails or no bottom instead of a bottom panel',
    blurb: 'Swap a cabinet’s bottom panel for front + back rails, or leave the bottom out.',
    keywords: 'bottom type rails no bottom open bottom panel base rail carcass', steps: [
    { id: 'pick', title: 'Set Bottom Type',
      body: 'Select the cabinet. Under Top Type there is Bottom Type: Full bottom, Rails or No bottom. Inherit follows the construction method (Full bottom unless the method or the Job / Room rules say otherwise). It is the same box in the Cabinet Edit sidebar, and it goes with the cabinet when you Save it to the library.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.bottom_type) },
    { id: 'check', title: 'Check it',
      body: 'Rails are two flat rails in the bottom’s place, Rail Depth deep (the same RD as the top rails): the front one flush with the front, taped like the bottom, the back one at the back. They take the bottom’s joints into the gables. No bottom leaves the gables running down to the floor line. The back and the shelves don’t move.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-11-02 (kick face follows the cabinet colour).
  { id: 'kick_colour', level: 'basics', topic: 'materials', title: 'Kick colour',
    blurb: 'A kick takes the colour of the cabinet it sits under, unless you pick a kick colour.',
    keywords: 'kick toekick plinth colour face board match cabinet front room job override', steps: [
    { id: 'auto', title: 'It follows the cabinet',
      body: 'With no kick colour picked, every kick (and a joined KICK run) is made from the same board as the fronts of the cabinet it sits under, e.g. 2pac cabinets get a 2pac kick.',
      canvas: true, done: c => c.cabinets.length > 0 },
    { id: 'set', title: 'Pick a different colour',
      body: 'To change it, set the kick face for the whole job (Job → Cabinet Standards → materials), one room (Room → materials) or one cabinet (its kick face override). A colour picked at any of those levels wins over the cabinet colour. If the drawings name a kick colour, set it before the room is drawn.',
      canvas: true, done: c => c.cabinets.length > 0 },
  ]},

  // Appended 2026-11-03 (z_dividers V6: Divider material role, RHK6542 study).
  { id: 'divider_material', level: 'intermediate', topic: 'materials', title: 'Dividers in a different board',
    blurb: 'Make the upright dividers from their own board, e.g. 16 dividers in a 33 open shelf unit.',
    keywords: 'divider dividers upright partition board material thickness 16 33 open shelves shelf unit room job', steps: [
    { id: 'set', title: 'Pick a Divider board',
      body: 'Open Room → materials (or Job → Cabinet Standards → materials for the whole job). The Divider row sits under Shelf, one pick per class (Base / Wall / Tall). Blank = the dividers stay the carcass board (the Exposed board on open interiors), as before.',
      canvas: true, done: c => c.cabinets.length > 0 },
    { id: 'check', title: 'Check the bays',
      body: 'Every upright divider in that room / class is now that board and thickness. The bays either side get wider by the difference, so equal bays stay equal. Top, bottom, gables and shelves keep their own boards.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},
  // Appended 2026-11-03 (drawer back → bottom screw holes, z_drawer_back_screws).
  { id: 'drawer_back_screws', level: 'advanced', topic: 'production', title: 'Drawer back screw holes',
    blurb: 'Screw holes through a drawer back into the edge of the bottom, set on the drawer box method.',
    keywords: 'drawer box back bottom screw fixing holes joint dragon pro method drill', steps: [
    { id: 'set', title: 'Pick the joint on the method',
      body: 'Library → Drawer Boxes, open a method (e.g. DTC Dragon Pro) and under Back → Bottom Holes pick a Back Fixing Joint. Drawer Back Screw is set on both Dragon Pro methods: 5 mm holes through the back, level with the middle of the bottom’s edge.',
      done: () => true },
    { id: 'count', title: 'How many holes',
      body: 'It goes by the width of the back: up to 400 no hole, over 400 to 700 one hole in the middle, over 700 to 1000 two, over 1000 three. They are spread evenly across the back, worked from the centre out. To change the rule, edit the joint’s qty in Library → Joints.',
      done: () => true },
    { id: 'see', title: 'Check them',
      body: 'Re-save the room so its drawers pick up the joint, then open a drawer back in the Part Editor or run the optimiser. The holes drill from the back face of the drawer back.',
      canvas: true, done: c => c.cabinets.length > 0 },
  ]},

  // Appended 2026-11-03 (z_kick_join KS1: set kick seams — face / sub front split, back mirrored).
  { id: 'kick_seams', level: 'intermediate', topic: 'cabinets', title: 'Split a long joined kick',
    blurb: 'Cut a joined kick over a sheet length into pieces: the face on a cabinet joint, the sub front in round lengths, the back staggered.',
    keywords: 'kick split seam join long kick 2400 sheet length sub front back stagger toe kick joined run JOIN pieces', steps: [
    { id: 'open', title: 'Open Kick split',
      body: 'Join the kicks in the run first (right-click a cabinet › Join kicks in run). Then right-click the KICK n assembly › Kick split….',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.is_kick_assembly) },
    { id: 'seams', title: 'Set seams',
      body: 'Pick Set seams. Face split at fills in seams on cabinet joints, so the face seams line up with the doors and panels above (click a joint chip to use just that one). On a grained face with vertical grain the face pieces can be no longer than the sheet width (1200): “1200 lengths” cuts full 1200 pieces with the remainder last, “joints ≤1200” puts the seams on the fewest cabinet joints that keep every piece within 1200. Sub front split at fills in round lengths (2400, then the rest). The back is the sub front mirrored, so its long piece starts at the other end and the joints stagger. The lines underneath show the pieces. Save.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.is_kick_assembly) },
    { id: 'check', title: 'JOIN on the pieces',
      body: 'The spreaders stay where they are, the split only cuts the boards. Each split face / sub front / back is named with JOIN (Parts tab, cut list, optimiser labels) so the shop knows to join it. A piece longer than the sheet shows in the optimiser as too large for any sheet: change the seams if you see that.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-11-03 (z_bulkhead B10: bottom return mitred to the fascia).
  { id: 'bulkhead_bottom_mitre', level: 'intermediate', topic: 'cabinets', title: 'Mitre a bulkhead bottom return',
    blurb: 'Close the underside of a bulkhead with a bottom return mitred 45° to the fascia — shown in 3D and noted on the cut list.',
    keywords: 'bulkhead bottom return mitre 45 fascia under panel soffit edge comment BH', steps: [
    { id: 'on', title: 'Tick the bottom return',
      body: 'Select the bulkhead (BH). In the bulkhead section tick Bottom and leave its joint on Mitre (or right-click › Bulkhead). A full-width bottom return mitres to the fascia; a part-width one (Bottom from / to) is always butted behind it.',
      canvas: true, done: c => c.cabinets.some(cab => !!(cab.bulkhead?.bottom?.on && cab.bulkhead.bottom.joint === 'mitre')) },
    { id: 'check', title: 'See the mitre',
      body: 'Open the bulkhead (double-click) and look at the 3D: the fascia\'s bottom edge and the bottom return\'s front edge are cut at 45° and meet on the corner. Both parts are listed at their full blank and carry a comment — "MITRE 45° bottom edge to bottom return" on the fascia, "MITRE 45° front edge to fascia" on the bottom return — in the Parts tab, cut list and optimiser labels, so the shop mitres them on the saw.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-11-04 (z_rangehood R8: the WRH undermount rangehood cabinet).
  { id: 'rangehood_cabinet', level: 'intermediate', topic: 'cabinets', title: 'Draw an undermount rangehood cabinet',
    blurb: 'A WRH overhead with the rangehood hole through its bottom and the under panel, a notched shelf and a flue box.',
    keywords: 'rangehood range hood undermount WRH flue duct hole cut out shelf notch under panel WUP overhead wall appliance', steps: [
    { id: 'place', title: 'Place a WRH',
      body: 'Place a cabinet (F3) and pick WRH from Wall › Appliances. It is a pair-of-doors overhead with one fixed shelf. The shelf sits 350 up from the cabinet underside, a 200 × 250 flue notch is cut from the back of the shelf and the top, and a flue box (two sides and a front in carcass board, taped on the front edges) stands on the shelf up to the top. 5mm Dynamic Holes screw it through the shelf and the top.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.rangehood) },
    { id: 'size', title: 'Set the hole size',
      body: 'Select it. In the Rangehood section of the cabinet panel, type the hole Width and Depth from the rangehood’s cut-out spec. Until you do, the cabinet warns and no hole is cut. Back from front, Off centre and Corner radius place it. The flue width, depth and shelf height can be changed here too.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.rangehood?.hole?.w && !!cab.rangehood?.hole?.d) },
    { id: 'panel', title: 'Add the under panel',
      body: 'Shift-click the overheads in the run, including the WRH, then right-click one › Add under panel. The WUP goes under them, the doors drop over its front edge, and it gets the same hole, lined up under the cabinet. Move or resize the WRH and the panel’s hole follows. Shelf height is measured from the underside of the under panel.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.rule_overrides?.UNDER_PANEL) },
    { id: 'check', title: 'Check it in 3D',
      body: 'Double-click the WRH and look at the 3D tab: the hole in the bottom, the notched shelf and top, and the flue box. The added holes and notches don’t list in the part’s Cut-outs box; change them in the Rangehood section. To keep a tuned one (e.g. sized for a particular rangehood), right-click › Save to library.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-11-04 (z_benchtop_builder: waterfall skirt, RHK6478 island).
  { id: 'waterfall_skirt', level: 'intermediate', topic: 'benchtops', title: 'Add a curved stone skirt to a waterfall',
    blurb: 'A stone piece flush with the apron at one end of a waterfall leg, curving down to the floor.',
    keywords: 'waterfall skirt curve curved stone fascia apron island seating back sweep ellipse leg', steps: [
    { id: 'on', title: 'Tick Skirt on the waterfall edge',
      body: 'Select the top and find its waterfall row in the benchtop panel (or Edit edges… and click the waterfall edge). Tick Skirt and pick which edge it runs along, e.g. the back apron on the seating side. The skirt is the top’s thickness, flush with that apron’s face, from the floor up to the apron underside, starting at the waterfall corner. It replaces that end’s return.',
      canvas: true, done: c => c.benchtops.some(b => b.segments.some(s => !!s.edge?.waterfall_skirt)) },
    { id: 'size', title: 'Set the curve',
      body: 'Foot is where the curve meets the floor and Reach is where it meets the apron underside, both measured from the waterfall’s outer face. The curve is a quarter-ellipse: upright at the floor, flat at the apron. Look at that side’s elevation and the 3D. The Benchtop Supply report lists the skirt as a shaped stone piece with its area.',
      canvas: true, done: c => c.benchtops.some(b => b.segments.some(s => !!s.edge?.waterfall_skirt && s.edge.waterfall_skirt.reach_mm !== 2100)) },
  ]},

  // Appended 2026-11-04 (z_CAD_tool: sums in CAD number fields).
  { id: 'cad_sums', level: 'basics', topic: 'cad', title: 'Type sums into CAD fields',
    blurb: 'Every CAD number field takes a sum, e.g. 200+100 or 1200/2.',
    keywords: 'cad calc calculator sum maths math add subtract plus minus formula arithmetic length angle typed field', steps: [
    { id: 'open', title: 'Turn on CAD mode',
      body: 'Press F7, or click CAD in the left sidebar.',
      target: 'tool-cad', canvas: true, done: c => c.mode === 'cad' },
    { id: 'line', title: 'Draw a line with a sum for its length',
      body: 'Pick Line (L) and click a start point. In the Length field in the CAD panel, type a sum like 600+450 (shown as = 1050 next to the field) and press Enter to place it. + - * / and brackets all work, e.g. (900-18*2)/2.',
      canvas: true, done: (c, s) => c.annotations.filter(a => a.kind === 'line').length > s.annotations.filter(a => a.kind === 'line').length },
    { id: 'edit', title: 'Use a sum to edit it',
      body: 'Select the line and change a point’s X or Y in the panel to something like 1200+50. It works the same in the Move to fields, text size and line weight in the ribbon, and dimension offsets in the Layer Manager. A plain number applies as you type; a sum applies on Enter or when you click away. Arrow keys still step the value up and down.',
      canvas: true, done: c => c.annotSelected > 0 },
  ]},

  // Appended 2026-11-04 (z_CAD_tool LW1: line weights on screen + finer pens).
  { id: 'cad_lwt', level: 'basics', topic: 'cad', title: 'Thin CAD lines for fine detail (LWT)',
    blurb: 'Show CAD lines as thin hairlines on screen while drawing small detail. Prints keep their weights.',
    keywords: 'cad lwt line weight lineweight thin thick hairline pen 0.13 0.09 0.05 fine detail zoom', steps: [
    { id: 'open', title: 'Turn on CAD mode',
      body: 'Press F7, or click CAD in the left sidebar.',
      target: 'tool-cad', canvas: true, done: c => c.mode === 'cad' },
    { id: 'lwt', title: 'Switch LWT off',
      body: 'Click LWT next to Snap in the CAD tools. When it is yellow, lines show as thick as they print (a 0.18 line at 1:20 is 3.6 mm wide in the drawing, so it swamps a 3 mm shadowline when you zoom in). Off, every CAD line draws as a thin hairline however far you zoom. Reports, PDFs and shop drawings always print the real weights. Click LWT again to check how it will print.',
      canvas: true, done: c => c.mode === 'cad' },
    { id: 'pen', title: 'Pick a finer pen if the print needs it',
      body: 'Select a line and open Line weight in the CAD tools: 0.05, 0.09 and 0.13 are there as well as 0.18 and up. These do print thinner.',
      canvas: true, done: c => c.annotSelected > 0 },
  ]},

  // Appended 2026-11-06 (z_CAD_tool CM1: centre marks).
  { id: 'cad_centres', level: 'basics', topic: 'cad', title: 'Centre marks on CAD objects',
    blurb: 'In CAD mode every circle, arc, box, ellipse, cloud and closed shape shows a small + at its centre. Click it to type where the centre goes.',
    keywords: 'cad centre center mark marks point cross circle arc box ellipse snap middle move position x y rectangle', steps: [
    { id: 'open', title: 'Turn on CAD mode',
      body: 'Press F7, or click CAD in the left sidebar. In the cabinet editor, open the Elevation tab and turn on CAD. Each object with a centre shows a faint blue + there; select one and its + gets bigger.',
      target: 'tool-cad', canvas: true, done: c => c.mode === 'cad' },
    { id: 'move', title: 'Move a shape by its centre',
      body: 'Click the + in the middle of a box (or ellipse, circle, cloud, closed shape). It selects and the cursor lands in Centre X in the CAD panel: type the new X (sums work, e.g. 1200+300), Tab to Y, type it and press Enter. The shape moves so its centre sits there. Dragging the + moves the shape by its centre, snapping as it goes.',
      canvas: true, done: c => c.annotSelected > 0 },
    { id: 'snap', title: 'Snap to it',
      body: 'With Snap on (and Centres ticked in the Snap ▾ menu), draw a line and move near a + : a round snap marker shows and the point locks to the centre. The marks only show on screen; they never print.',
      canvas: true, done: (c, s) => c.annotations.length > s.annotations.length },
  ]},

  // Appended 2026-11-08 (z_CAD_tool SK1: freehand sketch).
  { id: 'cad_sketch', level: 'basics', topic: 'cad', title: 'Sketch freehand (P)',
    blurb: 'Draw a freehand line by hand - press, drag, let go.',
    keywords: 'cad sketch freehand free hand draw pencil pen scribble markup p', steps: [
    { id: 'open', title: 'Turn on CAD mode',
      body: 'Press F7, or click CAD in the left sidebar (or turn on CAD in the cabinet editor).',
      target: 'tool-cad', canvas: true, done: c => c.mode === 'cad' },
    { id: 'draw', title: 'Draw a sketch',
      body: 'Pick Sketch (the squiggle, or press P). Press the mouse down, draw, and let go. The stroke is smoothed down to the points it needs and saved as a line, so it prints and takes the colour, weight, dash and CAD layer you pick, like any other line. Snaps are off while sketching.',
      canvas: true, done: c => c.annotations.some(a => a.kind === 'line' && !!(a.geom as { freehand?: boolean }).freehand) },
    { id: 'move', title: 'Move or restyle it',
      body: 'Pick Select (S) and click the sketch. Drag it to move it, or change its colour and weight in the CAD tools. Delete removes it. Sketches have no point grips: draw it again if the shape is wrong.',
      canvas: true, done: c => c.annotSelected > 0 },
  ]},

  // Appended 2026-11-08 (z_CAD_tool CC1: shop custom colours).
  { id: 'cad_custom_colours', level: 'basics', topic: 'cad', title: 'Save your own CAD colours',
    blurb: 'Keep the colours you use (a Resene shade, a site-measure colour) as swatches for the whole shop.',
    keywords: 'cad colour color custom swatch palette hex code save own resene', steps: [
    { id: 'open', title: 'Turn on CAD mode',
      body: 'Press F7, or click CAD in the left sidebar (or turn on CAD in the cabinet editor).',
      target: 'tool-cad', canvas: true, done: c => c.mode === 'cad' },
    { id: 'pick', title: 'Pick or type a colour',
      body: 'In the Colour group, click the big swatch to open the colour chart and click a colour (More… opens the full picker), or type a code like #0891b2 in the code box and press Enter.',
      target: 'cad-colour', canvas: true, done: (c, s) => ev(c, 'annot_style') > ev(s, 'annot_style') },
    { id: 'save', title: 'Save it',
      body: 'Click + to save the current colour. It joins the swatches for everyone in the shop, on every PC and phone. Click a saved swatch to use it; right-click it to remove it. Saving needs an admin login.',
      target: 'cad-colour', canvas: true, done: (c, s) => ev(c, 'cad_colour_saved') > ev(s, 'cad_colour_saved') },
  ]},

  // Appended 2026-11-08 (z_CAD_tool UR1: Undo / Redo buttons for pen / touch).
  { id: 'cad_undo_redo', level: 'start', topic: 'cad', title: 'Undo and redo in CAD',
    blurb: 'Take back the last stroke or change with the Undo button - handy with a pen, where there is no keyboard.',
    keywords: 'cad undo redo back ctrl z y pen stylus touch mistake sketch', steps: [
    { id: 'open', title: 'Turn on CAD mode',
      body: 'Press F7, or click CAD in the left sidebar (or turn on CAD in the cabinet editor).',
      target: 'tool-cad', canvas: true, done: c => c.mode === 'cad' },
    { id: 'draw', title: 'Draw something',
      body: 'Draw a line or a freehand sketch (P).',
      canvas: true, done: (c, s) => c.annotations.length > s.annotations.length },
    { id: 'undo', title: 'Undo it',
      body: 'Tap Undo at the top of the CAD tools. It takes back the last change, one step per tap - the same as Ctrl+Z.',
      target: 'cad-undo', canvas: true, done: (c, s) => ev(c, 'cad_undo') > ev(s, 'cad_undo') },
    { id: 'redo', title: 'Redo it',
      body: 'Tap Redo to put it back (Ctrl+Y). Undo covers the whole room - walls and cabinets too - not just CAD.',
      target: 'cad-undo', canvas: true, done: (c, s) => ev(c, 'cad_redo') > ev(s, 'cad_redo') },
    { id: 'delete', title: 'Delete with the button',
      body: 'Pick Select (S), tap a CAD item (or drag a box round several), then tap Delete next to Redo. Same as the Delete key; Undo brings it back.',
      target: 'cad-delete', canvas: true, done: (c, s) => ev(c, 'cad_delete') > ev(s, 'cad_delete') },
  ]},

  // Appended 2026-11-08 (z_CAD_tool NG1: arrow-key nudge).
  { id: 'cad_nudge', level: 'basics', topic: 'cad', title: 'Nudge CAD with the arrow keys',
    blurb: 'Move selected text, lines or a group a little at a time with the arrow keys.',
    keywords: 'cad nudge arrow keys move shift alt text line group selection small step', steps: [
    { id: 'open', title: 'Turn on CAD mode',
      body: 'Press F7, or click CAD in the left sidebar (or turn on CAD in the cabinet editor).',
      target: 'tool-cad', canvas: true, done: c => c.mode === 'cad' },
    { id: 'select', title: 'Select something',
      body: 'Pick Select (S) and click a CAD item, or drag a box round several.',
      target: 'cad-select', canvas: true, done: c => c.annotSelected > 0 },
    { id: 'nudge', title: 'Nudge it',
      body: 'Press the arrow keys: each press moves it 10 mm. Hold Shift for 100 mm, Ctrl for 1 mm. A run of presses is one Undo step.',
      canvas: true, done: (c, s) => JSON.stringify(c.annotations.map(a => a.geom)) !== JSON.stringify(s.annotations.map(a => a.geom)) },
  ]},

  // Appended 2026-11-04 (z_curved_end C9: rangehood in a curved wall end).
  { id: 'curved_rangehood', level: 'intermediate', topic: 'cabinets', title: 'Put a rangehood in a curved wall cabinet',
    blurb: 'A WCRVFIXP with the rangehood hole in its bottom, a rib as the flue shelf and a flue box up to the top.',
    keywords: 'rangehood range hood undermount curved curve wall WCRVFIXP flue duct hole rib shelf notch overhead', steps: [
    { id: 'place', title: 'Place a WCRVFIXP',
      body: 'Place a cabinet (F3) and pick WCRVFIXP from Wall › End Panels. Size it for the rangehood: wide enough for the hole, deep enough for the flue (250 + the board behind the face).',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.curved_end && cab.assembly_class.startsWith('wall')) },
    { id: 'tick', title: 'Tick Rangehood',
      body: 'Select it. In the Curved end section tick Rangehood (hole + flue). One rib is locked 350 up from the cabinet underside as the flue shelf, and the rest are spaced above it. Support ribs under the shelf follow the same spacing, each cut into a left and a right piece either side of the hole. A 70 deep rail stands against each side of the hole at the front, from the bottom up to the shelf, and every support rib halves into it (8.25 housing in the rail, 8.25 notch in the rib). Rib cut-outs are turned off.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.curved_end && !!cab.rangehood) },
    { id: 'size', title: 'Set the hole size',
      body: 'In the Rangehood section, type the hole Width and Depth from the rangehood’s cut-out spec. The hole and flue centre on the inside, between the fixing panel and the face board. Back from front is measured from the inside face of the face board. If the hole or flue box would run into the curve, the cabinet warns and doesn’t cut it.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.curved_end && !!cab.rangehood?.hole?.w && !!cab.rangehood?.hole?.d) },
    { id: 'check', title: 'Check it in 3D',
      body: 'Double-click it and look at the 3D tab: the hole in the bottom former, the split support ribs either side of it and the two rails they sit into, the flue notch in the shelf rib and the top, the ribs above notched round the flue box, and the box itself (two sides and a front, screwed through the rib and the top, with one hole through each piece into every rib it passes).',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-11-05 (z_display_layers: Open parts solid).
  { id: 'open_parts_solid', level: 'intermediate', topic: 'reports', title: 'Open cabinets print solid',
    blurb: 'Shelves, gables, tops and bottoms with no door in front print as solid lines; behind a door they stay dashed.',
    keywords: 'open shelf shelves exposed no doors solid dashed hidden line elevation print pdf layer bookcase', steps: [
    { id: 'open', title: 'Open Room Reports',
      body: 'Click Reports in the menu bar and choose Room Reports….',
      target: 'menu-Reports', canvas: true, done: c => c.report !== null },
    { id: 'pick', title: 'Choose Elevation Views',
      body: 'Click Elevation Views. Look at an open box (no doors): its shelves and dividers print as solid boards. A box with doors still shows its shelves dashed behind the doors. A cabinet that is part open (open shelf above doors) is solid only in the open part.',
      target: 'report-elevation_view_v2', canvas: true, done: c => c.report === 'elevation_view_v2' },
    { id: 'toggle', title: 'Turn it off if you want the old look',
      body: 'It is a layer item: in the LAYERS dropdown top right pick Manage layers…, then Elevation › Carcase › Open parts solid. Untick it in a layer set and every part goes back to its own line style. Hiding Doors in a set counts as no doors, so everything behind them prints solid.',
      canvas: true, done: c => c.report === 'elevation_view_v2' },
  ]},

  // Appended 2026-11-05 (z_part_view two-sided spec §0 step 2: 6th face nesting).
  { id: 'sixth_face', level: 'advanced', topic: 'production', title: '6th face: two programs and a flip',
    blurb: 'Sheets with work on both faces (shaker / VJ doors with hinge holes) cut as program A, flip, program Z.',
    keywords: 'sixth 6th face two sided flip program A Z shaker vj door hinge back front trim datum cnc gcode optimiser', steps: [
    { id: 'open', title: 'Open the optimiser',
      body: 'Click Production in the menu bar and choose Generate CNC… Nest the job as usual.',
      target: 'menu-Production', canvas: true, done: c => c.path.endsWith('/optimiser') },
    { id: 'pair', title: 'A sheet with both faces makes a pair',
      body: 'At G-code, a sheet where any part has work on both faces (a shaker door with hinge cups on its back, a gable drilled both sides) gives two files: …_01A then …_01Z, tagged "6th face A - then flip" and "6th face Z - after flip". In Stage 5 those sheets say 6th face after the sheet number. Every other sheet is one program as before. Cuts that go right through don’t count, they’re made from the top in program A.',
      done: c => c.path.endsWith('/optimiser') },
    { id: 'run', title: 'Run A, flip, run Z',
      body: 'Program A: load the sheet back face up (the header says face DOWN). Its parts are nested against the two edges it trims, right on the trim line, so the trim is their finished edge. It drills and routes the back, then trims 5mm off the X0 end and the outside long edge. The parts stay in the sheet. Flip the whole sheet over the long edge and push the two trimmed edges into X0 / Y0. Program Z: face routes (shaker, VJ) and then every part cut out. Keep the sheet trim at 5 or more on those edges, or the optimiser warns that a part sits in the trim.',
      done: c => c.path.endsWith('/optimiser') },
    { id: 'sim', title: 'Simulate the pair',
      body: '▶ Simulate shows program Z on the sheet as it lies after the flip: 5mm smaller each way and mirrored top to bottom. Saved runs, the run file and Download all keep both programs. On the cut sheets a 6th face page is split: program A on the top half (orange = the trimmed edges), program Z below, laid out as the sheet lies after the flip.',
      done: c => c.path.endsWith('/optimiser') },
  ]},

  // Appended 2026-11-05 (z_rangehood R9: hood cover panel + under panel onion skin, RHK6592 WC-03).
  { id: 'rangehood_cover', level: 'intermediate', topic: 'cabinets', title: 'Hide the hood body behind the rangehood doors',
    blurb: 'A carcass-board cover panel behind the doors with D notches that follow the hinges, and an onion skin in the under panel hole.',
    keywords: 'rangehood range hood cover panel false panel behind doors hide body hinge notch D cutout onion skin under panel WRH bottom none', steps: [
    { id: 'cover', title: 'Turn on the hood cover',
      body: 'Select the rangehood cabinet (a WRH). In the Rangehood section, tick Cover panel up to the shelf. A carcass-board panel stands between the gables, flush with their front edges, from the bottom of the inside up to the underside of the fixed shelf (the Shelf height), so the hood body is hidden when the doors are open. Change Shelf height and the cover follows.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.rangehood?.cover) },
    { id: 'notch', title: 'The hinge notches follow the hinges',
      body: 'Every hinge whose plate lands on the cover gets a D notch in its edge (default 40 in × 80 tall, 15 radius corners), centred on the plate, so the hinge clears it when shut. Move the hinges on the doors and the notches move with them. Keep each hinge at least half the notch height away from the cover’s top and bottom edges (the cabinet warns if not). For a hood that drops in from below, set the cabinet’s Bottom Type to none so the hole is only in the under panel.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.rangehood?.cover) },
    { id: 'skin', title: 'Leave an onion skin in the under panel hole',
      body: 'Set Under panel skin (e.g. 0.3) and the under panel’s rangehood hole is cut to that much short of through, so the waste stays put on the sheet. Break it out after. 0 cuts it through.',
      canvas: true, done: c => c.cabinets.some(cab => Number(cab.rangehood?.panel_skin ?? 0) > 0) },
  ]},

  // Appended 2026-11-05 (z_doorFace_module §Panel profiles, RHK6592 island).
  { id: 'panel_profile', level: 'intermediate', topic: 'cabinets', title: 'Put the door profile on an end panel',
    blurb: 'Cut the Shaker (or any door style) route on an end panel or island back panel, one per panel piece, like the doors.',
    keywords: 'shaker panel end panel island back panel IBPF BEPF profile route frame door style face route', steps: [
    { id: 'pick', title: 'Pick the panel’s seen face',
      body: 'Select an end panel (e.g. a BEPF) or an island back panel. In the cabinet panel, set Panel Profile to the side you see: left or right for an end panel (the side away from the cabinet it covers), front for an island back panel. It takes the room / job door style’s profile — on a Shaker job, the same 60 frame and pocket as the doors.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.rule_overrides?.PANEL_PROFILE) },
    { id: 'check', title: 'Check it',
      body: 'Look at it in 3D (and the elevation for an island back panel): the frame line is drawn on the seen face. An island back panel in three pieces gets one frame per piece. The optimiser cuts it on that face with the door style’s tool set, the same as the doors (on a two-sided sheet, in program Z). Set Panel Profile back to None for a plain board.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.rule_overrides?.PANEL_PROFILE) },
  ]},
  // Appended 2026-11-06 (Mark, RHK6592: narrow fillers move on the bed).
  { id: 'narrow_filler_cut', level: 'basics', topic: 'production', title: 'Small parts are cut at 70',
    blurb: 'Any part under 60 wide or long is nested and cut at 70 so it doesn’t move on the machine; its comment says what to cut it down to.',
    keywords: 'filler narrow small part strip block short 60 70 cut size hand cut comment optimiser label moves bed BFK TFK', steps: [
    { id: 'nest', title: 'Nest the job',
      body: 'Production → Generate CNC… Any part under 60 wide or under 60 long (an 18 face filler on a BFK / TFK, a short block) is nested and cut at 70 on that side, plus its edge tape — both sides small = 70 x 70. The cabinet, 3D and Parts tab keep the true size.',
      target: 'menu-Production', canvas: true, done: c => c.path.endsWith('/optimiser') },
    { id: 'label', title: 'Read the comment',
      body: 'The part comment (on the label, sticker and cut sheet) reads e.g. “CUT AT 70, hand cut to 16 wide (18 after edging)” or “CUT AT 70 x 70, hand cut to 45 long x 30 wide”. Cut it down on the saw to that size, then edge it. Shaped parts, finger-rail strips (cut at 80) and No CNC parts cut at their own size.',
      done: () => true },
  ]},
  // Appended 2026-11-07 (z_takeoff T7 — pick list room filter).
  { id: 'pick_list_rooms', level: 'basics', topic: 'reports', title: 'Pick list for some rooms only',
    blurb: 'In Job Reports, tick which rooms the Hardware Pick List lists — totals, print and cut stickers follow.',
    keywords: 'hardware pick list rooms room filter tick some rooms job reports picking', steps: [
    { id: 'open', title: 'Open the pick list for the job',
      body: 'Click Reports in the menu bar → Job Reports…, then Hardware Pick List.',
      target: 'menu-Reports', canvas: true, done: c => c.report === 'hardware_pick' },
    { id: 'rooms', title: 'Tick the rooms',
      body: 'The Rooms row under the toolbar has a tick box per room (All / None at the end). Untick a room and it drops out of the list, the Job totals, Print / PDF and Cut stickers. The ticks are the same ones the drawing reports use for which rooms to download.',
      done: () => true },
  ]},
  // Appended 2026-11-07 (optimiser Stage 2 — one grouped, sortable parts list).
  { id: 'optimiser_parts_list', level: 'advanced', topic: 'production', title: 'Pick parts to nest (Stage 2)',
    blurb: 'Stage 2 is one list grouped by room and cabinet — tick a room, cabinet or part to nest it; search and sort.',
    keywords: 'optimiser optimizer stage 2 parts list pick select deselect all room cabinet group sort search nest tick', steps: [
    { id: 'open', title: 'Open the optimiser on Parts',
      body: 'Production → Generate CNC…, pick the machine, then Next to Stage 2 · Parts.',
      target: 'menu-Production', canvas: true, done: c => c.path.endsWith('/optimiser') },
    { id: 'group', title: 'Rooms and cabinets fold up',
      body: 'Group (Room › Cabinet, Room, Cabinet, None) sets how the list is grouped. Click a room or cabinet row to open or shut it; Expand all / Collapse all do the lot. Cabinets run in name order (BC-2 before BC-10).',
      done: () => true },
    { id: 'tick', title: 'Tick what to nest',
      body: 'The tick box on a room or cabinet row ticks all its parts (a dash = some ticked; n/m ticked shows how many). Deselect all clears the job — then tick only the rooms or cabinets you want. Unticked parts are greyed and are not nested.',
      done: () => true },
    { id: 'find', title: 'Search and sort',
      body: 'Type in Search to find parts by name, cabinet, room, board or a size (e.g. 560) — matching groups open. Click a column heading to sort the parts inside each group; drag a heading to move the column. Select shown / Deselect shown act on what the search shows.',
      done: () => true },
  ]},

  // Appended 2026-11-07 (z_bulkhead B11 — height adjust).
  { id: 'bulkhead_height_adjust', level: 'intermediate', topic: 'cabinets', title: 'Adjust a bulkhead\'s height',
    blurb: 'Run a bulkhead top up past the ceiling (or stop it short) while its bottom stays on the soffit line.',
    keywords: 'bulkhead height adjust taller shorter drop overlap gap ceiling BH', steps: [
    { id: 'adjust', title: 'Type a height adjust',
      body: 'Select the bulkhead (BH). In the bulkhead section type a number in Height adjust: + runs the top up past the ceiling (e.g. 50 into the ceiling cavity), − stops it short of the ceiling. The bottom stays on the soffit line, and it keeps following soffit / ceiling changes with the adjust added. 0 takes it off.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.bulkhead?.h_adjust) },
  ]},

  // Appended 2026-11-11 (z_bulkhead B13 — vertical grain).
  { id: 'bulkhead_grain', level: 'intermediate', topic: 'cabinets', title: 'Run a bulkhead grain up',
    blurb: 'Set a woodgrain bulkhead to vertical grain: the fascia is made in pieces when it is longer than the sheet.',
    keywords: 'bulkhead grain vertical horizontal woodgrain fascia join pieces BH timber', steps: [
    { id: 'grain', title: 'Pick Vertical grain',
      body: 'Select the bulkhead (BH). In the bulkhead section set Grain to Vertical (up the fascia). The fascia and its returns are nested turned so the grain runs up (front to back on the returns). A fascia longer than the short side of the sheet (about 1200) is made in equal pieces, Fascia A, B…, taped at the joins. Horizontal takes it back to one piece along the fascia.',
      canvas: true, done: c => c.cabinets.some(cab => cab.bulkhead?.grain === 'vertical') },
  ]},

  // Appended 2026-11-08 (z_ai_helper AI1: read-only AI chat).
  { id: 'ai_chat', level: 'basics', topic: 'room', title: 'Ask the AI about a room',
    blurb: 'Ask questions about the room you have open: sizes, colours, kick lengths, what is TBC.',
    keywords: 'ai ask chat helper question assistant claude kick tbc colour sizes help', steps: [
    { id: 'open', title: 'Open Ask AI',
      body: 'Click ✨ Ask AI at the top right of the canvas (PC only for now). The chat opens on the right. It is the job’s chat: questions asked in other rooms show too, tagged with their room.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_open') > ev(s, 'ai_chat_open') },
    { id: 'ask', title: 'Ask a question',
      body: 'Type a question and press Enter, e.g. "What is the total kick length?" or "Which cabinets are TBC?". It reads the room as saved (cabinets, fronts, colours, kicks, CAD notes and clouds) and answers in a few seconds. Each answer shows what it cost, usually well under 1¢. To have it change cabinets, see "Change cabinets with the AI".',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_asked') > ev(s, 'ai_chat_asked') },
  ]},

  // Appended 2026-11-08 (main menu dashboard + job search).
  { id: 'job_search', level: 'basics', topic: 'room', title: 'Find a job on the dashboard',
    blurb: 'Search jobs by number, name, client, address or room, and filter by status.',
    keywords: 'search find job project dashboard main menu home status filter recent room', steps: [
    { id: 'home', title: 'Go to the dashboard',
      body: 'Open File → Back to Projects. The dashboard shows a search bar, status tiles (click one to filter, click it again to go back to all active jobs), your jobs, and on the right the jobs worked on most recently with their rooms.',
      target: 'menu-File', done: c => c.path === '/' },
    { id: 'search', title: 'Search for a job',
      body: 'Click the search bar (or press / anywhere on the page) and type part of a job number, name, client, address or room name, e.g. "6595" or "laundry". Archived jobs are searched too. A job whose room matches opens to show its rooms. Esc clears the search; if only one job with one room matches, Enter opens it. Click a room to open it.',
      target: 'job-search', done: c => c.inCanvas },
  ]},

  // Appended 2026-11-08 (z_ai_helper AI2: AI edits with Undo).
  { id: 'ai_chat_edit', level: 'basics', topic: 'room', title: 'Change cabinets with the AI',
    blurb: 'Select cabinets and tell the AI what to change: sizes, position, height off the floor, scribes, handle schedule, notes. Undo is on the message.',
    keywords: 'ai ask chat change edit resize height width depth scribe handle undo apply selection helper', steps: [
    { id: 'select', title: 'Select the cabinets',
      body: 'Open ✨ Ask AI, then click a cabinet on the plan (Shift / drag to select more). The chip at the top of the chat says "Selection: …" — the AI can only change those. With nothing selected it says "Room", and any change waits for you to press Apply.',
      canvas: true, done: c => c.selected?.type === 'cabinet' },
    { id: 'change', title: 'Ask for the change',
      body: 'Type what you want, e.g. "make these 900 high" or "scribe 20 on the right". Up to 3 selected cabinets change straight away and the canvas updates; more than that, or Room scope, shows the list of changes with Apply / Cancel. If it isn’t sure (which side? how much?) it asks with buttons — click one. It can’t change colours yet; to add or delete cabinets see "Add and delete cabinets with the AI".',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_edit') > ev(s, 'ai_chat_edit') },
    { id: 'undo', title: 'Undo it',
      body: 'Click ↶ Undo on the message. That change is put back. A cabinet you’ve edited again since is left alone and the chat tells you.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_undo') > ev(s, 'ai_chat_undo') },
  ]},

  // Appended 2026-11-08 (z_ai_helper AI3: add / delete / several steps).
  { id: 'ai_chat_add_delete', level: 'intermediate', topic: 'room', title: 'Add and delete cabinets with the AI',
    blurb: 'Ask the AI to add an end panel, filler or cabinet, delete one, or do several things at once, e.g. delete a cabinet and slide the others into its place.',
    keywords: 'ai ask chat add place insert delete remove end panel filler move slide close gap apply undo several steps', steps: [
    { id: 'ask', title: 'Ask for it',
      body: 'Open ✨ Ask AI and type it the way you’d say it, e.g. "put an end panel on the left of WC-01" or "delete BC-04 and slide BC-05 and BC-06 left to close the gap". It finds the library code (or asks which one), works out the positions, and shows every step: Delete …, BC-05: offset … → …, Add …. A ⚠ line means something to check, like an overlap.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_asked') > ev(s, 'ai_chat_asked') },
    { id: 'apply', title: 'Press Apply',
      body: 'Adding and deleting always wait for Apply, even for one cabinet. Apply does all the steps together and the canvas updates. It won’t delete a cabinet with CAD drawn on its cabinet sheet, or one in a joined kick run — do those by hand.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_edit') > ev(s, 'ai_chat_edit') },
    { id: 'undo', title: 'Undo puts it all back',
      body: 'Click ↶ Undo on the message: added cabinets go, deleted ones come back with their end panels, fillers, shape edits and fixtures, and moved ones go back where they were.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_undo') > ev(s, 'ai_chat_undo') },
  ]},

  // Appended 2026-11-08 (z_ai_helper AI3b: colours + Try harder).
  { id: 'ai_chat_colours', level: 'basics', topic: 'room', title: 'Change colours with the AI',
    blurb: 'Ask the AI to change door, carcass, end panel or kick colours for a room, the whole job, or just the cabinets you pick. If an answer looks wrong, Try harder asks again on a stronger model.',
    keywords: 'ai ask chat colour color board material doors fronts carcass kick exposed walnut room job try harder sonnet', steps: [
    { id: 'room', title: 'A colour for the room or the job',
      body: 'In ✨ Ask AI type e.g. "make the overhead doors Natural Walnut" (this room) or "black kicks on the whole job". It finds the board, or shows buttons when there’s more than one (16 mm or 33 mm). It sets the same thing as the Materials tab in Room / Job properties, so every cabinet of that kind follows. Press Apply. Cabinets with their own colour keep it and the list says which.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_edit') > ev(s, 'ai_chat_edit') },
    { id: 'own', title: 'One cabinet’s own colour',
      body: 'Select a cabinet (or name it) and ask "make these doors Black Matt". That cabinet gets its own colour, which beats the room / job one. "Back to the room colour" clears it. Undo is on the message.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_asked') > ev(s, 'ai_chat_asked') },
    { id: 'harder', title: 'Try harder',
      body: 'Under the latest answer, ↻ Try harder asks the same question again on a stronger model. It costs a cent or two instead of a fraction of one, so use it when an answer is wrong or it got muddled.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_harder') > ev(s, 'ai_chat_harder') },
  ]},

  // Appended 2026-11-08 (z_rangehood R11: drawer bottom cut-outs + rounded notch corners, RHK6586 vanity).
  { id: 'drawer_plumbing_cutout', level: 'intermediate', topic: 'cabinets', title: 'Plumbing U cut-out in a drawer bottom',
    blurb: 'A U notch from the back of a vanity drawer bottom so it clears the waste pipe — it moves and resizes with the drawer.',
    keywords: 'plumbing cutout cut out u notch drawer bottom vanity waste pipe trap radius round corners basin', steps: [
    { id: 'open', title: 'Pick the drawer bottom',
      body: 'Double-click the vanity cabinet, go to the 3D tab and click the drawer box bottom of the drawer that needs it. The Cut-outs box shows under its details (each drawer has its own bottom).',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'notch', title: '+ Notch from the back',
      body: 'Press + Notch, edge back. Type W × D, e.g. 180 × 210 (210 in from the back edge), X from centre 0. Radius rounds the two inside corners nearest the front: 90 on a 180 wide notch gives a round end. It is measured from the drawer bottom itself, so it follows the drawer when the cabinet is resized or the runner changes.',
      canvas: true, done: (c, s) => ev(c, 'cutout_set') > ev(s, 'cutout_set') },
    { id: 'check', title: 'Check it',
      body: 'The 3D view and the Part Editor show the U on the bottom; the optimiser nests the bottom as a shaped part and cuts it. The drawer back still runs full width across the U, so plan how the pipe clears it (cut the back, or box round the U).',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-11-08 (z_ai_helper AI4: draw a room from a plan).
  { id: 'ai_draw', level: 'intermediate', topic: 'room', title: 'Draw a room from a plan with the AI',
    blurb: 'Attach the customer plan PDF or a site sketch photo in Ask AI. It reads the elevations, works out the walls and cabinets with their offsets, lists what to confirm, and draws it all when you press Apply.',
    keywords: 'ai draw plan pdf sketch photo site measure attach upload elevation walls cabinets tbc apply undo opus', steps: [
    { id: 'attach', title: 'Attach the plan',
      body: 'Open the room (an empty one, or one with its walls already drawn) and ✨ Ask AI. Type any notes first if they help, e.g. "page 2 is the laundry" or "Wall 1 is the window wall". Then click 📎 Draw from plan and pick the PDF or photo (up to 20 MB). Reading takes a minute or two and costs around 10–30¢.',
      canvas: true, done: (c, s) => ev(c, 'ai_draw_read') > ev(s, 'ai_draw_read') },
    { id: 'check', title: 'Check what it read',
      body: 'It says what it drew, lists everything to confirm (TBC) — kick height, end panels, corners, appliance gaps — and shows every wall and cabinet it will add with its size and offset. Appliances are left as gaps; it never guesses a size it can’t read. If it read something wrong, Cancel and tell it, or Apply and fix that cabinet after.',
      canvas: true, done: c => c.inCanvas },
    { id: 'apply', title: 'Apply, then check the drawing',
      body: 'Apply draws it all at once. Check the plan and each elevation against the PDF. One ↶ Undo on the message takes the whole lot back out (it never touches what was already in the room).',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_edit') > ev(s, 'ai_chat_edit') || c.cabinets.length > s.cabinets.length },
  ]},

  // Appended 2026-11-08 (z_joints/ADJ-HOLE-SETBACK-SPEC.md).
  { id: 'adj_hole_setback', level: 'intermediate', topic: 'cabinets', title: 'Shelf pin holes closer to the front and back',
    blurb: 'Set how far the adjustable shelf pin rows sit from the shelf edges, for the whole job, one room or one cabinet.',
    keywords: 'adjustable shelf holes boring drilling pin rows spacing setback wider front back shallow cabinet room job', steps: [
    { id: 'open', title: 'Open the cabinet',
      body: 'Double-click the cabinet with the adjustable shelves and open its Joints tab.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'set', title: 'Hole setback',
      body: 'In the Internal Seam Joints box, type a number in "Hole setback from shelf front + back", e.g. 25. The first row sits 25 from the shelf front and the last row 25 from its back. Leave it blank to follow the room or job; 0 uses the joint\'s own rows.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'room', title: 'For a whole room or job',
      body: 'Room Properties or Job Properties, Adjustable Shelves, "Adj. Shelf Hole Setback". Every cabinet in that room or job follows it unless the cabinet has its own number.',
      canvas: true, done: c => c.inCanvas },
  ]},

  // Appended 2026-11-08 (z_ai_helper AI5: shop rules, job notes, AI cost).
  { id: 'ai_rules', level: 'intermediate', topic: 'production', title: 'Teach the AI your rules',
    blurb: 'The shop rules the AI follows on every job, a job’s own notes for it, and what the AI is costing.',
    keywords: 'ai rules shop conventions notes job settings cost spend cap month helper teach', steps: [
    { id: 'rules', title: 'Shop rules',
      body: 'Settings → AI helper (admins). The box at the top is what the AI follows on every job — in the chat and when it draws from a plan. Write a rule the way you’d tell a new cabinetmaker, one per line, and Save rules. It’s sent with every message, so keep it short (the token count shows under the box).',
      done: c => c.path.startsWith('/settings') },
    { id: 'job', title: 'Notes for one job',
      body: 'In a job: Job → Job Properties, "Notes for the AI". Anything only for that job, e.g. "Teak 16.5 or 33 only, never 18" or "all kicks 100". These win over the shop rules for that job.',
      canvas: true, done: c => c.inCanvas },
    { id: 'cost', title: 'What it costs',
      body: 'Back on Settings → AI helper, AI cost shows this month against the cap, by job, by person and by model (everyday questions, Try harder, drawing from a plan). ‹ › steps through months. The cap itself is on the API key in the Anthropic Console.',
      done: c => c.path.startsWith('/settings') },
  ]},

  // Appended 2026-11-08 (Ctrl force placement).
  { id: 'cab_force_place', level: 'intermediate', topic: 'cabinets', title: 'Force a cabinet exactly where you want it',
    blurb: 'Hold Ctrl while moving a cabinet and it lands exactly at the cursor instead of snapping clear of other cabinets.',
    keywords: 'force placement ctrl control move drag cabinet snap snapping overlap corner exact position', steps: [
    { id: 'move', title: 'Move the cabinet',
      body: 'Drag the cabinet along its wall, or use its crosshair to pick it up, in the plan or an elevation. Normally it snaps clear of anything in the way.',
      canvas: true, done: c => c.inCanvas },
    { id: 'ctrl', title: 'Hold Ctrl as you drop it',
      body: 'Hold Ctrl and move the mouse a little, then drop while Ctrl is still down. The cabinet lands exactly there, even over another cabinet. It still stays on the wall. Check nothing really overlaps, because the app will not stop you.',
      canvas: true, done: c => c.inCanvas },
  ]},

  // Appended 2026-11-08 (z_ai_helper: notes, appliances, whole job, phone).
  { id: 'ai_more', level: 'intermediate', topic: 'room', title: 'More the AI can do: notes, appliances, the whole job, your phone',
    blurb: 'Have the AI cloud a TBC, put in a sink or dishwasher, change every room at once, or use it from your phone.',
    keywords: 'ai markup cloud tbc note site notes appliance sink cooktop dishwasher fridge fixture whole job every room phone mobile iphone photo live overhead soffit', steps: [
    { id: 'notes', title: 'Notes and TBC clouds',
      body: 'Ask e.g. "bulkhead colour is TBC, cloud it" or "add a site note: overheads push to open". It draws them on the elevation on the right layer (Questions for Client, Site notes, Electrical, General) in the right margin with a leader. Drawing from a plan adds them for every room. Undo takes them off again, unless you’ve edited them since.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_edit') > ev(s, 'ai_chat_edit') },
    { id: 'appliances', title: 'Sinks and appliances',
      body: 'Ask e.g. "put the Abi Zalo double sink in BC-01" or "a freestanding dishwasher in the 600 gap after BC-02". Sinks, cooktops, ovens and rangehoods go on their cabinet (centred and linked, so the benchtop cut-out follows); dishwashers, fridges and washers stand in their gap.',
      canvas: true, done: (c, s) => c.fixtures.length > s.fixtures.length },
    { id: 'job', title: 'The whole job at once',
      body: 'With nothing selected, ask e.g. "make every base cabinet on the job 570 deep". It lists the changes room by room; Apply does them all, one Undo puts every room back. Anyone else with a room open sees the cabinets change without reloading.',
      canvas: true, done: c => c.inCanvas },
    { id: 'phone', title: 'On your phone',
      body: 'On the phone canvas tap ✨ in the toolbar: the chat opens full screen. 📎 Draw from plan can take a photo of a site sketch.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_open') > ev(s, 'ai_chat_open') },
  ]},

  // Appended 2026-11-08 (z_ai_helper: several chats per job, voice, Attach plan).
  { id: 'ai_chats', level: 'basics', topic: 'room', title: 'AI chats: new subject, search, talk instead of type',
    blurb: 'Keep one chat per subject, find old ones, run two at once, and use the microphone.',
    keywords: 'ai chat conversation new chat subject search find history rename two at once microphone mic voice speak talk dictate attach plan paperclip', steps: [
    { id: 'new', title: 'A new chat for a new subject',
      body: 'Open Ask AI and press ＋ New chat. It only remembers what was said in this chat, so a new subject starts clean (and costs less). It names itself from your first question; ✎ renames it.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_new') > ev(s, 'ai_chat_new') },
    { id: 'search', title: 'Find an old chat',
      body: 'Click the chat name at the top (☰ ▾): every chat on this job, newest first. Type in Search to find words in any of them, then click a result to jump to that message.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_search') > ev(s, 'ai_chat_search') },
    { id: 'two', title: 'Two at once',
      body: 'Ask something, then while it says Thinking… open another chat from ☰ and carry on there (e.g. heights in one, colours in the other). An orange dot shows a chat still working; its answer is there when you go back.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_asked') > ev(s, 'ai_chat_asked') },
    { id: 'mic', title: 'Talk instead of typing',
      body: 'Press the 🎤 microphone next to Send and talk. The words go into the box (it goes red while listening); press it again to stop, check the words, then Send. The first time, the browser asks to use the microphone: Allow.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_mic') > ev(s, 'ai_chat_mic') },
    { id: 'attach', title: 'Attach a plan',
      body: 'Attach plan (the paperclip, bottom left; a full-width button on the phone) draws this room from a plan PDF or a site sketch photo. Type any notes first, e.g. which page or wall.',
      canvas: true, done: c => c.inCanvas },
  ]},
  { id: 'stock_qty', level: 'intermediate', topic: 'production', title: 'Nest onto the sheets and offcuts you have',
    blurb: 'Tell the optimiser how many full sheets and how many of each offcut are on hand.',
    keywords: 'qty quantity stock sheets offcuts offcut limit how many full sheet optimiser nest stage 3 settings', steps: [
    { id: 'open', title: 'Open the optimiser',
      body: 'Click Production in the menu bar and choose Generate CNC… Pick your parts and go to Stage 3, the settings.',
      target: 'menu-Production', canvas: true, done: c => c.path.endsWith('/optimiser') },
    { id: 'full', title: 'Full sheets',
      body: 'Each board has a Qty box next to Sheet W. Type how many full sheets you have, e.g. 3. Leave it blank for no limit; 0 means use offcuts only.',
      done: c => c.path.endsWith('/optimiser') },
    { id: 'offcuts', title: 'Offcuts',
      body: 'Click + Offcut, enter its W and H, and set its Qty if you have several the same size. Offcuts get used before full sheets.',
      done: c => c.path.endsWith('/optimiser') },
    { id: 'short', title: 'If you run out',
      body: 'Run the nest. Anything that won\'t fit what you have shows in an orange note above the sheets, so you can see what\'s short. Add stock in Stage 3 and nest again.',
      done: c => c.path.endsWith('/optimiser') },
  ]},
  { id: 'pair_shapes', level: 'intermediate', topic: 'production', title: 'Pair shaped parts head to tail',
    blurb: 'Nest corner triangles and clipped panels two to a rectangle to save board.',
    keywords: 'pair pairs shaped parts corner triangle true shape nesting head to tail turn 180 optimiser nest stage 3 settings', steps: [
    { id: 'open', title: 'Open the optimiser',
      body: 'Click Production in the menu bar and choose Generate CNC… Pick your parts and go to Stage 3, the settings.',
      target: 'menu-Production', canvas: true, done: c => c.path.endsWith('/optimiser') },
    { id: 'switch', title: 'Turn on Pair shaped parts',
      body: 'Switch on Pair shaped parts. It is off unless you turn it on. A turned part keeps its grain in line, but the grain runs the opposite way, so think about shelves that show.',
      done: c => c.path.endsWith('/optimiser') },
    { id: 'nest', title: 'Check the note',
      body: 'Run the nest. A note above the sheets says how many pairs were used and what they saved. If pairing saves nothing you get the normal nest.',
      done: c => c.path.endsWith('/optimiser') },
    { id: 'edit', title: 'Pairs move together',
      body: 'In Editing each pair has a dashed outline and a tag like P1. Drag either part and the pair moves together. To split a pair, cut one part and place it again.',
      done: c => c.path.endsWith('/optimiser') },
  ]},

  // Appended 2026-11-10 (z_kick_join KE1: kick edge types + corners).
  { id: 'kick_edges', level: 'intermediate', topic: 'cabinets', title: 'Set a shaped kick\'s edges and corners',
    blurb: 'Choose what the kick builds on each edge of a shape, and how the boards join at each corner.',
    keywords: 'kick edge type shaped toe kick face only back side none corner join mitre butt through return island inset', steps: [
    { id: 'open', title: 'Open Edit kick shape',
      body: 'Right-click a cabinet › Kick › Edit kick shape. On a joined run this edits the run\'s KICK n. You can also switch to Kick at the top of the Edit shape panel.',
      canvas: true, done: c => c.mode === 'edit_cabinet_shape' },
    { id: 'edge', title: 'Pick an edge type',
      body: 'Click an edge on the plan and pick Face, Face only, Back, Side or None. Each edge starts from the cabinet\'s own edge type. Setting a cabinet side to Face turns the kick round the end as a mitred return.',
      canvas: true, done: c => c.mode === 'edit_cabinet_shape' },
    { id: 'corner', title: 'Pick how a corner joins',
      body: 'Click a corner dot. Faces can mitre or butt with either board running through; backs can butt or mitre. Frame inset on an edge sets the sub front, back and spreaders further in while the face runs on.',
      canvas: true, done: c => c.mode === 'edit_cabinet_shape' },
    { id: 'done', title: 'Check the boards',
      body: 'Press Enter to finish, then check the kick in 3D and on the Parts tab. Cancel in the panel puts the shape back as it was.',
      canvas: true, done: c => c.mode === 'select' },
  ]},

  // Appended 2026-11-10 (3D measure tool in the cabinet edit modal).
  { id: 'cab_measure', level: 'basics', topic: 'cabinets', title: 'Measure inside a cabinet in 3D',
    blurb: 'Measure between any two faces of a cabinet’s parts in the edit modal’s 3D view.',
    keywords: 'measure measuring tape distance gap face plane 3D cabinet edit modal internal shelf drawer clearance', steps: [
    { id: 'on', title: 'Turn on Measure',
      body: 'Double-click a cabinet to open it and go to 3D. Press 📏 Measure (bottom right). Clicks now pick faces instead of parts.',
      canvas: true, done: (c, s) => ev(c, 'cab_measure') > ev(s, 'cab_measure') },
    { id: 'measure', title: 'Click two faces',
      body: 'Hover a face (it tints blue) and click it, then click a second face. Parallel faces give the square gap between them, like shelf to shelf or side to side. Faces at an angle give point to point with W, D and H. Open the doors or drawers or use Explode to reach inside.',
      canvas: true, done: (c, s) => ev(c, 'cab_measure_done') > ev(s, 'cab_measure_done') },
    { id: 'edge', title: 'Board edges and cut-out edges',
      body: 'Edges and cut-out walls are too thin to hover, so move the mouse onto the edge line instead. Within a few pixels it snaps to the edge: the line lights up and you pick the board edge or the hole wall. Click two hole edges for the hole size, or a hole edge and the panel edge for the setback.',
      canvas: true, done: (c, s) => ev(c, 'cab_measure_done') > ev(s, 'cab_measure_done') },
    { id: 'done', title: 'Clear or finish',
      body: 'A third click starts a new measure and right-click clears it. Dragging still turns the cabinet. Done (or Esc) goes back to picking parts.',
      canvas: true, done: (c, s) => ev(c, 'cab_measure') >= ev(s, 'cab_measure') },
  ]},

  // Appended 2026-11-10 (z_CAD_tool SK2: Sketch As drawn / Tidy).
  { id: 'cad_handwrite', level: 'basics', topic: 'cad', title: 'Handwrite on a drawing',
    blurb: 'Write notes and mark up by hand with Sketch, kept exactly as drawn.',
    keywords: 'cad sketch handwrite handwriting write pen stylus markup freehand as drawn tidy straighten smooth p', steps: [
    { id: 'mode', title: 'Pick Sketch, As drawn',
      body: 'In CAD mode pick Sketch (press P). The CAD tools show a Sketch group: As drawn keeps every wiggle of the stroke (best for handwriting), Tidy thins it so near-straight runs come out straight. Your pick is remembered on this computer.',
      canvas: true, done: c => c.mode === 'cad' },
    { id: 'write', title: 'Write',
      body: 'Each press-drag-let-go is one stroke, so write a word letter by letter. Zoom in for small writing - the stroke follows the pen more closely the bigger it is on screen. A pen on the touch screen works the same as the mouse. Undo takes off the last stroke.',
      canvas: true, done: (c, s) => c.annotations.filter(a => a.kind === 'line' && !!(a.geom as { freehand?: boolean }).freehand).length
        > s.annotations.filter(a => a.kind === 'line' && !!(a.geom as { freehand?: boolean }).freehand).length },
    { id: 'text', title: 'Typed notes',
      body: 'For notes other people need to read, use Text (T) or a Text box (B): they print clean and stay editable. Handwriting is best for quick marks, ticks, circles and arrows.',
      canvas: true, done: c => c.mode === 'cad' },
  ]},

  // Appended 2026-11-11 (z_handles: Finger rails material role).
  { id: 'finger_rail_colour', level: 'intermediate', topic: 'materials', title: 'Finger rails in their own colour',
    blurb: 'Make every finger-pull backing rail one board + colour (e.g. a metallic), not the door colour.',
    keywords: 'finger pull rail backing rail colour color metallic pewter ultraglaze sharknose gap material tape job room', steps: [
    { id: 'open', title: 'Open the per-role materials',
      body: 'Click Job in the menu bar → Cabinet Standards, then the Material Schedules tab, and scroll down to Per-Role Material Overrides. (For one room only: Room Properties → Materials.)',
      target: 'menu-Job', canvas: true, done: (c, s) => ev(c, 'job_materials_tab') > ev(s, 'job_materials_tab') },
    { id: 'pick', title: 'Pick the Finger rails board + colour',
      body: 'In the Finger rails row pick the board, then its colour, for Base, Wall and Tall ("Copy to wall & tall" copies the base pick). Every finger-pull backing rail in those cabinets takes that board, its thickness and the colour’s matched edge tape. The doors and drawer fronts keep their own colour. Blank = rails match the front they sit behind, as before.',
      canvas: true, done: (c, s) => ev(c, 'mat_colour_pick') > ev(s, 'mat_colour_pick') },
    { id: 'check', title: 'Check and re-nest',
      body: 'Cabinets pick it up when they re-resolve (open the room, or edit a cabinet). The rails then nest on that colour’s own sheets, so re-run the optimiser for any colour you had already nested.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},

  // Appended 2026-11-11 (cabinet sheets: aligned part dims, detail dims, labels, drilling, edging).
  { id: 'cabinet_sheet_detail', level: 'intermediate', topic: 'reports', title: 'More detail on cabinet sheets',
    blurb: 'Print each cabinet with its part lengths (true on angled cabinets), shelf heights, door sizes, part names, drilling, routes and edge tape, and pick which of these show.',
    keywords: 'cabinet sheet sheets report detail dimension aligned angled corner part dims labels drilling routes grooves edge tape edging shelf heights door size print pdf', steps: [
    { id: 'open', title: 'Open Cabinet Sheets',
      body: 'Reports → Room Reports… → Cabinet Sheets. Each cabinet gets one page: Front, Side, Plan, 3D and the cut list.',
      canvas: true, done: c => c.report === 'cabinet_sheets' },
    { id: 'read', title: 'What the new detail shows',
      body: 'PLAN: every standing carcase part and front is dimensioned along its own face, so an angled corner cupboard (e.g. a 45° tall) reads 419 / 403 / 120 instead of just the 602 × 602 box, with the part names down the right. FRONT: a chain up the right gives the floor-to-bottom, shelf and top heights, the clear widths between sides / dividers show underneath, and each door or drawer front has its size (W × H) on it. SIDE: the flat boards (top, bottom, shelves) are named. Drilling, routes and cut-outs draw as in the Cabinet Edit modal, and a heavy edge line marks every taped edge.',
      canvas: true, done: c => c.report === 'cabinet_sheets' },
    { id: 'pick', title: 'Pick what shows',
      body: 'The Show: buttons above the sheets turn each layer on or off: Part dims, Detail dims, Part labels, Drilling + routes, Edging (plus Internals, Dimensions, 3D View and CAD notes). Your picks are remembered for next time and used by Download PDF and Print.',
      canvas: true, done: c => c.report === 'cabinet_sheets' },
  ]},

  // Appended 2026-11-12 (z_html_export H1).
  { id: 'export_3d_html', level: 'basics', topic: 'reports', title: 'Send a room as a 3D file',
    blurb: 'Save the room as one HTML file the client or builder opens in any browser and spins around.',
    keywords: 'export 3d html share send client builder model viewer wire doors download file', steps: [
    { id: '3d', title: 'Open the 3D view',
      body: 'Click 3D. Set the layers and turn the view to how you want the client to see it first. The file opens at this view. (Export from plan or elevation and the 3D view opens by itself.)',
      target: 'view-3d', canvas: true, done: c => c.view === '3d' },
    { id: 'export', title: 'Room › Export 3D',
      body: 'Open the Room menu (on a phone: Menu ▾, under Room) and click Export 3D…, then HTML file. The browser saves "<job> - <room> - 3D.html". Email it or put it on the drive. It works offline. On a Mac, a double-click in Mail only shows a preview: save it, then right-click › Open With › Safari. For clients, a Share link is easier (see "Send a client a 3D link").',
      target: 'menu-Room', canvas: true, done: (c, s) => ev(c, 'export_3d_html') > ev(s, 'export_3d_html') },
    { id: 'open', title: 'What the file can do',
      body: 'Double-click the file. Drag to rotate, scroll or pinch to zoom, right-drag to pan. Wire shows every part see-through with its edges, Doors hides the doors and drawer fronts so you can see inside, and Reset view shows the whole room. It is a snapshot: change the room and export it again.',
      canvas: true, done: c => c.view === '3d' },
  ]},
  // Appended 2026-11-14 (z_offline step 1: save queue + save light).
  { id: 'offline_save_light', level: 'basics', topic: 'cad', title: 'Working with bad reception',
    blurb: 'CAD and markups are kept on this device first, so a drop-out on site no longer loses them. The save light top right tells you when they have reached the server.',
    keywords: 'offline reception signal internet site save saving saved waiting lost markup cad sync queue', steps: [
    { id: 'light', title: 'Find the save light',
      body: 'Top right of the menu bar. Green "Saved" = everything is on the server. Blue "Saving…" = being sent. Amber "Offline — 3 changes waiting" = no signal; your changes are safe on this device and send by themselves when signal comes back. Red "not saved" = the server refused them (still kept, still retrying). Click it to try again straight away.',
      target: 'save-status', canvas: true, done: c => c.view === 'plan' },
    { id: 'site', title: 'On site with no signal',
      body: 'Keep drawing markups, CAD and site measures as normal. Before you close the tab or turn the laptop off, wait for green "Saved" if you can. If you close it while amber, the changes are still on this device and send the next time you open the job on it. For now, open the job before you lose signal: a page reload with no signal will not load (offline opening is step 2).',
      target: 'save-status', canvas: true, done: c => c.view === 'plan' },
    { id: 'clash', title: 'When two people changed the same thing',
      body: 'If someone else changed or deleted a markup while your changes were waiting, your change still goes in (last change wins), but a ⚠ "1 to check" button appears next to the save light and the item gets an amber box with a !. Click ⚠ to see each one: Show selects it, Use theirs puts their version back, Delete it removes an item your edit brought back, Keep mine just clears the flag.',
      target: 'save-status', canvas: true, done: c => c.view === 'plan' },
    { id: 'take', title: 'Take a job offline before you go',
      body: 'On the jobs page, click Take offline on the job card (with signal, before you leave). It opens each room in the background to keep a copy on this device; when it says "On this device: 4 rooms" you are set. Any room you open is also kept automatically. Do this on the laptop or iPad you are taking to site.',
      target: 'save-status', canvas: true, done: c => c.view === 'plan' },
    { id: 'open', title: 'Opening a room with no signal',
      body: 'Open the room as normal. With no signal it opens the copy on this device, with an amber "Offline copy" bar across the top. View plans and elevations, draw CAD, markups and site measures; they send when signal comes back. Cabinet, wall and fixture changes still need signal: if one fails, a red "✕ not saved" shows next to the save light. "Rooms on this device" lists every room you can open offline.',
      target: 'save-status', canvas: true, done: c => c.view === 'plan' },
  ]},
  // Appended 2026-11-15 (z_benchtop_colours C2 + C4: stone colours + slab photos).
  { id: 'stone_colours', level: 'intermediate', topic: 'materials', title: 'Stone colours on benchtops',
    blurb: 'Pick a YDL or Stone Ambassador colour for the tops and see the real slab in 3D.',
    keywords: 'stone colour color benchtop slab photo marble veins ydl stone ambassador zenith kaya caesarstone texture 3d', steps: [
    { id: 'library', title: 'Find the colours',
      body: 'Go to Library → Materials → Benchtops and click 20mm Stone. Its Colours panel lists every YDL and Stone Ambassador colour with its slab photo, range (price group), finish and slab size. Filter by brand or type a name. + Add colour adds another brand’s colour; Upload puts a slab photo on it (the photo must show the whole slab).',
      done: c => c.path.startsWith('/library/materials') },
    { id: 'pick', title: 'Pick the colour for a room or job',
      body: 'In a room: Room → Properties → Materials (or Job → Cabinet Standards for the whole job). Under Benchtops, open Stone Slab (or Worktop Panel) and pick the colour from its brand group, e.g. 20mm Stone · YDL → Calacatta Classico. Room wins over job.',
      canvas: true, done: (c, s) => ev(c, 'bt_surface_override') > ev(s, 'bt_surface_override') },
    { id: 'see', title: 'See it in 3D',
      body: 'Click 3D. Tops show the slab photo at true size, veins running along the top’s longest edge and over its edges. Elevation fills the top in the stone’s swatch colour. A layer set that colours the Benchtops layer (e.g. Line drawing) shows that colour instead.',
      target: 'view-3d', canvas: true, done: c => c.view === '3d' },
  ]},

  // Appended 2026-11-15 (z_benchtop_colours C5: per-top stone).
  { id: 'top_stone', level: 'intermediate', topic: 'materials', title: 'A different stone on one top',
    blurb: 'Give one benchtop (e.g. the island) its own stone colour while the rest follow the room / job materials.',
    keywords: 'stone colour color island perimeter benchtop per top own material override two stones different', steps: [
    { id: 'select', title: 'Select the top',
      body: 'On the plan, click the benchtop that should be different, e.g. the island. Its panel opens on the right.',
      canvas: true, done: c => c.selected?.type === 'benchtop' },
    { id: 'pick', title: 'Pick its stone',
      body: 'Under Material Schedule, open Stone (this top) (Surface (this top) on board tops) and pick the colour from its brand group. The box turns amber: this top now ignores the room / job stone. Pick “(as room / job materials)” to send it back. Click Resolve so its parts and the quote take the new stone. A whole different schedule for one top still goes in Material Schedule.',
      canvas: true, done: (c, s) => ev(c, 'bt_top_material') > ev(s, 'bt_top_material') },
    { id: 'see', title: 'See it in 3D',
      body: 'Click 3D: this top shows its own slab, the others the room’s. The room spec block lists it by the top’s label (give the top a label such as Island).',
      target: 'view-3d', canvas: true, done: c => c.view === '3d' },
  ]},
  // Appended 2026-11-16 (z_rangehood R12: slide-out rangehood, RHK6571 WC-03).
  { id: 'rangehood_slideout', level: 'intermediate', topic: 'cabinets', title: 'Draw a slide-out rangehood cabinet',
    blurb: 'A WRHSO overhead: no bottom, the hood body between the gables, doors stopping above the visor, the under panel notched for the body.',
    keywords: 'rangehood range hood slide out slideout integrated visor fascia WRHSO WRH flue under panel notch overhead wall appliance', steps: [
    { id: 'place', title: 'Place a WRHSO',
      body: 'Place a cabinet (F3) and pick WRHSO from Wall › Appliances. It has no bottom (the hood screws between the gables), the doors stop 42 above the underside so the visor slides out under them (a 40 open row + the 2 reveal), a fixed shelf 300 up with the 200 × 250 flue notch, the same notch in the top and the flue box, as on a WRH.',
      canvas: true, done: c => c.cabinets.some(cab => cab.rangehood?.mount === 'slideout') },
    { id: 'size', title: 'Set the hood body',
      body: 'Select it. In the Rangehood section, Type is Slide-out. Under Hood body, Depth is the hood’s depth from the front (300 to start). Width 0 means the full width between the gables. Set Shelf height just above the hood (the hood’s height plus a little). On any WRH you can switch Type between Undermount and Slide-out here; a slide-out needs Bottom Type none.',
      canvas: true, done: c => c.cabinets.some(cab => cab.rangehood?.mount === 'slideout' && !!cab.rangehood?.hole?.d) },
    { id: 'panel', title: 'Add the under panel',
      body: 'Shift-click the overheads in the run, including the WRHSO, then right-click one › Add under panel. The panel gets a notch from its front edge, between the gables and as deep as the hood body, so the hood comes down to the underside. Move or resize the cabinet and the notch follows.',
      canvas: true, done: c => c.cabinets.some(cab => !!cab.rule_overrides?.UNDER_PANEL) },
    { id: 'check', title: 'Check it',
      body: 'Look at the elevation: the doors stop above a 42 strip. Double-click the cabinet and check the 3D tab: no bottom, the shelf, the notched top and the flue box. To keep a version tuned for a particular hood, right-click › Save to library.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},
  // Appended 2026-11-18 (z_html_export H6: share link + Apple USDZ).
  { id: 'export_3d_link', level: 'basics', topic: 'reports', title: 'Send a client a 3D link',
    blurb: 'Copy a web link to the room in 3D. It opens on any Mac, iPhone or PC with no file to download. Apple users can also get a USDZ file.',
    keywords: 'export 3d share link url send client builder mac iphone ipad apple usdz quick look ar augmented reality safari model', steps: [
    { id: '3d', title: 'Open the 3D view',
      body: 'Click 3D and turn the view to how you want the client to see it first. The link opens at this view.',
      target: 'view-3d', canvas: true, done: c => c.view === '3d' },
    { id: 'link', title: 'Copy a share link',
      body: 'Room menu › Export 3D… › Share link (on a phone: Menu ▾, under Room). The model is uploaded and the link is shown: Copy link, then paste it into the email or text, or on a phone tap Share… to send it straight to Messages or Mail. Anyone with the link can see this model (only this one, nothing else in the job), so send it to the client only. It is a snapshot: change the room and send a new link.',
      target: 'menu-Room', canvas: true, done: (c, s) => ev(c, 'export_3d_link') > ev(s, 'export_3d_link') },
    { id: 'usdz', title: 'Apple USDZ file',
      body: 'Room › Export 3D… › Apple USDZ file saves "<job> - <room> - 3D.usdz". A double-click opens it on a Mac or iPhone in Quick Look, and on an iPhone or iPad tap AR to stand the room in front of you life size. It has no Wire or Doors buttons. The share link page has an "Apple 3D / AR" button that does the same.',
      target: 'menu-Room', canvas: true, done: (c, s) => ev(c, 'export_3d_usdz') > ev(s, 'export_3d_usdz') },
  ]},
  // Appended 2026-11-18 (z_rangehood R13: duct out the back wall).
  { id: 'rangehood_duct_back', level: 'intermediate', topic: 'cabinets', title: 'Rangehood duct out the back wall',
    blurb: 'When the duct goes straight out the wall above the hood: a round hole in the cabinet back instead of the flue notch and box.',
    keywords: 'rangehood range hood duct out wall back hole round 150 200 flue box notch WRH WRHSO slide out brick line', steps: [
    { id: 'duct', title: 'Set Duct to Out the back',
      body: 'Select the rangehood cabinet (WRH or WRHSO). In the Rangehood section set Duct to "Out the back". The flue notch in the shelf and top and the flue box go, and a round hole is cut in the back.',
      canvas: true, done: c => c.cabinets.some(cab => cab.rangehood?.duct?.out === 'back') },
    { id: 'size', title: 'Size and place the hole',
      body: 'Diameter is the hole size (200 for a 150 duct with room to fit). Centre height is from the cabinet underside to the centre of the hole: keep it between the top of the hood and the shelf, and under any brick line on site. Raise Shelf height so the shelf sits above the hole; the cabinet warns if the hole runs into it.',
      canvas: true, done: c => c.cabinets.some(cab => cab.rangehood?.duct?.out === 'back' && !!cab.rangehood?.duct?.h) },
    { id: 'check', title: 'Check it',
      body: 'Double-click the cabinet and look at the back in the 3D tab: the round hole sits above the hood. The back is cut with the hole on the machine like any other cut-out.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},
  // Appended 2026-11-19 (z_CAD_tool SK3: Sketch Straight mode + Straighten).
  { id: 'cad_sketch_straight', level: 'basics', topic: 'cad', title: 'Straighten a hand-drawn site sketch',
    blurb: 'Draw walls by hand and let Sketch turn them into straight, square lines.',
    keywords: 'cad sketch straight straighten tidy square hand drawn freehand site sketch walls room outline pen p', steps: [
    { id: 'mode', title: 'Pick Sketch, Straight',
      body: 'In CAD mode pick Sketch (press P), then Straight in the Sketch group of the CAD tools. Your pick is remembered on this computer.',
      canvas: true, done: c => c.mode === 'cad' },
    { id: 'draw', title: 'Draw the walls',
      body: 'Draw a run of walls in one stroke, turning at each corner, and let go. Each leg comes out straight; legs close to level, plumb or 45 degrees are squared up exactly, other angles are kept. Bring the end back to where you started and the outline closes. Start or finish on a snap (a line end, a wall, a cabinet corner) and it joins on there.',
      canvas: true, done: (c, s) => c.annotations.filter(a => a.kind === 'line' && !(a.geom as { freehand?: boolean }).freehand).length
        > s.annotations.filter(a => a.kind === 'line' && !(a.geom as { freehand?: boolean }).freehand).length },
    { id: 'edit', title: 'Fix it up and dimension it',
      body: 'The result is an ordinary line: drag its corner grips, type exact points in the CAD panel, and dimension it with Dim (D). Undo (Ctrl+Z) takes off the last stroke. A sketch drawn earlier with As drawn or Tidy can be straightened too: select it and click Straighten in the CAD panel.',
      canvas: true, done: c => c.mode === 'cad' },
  ]},
  // Appended 2026-11-25 (z_faced_doors F6 — inset mirror door, routed from the back).
  { id: 'mirror_inset', level: 'intermediate', topic: 'cabinets', title: 'Inset mirror doors (routed from the back)',
    blurb: 'A 2pac frame door with a 4mm mirror siliconed into a rebate routed from the back.',
    keywords: 'mirror inset door routed back rebate frame bathroom glass order tool set profile', steps: [
    { id: 'set', title: 'The Mirror Door tool set',
      body: 'Go to Settings → CNC Tool Sets and open “Mirror Door”. Its steps cut everything from the back: the rebate band (15.9 wide x 6.35 deep), the squared corners, then the opening right through. Glass thickness 4, clearance 1.5 and Pane type “4mm Mirror” say what the glazier cuts. Every number is yours to change here.',
      done: c => c.path.startsWith('/settings') },
    { id: 'profile', title: 'The frame: Mirror inset profile',
      body: 'Library → Doors → Profiles → “Mirror inset” sets the frame: 60 in from every edge. Give one edge its own number (e.g. bottom 100, or a big top on a tall door) with the per-edge offsets. Copy it to a new profile for a one-off frame.',
      done: c => c.path.startsWith('/library/doors') },
    { id: 'use', title: 'Put it on a door',
      body: 'Set a room class style to “Mirror inset — 2pac”, or on one door: Cabinet Edit → Face Grid → the door → Profile → Mirror inset (keeps that door’s own colour). The mirror shows in the opening in 3D, elevations mark it with three diagonal strokes, and Reports → Glass Order lists each mirror (opening + rebate − clearance) under 4mm Mirror.',
      canvas: true, done: c => !!c.report?.includes('glass') },
  ]},

  // Appended 2026-11-25 (back ↔ full top construction holes, z_joints/BACK-TOP-JOINT-SPEC.md).
  { id: 'back_top_joint', level: 'advanced', topic: 'production', title: 'Top holes into the back',
    blurb: 'Overheads and talls with a full top now get construction holes between the top and the back.',
    keywords: 'top back construction holes screws full top overhead wall tall cabinet joint drilling dynamic construction method', steps: [
    { id: 'open', title: 'Open the construction method',
      body: 'Go to Library → Construction Methods, pick a method and open its Joints section on the Wall or Tall tab. The Back Panel now has a Top edge row (and the Top Panel a Back edge row) when the top type is a full top.',
      done: c => c.path.startsWith('/library/construction-methods') },
    { id: 'joint', title: 'Pick the joint (or leave it)',
      body: 'Left blank, it uses the same joint as the back to the bottom, so the top gets the same holes as the bottom. Top sitting over the back: the holes go through the top, down into the back’s top edge. Top butting into the back: they go through the back into the top’s back edge. A back that stops short of the top (BKTOP) gets none. To change or turn it off for one cabinet, select the back or the top in the cabinet edit modal and use its → Top / → Back row.',
      done: c => c.path.startsWith('/library/construction-methods') },
  ]},

  // Appended 2026-11-26 (z_shop_drawings S4: plan + elevations on one sheet).
  { id: 'shop_one_sheet', level: 'intermediate', topic: 'reports', title: 'Small room on one sheet',
    blurb: 'A small room prints its plan and elevations together on one shop drawing sheet.',
    keywords: 'shop drawings one sheet single page combine plan elevation together small room vanity pdf', steps: [
    { id: 'open', title: 'Production → Shop Drawings…',
      body: 'Click Production in the menu bar and choose Shop Drawings…. When the ticked plan and elevations all fit on the page together at their scales, they share one sheet, each with its name and scale above it. A bigger room keeps one view per sheet.',
      target: 'menu-Production', canvas: true, done: c => c.report === 'shop_drawings' },
    { id: 'adjust', title: 'Arrange it, or switch it off',
      body: 'Drag a view to move it on the sheet (double-click puts it back). To help a room fit, untick a wall, pick a larger scale number for a view, or choose bigger paper. Untick "One sheet if it fits" in the Sheets row to go back to one view per sheet.',
      canvas: true, done: c => c.report === 'shop_drawings' },
  ]},

  // Appended 2026-11-27 (benchtop Phase 9: the benchtop edit window).
  { id: 'bt_edit_window', level: 'basics', topic: 'benchtops', title: 'Edit a benchtop in its own window',
    blurb: 'Open a top in the same window as the cabinet editor: Top, Front, 3D and Parts, with its settings on the right.',
    keywords: 'benchtop edit window modal right click double click top front elevation 3d parts cut list resolve', steps: [
    { id: 'open', title: 'Right-click a top → Edit…',
      body: 'In Benchtop mode (F4), right-click a top and choose Edit…. Double-clicking a top, or selecting it and pressing Enter, does the same. It opens in the same window as the cabinet editor.',
      target: 'tool-benchtop', canvas: true, done: (c, s) => ev(c, 'bt_edit_open') > ev(s, 'bt_edit_open') },
    { id: 'tabs', title: 'Look round the tabs',
      body: 'Top = the top from above, back at the top, each edge with its length and profile (dashed grey = wall, red = a joint with another top). Front = the top on its anchor wall’s elevation with the finished height. Side = a section across the top at A–A (move it with the slider; the line shows on Top): thickness, aprons and legs as they’re made. Wheel zooms, drag pans, double-click fits. 3D = just this top; drag to turn it. Parts = its cut list and supply items; Resolve Parts rebuilds them.',
      canvas: true, done: (c, s) => ev(c, 'bt_edit_tab') > ev(s, 'bt_edit_tab') },
    { id: 'panel', title: 'Change it from the panel',
      body: 'The right-hand panel is the usual benchtop side bar: size, height, build method, stone, position, edges and joins. Move…, Edit edges…, Shape Editor… and the join / cut-out tools work on the plan, so they close the window first. Esc or ✕ closes the window. The full Shape Editor is still under right-click → Open Shape Editor….',
      canvas: true, done: c => c.selected?.type === 'benchtop' },
  ]},

  // Appended 2026-11-28 (z_ai_helper Q4–Q7: hinges / shelves / backs, check after Apply, Can't do yet).
  { id: 'ai_inside', level: 'intermediate', topic: 'room', title: 'AI: hinges, shelves, backs, and its own check',
    blurb: 'Have the AI change hinges per door, move shelves in a bay, change a back board or re-resolve, then check its own work.',
    keywords: 'ai hinges hinge count per door shelf shelves adjustable fixed bay divider interior back board panel re-resolve resolve check checked warning fix buttons cant do yet missing feature list', steps: [
    { id: 'hinges', title: 'Hinges and re-resolve',
      body: 'Select a cabinet, open Ask AI and ask e.g. "2 hinges per door" or "re-resolve TC-01". Hinges are set the way the Front editor does it, spaced by the shop rule for that door height; "hinges back to the shop rules" undoes a manual count. The AI tells you if a door is too tall for the count you asked for.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_edit') > ev(s, 'ai_chat_edit') },
    { id: 'interior', title: 'Shelves and bays',
      body: 'Ask e.g. "drop the fixed shelf 100 and put 2 adjustables above it" or "add a divider in the top bay". It numbers the bays bottom to top, left to right (1, 2, 2.1…), the same as the Interior editor. Ask "what\'s inside TC-01?" to see the bays, shelf heights and drawers first. Drawers and rollouts too: "add a rollout on the fixed shelf", "move the bottom inner drawer up 50" (the space under it grows, as when you drag it in the editor), "take the middle drawer out". Hanging rails can\'t be changed by the AI yet.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_asked') > ev(s, 'ai_chat_asked') },
    { id: 'back', title: 'A different back board',
      body: 'Ask e.g. "back in Satin Board 18" for this cabinet, the room or the job. It changes the back panel\'s board only, not the carcass.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_edit') > ev(s, 'ai_chat_edit') },
    { id: 'check', title: 'Read its check',
      body: 'Every change it proposes says what will change and what it could NOT do. After you press Apply it re-reads the cabinets and posts "✓ Checked: …" or "⚠ …" with buttons, e.g. "make bay 1 750 high again" or "Leave it as is". A button sends those words as your next message, so it makes the fix the normal way, with its own Undo.',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_edit') > ev(s, 'ai_chat_edit') },
    { id: 'gaps', title: 'What it can\'t do yet',
      body: 'When you ask for something it has no tool for, it says so plainly (it never writes your request into the notes instead) and logs it. Settings → AI helper → Can\'t do yet lists them, most asked first; ▸ shows each request with its job and date. Mark a group Built once the AI can do it, or Ignore it.',
      done: c => c.path.startsWith('/settings') },
  ]},

  // Appended 2026-11-28 (z_ai_helper Q9: the AI reads CAD and site sketches).
  { id: 'ai_sketch', level: 'basics', topic: 'room', title: 'The AI reads your sketches and CAD',
    blurb: 'Ask the AI about what you sketched or drew on the canvas, or have it draw the room from your sketch.',
    keywords: 'ai sketch site sketch handwriting cad drawing read notes draw from my sketch measure up pencil freehand plan elevation', steps: [
    { id: 'ask', title: 'Ask about your sketch',
      body: 'Sketch the room on the plan (CAD → Sketch) the way you would on paper: walls, codes like W2D / B2D / BSK, sizes, "seen ends", ceiling height, a spec box. Open Ask AI and ask e.g. "what does my sketch say?" or "what width did I write for the tub cupboard?". It looks at the sketch as a picture, tells you what it read and says what it can\'t make out. Typed notes, dims and elevation CAD are read too ("look at the Wall 2 elevation").',
      canvas: true, done: (c, s) => ev(c, 'ai_chat_asked') > ev(s, 'ai_chat_asked') },
    { id: 'draw', title: 'Draw the room from it',
      body: 'Press ✏️ Draw from my sketch (next to Attach plan; type any notes first, e.g. sizes the sketch leaves out). It asks what\'s missing (kick, top line, seen ends…), then lays out the walls and cabinets for you to Apply, with TBC clouds for anything unclear. Sketches aren\'t to scale, so it goes by the numbers you wrote: the drawn room may sit over one end of the sketch. One Undo takes it all off.',
      canvas: true, done: (c, s) => ev(c, 'ai_draw_read') > ev(s, 'ai_draw_read') },
  ]},

  // Appended 2026-11-28 (z_kick_join KA1: kick round an angled corner filler).
  { id: 'kick_angle', level: 'intermediate', topic: 'cabinets', title: 'Join a kick round an angled corner',
    blurb: 'One kick under two walls that meet at an angle, through the angled corner filler, mitred at the corners.',
    keywords: 'kick toe kick angled corner 45 filler bfkang join run mitre back wall two walls', steps: [
    { id: 'place', title: 'Butt the cabinets to the filler',
      body: 'Put an angled corner filler (BFKANG) in the corner; it snaps to the angle. Butt the cabinets on each wall hard up to it, so there is no gap either side.',
      canvas: true, done: c => hasBaseRun(c) },
    { id: 'join', title: 'Right-click → Join kicks in run',
      body: 'Right-click any base cabinet in the run and choose Join kicks in run. It carries on through the filler onto the next wall: one KICK n under both walls. The face runs along each wall\'s fronts and mitres where they meet; the back runs along both walls and mitres in the corner; the ends are square to their walls.',
      canvas: true, done: (c, s) => kickRuns(c) > kickRuns(s) },
    { id: 'check', title: 'Check it, and after a move re-join',
      body: 'Layers → Kicks shows the kick in plan; the KICK n\'s Parts list the pieces with their mitres. If you move or resize a cabinet in the run afterwards, right-click → Separate kicks, then Join kicks again, so the kick follows the new layout.',
      canvas: true, done: c => c.inCanvas },
  ]},

  // Appended 2026-12-02 (added parts turn: AX / AY / AZ on the part, like a resolved part).
  { id: 'turn_added_part', level: 'intermediate', topic: 'cabinets', title: 'Turn an added part',
    blurb: 'Tilt or turn a part you added to a cabinet, the same way you turn a shelf or any other cabinet part.',
    keywords: 'rotate rotation turn tilt angle added part custom part ax ay az sloped shelf raked panel position', steps: [
    { id: 'pick', title: 'Pick the added part',
      body: 'Double-click the cabinet and click the part you added (right-click empty space → Add part here if you need one). The Position box shows its X / Y / Z, and under them AX / AY / AZ.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'turn', title: 'Type the angle',
      body: 'Type degrees into AX, AY or AZ. AX tips it front to back (a sloped shelf), AY swings it round in plan, AZ leans it left to right. The part turns about its back bottom left corner, so that corner stays where X / Y / Z put it. Type 0 to put it back square.',
      canvas: true, done: c => c.cabEditorOpen },
    { id: 'check', title: 'Check it in the views',
      body: 'The turn shows in 3D, Top, Elevation and Side, and on the room plan, elevations and prints. The part itself is cut the same size: only where it sits changes. The same three boxes are on the Overrides tab and in the Part Editor.',
      canvas: true, done: c => c.cabEditorOpen },
  ]},
  // Appended 2026-12-02 (Bottom up, rule BOTUP, RHK6478 island box-outs).
  { id: 'bottom_up', level: 'intermediate', topic: 'cabinets', title: 'Set the bottom up so the gables can be scribed',
    blurb: 'Lift a cabinet bottom off the floor line while the gables stay full height, so the gables can be scribed to an uneven floor.',
    keywords: 'bottom up set up raise lift scribe gables floor packer box out carcass bottom sits up botup', steps: [
    { id: 'pick', title: 'Select the cabinet',
      body: 'Click a cabinet that sits on the floor with no kick (a box-out or packer carcass, a tall on the floor). In the panel on the left, find Bottom up (mm) under Bottom Type.',
      canvas: true, done: c => c.selected?.type === 'cabinet' },
    { id: 'set', title: 'Type the set-up',
      body: 'Type how far the bottom sits above the gables’ bottom edge, e.g. 16.5, and press Enter. The gables stay the same height. The bottom moves up, the back gets shorter by the same amount, and shelves and drawers inside move up with the floor. The joint holes in the gables follow the bottom. Clear the box to put the bottom back flush. It does nothing on a cabinet with Bottom Type set to no bottom.',
      canvas: true, done: c => c.cabinets.some(cab => Number((cab.rule_overrides as Record<string, unknown> | null)?.BOTUP ?? 0) > 0) },
  ]},
]

export const stepKey = (lesson: TutorialLesson, step: TutorialStep) => `${lesson.id}/${step.id}`
/** Tutorials matching every word of the query (title, blurb, keywords, step titles). */
export function searchLessons(query: string): number[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return LESSONS.flatMap((l, i) => {
    const text = [l.title, l.blurb, l.keywords ?? '', ...l.steps.map(s => s.title)].join(' ').toLowerCase()
    return words.every(w => text.includes(w)) ? [i] : []
  })
}

export const lessonDone = (lesson: TutorialLesson, done: string[]) => lesson.steps.every(s => done.includes(stepKey(lesson, s)))
