// ============================================================
// Cabinet CAD/CAM — Formula Resolver Types
// Schema v0.4
// ============================================================

import type { OutlinePt } from '../shapePath'

// ── Dimensions & Transform ────────────────────────────────────
export interface PartTransform {
  // Dimensions (in cabinet space)
  DX: number   // extent in cabinet Z direction (depth on sheet)
  DY: number   // extent in cabinet X direction (width/length)
  DZ: number   // always @material.DZ (thickness)

  // Position (cabinet origin = bottom-left-back corner)
  X:  number   // cabinet X position
  Y:  number   // cabinet Y position
  Z:  number   // cabinet Z position (+Z = toward front)

  // Rotation (degrees)
  AX: number
  AY: number
  AZ: number
}

// ── Material ──────────────────────────────────────────────────
export interface Material {
  id:             string
  name:           string
  DZ:             number   // thickness mm
  sheet_dx:       number
  sheet_dy:       number
  has_grain:      boolean
  grain_direction?: 'horizontal' | 'vertical'
  face_colour?:   string | null
  back_colour?:   string | null
  edge_colour?:   string | null
}

// ── Edge Banding ──────────────────────────────────────────────
export interface EdgeBanding {
  top:    boolean
  bottom: boolean
  left:   boolean
  right:  boolean
  id?:    string   // edgeband catalog ID — same banding on all banded edges of this part
}

// Edging defaults per part type (stored in construction method rules)
export type EdgeSides = ('top' | 'bottom' | 'left' | 'right')[]

export interface EdgingDefaults {
  // Case parts
  left_side?:          EdgeSides
  right_side?:         EdgeSides
  bottom?:             EdgeSides
  back?:               EdgeSides
  full_top?:           EdgeSides
  front_rail?:         EdgeSides
  back_rail?:          EdgeSides
  // Toekick parts
  kick_front_face?:    EdgeSides
  kick_sub_front?:     EdgeSides
  kick_back?:          EdgeSides
  spreader_vertical?:  EdgeSides
  spreader_horizontal?:EdgeSides
  kick_return?:        EdgeSides
  // Internal parts
  adj_shelf?:          EdgeSides
  fixed_shelf?:        EdgeSides
  inner_drawer_bottom?:EdgeSides
  inner_drawer_back?:  EdgeSides
  inner_drawer_side?:  EdgeSides
  inner_drawer_front?: EdgeSides
  pull_out_bottom?:    EdgeSides
  pull_out_side?:      EdgeSides
  pull_out_back?:      EdgeSides
  accessory?:          EdgeSides
  divider?:            EdgeSides
  // Face zones
  door?:               EdgeSides
  drawer_face?:        EdgeSides
  false_panel?:        EdgeSides
}

// Converts a sides list to an EdgeBanding struct
export function edgeSidesToBanding(sides: EdgeSides, ebId?: string): EdgeBanding {
  return {
    top:    sides.includes('top'),
    bottom: sides.includes('bottom'),
    left:   sides.includes('left'),
    right:  sides.includes('right'),
    id:     ebId,
  }
}

// Shop-sensible defaults for standard frameless EU construction.
// Edge names are from the sheet perspective: top/bottom are the long horizontal edges,
// left/right are the short vertical/depth edges of the cut panel.
export const DEFAULT_EDGING: Required<EdgingDefaults> = {
  left_side:           ['top', 'bottom', 'left', 'right'],   // all 4 edges on side panels
  right_side:          ['top', 'bottom', 'left', 'right'],
  bottom:              ['top', 'left', 'right'],              // top = front edge of base bottom
  back:                [],
  full_top:            ['top', 'left', 'right'],
  front_rail:          ['top'],
  back_rail:           ['top'],                               // flat: front edge faces the cabinet front
  kick_front_face:     ['top'],
  kick_sub_front:      ['top'],
  kick_back:           [],
  spreader_vertical:   [],
  spreader_horizontal: [],
  kick_return:         [],
  adj_shelf:           ['top'],                               // top = front-facing edge of shelf
  fixed_shelf:         ['top'],
  inner_drawer_bottom: [],
  inner_drawer_back:   ['top'],
  inner_drawer_side:   ['top'],
  inner_drawer_front:  ['top', 'bottom', 'left', 'right'],   // all 4 (Mark, 2026-11-03)
  pull_out_bottom:     [],
  pull_out_side:       ['top'],
  pull_out_back:       ['top'],
  accessory:           [],
  divider:             ['top', 'left', 'right'],              // front + both height edges
  door:                ['top', 'bottom', 'left', 'right'],
  drawer_face:         ['top', 'bottom', 'left', 'right'],
  false_panel:         ['top', 'bottom', 'left', 'right'],
}

// ── Construction Method Rules ─────────────────────────────────
// All variables used by the resolver.
// Stored as JSONB in Supabase — this is the typed view of it.
export interface ConstructionRules {
  // Toe kick
  TOEH:     number   // toe kick height (mm)
  TOE_TYPE: 'ladder' | 'leg' | 'none'
  TOEFC:    number   // toe floor clearance — subframe lift off the floor (mm)
  TOESP:    number   // spreader spacing (mm)
  TOESCF:   number   // toe scribe front
  TOESCB:   number   // toe scribe back
  TOESCL:   number   // toe scribe left
  TOESCR:   number   // toe scribe right
  // Kick end returns (face board mitred to the face, turning back to the wall at
  // an open kick end, e.g. into a dishwasher opening) and the kick face grain
  // (default vertical). Cabinet / kick-assembly rule overrides.
  TOERETL?: boolean
  TOERETR?: boolean
  TOEGRAIN?: 'vertical' | 'horizontal'
  // Finista BF-05 sliding bi-fold (z_bifold_slide): the cabinet's two doors fold
  // as a pair hung on the BIFOLD gable; bottom guide above / below the cabinet
  // bottom or none; centre hinges = the kit's nylon ones or 35 cups. Cabinet layer.
  BIFOLD?:        'L' | 'R'
  BIFOLD_BOTTOM?: 'above' | 'below' | 'none'
  BIFOLD_CENTRE?: 'standard' | 'cup'
  // Häfele Slider SC sliding robe doors in a recess (z_slider_sc): door set
  // (2 door / 3 door double track / 3 door triple track), vertical profile,
  // aluminium finish, running rail with or without the front lip. Cabinet layer.
  SLIDER?:        '2' | '3' | '3T'
  SLIDER_STILE?:  'handle' | 'slimline' | 'handle16'
  SLIDER_FINISH?: 'white' | 'silver' | 'black'
  SLIDER_RAIL?:   'lip' | 'plain'
  // A wall unit's own underside, mm from the floor (geometry.ts wallZOf), instead of
  // hanging from the wall-cabinet-top line — e.g. a cupboard on the bench under
  // another wall unit. Cabinet layer, placement only.
  WALLZ?: number

  // Case scribes
  SCRBK:    number   // scribe back
  SCRBT:    number   // scribe bottom
  SCRL:     number   // scribe left
  SCRR:     number   // scribe right
  SCRT:     number   // scribe top

  // Top options
  TOP_TYPE: 'full_top' | 'front_rail' | 'double_rail' | 'none'
  // Bottom: full panel, front + back rails (flat, RD deep, bottom material), or none.
  BOTTOM_TYPE: 'full' | 'rails' | 'none'
  RD:       number   // rail depth mm (its height when the rail stands on edge)
  // Top rails stand on edge (face to the front, RD tall) or lie flat (RD deep).
  // Vertical is the shop norm (Mark, 2026-10-15).
  RAIL_ORIENT: 'vertical' | 'horizontal'
  // The back top rail (double rail) has its own setting — usually flat even when
  // the front stands on edge (Mark, 2026-10-29). A BACK_TYPE 'rail' back rail
  // always stands on edge.
  BACK_RAIL_ORIENT: 'vertical' | 'horizontal'

  // Back (z_ubo U1): full back panel, no back, or no panel + a back top rail
  // standing on edge, BKRH tall (e.g. an under-bench oven cabinet).
  BACK_TYPE: 'panel' | 'none' | 'rail'
  BKRH:      number   // back top rail height (BACK_TYPE 'rail')
  // Cabinet layer only: the back panel stops this high (mm up from the cabinet
  // bottom) instead of running to the top. 0 / unset = full height.
  BKTOP?:    number
  // Cabinet layer only: the bottom (and the back + interior standing on it) sits
  // this far above the gables' bottom edge, so the gables can be scribed to the
  // floor (Mark, RHK6478 island box-outs, 2026-12-02). 0 / unset = flush. Nothing
  // to set up with Bottom Type none.
  BOTUP?:    number

  // Internal — adjustable shelf
  ADJSB_F:  number   // adj shelf setback front
  ADJSB_B:  number   // adj shelf setback back
  ADJSL:    number   // adj shelf clearance left
  ADJSR:    number   // adj shelf clearance right
  // Pin-hole layout: a qty2-sized cluster centred on each shelf vs one
  // pitch-snapped bank spanning the whole compartment (line boring).
  ADJ_DRILL: 'per_shelf' | 'full_bank'
  // Rows drilled per adj-shelf seam: 0 = auto (joint's qty2 in cluster mode,
  // pitch-filled extent in bank mode). Overridable per cabinet via
  // rule_overrides, and per individual seam via the carcase_joints entry.
  ADJ_ROWS: number
  // Pin rows this far from the shelf's front + back edges (mm). 0 = the joint's layout.
  ADJ_HOLE_SB: number
  // Plain (single-back) cabinets: an adj shelf at least this wide (mm) also
  // gets pins into the back, via the adj_shelf:back joint (Mark, 2026-11-03).
  // 0 = off. L-corner backs always get them.
  ADJ_BACK_MIN_W: number

  // Internal — fixed shelf
  FIXSB_F:  number   // fixed shelf setback front
  FIXSB_B:  number   // fixed shelf setback back

  // Internal — inner drawer
  IDCL:          number   // inner-drawer FACE clearance left (gap from compartment opening to the visible inner-drawer face)
  IDCR:          number   // inner-drawer FACE clearance right
  IDFAO:         number   // inner drawer face add-on height
  SLIDE_SETBACK: number   // min clearance between back of slide and back panel inner face

  // Face reveals
  REVT:     number   // reveal top
  REVB:     number   // reveal bottom
  REVL:     number   // reveal left (adjacent cabinet)
  REVR:     number   // reveal right (adjacent cabinet)
  REVENDL:  number   // reveal left (end panel / wall)
  REVENDR:  number   // reveal right (end panel / wall)
  GAPC:     number   // full gap between two face columns (doors side by side); half of it per door end at a shaped-front corner
  GAPR:     number   // gap between face rows (vertical)
  FPGAP:    number   // finger gap at a finger-pull grip edge (z_handles D4) — replaces REVT / REVB / GAPR there
  RAILH:    number   // finger-pull backing rail height (z_handles D11)
  RAILUP:   number   // how far the rail runs up behind the plain front above the gap
  RAILCUT:  number   // notch relief at each closed end: this much deeper over one cutter width (2 ×), so the rail's back corners seat square
  RAILBLK:  number   // knock-in block hole: back of the rail → hole centre
  RAILBLKD: number   // knock-in block hole diameter
  RAILBLKZ: number   // knock-in block hole depth into the side
  // Set back SQ edge finger pull (grip kind 'setback', z_handles D24): the rail
  // sits RAILSB further back so fingers reach behind a square-edged front, runs
  // RAILSBX further down behind it, with a flat base piece closing the pocket; an
  // on-edge front rail behind the top one is cut down to RAILSBFR.
  RAILSB:   number   // set back rail: setback behind the sides' front edge (the pocket depth)
  RAILSBX:  number   // set back rail: extra height over a sharknose rail
  RAILSBFR: number   // set back top rail: on-edge front rail height

  // Pull-out bins (z_bin_cabinet B3)
  BINUP:    number   // min clear height kept above a bin when the cabinet has inner drawers / pull-outs
  BINGAP:   number   // gap between the bin top and the first fitting above it

  // Face position
  FACBUF:   number   // buffer pad clearance (overlay mode)
  FACINS:   number   // inset depth (0 = overlay; 0.01 = inset, front flush with the carcass)
  // Inset fronts (z_doorFace_module D-INS): clearance between an inset front and
  // the panel it sits against. The front's reveals default to that panel's
  // thickness + INSGAP (gable / bottom / top or rail); a cabinet REVSL / REVSR /
  // REVT / REVB or a front's ins_rev overrides them.
  INSGAP:   number

  // Handles (z_handles D13): drill handle holes. Unset = true. Set false at
  // job / room / cabinet via rule_overrides; a front can override it again.
  HANDLE_DRILL?: boolean
  // Drawer front marker holes (z_handles D22): 1 prick on the top front, 2 on
  // the next … on the back face, bottom left. Unset = on.
  DF_MARKER?: boolean
  // Finger-pull backing rails (z_handles H6). Unset = on.
  FPRAIL?: boolean
  // Rail grain on the sheet: along the rail (horizontal, default) or across it.
  RAILGRAIN?: 'horizontal' | 'vertical'

  // Floating cabinets (z_floating): wall-hung, no kick. Cabinet layer.
  FLOAT?:        boolean
  // Marks a run's under panel (BUP / WUP) — not a construction rule: it only keeps
  // the panel from blocking the carcasses over it and out of the dim chains.
  UNDER_PANEL?: boolean
  // Panel door profile (DOOR_SYSTEM_SPEC §Panel profiles): an end panel / island
  // back panel cut with the room / job door style's profile (e.g. the Shaker
  // route), one per panel piece. The value is the cabinet face its seen side is
  // on. Unset = plain board (the default). Cabinet layer.
  PANEL_PROFILE?: 'left' | 'right' | 'front' | 'back'

  // Face neighbours + side reveals (z_doorFace_module §Neighbours). Cabinet layer.
  // NBRL / NBRR lock a side's neighbour (else the auto-detected left/right_neighbour_type);
  // REVSL / REVSR set that side's reveal outright, whatever the neighbour.
  NBRL?:  'cabinet' | 'end_panel' | 'wall' | 'freestanding'
  NBRR?:  'cabinet' | 'end_panel' | 'wall' | 'freestanding'
  REVSL?: number
  REVSR?: number

  // Joinery — how panels connect to each other
  BOTTOM_JOIN:      'sides_outside' | 'bottom_outside'    // sides span full height vs bottom spans full width
  BOTTOM_BACK_JOIN: 'back_on_bottom' | 'butts_into_back'  // bottom runs behind back vs stops at back inner face
  BACK_JOIN:        'between_sides' | 'behind_sides'      // back fits between sides vs wraps behind them
  TOP_BACK_JOIN:    'butts_into_back' | 'sits_over_back'  // top/rail starts at back inner face vs runs full depth over back
  RAIL_JOIN:        'between_sides' | 'on_top_of_sides'   // top rail fits between sides vs sits on top
  // Shaped cabinets (z_cabinet_shape 4a): two panels meeting at an angle other
  // than 90° — one runs through and the other's end is bevelled flat against
  // it, or both are mitred on the corner line.
  ANGLE_JOIN:       'butt_bevel' | 'mitre'

  // Edging defaults (optional — falls back to DEFAULT_EDGING if absent)
  EDGING?:  EdgingDefaults
}

// ── Joinery Configuration ─────────────────────────────────────
// Controls how case panels connect to each other.
// Defaults match Standard Frameless EU (sides outside, all between).

export interface JoineryConfig {
  // Side-to-Bottom: which panel is dominant (full-size)?
  bottom_join:    'sides_outside' | 'bottom_outside'

  // Side-to-Back: does the back sit between the sides or behind them?
  back_join:      'between_sides' | 'behind_sides'

  // Bottom-to-Back: does the back panel start above the bottom panel?
  back_on_bottom: boolean

  // Side-to-Rail/Top: does the top element sit between the sides or on top of them?
  // When 'on_top_of_sides', sides are shorter by T.
  rail_join:      'between_sides' | 'on_top_of_sides'
}

export const DEFAULT_JOINERY: JoineryConfig = {
  bottom_join:    'sides_outside',
  back_join:      'between_sides',
  back_on_bottom: true,
  rail_join:      'between_sides',
}

// Default construction rules — Standard Frameless EU
export const DEFAULT_RULES: ConstructionRules = {
  TOEH: 150, TOE_TYPE: 'ladder', TOEFC: 16.5, TOESP: 450,
  TOESCF: 40, TOESCB: 0, TOESCL: 0, TOESCR: 0,
  SCRBK: 0, SCRBT: 0, SCRL: 0, SCRR: 0, SCRT: 0,
  TOP_TYPE: 'front_rail', BOTTOM_TYPE: 'full', RD: 100, RAIL_ORIENT: 'horizontal', BACK_RAIL_ORIENT: 'horizontal',
  BACK_TYPE: 'panel', BKRH: 100,
  ADJSB_F: 10, ADJSB_B: 0, ADJSL: 1, ADJSR: 1, ADJ_DRILL: 'per_shelf', ADJ_ROWS: 0, ADJ_HOLE_SB: 0, ADJ_BACK_MIN_W: 0,
  FIXSB_F: 0, FIXSB_B: 0,
  IDCL: 2, IDCR: 2, IDFAO: 0, SLIDE_SETBACK: 20,
  REVT: 4, REVB: 0, REVL: 1, REVR: 1,
  REVENDL: 2, REVENDR: 2, GAPC: 2, GAPR: 2, FPGAP: 20, RAILH: 45, RAILUP: 5, RAILCUT: 5, RAILBLK: 15, RAILBLKD: 10, RAILBLKZ: 12,
  RAILSB: 16.5, RAILSBX: 10, RAILSBFR: 50,
  BINUP: 140, BINGAP: 10,
  FACBUF: 2, FACINS: 0, INSGAP: 2,
  BOTTOM_JOIN: 'sides_outside', BOTTOM_BACK_JOIN: 'back_on_bottom',
  BACK_JOIN: 'between_sides', TOP_BACK_JOIN: 'butts_into_back', RAIL_JOIN: 'between_sides',
  ANGLE_JOIN: 'butt_bevel',
}

// ── Drawer Types ─────────────────────────────────────────────
export type DrawerType = 'system' | 'five_piece'

// What sits behind a drawer FRONT: a drawer box, or a pull-out bin (z_bin_cabinet).
// A bin builds no box: the bin product brings its own runners + door brackets.
export type DrawerFrontType = DrawerType | 'bin'

export interface DrawerTypeConfig {
  type: DrawerFrontType
  // system drawer: references a specific slide product — box_height comes from slide.box_height
  slide_product_id?: string
  // five_piece / inner: box_height = face_opening_height − height_adjustment
  height_adjustment?: number
  // system drawer: overrides the method's DB_TOP_CLEAR for this zone only (mm).
  top_clearance?: number
}

// ── Slide Product ─────────────────────────────────────────────
// Mirrors a row in hardware_slides. One row = one specific NL + height variant.
export interface SlideProduct {
  id:               string
  name:             string
  brand:            string | null
  nominal_length:   number | null   // e.g. 450 mm (the NL)
  box_height:       number | null   // e.g. 128 mm — drives system drawer box height
  side_deduction:   number          // total width deducted from opening (both sides)
  runner_thickness: number          // thickness of each slide rail (for 3D, mm)
  min_runner_depth: number | null   // min drawer depth this slide handles
  max_runner_depth: number | null   // max drawer depth this slide handles
  soft_close:       boolean
  full_extension:   boolean
  cost_per_pair:    number | null
  colour:           string | null   // hex colour for 3D rendering
  // 3D model (optional — null falls back to box rendering)
  model_url:        string | null
  model_format:     'glb' | 'stl' | 'obj' | null
  model_scale:      number          // unit-correction multiplier (default 1.0)
  model_anchor_x:   number          // nudge (mm) from convention origin
  model_anchor_y:   number
  model_anchor_z:   number
  // Drilling this slide imposes on the surfaces it touches (cabinet member +
  // drawer-box parts). Empty = no slide holes. Loaded from drawer_slide_operations.
  drill_ops:        SlideDrillOp[]
  // z_bin_cabinet: 'bin' rows are pull-out bin frames (runners included).
  // nominal_length = min inside depth, box_height = bin height. Never offered
  // as drawer runners.
  kind?:             'slide' | 'bin'
  // z_runner_models: draw this runner from a parametric family at its own
  // nominal_length × box_height (an uploaded model_url wins over it).
  drawn_as?:         RunnerFamily | null
  inside_width_min?: number | null   // bins: clear width between the mounting faces
  inside_width_max?: number | null
}

export type RunnerFamily = 'dragon_pro'

// Slide schedule entry: depth+height tier → specific slide product
export interface SlideScheduleEntry {
  id:               string
  schedule_id:      string
  depth_threshold:  number   // NL of the slide (e.g. 450) — used as max available depth for selection
  height_threshold: number   // minimum opening height required, e.g. 104 (= box_height of that slide)
  slide_id:         string
}

// ── Slide Drilling ────────────────────────────────────────────────
// A drilling/routing op a slide imposes on a surface it touches. Mirrors a row
// in drawer_slide_operations (child of hardware_slides). Conceptually the slide
// analogue of JointTypeOp, but keyed by a semantic target_surface instead of a
// seam's part_a/part_b — one slide can drill into several surfaces (esp.
// undermount: cabinet member + drawer bottom + back + front dowels).

// Surfaces a slide can drill into. cabinet_member = the gable/divider the runner
// mounts to; the rest are drawer-box parts (drawer_front = the visible face).
export type SlideDrillSurface =
  | 'cabinet_member' | 'drawer_side' | 'drawer_bottom' | 'drawer_back' | 'drawer_front'

// Handedness. 'both' mirrors the op for the left+right rails (the common case
// for symmetric fixings); 'left'/'right' pin it to one rail.
export type SlideDrillSide = 'both' | 'left' | 'right'

export interface SlideDrillOp {
  id:                string
  slide_id:          string
  operation_order:   number
  target_surface:    SlideDrillSurface
  machine_operation: JointMachineOp     // 'drill' | 'route' | 'pocket' (shared with joints)
  tool_diameter_mm:  number
  depth_mm:          number
  along_off_mm:      number   // position down the slide/box from its front datum
  up_off_mm:         number   // height (or across, for bottom faces)
  qty:               number
  spacing_mm:        number | null      // gap between repeats (null = single hole)
  repeat_axis:       'along' | 'up'     // direction repeated holes step (default 'up')
  side:              SlideDrillSide
  // Three-column tool pattern (drill_block_3_tool_assignment_refactor):
  // exactly one of router_tool_id / drill_id is set, or auto_tool picks at G-code time.
  router_tool_id:    string | null
  drill_id:          string | null
  auto_tool:         boolean
  notes:             string | null
  expressions:       Record<string, string> | null  // same evaluator as joints
}

// A slide drill op resolved to an absolute cabinet-space hole position. Same
// shape as jointDrilling's DrillOpPos so the 3D/2D views render it identically;
// kept here (not importing DrillOpPos) so the resolver stays free of view deps.
export type SlideDrillAxis = 'x-' | 'x+' | 'y-' | 'y+' | 'z-' | 'z+'

export interface ResolvedSlideDrill {
  x: number; y: number; z: number   // entry point on the target surface (cabinet coords)
  axis:     SlideDrillAxis           // direction the bore travels into the material
  radius:   number                   // tool_diameter_mm / 2
  depthLen: number                   // bore depth (capped for drawer_front)
  surface:  SlideDrillSurface
  side:     'left' | 'right'         // which rail produced it
  machine_operation: JointMachineOp  // drill | route | pocket (for labelling)
  // 'db_back_joint' = a drawer back → bottom fixing hole (DB_BACK_JOINT_ID), carried
  // on the left rail's drills so every view + the optimiser pick it up; not a runner hole.
  source?:  'db_back_joint'
  dir?:     { x: number; y: number; z: number }   // exact bore direction once turned off-axis (cabinetSlideDrills)
}

// ── Drawer Box Edging ─────────────────────────────────────────
export type DbEdgingKey = 'db_left_side' | 'db_right_side' | 'db_bottom' | 'db_front' | 'db_back'
export type DbEdgingDefaults = Partial<Record<DbEdgingKey, EdgeSides>>

export const DEFAULT_DB_EDGING: Record<DbEdgingKey, EdgeSides> = {
  db_left_side:  ['top', 'left', 'right'],
  db_right_side: ['top', 'left', 'right'],
  db_bottom:     [],
  db_front:      ['top', 'left', 'right'],
  db_back:       ['top', 'left', 'right'],
}

// ── Drawer Box Rules ──────────────────────────────────────────
export interface DrawerBoxRules {
  DB_SIDE_T:             number                         // side/front/back panel thickness (mm)
  DB_BOTTOM_T:           number                         // bottom panel thickness (mm)
  DB_BOTTOM_JOIN:        'dado' | 'screwed'             // how bottom attaches to sides
  DB_DADO_HEIGHT:        number                         // dado groove height from bottom face (mm)
  DB_DADO_DEPTH:         number                         // dado cut depth (mm)
  DB_BACK_SETBACK:       number                         // bottom panel setback from back face (mm)
  DB_JOINT_TYPE:         'butt' | 'dado' | 'dovetail'  // how front/back connect to sides
  DB_BACK_HEIGHT_ADJUST: number                         // deducted from slide box_height to get back panel height (mm)
  DB_BACK_WIDTH_ADJUST:  number                         // deducted from box width to get back panel width (mm)
  DB_BACK_Y_OFFSET:      number                         // raises back panel off box floor (mm), added to auto-calculated backY
  DB_TOP_CLEAR:          number                         // system drawers: mm that must stay clear above the box inside the
                                                        // face opening. Gates slide selection (box_height + DB_TOP_CLEAR must
                                                        // fit the opening). Five-piece uses height_adjustment instead.
  DB_RUNNER_RAISE:       number                         // system drawers: lifts runners + box (and the front-fixing hole datum)
                                                        // this much higher in the front, for clearance off the opening bottom (mm)
  DB_BOTTOM_FIT_T:       number                         // board thickness the runner's bottom ledge takes (mm). A thicker bottom
                                                        // (> fit + 0.5, so 16.5 board passes) gets an underside rebate on its
                                                        // left + right edges, depth = thickness − fit. 0 = never rebate.
  DB_BOTTOM_REBATE_W:    number                         // width of that rebate in from each edge (mm)
  IDB_FRONT_CLEAR:        number                         // inner-drawer face per-side clearance from compartment opening (mm)
  IDB_FRONT_TOP_ADJUST:    number                         // mm added above the box top (positive grows upward)
  IDB_FRONT_BOTTOM_ADJUST: number                         // mm added below the box bottom (positive grows downward)
  IDB_FRONT_WIDTH_ADJUST:  number                         // added to inner-drawer face width  (mm); 0 = opening minus 2×clearance. Centred.
  IDB_DRAWER_Z_SETBACK:    number                         // mm the entire inner drawer (box + front) is recessed into the cabinet from the slide front
  DB_EDGING?:            DbEdgingDefaults               // per-part edge sides (absent = use DEFAULT_DB_EDGING)
  // Back → bottom fixing holes (z_drawer_back_screws): a joints-library joint whose
  // drill ops bore through the box back into the bottom's back edge. null/absent = none.
  // The ops are attached at load time (loadCabinetInput), never saved on the method.
  DB_BACK_JOINT_ID?:     string | null
  DB_BACK_JOINT_OPS?:    JointTypeOp[]
}

export const DEFAULT_DB_RULES: DrawerBoxRules = {
  DB_SIDE_T:             12,
  DB_BOTTOM_T:           6,
  DB_BOTTOM_JOIN:        'dado',
  DB_DADO_HEIGHT:        12,
  DB_DADO_DEPTH:         8,
  DB_BACK_SETBACK:       25,
  DB_JOINT_TYPE:         'butt',
  DB_BACK_HEIGHT_ADJUST: 0,
  DB_BACK_WIDTH_ADJUST:  0,
  DB_BACK_Y_OFFSET:      0,
  DB_TOP_CLEAR:          0,
  DB_RUNNER_RAISE:       0,
  DB_BOTTOM_FIT_T:       16,
  DB_BOTTOM_REBATE_W:    16,
  IDB_FRONT_CLEAR:         2,
  IDB_FRONT_TOP_ADJUST:    0,
  IDB_FRONT_BOTTOM_ADJUST: 0,
  IDB_FRONT_WIDTH_ADJUST:  0,
  IDB_DRAWER_Z_SETBACK:    0,
}

// ── Joint Types ───────────────────────────────────────────────

// One cabinet_instances.carcase_joints entry. Historically a joint_type_id
// string (override) or null (suppressed); the object form adds a per-seam
// rows override — `joint` omitted means "inherit the joint from the cascade,
// only override the rows".
export type SeamJointAssign = string | null | { joint?: string | null; rows?: number }

// The joint component of an assignment: string = override, null = suppressed,
// undefined = inherit from the CM cascade.
export function seamAssignJoint(v: SeamJointAssign | undefined): string | null | undefined {
  if (v === undefined || v === null || typeof v === 'string') return v
  return v.joint
}

// The rows component (adj-shelf seams): undefined = no per-seam override.
export function seamAssignRows(v: SeamJointAssign | undefined): number | undefined {
  const r = (v !== null && typeof v === 'object') ? v.rows : undefined
  return r && r > 0 ? r : undefined
}

export type JointTargetPart = 'part_a' | 'part_b'
export type JointMachineOp  = 'drill' | 'route' | 'pocket' | 'saw'
// inside / outside: part_a's face that looks into / out of the cabinet, picked
// per seam (a bottom's top face, a top's underside, a back's front face) —
// face-machined fittings that must stay hidden, e.g. the Lamello Cabineo
// pocket (z_joints/CABINEO-SPEC.md).
export type JointFace       = 'normal' | 'end' | 'top' | 'bottom' | 'inside' | 'outside'

export interface JointTypeOp {
  id:                string
  joint_type_id:     string
  operation_order:   number
  target_part:       JointTargetPart
  machine_operation: JointMachineOp
  face:              JointFace
  tool_diameter_mm:  number
  depth_mm:          number
  offset_x_mm:       number
  offset_y_mm:       number
  offset_z_mm:       number
  qty:               number
  spacing_mm:        number | null
  // 2nd axis: holes across the joint edge, centred on the joint line
  // (e.g. the vertical adjustable-shelf pin cluster on a gable face).
  qty2:              number
  spacing2_mm:       number | null
  // Three-column tool pattern (drill_block_3_tool_assignment_refactor).
  router_tool_id:    string | null
  drill_id:          string | null
  auto_tool:         boolean
  notes:             string | null
  expressions:       Record<string, string> | null
  // Drop this op's holes that land within this distance (mm, measured on the
  // drilled face) of a hole from another op on the same part — e.g. a curved
  // end block's face screws give way to its end screws (z_curved_end C3). null = keep all.
  skip_near_mm?:     number | null
  // part_b face bores are through-bored by default (carcase screws); stopped
  // keeps the authored depth — a concealed fitting's blind screw hole.
  stopped?:          boolean
  // Bought-in fitting that goes in each set of this op (one per first-axis
  // step) — an Accessories row, e.g. the Lamello Cabineo (z_joints C4).
  // fitting = the row, joined by the loaders that draw it.
  fitting_id?:       string | null
  fitting?:          JointFitting | null
}

export interface JointFitting {
  id:     string
  name:   string
  colour: string | null
  model:  { url: string; format: string; scale: number } | null
}

// joint_type_operations select for loaders that resolve cabinets: the row plus
// its fitting's Accessories row (rowToJointTypeOp maps it).
export const JOINT_OP_SELECT = '*, fitting:fitting_id(id, name, colour, model_url, model_format, model_scale)'

// Single source of truth for mapping a raw joint_type_operations row to a
// JointTypeOp — every loader must use this so new columns can't silently drop
// out of one copy of the mapping (qty2/spacing2_mm once did exactly that).
export function rowToJointTypeOp(op: Record<string, unknown>): JointTypeOp {
  return {
    id:                op.id as string,
    joint_type_id:     op.joint_type_id as string,
    operation_order:   op.operation_order as number,
    target_part:       op.target_part as JointTargetPart,
    machine_operation: op.machine_operation as JointMachineOp,
    face:              (op.face as JointFace) ?? 'normal',
    tool_diameter_mm:  op.tool_diameter_mm as number,
    depth_mm:          op.depth_mm as number,
    offset_x_mm:       (op.offset_x_mm as number) ?? 0,
    offset_y_mm:       (op.offset_y_mm as number) ?? 0,
    offset_z_mm:       (op.offset_z_mm as number) ?? 0,
    qty:               (op.qty as number) ?? 1,
    spacing_mm:        (op.spacing_mm as number | null) ?? null,
    qty2:              (op.qty2 as number) ?? 1,
    spacing2_mm:       (op.spacing2_mm as number | null) ?? null,
    router_tool_id:    (op.router_tool_id as string | null) ?? null,
    drill_id:          (op.drill_id as string | null) ?? null,
    auto_tool:         (op.auto_tool as boolean) ?? false,
    notes:             (op.notes as string | null) ?? null,
    expressions:       (op.expressions as Record<string, string> | null) ?? null,
    skip_near_mm:      op.skip_near_mm != null && Number(op.skip_near_mm) > 0 ? Number(op.skip_near_mm) : null,
    stopped:           op.stopped === true,
    fitting_id:        (op.fitting_id as string | null) ?? null,
    fitting:           rowToJointFitting(op.fitting),
  }
}

function rowToJointFitting(r: unknown): JointFitting | null {
  if (!r || typeof r !== 'object') return null
  const f = r as Record<string, unknown>
  const url = f.model_url as string | null
  return {
    id: f.id as string, name: (f.name as string) ?? '', colour: (f.colour as string | null) ?? null,
    model: url ? { url, format: (f.model_format as string) ?? 'glb', scale: Number(f.model_scale) || 1 } : null,
  }
}

// A joint assignment resolved for one seam — ready for 3D display and eventual drilling spec export
export interface ResolvedSeamJoint {
  seam_key:        string         // e.g. "bottom:left_side"
  joint_type_id:   string
  joint_type_name: string
  source:          'cabinet' | 'method'   // per-cabinet override vs CM default
  part_a_key:      string         // first part in the seam key (e.g. "bottom")
  part_b_key:      string         // second part (e.g. "left_side")
  ops:             JointTypeOp[]
  // Only set for the back:bottom seam — selects the drill orientation:
  // 'butts_into_back' → front-to-back (Z) holes, 'back_on_bottom' → vertical (Y) holes.
  bottom_back_join?: 'back_on_bottom' | 'butts_into_back'
  // Only set for internal seams (shelf/divider ↔ support). The seam key encodes
  // the part edge ('int_adj_shelf_0:left'), NOT the support part — the actual
  // support lives in part_b_key ('left_side' | 'int_divider_1' | 'bottom' | …),
  // so it can change (e.g. a divider inserted) without invalidating overrides.
  internal_edge?: 'left' | 'right' | 'top' | 'bottom'
  // Full-bank adj-shelf drilling (ADJ_DRILL: 'full_bank'): the vertical extent
  // of the compartment this bank spans. One seam per compartment side (anchored
  // to its lowest shelf) replaces the per-shelf cluster seams; holes run the
  // bank at the joint's spacing2 pitch, centred in the extent.
  bank?: { y0: number; y1: number }
  // Adj-shelf row-count override (per-seam entry, else cabinet ADJ_ROWS rule):
  // cluster mode replaces the joint's qty2; bank mode replaces the auto count.
  rows_override?: number
  // Shaped cabinets (z_cabinet_shape L3): a seam on a turned / per-edge panel.
  // Drilled in a frame turned `turn`° about Y (multiple of 90) where the
  // receiving panel faces ±X (kind 'side', part A on the `side` of it) or the
  // back panel lies along X with the bottom / full top in front (kind
  // 'back_bottom' / 'back_top'); the holes are turned back to cabinet coords.
  // Key `${part_a}|${part_b}`.
  shaped?: { turn: number; kind: 'side' | 'back_bottom' | 'back_top'; side: 'left' | 'right' }
  // Generator-declared seam (z_curved_end C3): the generator knows exactly
  // where its parts meet, so it states the joint line instead of the resolver
  // finding it. Drilled by declaredSeamDrillOps. Key `${part_a}|${part_b}`.
  declared?: DeclaredSeamGeom
}

// A declared joint line in cabinet coords. offset_z / spacing run `along` from
// `origin`; offset_y runs `across` the contact (width CW — A's thickness for an
// edge on a face, a strip's width for face-to-face). Part B (an upright, turned
// AY) is drilled through from its inner face; part A's ops enter at the contact
// plane heading `toward` A.
export interface DeclaredSeamGeom {
  origin: { x: number; y: number; z: number }
  along:  { x: number; y: number; z: number }
  across: { x: number; y: number; z: number }
  toward: { x: number; y: number; z: number }
  length: number
  width:  number
  // Part B is a flat part (a shelf / top) bored along this axis from the face
  // at `at` — instead of an upright's inner face (z_rangehood flue box).
  bore_b?: { axis: 'x+' | 'x-' | 'y+' | 'y-' | 'z+' | 'z-'; at: number }
}

// What a generator declares; resolveJoints adds the joint assignment cascade.
export interface DeclaredSeam {
  seam_key:    string   // `${part_a}|${part_b}`
  generic_key: string   // construction-method default key, e.g. 'crv_fix:former'
  // Joint the part itself names (a rail end support's library joint, z_accessories
  // A8) — used when neither the cabinet nor the construction method sets one.
  joint_type_id?: string
  part_a_key:  string
  part_b_key:  string
  geom:        DeclaredSeamGeom
}

// ── Drawer Box Input ──────────────────────────────────────────
export interface DrawerBoxInput {
  box_width:         number   // outer width (mm)
  box_height:        number   // outer height (mm)
  box_depth:         number   // runner depth (mm)
  material:          Material
  edgeband_id?:      string
  bottom_material?:  Material  // if omitted, falls back to material
  bottom_edgeband_id?: string
  front_material?:   Material  // if omitted, falls back to material (used by inner drawers)
  front_edgeband_id?: string
  rules:             DrawerBoxRules
  slide_box_height?: number   // slide product box_height — when provided, drives back panel height
}

// ── Resolved Drawer Box Part ──────────────────────────────────
export type DrawerBoxPartType = 'db_left_side' | 'db_right_side' | 'db_bottom' | 'db_front' | 'db_back'

export interface ResolvedDrawerBoxPart extends ResolvedPart {
  part_type: DrawerBoxPartType
  // db_bottom thicker than the runner ledge takes (18 board in a 16 runner):
  // the underside rebate along its left + right edges (DB_BOTTOM_FIT_T).
  // seamDrillSync turns it into generated route pockets. Not persisted.
  rebate?: { depth: number; width: number }
  // Part cut-out holes (z_rangehood R11, db_bottom): loops in the outline's
  // frame, as case_parts.cutouts. Notches change `outline`.
  cutouts?: { pts: OutlinePt[]; skin: number }[]
}

// ── Kick run (joined toe kicks across a straight run) ─────────────────────────
// A joined kick run is owned by a synthetic "kick assembly" cabinet (toe-kick
// only) sized to the whole run; the member cabinets stop drawing their own kicks.
// loadCabinetInput attaches this to any cabinet linked to a run:
//   • role 'assembly' → resolveToekick builds the continuous kick from the
//     assembly's own DX (run length) and DZ (deepest member depth), with split.
//   • role 'member'   → resolveToekick resolves nothing.
// Mirrors the kick_runs table. See z_kick_join/KICK-JOIN-PLAN.md.
// 'manual' (z_kick_join KS1): face_splits / sub_splits are seam positions in mm
// from the kick's left end; the kick back is the sub front mirrored (L - x), so
// its longest piece starts at the opposite end.
export type KickSplitMode = 'equal' | 'exact' | 'manual'

export interface KickRunInput {
  run_id:             string
  role:               'assembly' | 'member'
  max_segment_length: number | null      // null / 0 = one piece (equal / exact)
  split_mode:         KickSplitMode
  face_splits?:       number[] | null    // manual: face seams (mm from the kick's left end)
  sub_splits?:        number[] | null    // manual: sub front seams; back = mirrored
}

// Panel door profile (rules.PANEL_PROFILE): the room / job door style's routing
// ops, evaluated per panel piece by src/lib/panelProfile.ts.
export interface PanelProfileSpec {
  face:         'left' | 'right' | 'front' | 'back'
  profile_type: NonNullable<ResolvedDoorStyleInput['profile_type']>
  ops:          RawProfileOp[]
}

// ── Cabinet Input ─────────────────────────────────────────────
// Everything the resolver needs to know about a cabinet
export interface CabinetInput {
  // Panel door profile (rules.PANEL_PROFILE + the room / job door style). Absent = none.
  panel_profile?: PanelProfileSpec | null
  // Identity
  id:             string
  assembly_class: 'base' | 'wall' | 'tall' | 'base_corner' | 'wall_corner' | 'tall_corner'
  label?:         string
  // Cabinet bottom above the floor (instance pos_z; a kick-run member sits on its
  // kick). Cabinet frame y = 0 is this height. Used for heights off the floor (D26).
  pos_z?:         number

  // Master dimensions
  DX:             number   // overall width
  DY:             number   // overall height (including toe kick for base)
  DZ:             number   // overall depth

  // Module switches
  has_carcass:    boolean
  has_internal:   boolean
  has_face:       boolean
  has_toekick:    boolean

  // Top / toe overrides
  top_type?:      ConstructionRules['TOP_TYPE']
  bottom_type?:   ConstructionRules['BOTTOM_TYPE']
  toe_type?:      ConstructionRules['TOE_TYPE']

  // Shaped-cabinet plan outline (z_cabinet_shape/). Absent/null = rectangle.
  // Evaluated against DX/DZ inside the resolver, so a resize needs no reload.
  footprint?:     import('../cabinetShape/footprint').Footprint | null

  // Bulkhead (z_bulkhead): fascia + returns + cleat from resolveBulkhead.
  bulkhead?:      import('../bulkhead').BulkheadSettings | null
  // Board of the bulkhead's shadowline split rail (z_bulkhead B7); absent = no rail.
  split_material?: Material
  // Curved fixed-panel cabinet (z_curved_end): every part from resolveCurvedEnd.
  curved_end?:    import('../curvedEnd/settings').CurvedEndSettings | null
  // Floating shelf (z_floating_shelf): boards, strips + cleats from resolveFloatShelf.
  float_shelf?:   import('../floatShelf').FloatShelfSettings | null
  // Undermount rangehood (z_rangehood R5): hole, flue notch, shelf height, flue box.
  rangehood?:     import('../rangehood').RangehoodSettings | null
  // Part cut-outs (z_rangehood R1): holes added to the resolved parts by applyPartCutouts.
  part_cutouts?:  import('../partCutouts').PartCutouts | null
  // Height split (z_cabinet_split): sides + back cut at these heights (cabinet frame).
  split?:         import('../cabinetSplit').CabinetSplit | null
  // Island back panel (z_island_back_panel): sheet-width pieces from resolveBackPanel.
  back_panel?:    import('../backPanel').BackPanelSettings | null

  // Kick-run membership — present only when this cabinet is joined into a kick
  // run. The lead member resolves the whole run's continuous toe kick; the rest
  // resolve none. Populated by loadCabinetInput. See z_kick_join/KICK-JOIN-PLAN.md.
  kick_run?:      KickRunInput

  // Neighbour context
  left_neighbour:  'cabinet' | 'end_panel' | 'wall' | 'freestanding'
  right_neighbour: 'cabinet' | 'end_panel' | 'wall' | 'freestanding'

  // Exposed interior flag
  exposed_interior: boolean

  // Materials (resolved before passing to resolver)
  material:        Material   // primary carcass material
  door_material:   Material   // face material
  // Thickness of the door style a plain door on this cabinet gets (room → job
  // style's blank). Formulas read it as t.door; absent = door_material.DZ.
  door_thickness?: number
  shelf_material:  Material   // shelf material
  // Exposed material — every visible non-door part resolves here: end panels,
  // fillers, island back panels, open shelves, and the whole carcass when
  // exposed_interior is set (loadCabinetInput swaps material/shelf_material).
  // Required: schedules must carry an 'exposed' row (no fallback by design).
  exposed_material: Material
  // Case back board when it differs from the carcass (role 'back', e.g. a
  // cabinet-level material_overrides.back: 33 box with an 18 back). Absent =
  // the carcass material.
  back_material?: Material
  // Gable boards when one end differs from the carcass (roles 'left_side' /
  // 'right_side', e.g. a 33 box with an 18 right gable lining up with the
  // back of the box it meets). Absent = the carcass material.
  left_side_material?:  Material
  right_side_material?: Material
  // Vertical divider board when it differs from the carcass (role 'divider',
  // room / job Materials tab or cabinet material_overrides — e.g. 16.5 dividers
  // in a 33 open unit). Absent = the carcass material (exposed on open interiors).
  divider_material?:    Material
  divider_edgeband_id?: string
  // Finger-pull backing rail board when it differs from the front it backs (role
  // 'finger_rail', job / room Materials tab or material_overrides — e.g. a metallic
  // rail behind woodgrain fronts, RHK6586). Absent = the front's board + tape.
  finger_rail_material?:    Material
  finger_rail_edgeband_id?: string
  toekick_face_material:     Material
  toekick_interior_material: Material

  // Edgeband IDs per material role (resolved from schedule, optional)
  interior_edgeband_id?:         string
  door_edgeband_id?:             string
  shelf_edgeband_id?:            string
  exposed_edgeband_id?:          string
  toekick_face_edgeband_id?:     string
  toekick_interior_edgeband_id?: string

  // Warnings raised while loading materials (z_material_colours MC3), e.g.
  // COLOUR_NOT_CHOSEN; the resolver starts its warning list with these.
  material_warnings?: ResolverError[]

  // Slide hardware (for inner drawers — legacy scalar, kept for fallback)
  slide_side_deduction: number

  // Default drawer type — sourced from the drawer box method (project-level field removed)
  default_drawer_type?: DrawerType

  // Default drawer type for inner drawers — sourced from the inner drawer method
  // (cabinet → room → project → shop). Used as a fallback when an inner-drawer
  // fitting has no explicit drawer_type set.
  default_inner_drawer_type?: DrawerType

  // Drawer box construction (face-zone drawers) — material/edgebands come from
  // the drawerbox schedule (room → project → shop), falling back to the assembly
  // schedule's 'drawerbox' role, then interior.
  drawer_material?:   Material          // drawer box panels (e.g. 12mm HMR)
  drawer_edgeband_id?: string
  drawer_bottom_material?:   Material
  drawer_bottom_edgeband_id?: string
  drawer_box_rules?:  DrawerBoxRules    // box joinery rules (defaults to DEFAULT_DB_RULES)

  // Inner drawer construction — compartment-anchored, kept separate from the face
  // drawers above. Falls back to the face drawer rules/material, then DEFAULT_DB_RULES.
  inner_drawer_box_rules?:  DrawerBoxRules
  inner_drawer_material?:   Material
  inner_drawer_edgeband_id?: string
  inner_drawer_bottom_material?:   Material
  inner_drawer_bottom_edgeband_id?: string
  inner_drawer_front_material?:    Material
  inner_drawer_front_edgeband_id?: string

  // Drawer-box methods referenced by per-fitting `drawer_box_method_id` overrides
  // (keyed by drawer_box_methods.id). Pre-fetched by loadCabinetInput from the
  // distinct ids that appear in InnerDrawerFittings in the tree. When a fitting
  // references a method id present here, the resolver uses these rules instead of
  // `inner_drawer_box_rules`.
  drawer_box_method_rules?: Record<string, DrawerBoxRules>

  // Slide products + schedule (resolved before passing to resolver)
  slide_products?:  SlideProduct[]        // all active slide products available
  slide_schedule?:  SlideScheduleEntry[]  // depth-range → slide_id mapping
  bin_products?:    SlideProduct[]        // active kind='bin' products (z_bin_cabinet)
  accessory_products?: AccessoryProduct[] // active hardware_accessories (z_accessories)

  // Cabinet-level hardware overrides (highest-priority cascade layer). Currently
  // honoured: `slide_id` (forces the drawer slide product, bypassing the schedule).
  // Hinge overrides (`hinge_hardware_id`, `hinge_plate_id`) are applied during
  // hinge input loading, not read here.
  hardware_overrides?: Record<string, unknown>

  // Construction rules (already merged from system → job → room → cabinet)
  rules:           ConstructionRules
  // The same cascade WITHOUT the cabinet layer (system → schedule → method →
  // job → room). Lets a cabinet-level rule_overrides edit be re-merged locally
  // instead of reloading the whole cascade — see dbUpdateCabinet's fast path.
  // Only set by loadCabinetInput; the resolver itself never reads it.
  rules_base?:     ConstructionRules
  // The cabinet's own rule_overrides layer on its own. Inset fronts use it to tell
  // a reveal typed on this cabinet (wins) from a job / room overlay reveal (the
  // inset reveal replaces it). Set by loadCabinetInput + the rule-override fast path.
  cabinet_rules?:  Partial<ConstructionRules>

  // Joint assignments (resolved before passing to resolver)
  carcase_joints?:   Record<string, SeamJointAssign> // per-cabinet overrides: seamKey → joint/suppress/rows (see SeamJointAssign)
  joint_defaults?:   Record<string, string>           // from construction method schedule row: genericSeamKey → joint_type_id
  joint_type_ops?:   Record<string, JointTypeOp[]>   // keyed by joint_type_id
  joint_type_names?: Record<string, string>           // joint_type_id → name

  // Face grid definition
  face_grid:       FaceGridInput

  // Shaped cabinets (z_cabinet_shape Phase 3): face grids for the front facets
  // other than the primary one, keyed by footprint edge id. The primary facet
  // (the straight front, else the longest front edge) uses face_grid. A facet
  // with no entry gets a single door. Door styles for these zones are in
  // resolved_doors under `${edgeId}.${row}_${col}`; '*' = the room/job default.
  faces?:          Record<string, FaceGridInput>

  // Resolved door styles per zone, keyed by `${row_index}_${col_index}`.
  // Populated by loadCabinetInput after walking the cascade (zone → room → job)
  // and loading the style's catalogue (thickness) + profile (+ operations).
  // resolveFace consumes this to override the door panel thickness and evaluate
  // the profile geometry. Absent key = no door style on that zone.
  resolved_doors?: Record<string, ResolvedDoorStyleInput>
  // VJ line layout merged job → room → cabinet (mergeVjLayout); resolveFace
  // adds the zone's own `vj` on top. Null = nothing set above the door.
  vj_layout?: VjLayout | null

  // Internal layout — recursive section tree (structural splits + compartment fittings)
  internal_tree:   Section
  // Vertical gap (mm) between stacked fittings inside an open compartment.
  // Drives both the resolver (emitBoxStack stacking) and the editor preview.
  // Per-cabinet; falls back to a 3mm default when unset. Sourced from
  // `internal_grid.stack_gap` in loadCabinetInput.
  internal_stack_gap?: number

  // ── Hinge inputs (schema v0.6) ──────────────────────────────────────────────
  // Shop-level door-height → count rules, ordered ASC by max_height_mm.
  hinge_count_rules?: HingeRuleInput[]
  // Default hinge cup + plate resolved from the hinge schedule cascade
  // (cabinet → room → job → shop). Null when no hinge schedule is assigned.
  hinge_hardware?:    HingeHardwareInput | null
  hinge_plate?:       HingePlateInput | null
  // Existing persisted hinge_instances for this cabinet, pre-loaded so the
  // resolver can preserve y_locked rows and per-hinge overrides across a
  // re-resolve. Keyed in code by (row_index, col_index, sort_order).
  existing_hinges?:   ExistingHingeInput[]
  // Angled hinges in the library (mount_angle_deg ≠ 0). A shaped cabinet's
  // door that hangs on a panel off square picks the one matching that angle
  // (z_cabinet_shape decision 10).
  angled_hinges?:     HingeHardwareInput[]
  // Pie-corner bi-fold pair (z_cabinet_shape L2): the library hinges flagged
  // pie_role — 'lead' hangs the lead door on its end panel, 'bifold' joins the
  // lead door's pie edge to the trailing door.
  pie_hinges?:        { lead?: HingeHardwareInput; bifold?: HingeHardwareInput }

  // ── Handle inputs (z_handles H1) ────────────────────────────────────────────
  // The effective handle schedule's role rows (cabinet hardware_overrides
  // .handle_schedule_id → room → job → shop → is_default). Absent role = no
  // handle. resolveHandles places one grip on each door / drawer front.
  handle_schedule?:  Partial<Record<HandleRole, HandleScheduleEntryInput>>
  // Every active catalogue handle by id, for per-zone overrides (face_grid
  // zone.handle_id).
  handle_products?:  Record<string, HandleProductInput>
}

// ── Handles (z_handles/HANDLES-SPEC.md) ─────────────────────────────────────
export type HandleRole = 'door_base' | 'door_wall' | 'door_tall' | 'drawer'
export type GripKind   = 'hardware' | 'sharknose' | 'setback' | 'routed' | 'push' | 'rail' | 'channel' | 'linear'

export interface HandleProductInput {
  id:            string
  name:          string
  grip_kind:     GripKind
  handle_type:   string | null
  length:        number | null
  bore_centres:  number | null
  projection:    number | null
  cost_per_unit: number | null
  hole_dia_mm:   number | null                  // null → 5mm
  needs_finger_gap: boolean                     // grip edge gap becomes FPGAP (sharknose, rail)
  // Sharknose (D3): saw blade tilt from vertical, and the edge thickness left
  // at the front. The bevel runs (thickness − land) × tan(angle) along the face.
  bevel_angle_deg: number | null                // null → 45
  bevel_land_mm:   number | null                // null → 0 (knife edge)
  // Linear strip (D17): width across the strip, max screw spacing along it, and
  // the first / last screw's inset from the strip ends.
  strip_width_mm?:   number | null              // null → 35
  screw_spacing_mm?: number | null              // null → 350
  screw_inset_mm?:   number | null              // null → 50
  // Timber pull (D19): a strip of its own stock instead of the front's board —
  // its thickness (null → the front's), material (null → the front's; set =
  // solid timber, no edge tape) and a square rebate on the back of the finger
  // edge in place of the sharknose (null → sharknose).
  strip_thick_mm?:    number | null
  strip_material_id?: string | null
  rebate_mm?:         number | null
  // Custom hole pattern from the handle centre (offset_x along the handle,
  // offset_y across it). Empty → derived: two holes at ±bore_centres/2, or one
  // centre hole when bore_centres is unset (knob).
  holes:         { offset_x: number; offset_y: number }[]
}

export interface HandleScheduleEntryInput {
  handle:              HandleProductInput | null   // null = no handle for this role
  offset_from_edge_mm: number                      // grip edge → nearest hole line
  inset_from_side_mm:  number | null               // doors: non-hinged edge → hole line; null = centred
  orientation:         'horizontal' | 'vertical'
  // Tall doors (D26): handle centre this high off the floor, over the edge
  // offset. null = use offset_from_edge_mm.
  height_aff_mm?:      number | null
}

// One resolved grip on a face zone. x / y = handle centre in zone-local mm
// (from the zone's min corner, DX = width, DY = height); null for grips with
// no position (push-to-open, sharknose).
export interface ResolvedHandle {
  handle_id:   string
  name:        string
  grip_kind:   GripKind
  role:        HandleRole
  source:      'schedule' | 'zone'
  grip_edge:   'top' | 'bottom'
  orientation: 'horizontal' | 'vertical'
  x:           number | null
  y:           number | null
  length:      number | null
  bore_centres: number | null
  projection:  number | null
  // Through-holes in zone-local mm (same frame as x / y). Empty for grips that
  // aren't drilled (push-to-open is hand-drilled; sharknose is sawn).
  holes:       { x: number; y: number }[]
  hole_dia:    number
  // false = a drillable handle whose holes are switched off (D13): still drawn,
  // listed and costed, just not drilled.
  drilled:     boolean
  // The front is sized with a finger gap at its grip edge.
  finger_gap:  boolean
  // That gap in mm: the front's own override (D14), else FPGAP. Null = no gap.
  finger_gap_mm: number | null
  // Sharknose back bevel on the grip edge (null for other grips). run = how far
  // the bevel reaches along the back face from the edge.
  bevel:       { angle_deg: number; land: number; run: number } | null
  // Linear strip handle (D17), zone-local: min corner (x0, y0), size along X / Y,
  // its sharknose edge, the full length it defaults to, and whether the front's
  // own handle_length changed it. Absent for other grips.
  strip?: {
    x0: number; y0: number; w: number; h: number
    bevel_edge: 'top' | 'bottom' | 'left' | 'right'; angle_deg: number; land: number
    full: number; length: number; overridden: boolean
    // Timber pull (D19): own thickness / material, rebate in place of the sharknose.
    t?: number; material_id?: string; rebate?: number
  }
}

// ── Hinge resolver inputs ─────────────────────────────────────────────────────
// Decoupled from the DB row shapes (mirrors how SlideProduct is defined locally).
export interface HingeRuleInput {
  max_height_mm:   number
  hinge_count:     number
  top_inset_mm:    number
  bottom_inset_mm: number
}
export interface HingeBoreHole {
  offset_x: number
  offset_y: number
  diameter: number
  depth:    number
}
export interface HingeHardwareInput {
  id:                 string
  default_hinge_edge: 'left' | 'right' | 'top' | 'bottom'
  cup_x_from_edge_mm: number
  cup_diameter:       number | null
  cup_depth_mm:       number | null
  anchor_holes:       HingeBoreHole[]
  // Combined two-part animated GLB (Section 13). Null when no model uploaded.
  model_combined_url:          string | null
  model_combined_scale:        number
  bore_centre_to_door_face_mm: number | null
  open_angle_deg:              number | null
  // Split hinge body: how far the gable-side HingeArm mesh folds, as a fraction
  // of the door's open angle (0 = arm stays put, 0.5 = folds half, 1 = matches
  // the door). Ignored when the body GLB has no HingeArm mesh.
  model_arm_fold_fraction:     number
  // (door ↔ mounting panel angle) − 90°: 0 = ordinary hinge, 45 = +45° angled.
  mount_angle_deg?:            number
  name?:                       string
  // Pie-corner role (z_cabinet_shape L2): 'lead' = the lead door's hinge to its
  // end panel, 'bifold' = the hinge joining the two doors.
  pie_role?:                   'lead' | 'bifold' | null
  // Bi-fold only: screw holes on the trailing door's back face. offset_x = in
  // from the trailing door's pie edge, offset_y = along the hinge line.
  door_plate_holes?:           HingeBoreHole[]
}
export interface HingePlateInput {
  id:                    string
  plate_offset_mm:       number
  mounting_hole_pattern: HingeBoreHole[]
  compatible_surfaces:   ('side' | 'top' | 'bottom' | 'shelf')[]
  // Separate plate GLB (for hinge models that ship without a plate mesh).
  model_plate_url:       string | null
  model_plate_scale:     number
  // Nudge (mm, cabinet axes) to line the plate model up on the bore.
  model_plate_anchor_x:  number
  model_plate_anchor_y:  number
  model_plate_anchor_z:  number
}
export interface ExistingHingeInput {
  facet?:                  string
  row_index:               number
  col_index:               number
  sort_order:              number
  y_position_mm:           number
  y_locked:                boolean
  hinge_edge:              'left' | 'right' | 'top' | 'bottom'
  mounting_surface:        'auto' | 'side' | 'top' | 'bottom' | 'shelf'
  shelf_snap_tolerance_mm: number
  hinge_plate_id:          string | null
}

// ── Resolved hinge instance + drills ──────────────────────────────────────────
// One physical hinge on a door. Carries the persisted identity, the resolved
// mounting target (as a descriptor that persist maps to a freshly-inserted part
// id), and the cup/plate drill positions in absolute cabinet coords.
export interface ResolvedHingeDrill {
  x: number
  y: number
  z: number
  axis:    'x-' | 'x+' | 'y-' | 'y+' | 'z-' | 'z+'
  radius:  number
  depthLen: number
  // 'marker' = the top-of-cabinet mark on the gable (5 dia x 2 deep, between
  // the top hinge's plate holes) — rides in plate_drills, ignored by clash checks.
  kind:    'cup' | 'anchor' | 'plate' | 'marker'
  // Exact bore direction (unit) when the surface is off-axis — a plate on an
  // angled side panel of a shaped cabinet. `axis` is then the nearest axis.
  dir?:    { x: number; y: number; z: number }
}
// Where the plate fires. part_key identifies a case part; internal_sort_order +
// internal_part_type identify an internal shelf. persist resolves this to the
// new DB row id after case/internal parts are inserted.
export interface ResolvedHingeMountTarget {
  table: 'case_parts' | 'internal_parts' | 'face_zones'
  part_key?: ResolvedCasePart['part_key']
  internal_part_type?: ResolvedInternalPart['part_type']
  internal_sort_order?: number
  // face_zones (bi-fold, z_cabinet_shape L2): the trailing door the plate screws to.
  facet?: string
  row_index?: number
  col_index?: number
}
// Hardware on a turned front zone (shaped cabinets, z_cabinet_shape Phase 3b)
// is resolved in the zone's own square frame — the frame the zone has before
// its AY turn. To reach cabinet coords, rotate by AY (degrees, about +Y) about
// (X, Y, Z) = the zone's min corner, exactly as the zone itself is turned.
export interface HardwareTurn { AY: number; X: number; Y: number; Z: number }

export interface ResolvedHingeInstance {
  facet?:     string          // front facet edge id (absent = primary front)
  turn?:      HardwareTurn    // set when the door is turned (drills are zone-frame)
  // Shaped cabinets: the door hangs on a panel off square, needing a hinge built
  // for this angle (degrees, as hardware_hinges.mount_angle_deg). angle_matched
  // = false when the library has no such hinge and the default was used.
  mount_angle_deg?: number
  angle_matched?:   boolean
  // Pie-corner bi-fold pair (z_cabinet_shape L2): both kinds sit on the lead
  // door. 'bifold' plate drills are on the trailing door's back face, in that
  // door's own square frame (plate_turn), not the lead door's.
  pie?:        'lead' | 'bifold'
  plate_turn?: HardwareTurn
  hinge_name?: string
  row_index:  number
  col_index:  number
  sort_order: number
  hinge_edge: 'left' | 'right' | 'top' | 'bottom'
  y_position_mm: number
  y_locked:      boolean
  mounting_surface: 'auto' | 'side' | 'top' | 'bottom' | 'shelf'
  shelf_snap_tolerance_mm: number
  hinge_hardware_id: string
  hinge_plate_id:    string | null
  // Resolved mounting target (null when unresolved, e.g. no plate/edge match).
  mount_target: ResolvedHingeMountTarget | null
  // Drill ops in absolute cabinet coords.
  cup_drills:   ResolvedHingeDrill[]   // fire on the door back face
  plate_drills: ResolvedHingeDrill[]   // fire on the resolved mounting surface
  // Combined-GLB model for the 3D viewer (null when no model uploaded). The
  // viewer places the bore-centre origin on the door's hinge axis at this
  // hinge's height (local y = y_position_mm inside the door's rotating group).
  model_url:        string | null
  model_scale:      number
  bore_to_door_mm:  number | null   // HingeSpec.bore_centre_to_door_face_mm
  open_angle_deg:   number | null   // HingeSpec.open_angle_deg (mechanical max)
  arm_fold_fraction: number         // split-body HingeArm fold vs door angle
  cup_x_from_edge_mm: number        // door edge → cup bore centre (across width)
  // Separate plate GLB (overrides the combined GLB's HingePlate mesh when set).
  plate_model_url:   string | null
  plate_model_scale: number
  plate_anchor_x:    number
  plate_anchor_y:    number
  plate_anchor_z:    number
}

// ── Face Grid Input ───────────────────────────────────────────
export interface FaceGridInput {
  rows: FaceRowInput[]
  cols: FaceColInput[]
  zones: FaceZoneInput[]
}

// ── Door style input (loaded from the door library, pre-evaluation) ──
// Raw door_profile_operations rows: fixed numeric columns + the expressions
// jsonb (formula override per field, joints pattern). resolveFace evaluates
// these against the resolved panel dimensions.
// door_profile_operations.operation_type (DB CHECK). pocket / raster clear an area;
// route / outline / profile / square_off / groove cut a path; drill is not machined yet.
export type ProfileOpType = 'route' | 'drill' | 'pocket' | 'outline' | 'square_off' | 'profile' | 'groove' | 'raster'
export interface RawProfileOp {
  operation_type:      ProfileOpType
  depth_mm:            number | null
  width_mm:            number | null
  offset_from_edge_mm: number | null
  repeat_axis:         'none' | 'x' | 'y'
  spacing_mm:          number | null
  tool_diameter_mm:    number | null
  face:                'front' | 'back'
  expressions:         Record<string, string> | null
  sort_order:          number
  // Machining (face routes, Phase B step 1): the bit or tool-set recipe, and
  // per-edge offsets that override offset_from_edge_mm on that edge.
  router_tool_id?:     string | null
  tool_set_id?:        string | null
  offset_top_mm?:      number | null
  offset_bottom_mm?:   number | null
  offset_left_mm?:     number | null
  offset_right_mm?:    number | null
  // Glass / mirror pane the op's tool set holds (cnc_tool_sets.glass_thickness_mm
  // set): the opening is cut through and this pane sits in its rebate.
  pane?:               DoorPane | null
}
// `rebate` = how far the tool set's rebate band runs OUT from the opening line on
// each edge + its depth from the back; `clearance_mm` = pane gap each side. Both
// absent on fronts resolved before F8 (the views then show the opening only).
// F9: the pane is a door INSERT (door_inserts row picked on the profile operation,
// or the door's own Face Grid override): `type` = its name, `kind` drives the look.
export interface DoorPane {
  type: string; thickness_mm: number
  insert_id?: string | null
  kind?: 'mirror' | 'glass' | 'other'
  clearance_mm?: number
  rebate?: { top: number; bottom: number; left: number; right: number; depth: number } | null
}
export interface ResolvedDoorStyleInput {
  style_id:            string
  profile_id:          string | null
  thickness_mm:        number
  profile_type:        ResolvedDoorProfile['profile_type'] | null
  ops:                 RawProfileOp[]
  // Linked board material id for the default colour, if the schedule colour
  // points at a materials row — used for face colour in rendering. Optional.
  colour_material_id?: string | null
  // The Colour Ranges colour itself (door_schedule_materials id) — the paint
  // colour on 2pac fronts, where every colour shares one board (z_paint_shop).
  colour_id?: string | null
  // Edge tape for the default colour (edge_banding id), colour-matched. Falls
  // back to the carcass schedule's door_face edgeband when unset.
  edgeband_id?: string | null
  // Which edges of the door blank get banded (from door_catalogue). Falls back
  // to the construction method's EDGING[door] rule when unset.
  edge_band_sides?: EdgeSides | null
  // Bought-in facing stuck on the board's face (z_faced_doors): e.g. 4mm mirror.
  // thickness_mm stays the board (what's cut); the front is board + facing.
  facing?: DoorFacing | null
}

/** A faced door's bought-in layer (z_faced_doors), cut to the door's size. */
export interface DoorFacing { name: string; thickness_mm: number }

export interface FaceRowInput {
  row_index:    number
  height?:      number   // null = equalise
  height_locked: boolean
}

export interface FaceColInput {
  col_index:    number
  width?:       number   // null = equalise
  width_locked: boolean
}

export interface FaceZoneInput {
  row_index:  number
  col_index:  number
  face_type:  'door' | 'drawer_face' | 'false_panel' | 'open'
  hinge_side?: 'left' | 'right' | 'top' | 'bottom'
  face_ins?:  number   // per-zone inset override (0 = overlay, > 0 = inset; 0.01 = flush)
  face_buf?:  number   // per-zone buffer override
  // Inset front's own reveals at the carcass edges (left / right = first / last
  // column, bottom / top = first / last row). Unset = the panel there + INSGAP.
  ins_rev?:   { left?: number; right?: number; top?: number; bottom?: number }
  drawer_type_config?: DrawerTypeConfig  // only used when face_type === 'drawer_face'
  // Per-drawer box raise (mm, − = down): moves the runners + box (and the
  // front-fixing hole datum) on top of DB_RUNNER_RAISE. A drop may take the box
  // below the interior floor — for a carcass with its bottom removed.
  box_raise?: number
  // Per-zone door style assignment (lowest level of the door cascade:
  // zone → room → job). null/undefined = inherit. Lives in the face_grid
  // JSONB so it survives re-resolve (the face_zones table is rebuilt each persist).
  door_style_id?: string | null
  // Per-front colour (door_schedule_materials id) — e.g. one Chalk vanity in a
  // room of 2pac bases. null/undefined = the room / job class colour, or the
  // zone's own style's default colour when door_style_id names another style.
  door_colour_id?: string | null
  // Per-front door PROFILE override (e.g. Glass on a Laminex / Polytec style):
  // the front keeps its style's blank, colour range, colour and tape, and takes
  // this profile's machining instead. null/undefined = the style's own profile.
  door_profile_id?: string | null
  // Per-front INSERT override (door_inserts id, z_faced_doors F9): what sits in this
  // door's opening instead of the profile's own insert (e.g. one door frosted).
  // Only applies where the profile has an insert. null/undefined = the profile's.
  door_insert_id?: string | null
  // Manual hinge positions for a door (mm from the door BOTTOM, along the hinged
  // edge). When set, the resolver uses these exact positions instead of the shop
  // hinge_count_rules — letting the user add/move/remove hinges per door.
  // Undefined = auto (rule-based). Lives in the face_grid JSONB.
  hinges?: number[]
  // Per-zone handle override (hardware_handles.id) — wins over the cabinet's
  // handle schedule (z_handles D7). Undefined = use the schedule.
  handle_id?: string
  // Per-front handle-hole override (z_handles D13). Undefined = inherit the
  // HANDLE_DRILL rule (job → room → cabinet).
  handle_drill?: boolean
  // Per-front grip overrides (z_handles D14). Undefined = inherit.
  grip_edge?:     'top' | 'bottom'   // else from hinge side / assembly class (D5)
  handle_offset?: number             // grip edge → nearest hole (else the schedule row)
  handle_inset?:  number             // doors: non-hinged side → hole line (else the schedule row)
  finger_gap?:    number             // mm at the grip edge, for grips that need one (else FPGAP)
  handle_length?: number             // linear strip (D17): its length (else the front's full width / height)
  // Per-front VJ line layout — lowest level of the job → room → cabinet → door
  // cascade. Undefined / blank keys = inherit.
  vj?: VjLayout
}

// ── Internal Part Inputs ──────────────────────────────────────
export interface AdjShelfInput {
  sort_order:  number
  y_locked:    boolean
  y_position?: number   // only if locked
  col_idx?:    number   // if set, shelf only spans this column (undefined = all columns)
  // Per-shelf overrides
  setback_front?: number
  setback_back?:  number
  clearance_l?:   number
  clearance_r?:   number
}

export interface FixedShelfInput {
  sort_order:  number
  y_position?: number   // null = mid height
  y_locked:    boolean
  col_idx?:    number   // if set, shelf only spans this column (undefined = all columns)
  setback_front?: number
  setback_back?:  number
}

export interface InnerDrawerInput {
  sort_order:    number
  face_zone_row: number   // which face row drives this drawer
  face_zone_col: number
  runner_depth?: number   // override IDRUN
}

export interface InternalDividerInput {
  sort_order:  number
  x_locked:    boolean
  x_position?: number   // mm from interior left face (after side + scribe), equalised if absent
  row_idx?:    number   // opening row index (0 = bottom-most); undefined = full interior height
}

// Stored as internal_grid JSONB on cabinet_instances — legacy flat grid (superseded
// by the recursive section tree below; kept for the resolver's inner-drawer inputs).
export interface InternalGridInput {
  adj_shelves:   AdjShelfInput[]
  fixed_shelves: FixedShelfInput[]
  dividers:      InternalDividerInput[]
}

// ── Internal section tree (recursive internal layout) ─────────────────────────
// The cabinet interior is one root Section. A Section is either an open compartment
// (optionally holding movable adjustable shelves) or a split into child sections —
// horizontally by fixed shelves (hsplit, children stacked bottom→top) or vertically
// by dividers (vsplit, children left→right). This supports independent columns,
// partial-height dividers, and unlimited nesting. Stored as internal_grid = { tree }.
export type SectionSplitType = 'hsplit' | 'vsplit'

// The divider that sits AFTER a child within a horizontal split (between this
// child and the next, bottom→top). Ignored for the last child and for vsplits
// (whose separators are always vertical dividers). 'fixed_shelf' (default) emits
// a fixed shelf; 'adj_shelf' emits an adjustable shelf on pins; 'none' emits no
// part and consumes no thickness — used so a drawer/rollout bay can have an open
// compartment directly above/below it with no shelf between.
export type SectionSeparator = 'fixed_shelf' | 'adj_shelf' | 'none'

export interface SectionChild {
  size?:           number    // locked extent in mm (height for hsplit, width for vsplit); undefined = equalise to fill
  equalise_group?: string    // shared-size group id (e.g. "A"). Members across the tree share one size; computed as min per-split fair share so the group always fits.
  separator?:      SectionSeparator   // hsplit divider after this child; default 'fixed_shelf'
  divider?:        'single' | 'double'   // vsplit divider after this child (z_dividers V-D4): double = two panels back to back; undefined = automatic
  auto_height?:    boolean    // size this bay to its content's real height (a drawer/rollout bay) rather than a fixed/flex size; the rest of the split fills around it
  section:         Section
}

// ── Internal fittings ─────────────────────────────────────────────────────────
// A fitting is a non-structural component placed inside an *open* compartment. It
// occupies the compartment's box; the resolver dispatches each fitting by `type`
// to a resolver that emits ResolvedInternalPart[] (see resolver/fittings.ts).
// Order in the array is bottom→top. Structural separators (fixed shelves as an
// hsplit, dividers as a vsplit) are NOT fittings — they live in the tree as a
// SplitSection. A fixed shelf can also be placed as a fitting (a single shelf in
// a compartment without subdividing it).
export type InternalFittingType =
  | 'adj_shelf' | 'fixed_shelf' | 'inner_drawer' | 'pull_out' | 'accessory'

export interface AdjShelfFitting {
  type:           'adj_shelf'
  y_locked:       boolean
  y_position?:    number   // resolved/locked bottom-face Y; equalised among siblings when unlocked
  setback_front?: number
  setback_back?:  number
  clearance_l?:   number
  clearance_r?:   number
}

export interface FixedShelfFitting {
  type:           'fixed_shelf'
  y_locked:       boolean
  y_position?:    number   // unlocked = compartment mid-height
  // Sit on a face row instead (z_ubo U2): edge 'bottom' → the shelf's top face
  // is the bottom of that row's opening (an oven sits on it); 'top' → its
  // bottom face is the row's top. Wins over y_position; follows the row.
  align_face_row?: { row_index: number; edge: 'bottom' | 'top' }
  setback_front?: number
  setback_back?:  number
}

export interface InnerDrawerFitting {
  type:                  'inner_drawer'
  drawer_box_method_id?: string        // inner-drawer construction method (DrawerBoxRules source)
  drawer_type?:          DrawerType
  slide_product_id?:     string
  height?:               number         // box height; defaults from slide / construction
  y_position?:           number         // bottom of the box within the compartment
  y_locked?:             boolean
  clearance_l?:          number
  clearance_r?:          number
  runner_depth?:         number
}

export interface PullOutFitting {
  type:              'pull_out'
  height?:           number   // side/back height of the tray
  y_position?:       number
  y_locked?:         boolean
  slide_product_id?: string
  runner_depth?:     number
  clearance_l?:      number
  clearance_r?:      number
}

export interface AccessoryFitting {
  type:        'accessory'
  key?:        string    // references parts_library.key (e.g. WINE_RACK, FILE_RAIL) — geometry TBD
  // Hanging rail product (hardware_accessories, z_accessories A5); unset = the default rail.
  product_id?: string
  // Rail supports (z_accessories A6): each end's support (default end support),
  // centre pillar count (default one per max_span_mm), drilling on (default).
  supports?:   RailSupportsSetting
  // Hanging rail running front to back (Mark 2026-11-02, RHK6581 Bed 2): centred
  // across the width, `run_inset` (20) off the back and the front; no supports
  // (fitted and drilled by hand).
  run?:        'depth'
  run_inset?:  number
  height?:     number
  y_position?: number
  y_locked?:   boolean
  notes?:      string
}

export type RailEndSupport = 'end_support' | 'end_pillar' | 'none'
export interface RailSupportsSetting {
  left?:   RailEndSupport
  right?:  RailEndSupport
  centre?: number
  drill?:  boolean
}

export type InternalFitting =
  | AdjShelfFitting | FixedShelfFitting | InnerDrawerFitting | PullOutFitting | AccessoryFitting

export interface OpenSection {
  type:     'open'
  fittings: InternalFitting[]   // placed contents (do not subdivide the compartment)
}

export interface SplitSection {
  type:     SectionSplitType
  children: SectionChild[]       // N children ⇒ N−1 separators between them
  // Half-check every fixed shelf × divider crossing in this subtree (z_dividers
  // V5): dividers run full height, shelves full width, notched where they cross.
  half_check?: boolean
}

export type Section = OpenSection | SplitSection

// New internal_grid JSONB shape.
export interface InternalLayout {
  tree: Section
}

export const EMPTY_SECTION: OpenSection = { type: 'open', fittings: [] }

// ── Resolved Output ───────────────────────────────────────────
// What the resolver returns — ready to write to Supabase

// Custom part as carried on a resolved cabinet for room-level rendering. A
// structural subset of the UI's CabinetCustomPart (canvasDB) — kept here to avoid
// a resolver→UI import. Cabinet-space extents come from customExtents(orientation).
export interface ResolvedCustomPart {
  id:           string
  name:         string | null
  material_id:  string | null
  dx: number; dy: number; dz: number
  x: number;  y: number;  z: number
  // Turn in degrees about the min corner (x, y, z) — customPartBox.customRotOv.
  ax?: number | null; ay?: number | null; az?: number | null
  edge_top: boolean; edge_bottom: boolean; edge_left: boolean; edge_right: boolean
  visible:       boolean
  show_in_room:  boolean
  // Room views this part is hidden in (z_display_layers/PART-HIDE-SPEC.md).
  hide_views?:   PartHideView[]
  orientation:   'flat' | 'side' | 'front'
  // Room loaders only: parts_library key (applied_panel / filler_strip / …) —
  // drives the display-layer item (src/lib/displayLayers/customPartKinds.ts).
  part_library_id?: string | null
  library_key?:     string | null
  // Cut-outs (z_rangehood R3): the user's list, and what the resolve cut from
  // it — outline (horizontal frame, like a carcass bottom) + hole loops.
  part_cutouts?: import('../partCutouts').Cutout[] | null
  outline?:      import('../shapePath').OutlinePt[] | null
  cutouts?:      { pts: import('../shapePath').OutlinePt[]; skin: number }[] | null
}

/** An open face cell: X / Y = its left / bottom in cabinet space, DX × DY its
 *  width × height (the face grid cell, same frame as a front in that cell). */
export interface ResolvedOpenZone {
  row_index: number
  col_index: number
  X: number; Y: number
  DX: number; DY: number
}

export interface ResolvedCabinet {
  cabinet_id:    string
  // Panel door profile carried from the input (src/lib/panelProfile.ts evaluates it per piece).
  panel_profile?: PanelProfileSpec
  // Standalone custom parts (fillers/panels/end panels). Optional — only populated
  // by the room-canvas loader; the cabinet editor reads cabinet_custom_parts directly.
  custom_parts?: ResolvedCustomPart[]
  case_parts:    ResolvedCasePart[]
  // Height split cuts (z_cabinet_split) — the parts stay whole here; the persist
  // payload and the drill rows cut the sides / back (splitCaseParts).
  split_at?:     number[]
  // Width cuts through the back (CabinetSplit.back_x), cut in the same places.
  split_back_x?: number[]
  // Height-cut ends taped (CabinetSplit.tape_cut).
  split_tape_cut?: boolean
  toekick_parts: ResolvedToekickPart[]
  internal_parts: ResolvedInternalPart[]
  // Slide rails emitted by inner-drawer / pull-out fittings — rendered like the
  // per-stack slides on face drawers, but anchored to the compartment box
  // (no parent face zone).
  internal_slides: ResolvedDrawerSlide[]
  // Automatic dividers resolved double for drawers side by side (z_dividers
  // V-D3), as section-tree keys "<path>:<index>" (resolveInternal.sepKey).
  auto_double_dividers?: string[]
  face_rows:     ResolvedFaceRow[]
  face_cols:     ResolvedFaceCol[]
  face_zones:    ResolvedFaceZone[]
  // Open face cells (no front) as cabinet-space rects (z_ubo U2) — where an
  // appliance goes. Not persisted; primary front only.
  open_zones?:   ResolvedOpenZone[]
  drawer_stacks: ResolvedDrawerStack[]
  seam_joints:   ResolvedSeamJoint[]
  // One per physical hinge on each door zone (schema v0.6). Empty when no hinge
  // schedule is assigned or the cabinet has no door zones.
  hinge_instances: ResolvedHingeInstance[]
  // Sliding bi-fold settings (z_bifold_slide) — the doors carry the roles + holes;
  // this tells the tracks which bottom option to draw.
  bifold?: ResolvedBifold
  // Slider SC sliding robe doors (z_slider_sc): the settings + opening the
  // tracks and profiles are drawn and listed from (sliderProfiles).
  slider?: ResolvedSlider
  // Validation errors — non-empty means something is wrong
  errors:        ResolverError[]
  warnings:      ResolverError[]
  // Where notches took board away (z_rangehood), cabinet space — joint holes
  // running into one are dropped (seamDrillsFor). In memory only.
  cutout_voids?: import('../partCutouts').CutoutVoid[]
  // The rangehood hole in the cabinet's frame (X across, Z from the wall) — the
  // under panel under it cuts the same (z_rangehood R6). Set even with no bottom.
  rangehood_hole?: { x0: number; x1: number; z0: number; z1: number }
  // Cut-outs the resolve generates itself (the rangehood's hole / flue notches),
  // by part id — Cabinet Edit's Cut-outs panel lists them read-only above the
  // user's (they're never in part_cutouts). In memory only.
  generated_cutouts?: import('../partCutouts').PartCutouts
  // Per-view part hiding (z_display_layers/PART-HIDE-SPEC.md): part id → the
  // room views it is hidden in. Visual only — room views filter via filterHiddenParts().
  part_hide_views?: PartHideViews
}

export type PartHideView = 'plan' | 'elevation' | '3d'
/** part id → room views the part is not drawn in (cabinet_instances.part_hide_views). */
export type PartHideViews = Record<string, PartHideView[]>

export interface ResolvedPart extends PartTransform {
  material_id:    string
  edge_band:      EdgeBanding
  // Non-rectangular outline generated by the resolver (shaped cabinets,
  // z_cabinet_shape/), in the Shape Editor frame for the part's panel kind
  // (PartViewer.PartShape). Edges from a footprint arc are ONE true arc: the
  // point's `b` bulge (shapePath.OutlinePt) — read through sampleOutline /
  // outlineSegments, never as a bare point list. A user shape override still wins.
  outline?:       OutlinePt[]
}

// Shaped cabinets add per-edge parts keyed by footprint edge id:
//   side:<edge> / back:<edge>  vertical panel, 'face' kind (DY length, DX height,
//                              DZ thickness inward), rotated AY about its outer start
//   rail:<edge>                top rail along a front facet, horizontal kind, rotated AY
//   cleat:<edge>               return cleat behind a face filler on side edge <edge>
//                              (z_angled_filler, carcass off) — same frame as side:<edge>
// See src/lib/cabinetShape/partKeys.ts.
export type ShapedCasePartKey = `side:${string}` | `back:${string}` | `rail:${string}` | `cleat:${string}` | `bh:${string}` | `crv:${string}` | `fs:${string}` | `ibp:${string}` | `ap:${string}` | `rh:${string}`

export interface ResolvedCasePart extends ResolvedPart {
  // Finger-pull rails (z_handles H6) + island back panels (vertical): sheet grain.
  // Finger-pull rails only: the side notch +
  // knock-in block settings seamDrillSync machines from. Not persisted.
  grain_direction?: 'horizontal' | 'vertical'
  // shaped: a facet rail (resolveShapedFingerRails) — turned AY, local z = DZ its
  // front face (as the box rails); seamDrillSync machines its ends in each panel's own frame.
  // noBlocks: the top rail against an on-edge front rail — that rail fixes it, so no
  // knock-in blocks / holes (z_handles D20).
  // setback: a set back SQ edge rail (D24) — its front face sits this far behind the
  // sides' front edge, so the side notch runs that much further forward; base = the
  // end the flat base piece runs through under / over it (the notch covers it too).
  fprail?: { cut: number; blockSetback: number; blockDia: number; blockDepth: number; shaped?: true; noBlocks?: true; setback?: number; base?: 'top' | 'bottom' }
  // Linear strip handle (z_handles D17): the sharknose edge (face-kind frame:
  // top / bottom = ends of DX, left / right = ends of DY) and its bevel.
  lh?: { bevel_edge: 'top' | 'bottom' | 'left' | 'right'; angle_deg: number; land: number; rebate?: number }
  // Shaped cabinets (z_cabinet_shape 4a): vertical panels' angled ends, degrees
  // from square at the low / high end of the part's length axis (sides: Z,
  // back: X, side:/back:<edge>: its own length from the outer start corner).
  // + = the inner face is the shorter. The part is listed at its blank length.
  bevel_lo?: number
  bevel_hi?: number
  // A long edge mitred 45° to the panel it meets (bulkhead bottom return <->
  // fascia, z_bulkhead B10), edge-band frame. Listed at its blank; drawn in 3D;
  // the cut list / Parts tab carry a "MITRE" comment. Persisted (case_parts.edge_mitre).
  edge_mitre?: import('../bulkhead').MitreEdge
  // Top rails standing on edge (RAIL_ORIENT 'vertical'): DX = RD is the rail's
  // height, DZ its thickness front-to-back — the box maps like a back panel
  // (caseBox). Persisted (case_parts.upright).
  upright?: boolean
  // Curved end face board (z_curved_end): its bent plan shape, cabinet-local
  // (x along the width, y = Z from the back), true arcs as bulges, plus its
  // height. 3D / plan / elevation draw the part from this; DX × DY stay the
  // flat blank (DY with the grain). Persisted (case_parts.wrap).
  // `bend` = the back-face bend pockets: [start, end] along the wrap from the gable
  // (front) end — DOUBLE: from the left wall end — and their depth (FT − SK).
  wrap?: { pts: OutlinePt[]; h: number; bend?: { at: [number, number][]; depth: number } }
  // Inner closed loops cut inside the part before its perimeter (curved end rib
  // cut-outs, C4), in the same frame as `outline`; `skin` = the onion skin left
  // (0 = through). Persisted (case_parts.cutouts).
  cutouts?: { pts: OutlinePt[]; skin: number }[]
  // Floating shelf boards (z_floating_shelf): the cleat-slot pockets on the
  // board's inner (glue) face — rects in the horizontal shape frame (x along the
  // width, y back from the front edge) + depth. seamDrillSync turns them into
  // generated route pockets. Not persisted.
  pockets?: { x0: number; x1: number; y0: number; y1: number; depth: number }[]
  // Listed on the cut list but cut by hand, never sent to the CNC (floating
  // shelf cleats). Persisted as case_parts.output_to_cnc = false.
  hand_cut?: true
  part_key: 'left_side' | 'right_side' | 'bottom' | 'back' |
            'full_top' | 'front_rail' | 'back_rail' | 'bottom_front_rail' | 'bottom_back_rail' | ShapedCasePartKey |
            `fprail:${number}` |  // finger-pull backing rail (z_handles H6)
            `fpbase:${number}` |  // set back rail's flat base piece (z_handles D24)
            `lh:${number}` |      // linear strip handle on a front (z_handles D17)
            `split:${string}:${number}`   // a cut piece (z_cabinet_split): split:<part key>:<n>
}

/** Kick parts standing front-to-back like a gable: DX height, DY thickness
 *  (across X), DZ length (along Z). End returns are face-kind boards turned AY. */
export const isKickSidePart = (k: string) => k === 'spreader_vertical'

export interface ResolvedToekickPart extends ResolvedPart {
  part_key:   'kick_front_face' | 'kick_sub_front' | 'kick_back' |
              'spreader_vertical' | 'spreader_horizontal' | 'kick_return'
  sort_order: number
  is_detached: boolean
  /** Kick face + returns: sheet grain (rule TOEGRAIN, default vertical). */
  grain_direction?: 'horizontal' | 'vertical'
  // Shaped cabinets (z_cabinet_shape 4b): mitred kick boards, degrees from
  // square at local x = 0 / x = DY; + = the back (inner) face shorter. The
  // part is listed at its blank. AY turns it about its min corner.
  bevel_lo?: number
  bevel_hi?: number
}

export interface ResolvedInternalPart extends ResolvedPart {
  part_type:  'adj_shelf' | 'fixed_shelf' | 'divider' |
              'inner_drawer_bottom' | 'inner_drawer_back' |
              'inner_drawer_side'   | 'inner_drawer_front' |
              'pull_out_bottom' | 'pull_out_side' | 'pull_out_back' |
              'accessory' | 'rail_support'
  sort_order: number
  y_locked:   boolean
  x_locked?:  boolean   // dividers only
  // Half-checked shelf / divider (z_dividers V5): notched on its outline, no
  // joint drilling. Not persisted.
  half_check?: true
  // Groups parts belonging to the same inner-drawer / pull-out instance so the
  // 3D view can animate them together (e.g. open-drawer cascade). Unique per
  // emitted drawer; absent on shelves, dividers, accessories.
  inner_drawer_index?: number
  // Bought-in accessory this part stands for (hanging rail product, z_accessories A5).
  // Rail supports (z_accessories A6) add their role, which end, and the joint
  // that drills an end support's holes (null when drilling is off).
  accessory?: {
    product_id: string; name: string; colour: string | null
    role?: 'end_support' | 'centre_pillar' | 'end_pillar'
    side?: 'left' | 'right'
    joint_id?: string | null
    below_rail?: number   // end support: rail centre above the part's bottom (model anchor)
    run?: 'depth'         // rail runs front to back: DX = its length (drawn as a block)
    // The product's 3D model (S1); anchors per role in AccessoryModel.tsx.
    model?: { url: string; format: string; scale: number }
  }
}

/** hardware_accessories row the resolver reads (z_accessories). */
export interface AccessoryProduct {
  id:         string
  name:       string
  category:   string
  width_mm:   number | null   // rail: across; support: front-to-back
  height_mm:  number | null
  depth_mm?:  number | null   // support: off the mounting face
  colour:     string | null
  is_default: boolean
  // Rail → its supports (z_accessories A3 / A6) and the centre pillar spacing.
  end_support_id?:    string | null
  centre_support_id?: string | null
  end_pillar_id?:     string | null
  max_span_mm?:       number | null
  // Support → the joint that drills its fixing holes (A8).
  joint_id?:          string | null
  // End support: rail centre down to its bottom (null = centred on the rail);
  // rail end short of the panel / past a pillar's centre.
  below_rail_mm?:     number | null
  rail_gap_mm?:       number | null
  // 3D model (z_accessories S1), metres → model_scale 1000.
  model_url?:         string | null
  model_format?:      string | null
  model_scale?:       number | null
}

export interface ResolvedFaceRow {
  row_index:     number
  height:        number
  height_locked: boolean
  facet?:        string   // shaped cabinets: footprint edge id; absent = primary front
}

export interface ResolvedFaceCol {
  col_index:     number
  width:         number
  width_locked:  boolean
  facet?:        string
}

// ── Resolved Door Profile ─────────────────────────────────────
// A door style's routing profile after formula evaluation against the
// resolved door panel dimensions. Carried on the face zone and persisted
// to face_zones.door_profile (jsonb) so every renderer can draw it without
// re-querying the door library.
export interface ResolvedProfileOp {
  operation_type:      ProfileOpType
  depth_mm:            number | null
  width_mm:            number | null
  offset_from_edge_mm: number | null
  repeat_axis:         'none' | 'x' | 'y'
  spacing_mm:          number | null
  face:                'front' | 'back'
  router_tool_id?:     string | null
  tool_set_id?:        string | null
  offset_top_mm?:      number | null
  offset_bottom_mm?:   number | null
  offset_left_mm?:     number | null
  offset_right_mm?:    number | null
  pane?:               DoorPane | null   // glass / mirror in the opening (see RawProfileOp)
}
export interface ResolvedDoorProfile {
  profile_type: 'perimeter_route' | 'vj_lines' | 'panel_raise' | 'bead' | 'custom'
  ops:          ResolvedProfileOp[]
  // VJ line layout from the job → room → cabinet → door cascade (vj_lines
  // profiles only). Absent / all blank = the profile ops' own spacing.
  vj?:          VjLayout | null
}

// VJ line layout (z_doorFace_module VJ cascade). Every key optional; blank = inherit.
//   spacing only     → as many full boards as fit, leftover split to the two end boards
//   qty only         → qty lines, equal boards
//   qty + spacing    → qty lines at that spacing, group centred
export interface VjLayout {
  qty?:       number | null
  spacing?:   number | null
  edge_gap?:  number | null
  direction?: 'vertical' | 'horizontal' | null
}

export interface ResolvedFaceZone extends ResolvedPart {
  row_index:  number
  col_index:  number
  face_type:  'door' | 'drawer_face' | 'false_panel' | 'open'
  hinge_side?: 'left' | 'right' | 'top' | 'bottom'
  // Door style results (only set on door zones that resolved to a style).
  // DZ already carries the catalogue thickness. door_profile is the evaluated
  // routing geometry; null when the style is a flat door.
  door_style_id?:   string | null
  // Colour Ranges colour this front resolved to (z_paint_shop) — paint colour.
  door_colour_id?:  string | null
  door_profile_id?: string | null
  door_profile?:    ResolvedDoorProfile | null
  // Faced door (z_faced_doors): bought-in layer on the board's face, same W x H,
  // sitting at Z + DZ. DZ stays the board; the front is DZ + facing.thickness_mm.
  facing?:          DoorFacing | null
  // Shaped cabinets (z_cabinet_shape Phase 3). facet = footprint edge id of a
  // non-primary front facet (absent = primary front, ids stay zone_<r>_<c>).
  // AY turns the zone about its min corner onto the facet. bevel_l / bevel_r =
  // mitre angle (degrees off square) on the zone's left / right edge where two
  // facets meet; DX is the width at the door's mid-thickness.
  facet?:   string
  bevel_l?: number
  bevel_r?: number
  // Resolved grip (z_handles H1). null = no handle; absent = not resolved.
  handle?:  ResolvedHandle | null
  // Drawer marker pricks (z_handles D22), zone-local from the bottom-left as
  // seen from the front; drilled 5 × 1 deep into the back face.
  marker_holes?: { x: number; y: number }[]
  // Sliding bi-fold (z_bifold_slide): this door's role in the pair, and its
  // fitting holes, zone-local from the bottom-left as seen from the front,
  // drilled into the back face.
  bifold_role?:  'outer' | 'leading'
  bifold_holes?: BifoldHole[]
  // Slider SC (z_slider_sc): the track this door runs on (0 = front).
  slider_track?: number
}

export interface ResolvedSlider {
  layout: '2' | '3' | '3T'
  stile:  'handle' | 'slimline' | 'handle16'
  finish: 'white' | 'silver' | 'black'
  rail:   'lip' | 'plain'
  icw: number; ih: number           // opening: inside width / height
  front: number                     // z of the opening front (the rail lip face)
  doors: { row_index: number; col_index: number; track: number }[]
}

export interface ResolvedBifold {
  hand:   'L' | 'R'
  bottom: 'above' | 'below' | 'none'
  centre: 'standard' | 'cup'
}

export interface BifoldHole {
  x: number; y: number
  dia: number; depth: number
  kind: 'carriage' | 'guide' | 'centre'
}

// ── Resolved Drawer Stack ─────────────────────────────────────
// One stack per drawer_face zone: the front panel (already in face_zones),
// the 5-piece drawer box behind it, and the two slide rails.

export interface ResolvedDrawerSlide {
  side: 'left' | 'right'
  // Position (cabinet origin = bottom-left-back corner)
  X: number   // left edge of this slide rail
  Y: number   // bottom of slide (aligns with drawer box bottom)
  Z: number   // back face of slide (= back of cabinet for most cases)
  // Dimensions (resolver convention)
  DX: number  // nominal_length — slide runs depth-wise (cabinet Z direction)
  DY: number  // box_height — height of the slide channel (cabinet Y direction)
  DZ: number  // runner_thickness — sits against gable face (cabinet X direction)
  // Source
  slide_id:         string
  nominal_length:   number
  box_height:       number
  runner_thickness: number
  colour:           string | null
  // 3D model (optional)
  model_url:        string | null
  model_format:     'glb' | 'stl' | 'obj' | null
  model_scale:      number
  model_anchor_x:   number
  model_anchor_y:   number
  model_anchor_z:   number
  drawn_as?:        RunnerFamily | null   // parametric 3D drawing (z_runner_models)
  // For slides emitted by inner-drawer / pull-out fittings, tags the rail pair
  // with the drawer they belong to so the 3D view can animate them with the
  // drawer's box + face. Absent on face-zone drawer slides (which live inside
  // their own ResolvedDrawerStack).
  inner_drawer_index?: number
  // Holes this rail drills into the cabinet member + drawer-box surfaces,
  // resolved to absolute cabinet coords. Empty when the slide has no drill_ops.
  drills: ResolvedSlideDrill[]
  // The internal divider this rail fixes to (z_dividers V2). Absent = the
  // carcass side on its own side.
  member?: ResolvedHingeMountTarget
}

export interface ResolvedDrawerStack {
  facet?:        string          // front facet edge id (absent = primary front)
  turn?:         HardwareTurn    // set on a turned zone: box + slides are zone-frame
  face_zone_row: number
  face_zone_col: number
  drawer_type:   DrawerFrontType
  box_parts:     ResolvedDrawerBoxPart[]   // empty for a bin
  slides:        ResolvedDrawerSlide[]
  // Box summary dimensions (cabinet space)
  box_width:  number
  box_height: number
  box_depth:  number
  box_X:      number   // left edge of box in cabinet space
  box_Y:      number   // bottom of box (= bottom of face zone)
  box_Z:      number   // back face of box
}

export interface ResolverError {
  code:    string
  message: string
  part?:   string
  // Material the warning is about (COLOUR_NOT_CHOSEN: the colour used).
  material_id?: string
  // A one-click fix the UI can offer (z_bin_cabinet B4).
  action?: ResolverAction
}

// add_bin_divisions: wrap the interior in void | bin column | void with a
// single division each side; void_mm = each void's width, so the bin column's
// clear width lands mid-range for `bin`.
export type ResolverAction =
  { type: 'add_bin_divisions'; void_mm: number; bin: string; zone: [row: number, col: number] }
