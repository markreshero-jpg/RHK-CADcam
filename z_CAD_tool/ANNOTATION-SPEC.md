# CAD Annotation Tool — Spec

Status: **A1–A5 built (plan: every v1 tool — text / text box / leader / line / arrow / box / ellipse / cloud / dimension). A2–A4 checked in-app by Mark; A5 check pending; A6 (elevations) next.** All decisions below are Mark's
(2026-10-18). Open: how sheet notes react to cabinet revisions (decided at A7).

> History: this folder used to hold the original Shape Editor handoff (May 2026). That
> work moved to `z_part_shape_editor/` (M1–M8 done; optimiser track O1–O7 in
> `OPTIMISER-PHASE-PLAN.md`). The old files are in `superseded_shape_editor/` for
> reference only. **Do not build from them.** The live component is
> `src/components/ShapeEditor/ShapeEditor.jsx`.

---

## Goal

A general CAD markup tool **for annotations only**. Users type notes, draw arrows,
lines, boxes, clouds and manual dimensions on the drawings, and **these print on the
shop drawings**. Annotations never change cabinets, parts, the nest or G-code. They are
paper information only.

## Locked decisions (Mark, 2026-10-18)

1. **Three drawing types:** plan (canvas + Plan View report), elevations (canvas +
   Elevation Views report, one wall each) and cabinet sheets (Cabinet Sheets report).
2. **Paper-size sizing (annotative).** Text height, arrowheads, line weights, cloud bumps
   and dimension ticks are set in **paper mm**: 3.5mm text is 3.5mm on the printed page
   at 1:20 and at 1:50. **Positions** are in real mm in the view's frame (below), so an
   arrow keeps pointing at the same spot at every scale.
3. **v1 tools:**
   - **Text.** Point text: a multi-line note that runs from where you click. Can have a
     **leader** (polyline + arrowhead) pointing at something.
   - **Text box** (added 2026-10-18). Drag out a frame and the text wraps inside it.
     Same `text` kind with `geom.width`. The width is in **paper mm**, so it wraps the
     same at every print scale. Background and border wrap the frame.
   - **Arrow / line.** Standalone.
   - **Box / ellipse / cloud.** The cloud is a revision cloud: a rectangle or
     freehand polygon with arc bumps.
   - **Manual dimension.** Click two points, then drag out the offset. The value is
     measured live from the two points in real mm. This is separate from the
     automatic dimension chains (`z_dimension_rows/`).
4. **Annotations stay put.** They are fixed in their view's frame and don't follow
   cabinets or walls when those move. Attaching to objects is a possible later phase.
   Exceptions: an elevation note belongs to its wall, and a sheet note belongs to its
   cabinet (see Frames). If the owner is deleted, its notes go with it.
5. **Canvas preview scale.** Each room has an **annotation scale** (default 1:20, set
   in Room Properties and on the CAD ribbon). The canvas draws paper-mm sizes at that
   scale, so the screen matches a print at that scale. Printing at another scale keeps
   the paper sizes, so text can crowd or spread out. That's normal for annotative CAD.
6. **Print colour: an option, default black.** Each annotation has its own colours,
   which always show on the canvas. Plan View, Elevation Views and Cabinet Sheets each
   get a **"Print annotation colours"** toggle, off by default:
   - Off: annotations print black like the rest of the drawing (display-layers
     decision 3c-2). Solid backgrounds and fills become white or none.
   - On: annotations print in their own colours.

   The toggle only affects annotations. The rest of the drawing always prints black.
7. **Every style property is editable in the CAD tools.** Each is set per annotation
   from the ribbon (decision 9), never hard-coded:
   - **Colour** of line, text and arrowhead: one colour per item, chosen from a
     palette or a custom picker.
   - **Text:** size (presets 2.5 / 3.5 / 5 / 7 paper mm, **or a custom value**), bold,
     italic, underline, left / centre / right alignment, rotation (free, snaps to
     0/90/180/270), line spacing.
   - **Text background:** none, **mask** (knocks out to the paper colour), or **solid
     fill** in any colour, with adjustable padding.
   - **Text border:** none, box or rounded box, with its own colour, weight and dash.
   - **Lines and shapes:** weight (paper mm), dash (solid / dashed / dotted /
     dash-dot) and colour.
   - **Fill** for boxes, ellipses and clouds: none, solid colour, or a see-through
     tint with adjustable opacity.
   - **Defaults:** the last-used style becomes the default for the next item of that
     kind (per-user pref). A "reset to defaults" button sits on the ribbon.
   - Named style presets ("Red markup", "Site note") are **not in v1**. They're a
     possible later addition.
8. **Arrowheads: the full set.** Closed filled, closed open, open (V), dot, open dot,
   tick (architectural slash), square, and none. Each end (start / end) is set
   separately on lines, leaders and dimensions. Size is in paper mm (default 2.5).
9. **F7 = CAD mode.** A new **CAD** tool goes in the left sidebar (shortcut F7, after
   Fixtures F6, styled like the other tools). Turning it on shows a **ribbon bar under
   the Plan / Elevation / 3D tab row**, holding *(changed 2026-10-20 at Mark's request:
   the "ribbon" is now a compact stacked panel in the left sidebar, right under the CAD
   button — the band across the top was too long. Same contents; still `CadRibbon.tsx`.
   Entering CAD folds the other sidebar menus away so it sits near the top)*:
   - the tools: Select, Text, Leader, Line, Arrow, Box, Ellipse, Cloud, Dimension;
   - the style controls (decisions 7 and 8) for the active tool or the selection;
   - snap toggles (reusing the existing snaps: endpoint, midpoint, wall face, cabinet
     corner, grid) and the room's annotation scale.

   The ribbon works in Plan and Elevation and hides on 3D. F7 again or Esc closes
   it. While CAD mode is on, clicks go to the annotation tools, not to cabinets or
   walls. Outside CAD mode, clicking an annotation selects it and opens the ribbon.
   Single-letter tool shortcuts inside CAD mode (e.g. T for text, L for line) are
   chosen at A2 after checking the key map.
10. **Cabinet sheets: annotate on the sheet preview** in the Reports modal, with the
    same ribbon. Sheets are generated reports (`CabinetSheetSVG` scales each view to
    fit its box in page mm). Clicks are mapped back through that view's `place()`
    transform into cabinet-local mm, so notes survive layout or scale changes. This
    covers the front and side views only, not the 3D line view or the tables.
    **Open, to be decided at A7:** what happens to sheet notes when the cabinet is
    resized or revised. Options:
    - keep them at the same cabinet-local mm and flag them as stale, like stale part
      shapes;
    - scale them with the cabinet;
    - pin them to the cabinet revision.
11. **Undo.** Plan and elevation annotations join `useCanvasHistory` snapshots (as an
    optional list, like fixtures). The sheet preview gets its own small undo stack.

### Feedback round (Mark, 2026-10-19, after using A1–A5) → phases B1–B5, before A6

12. **Everything now, before elevations.** A6 reuses the same hook, ribbon and
    renderer, so behaviour changes go in on the plan first and elevations inherit them.
13. **Snapping:** all CAD tools snap to cabinets, walls, door fronts, appliances,
    benchtops and the annotations themselves (CAD-style object snaps). Snapping
    never attaches a note to an object; decision 4 still holds.
14. **Click, click.** Box / ellipse / cloud / text box start on one click and finish
    on the next (a drag still works too). Text boxes take their width **and**
    height from that frame before typing.
15. **Leader note bug:** after placing a leader the text couldn't be typed. Cause:
    the editor opened on pointerdown, then the browser's default mousedown focus
    move blurred it, so it committed empty and was discarded.
16. **Arcs:** 3-point, centre-start-end and start-end-radius, plus a **circle** tool.
17. **Offset tool** (new parallel copies of lines, boxes, etc.), and **dragging a side**
    of a line / box / cloud parallel, with the sides next to it stretching.
18. **Dimensions:** linear + aligned (have), plus **angular, radius / diameter, arc
    length, continue and baseline**.

## Frames (where coordinates live)

| View | Owner | Frame |
|---|---|---|
| plan | room | Room mm, the same frame as walls and cabinet `pos_x/pos_y` |
| elevation | `wall_id` + `wall_side` (face / back) | **One side only** (Mark, 2026-10-22): a note shows only on the side of the wall it was drawn on — e.g. an island's back elevation never shows its front's notes. Migration `migration_a6_wall_side.sql`. Wall-local: `u` along the wall as drawn left→right in that wall's elevation, `z` up from the floor. **Verify against `ElevationSVG`'s cabinet x mapping at A6**, including back-face / island walls (see memories: back-face placement, island face convention). |
| cabinet_sheet | `cabinet_id` + `sheet_view` (`front` / `side`) | Cabinet-local mm in that orthographic view: `x` across, `z` up from the cabinet base |

## Data model

New table `room_annotations` (job data):

| column | type | notes |
|---|---|---|
| id | uuid pk | |
| room_id | uuid → rooms, cascade | always set; makes loading one room a single query |
| view | text | `plan` / `elevation` / `cabinet_sheet` |
| wall_id | uuid null → walls, cascade | elevation only |
| cabinet_id | uuid null → cabinet_instances, cascade | cabinet_sheet only |
| sheet_view | text null | `front` / `side` (cabinet_sheet only) |
| kind | text | `text` / `line` / `rect` / `ellipse` / `cloud` / `dim` (arrow = line with arrowheads) |
| geom | jsonb | real mm in the view frame. text: `{at, rot, leader?: pt[]}` · line: `{pts}` · rect/ellipse: `{a, b, rot}` · cloud: `{pts}` (closed) · dim: `{p1, p2, offset}` |
| text | text null | the text kind's content; also a dim text override (e.g. "TBC") |
| style | jsonb | sizes in paper mm, plus colours: `{color, size, bold, italic, underline, align, lineSpacing, bg: none/mask/solid, bgColor, bgPad, border: none/box/round, borderColor, borderWeight, borderDash, weight, dash, fill: none/solid/tint, fillColor, fillOpacity, arrowStart, arrowEnd, arrowSize}`. All optional; missing keys use defaults. |
| sort_order | int | draw order |
| created_at / updated_at | timestamptz | |
| origin | text | `auto` / `user`, trigger-set from the inserter (automation@rhk.local = auto). G1 |
| user_edited_at | timestamptz null | set by trigger on any edit by a non-automation user. G1 |

### Automation vs user CAD (G1, LOCKED, Mark 2026-11-04)

Automation may delete only `origin = 'auto'` rows the user never edited
(`user_edited_at is null`). User CAD, and automation CAD the user has touched,
can only be **edited** by automation, never deleted or replaced. Enforced by the
`room_annotations_delete_guard` trigger (raises "Protected CAD …", also on
cascades from wall / cabinet / room deletes). The app (any person's login) can
still delete anything. Escape hatch for an explicit request:
`force_delete_annotations(ids uuid[])`. The 511 rows that existed before G1 were
backfilled `user` (no creator was recorded). SQL: `migration_g1_cad_origin_guard.sql` — **not yet applied live** (approval timed out 2026-11-04).

- A check constraint ties `view` to its owner columns (elevation needs `wall_id`,
  cabinet_sheet needs `cabinet_id` + `sheet_view`).
- **RLS:** role-locked like every table since 2026-10-13 (admin/tester, no anon).
  Copy the `room_fixtures` policies. A new table without policies is invisible.
- Types go in `src/lib/types.ts` (`RoomAnnotation`). DB helpers go in `canvasDB.ts`
  next to the fixture helpers.
- Shared drawing logic goes in `src/lib/annotations/`: geometry such as cloud bumps,
  arrowheads, text box measuring, leader attach side and dim text. It is pure and
  unit-tested, so canvas, reports and sheets all draw from one place.
- Per-user last-used styles go in `userPrefs` (`annotStyleDefaults`, by kind).
  The room's annotation scale is a new `rooms` column (`annotation_scale`, default 20).

## Display layers (cross-module rule)

Register a new **Annotations** group in `src/lib/displayLayers/registry.ts`:

| id | covers | views | default |
|---|---|---|---|
| `annot_text` | text notes + their leaders | P, E | shown |
| `annot_markup` | lines, arrows, boxes, ellipses, clouds | P, E | shown |
| `annot_dims` | manual dimensions | P, E | shown |

- Gate every canvas and report render through `layers.show(id)`.
- Annotations keep their own colour, weight and dash. Layer style/colour does **not**
  override them; layers only show or hide them (and ghost them, if set).
- Reports already take a `LayerView`, so annotations follow the report's layer-set
  picker for free.
- Cabinet sheets are not driven by layer sets (they use `CabinetSheetLayers` toggles).
  Add an `annotations` toggle there instead, default on.
- Annotations are 2D only. They don't appear in 3D, so these items have no `3D` view.
- Existing shop sets: the new items default to shown, so every set (including
  "Kicks") will show annotations. Tell Mark at A1 and offer to hide them in Kicks.

## Rendering

- One renderer component (`AnnotationLayer`) takes:
  - the annotations;
  - a frame→SVG mapper;
  - a **paper scale factor** (model mm per paper mm): the room's annotation scale on
    the canvas, the report's `scale` on the plan / elevation reports (which already
    work in "physical mm × scale = model mm"), and the inverse of that view's
    `place()` scale on a cabinet sheet;
  - a `printColours` flag (decision 6).
- Draw order: annotations sit **on top** of everything else in the view, under the
  title block. Within annotations, `sort_order` decides the order (ribbon: bring to
  front / send to back).
- Text measuring has to be the same in the canvas and the PDF export. Use the
  reports' existing text approach and check one sample in the exported PDF at A2.

## Editing behaviour

- Select, move (drag), multi-select, delete, copy/paste and duplicate. Double-click
  text to edit it inline (positioned textarea).
- Grips: line/leader vertices, box corners, dim points + offset, text position, plus a
  rotate grip.
- Style for the selection is edited on the CAD ribbon. With several items selected,
  the ribbon edits their shared properties together.
- **Only what's shown is selectable** (layers rule). An annotation on a hidden
  `annot_*` item can't be picked.
- Outside CAD mode, annotations are clickable to select but don't block cabinet or
  wall drags.

## Known catches

- **Room copy / duplicate:** RoomManagement must copy `room_annotations`, remapping
  `wall_id` / `cabinet_id` to the new ids.
- **Wall split / rejoin / detach** changes wall ids. Elevation notes on the old wall
  would be cascade-deleted. Proposal: remap them to the surviving wall at split time
  (A6). If that isn't possible, warn before the operation.
- **Mirroring or rotating a room** (if that exists or is added later) would leave plan
  notes behind. That's acceptable for v1 (notes stay put), but note it in the tutorial.
- **Cabinet resize / revision** and sheet notes: open, see decision 10.
- **Mobile (z_mobile):** viewing must work. Authoring on the phone is out of scope
  for v1.
- **Tutorial:** add an "Annotating drawings" lesson at the end of the append-only list.

## Phases

| Phase | Scope | Status |
|---|---|---|
| A1 | Table + RLS + `rooms.annotation_scale`; types + DB helpers; layer items; `src/lib/annotations/` geometry + tests; `AnnotationLayer` read-only in the plan canvas + Plan View report (check with a hand-seeded row) | [x] built 2026-10-18; checked in-app by Mark 2026-10-22 |
| A2 | Plan authoring: F7 CAD sidebar tool + **ribbon** under the view tabs, **Text** tool with full text styling (decision 7), colour picker, select/move/delete/copy, undo, snaps, last-used defaults, annotation scale on the ribbon; "Print annotation colours" report toggle; PDF text check | [x] built 2026-10-18; checked in-app by Mark 2026-10-22 (PDF text check not done yet) |
| A3 | **Arrow / line + text leaders** (full arrowhead set per end, dash types, weight, vertex grips) | [x] built 2026-10-18 (1865f72); checked in-app by Mark 2026-10-22 |
| A4 | **Box / ellipse / cloud** with fill (none / solid / tint) | [x] built 2026-10-18; checked in-app by Mark 2026-10-22 |
| A5 | **Manual dimension** (live value, text override, offset grip, arrowhead/tick ends) | [x] built 2026-10-19; checked in-app by Mark 2026-10-22 |
| B1 | **Feedback fixes:** leader typing bug; click-to-start / click-to-finish for box / ellipse / cloud / text box (drag still works); text box sized in width **and** height before typing (`geom.height`, corner grip); cloud rectangle / freehand ribbon option | [x] built 2026-10-19; checked in-app by Mark 2026-10-22 |
| B2 | **CAD snaps:** end / mid / centre / nearest-on-edge / intersection / perpendicular, on walls (faces + corners), cabinets (footprint + door / drawer front line), fixtures & appliances, benchtops and annotations; snap glyph; ribbon toggles | [x] built 2026-10-19; checked in-app by Mark 2026-10-22 |
| B2b | **Measurements + coordinates:** live length / angle while drawing, W × H while placing, side lengths / W × H on the selection (screen only); cursor X / Y + ΔX / ΔY readout; typed Length / Angle (2-point line) and W / H (box, ellipse) on the ribbon | [x] built 2026-10-19; checked in-app by Mark 2026-10-22 |
| B2c | **CAD side panel** (right, while F7 is on, plan): cursor X / Y / Δ / distance / angle; the shape being drawn point by point; the selection's numbers, editable (points, corner, W / H, rotation, text box size, leader, dim points + offset); multi-select extents; objects list to pick from | [x] built 2026-10-19; checked in-app by Mark 2026-10-22 |
| B2d | **Typed entry (Tab):** while drawing, Tab (or a digit) jumps to the CAD panel's size fields — Length / Angle for a segment, W / H for a box / ellipse / cloud / text box, Offset for a dim's last step; Enter places, Esc clears | [x] built 2026-10-19; checked in-app by Mark 2026-10-22 |
| B2e | **Self snaps:** a line / arrow / cloud / leader being drawn snaps to its own earlier points, segments and midpoints (close back on the start); a dragged vertex snaps to the rest of its own shape | [x] built 2026-10-19; checked in-app by Mark 2026-10-22 |
| B3 | **Arcs + circle:** kinds `arc` + `circle` (migration); arc by 3-point, centre-start-end, start-end-radius; circle by centre + radius; grips | [x] built 2026-10-19; checked in-app by Mark 2026-10-22 |
| B4 | **Offset tool + side drag:** offset a line / polyline / box / cloud / arc / circle / ellipse by cursor or typed distance (repeats); drag one side of a line / box / cloud parallel with the neighbours stretching | [x] built 2026-10-19; checked in-app by Mark 2026-10-22 |
| B4b | **Fillet / chamfer / join + right-click menu:** two picks (two sides of a line → that corner; two lines → trim / extend to meet and join); a box = all corners; Join nearest ends / close; lines gain arc segments (bulges) + closed outlines; right-click menu on any note / line | [x] built 2026-10-19; checked in-app by Mark 2026-10-22 |
| B5 | **More dims:** angular, radius / diameter, arc length, continue + baseline chains | [x] built 2026-10-20; checked in-app by Mark 2026-10-22 |
| B2f | **Typed start point:** with a drawing tool armed and nothing started, Tab (or a digit) goes to the CAD panel's **X** field, Tab again to **Y**; the start point locks there (yellow cross-hair + tag), Enter or a click starts the shape at it, then Tab carries on to Length / Angle, W / H etc. Any tool whose first click is a point (not pick-first dims). **Also on the F2 wall + island tools** (Mark, 2026-10-22): `WallStartPanel` Start X / Y in the wall panel, Tab → X → Y, Enter starts there, then Tab → Length / Angle as before (walls) | [x] built 2026-10-22; checked headless (line + box + wall + island exact), checked in-app by Mark 2026-10-22 |
| B2g | **Move selection by X / Y:** several items selected (Select tool) → Tab (or a digit) goes to the panel's Move to X, Tab → Y (the selection's extents top-left); Enter moves them all, one undo step; blank keeps that axis | [x] built 2026-10-22; checked headless (18 items moved exact, restored), checked in-app by Mark 2026-10-22 |
| B6 | **Feedback round 2 (Mark's check, 2026-10-22):** box / ellipse / cloud / text box are click to start, click to finish only — no drag-to-finish (a wobbly click finished a tiny shape); a drag just arms it. **Esc while drawing = right-click**: keeps what's been clicked (a line ends at its last clicked point, a dim with both points places), drops only the step following the cursor; arcs / circles / leaders not yet complete are dropped. **Several selected:** Del deletes them all (already did); right-click on one of them keeps the selection and the menu offers Duplicate / Save as block / front / back / **Delete N items** (shape tools hidden — one item at a time) | [x] built 2026-10-22; checked headless (wobbly-click ellipse, 3-point line + Esc, Del + right-click Delete on 3 lines), in-app check pending |
| B5b | **Ribbon → sidebar:** the CAD tools / styles / snap / scale move from the band under the view tabs into a compact panel under F7 in the left sidebar (decision 9 note) | [x] built 2026-10-20; checked in-app by Mark 2026-10-22 |
| B6b | **Dim line + text move** (Mark, 2026-10-26): a manual dim's bar grip sits at its text. **Click** the grip (or drag it) and the dim line, arrows and text follow the cursor — in / out parallel to the measured points, and the text slides along the line (`DimGeom.tx`, 0..1 d1→d2, default 0.5; past an end the dim line runs on under the text) — next click places; Esc / right-click puts it back. **Same for the two measured points** (Mark, 2026-10-26, after the check): click a point grip, it follows the cursor (snaps, 15° off the other point; Shift = free), click to place | [x] built 2026-10-26; line + text checked OK by Mark 2026-10-26; point carry check pending |
| A6a | **Elevation canvas:** CAD on the Elevation tab for the wall + side on show — every plan tool; notes saved with `view = elevation`, `wall_id`, `wall_side` (migration `cad_a6_wall_side`, applied 2026-10-22); a note shows only on the side it was drawn on. Frame (`src/lib/annotations/owner.ts`): x along the elevation as seen from that side, **y down from the floor** (heights negative) so all plan geometry works unflipped; floor-relative so notes stay put when the wall height changes. The hook takes an `owner` (new rows, marquee, Ctrl+A); switching drawing drops selection / drawing. ElevationSVG hosts `annotationsLayer`, reports pan / zoom (`onViewChange`), hands over its svg (`svgElRef`), ignores svg clicks in CAD mode. CAD panel shows **Z (up)** on elevations (`YSign` context) and titles the wall + side; CAD blocks hidden there until C4. Snaps: notes only (room targets = A6b) | [x] built 2026-10-22; checked headless (Wall 2 face: line from typed X 1000 / Z 900 + text saved with wall + side; back side 0 notes; plan still 18), in-app check pending |
| A6b | **Elevation snaps:** cabinet / part edges, door + drawer fronts, benchtop, kick, wall ends, floor + ceiling lines, appliances (reuse `elevationSnap` / `partSnapPoints`) | [x] built 2026-10-28: ElevationSVG builds a CAD `SnapGeometry` in the note frame (svg y − roomH) from what it draws — wall face (ends + floor / ceiling), each shown cabinet box (+ centre) and its resolved part rects (carcase, kick, shelves, drawer boxes; same transform as `partSnapPoints`) as **cabinets**, face zones as **fronts**, benchtop bands (`btElevBands`) as **benchtops**, fixture / opening boxes as **fixtures**; layer-gated; handed up via `onCadSnapGeometry` (CAD mode only) into a ref, so no re-render. Uses the same CAD snap toggles as plan. Checked headless (Test Kitchen Wall 1: end snap on WC-01 gable top X 16.5 / Z 2283.5, kick, drawer fronts, wall corner, cabinet mid; none in empty air); in-app check pending |
| A6c | **Printing:** notes on the Elevation Views report + shop drawings (same frame + roomH) | [x] built 2026-10-23 (ahead of A6b): `ElevationPrintSVG` takes `annotations`, draws the wall's **face**-side notes through `elevationAnnotFrame(roomH)` (the reports print the face side only), grows the viewBox to fit notes off the drawing; Elevation Views report gets an "Annotation colours" toggle (shop drawings read the same saved option); ReportsModal passes all views' notes, the plan sheet still filters to plan. In-app check pending |
| A6d | **Wall split / rejoin / detach:** remap elevation notes to the new wall ids (or warn) | [ ] |
| A7 | **Cabinet sheets:** ribbon on the sheet preview (decision 10), cabinet-local frame, sheet toggle, own undo; **decide the cabinet-revision behaviour first** | [ ] |
| LW1 | **Line weights on screen + finer pens** (Mark, 2026-11-04): weights 0.05 / 0.09 / 0.13 added (`CadRibbon` WEIGHTS). **LWT** button by Snap in the CAD panel: on = canvas draws weights as they print (paper mm × scale, so 0.18 at 1:20 is 3.6 mm wide and swamps fine detail when zoomed in); off = canvas strokes capped at ~1 screen px (`AnnotationLayer` `hairline` prop, from `cad.hairline` = 1/zoom). Per-user pref `cadTrueWeights` (default on). Reports / PDFs / shop drawings never pass `hairline`, so prints keep true weights. Canvas plan + elevation CAD and the cabinet editor CAD; library item notes on the elevation canvas still draw true weight | [x] built 2026-11-04; typecheck only, in-app check pending |
| CM1 | **Centre marks** (Mark, 2026-11-06): in CAD mode (canvas plan / elevation + cabinet editor CAD) a screen-sized + at every object's centre, bigger on the selected one. Points come from `annotationCentres` (planSnapGeometry.ts), the same as the Centres snap. Closed lines (no fillets or filleted) now also get a centre snap + mark (vertex average). Not on reports, library item notes or the draw preview | [x] built 2026-11-06; typecheck + lib tests, in-app check pending |
| CM2 | **Move by centre** (Mark, 2026-11-06): the centre + is a grip (`'centre'`): click selects the object and focuses its **Centre X** field in the CAD panel (Tab = Y, Enter applies; sums work); drag moves the object by its centre (normal move drag). Box / ellipse Centre was read-only, now X / Y fields; closed lines + clouds get Centre X / Y (vertex average, the same point as the mark / snap); circle + arc already had them | [x] built 2026-11-06; typecheck only, in-app check pending |
| SK1 | **Sketch (freehand)** (Mark, 2026-11-08): tool `sketch`, key **P**, in the CAD tools after Line. Press, drag, release: points collected ~1.5 screen px apart (no snaps), thinned with `simplifyPath` (RDP, 0.5 screen px), saved as a `line` row with `geom.freehand = true` and the Line style (no arrowheads). A click without a stroke makes nothing. Freehand lines: no vertex grips / point table (dashed bounds instead), snaps along the stroke + its 2 ends only. Works anywhere the CAD hook runs (plan, elevation, cabinet editor). Prints like any line | [x] built 2026-11-08; typecheck + tests, in-app check pending |
| SK2 | **Sketch As drawn / Tidy** (Mark, 2026-11-10: Sketch straightened his handwriting): Sketch group in the CAD ribbon while the tool is on, `cad.sketchMode` 'raw' (As drawn, default) / 'tidy', kept in localStorage `cad.sketchMode`. Both modes read `getCoalescedEvents()` (every pen / mouse sample, not ~60 a second - the main cause of straight chords). As drawn: points 0.5 screen px apart, RDP 0.05 px. Tidy: SK1 values (1.5 px, RDP 0.5 px). Freehand lines draw with round caps when solid with no arrowheads. Tutorial `cad_handwrite` | [x] built 2026-11-10; typecheck, in-app check pending |
| SK3 | **Sketch Straight + Straighten** (Mark, 2026-11-19: straighten hand-drawn site sketches with walls): third Sketch mode **Straight** (`cad.sketchMode` 'straight'). On release `straightenStroke` (geometry.ts): corners by RDP 6 screen px, legs shorter than 12-30 px folded, legs within 12° merged, each leg squared to the nearest 45° when within 10° (other angles kept), corners rebuilt where neighbouring legs meet (parallel legs = square step). End back within ~24 px (or 8 % of the stroke) of the start = closed outline. A start / end on an object snap (line end, wall, cabinet) pins that end and the leg slides onto it. Saved as a **plain line** (no `freehand`), so grips, point table, dims, Join and Fillet all work. **Straighten** button in the CAD panel on a selected freehand sketch does the same at the current zoom (no snaps), one undo step. Tutorial `cad_sketch_straight` | [x] built 2026-11-19; typecheck + tests, in-app check pending |
| CC1 | **Custom colours** (Mark, 2026-11-08): shop-wide saved swatches after the built-in palette in the CAD tools Colour group, kept on `shop_settings.cad_custom_colours` (text[], max 24, newest first; `src/lib/annotations/customColours.ts`). **+** saves the current colour, right-click a swatch removes it, a hex box types a colour code (Enter applies). Clicking a swatch sets line / border / fill like the palette. Saving needs admin (shop_settings RLS); everyone sees them | [x] built 2026-11-08, column applied live; in-app check pending |
| CC2 | **Colour chart** (Mark, 2026-11-08): every colour button in the CAD tools (colour, background, border, fill) opens a swatch chart: 14 hue columns x 6 shades, a white-to-black row, then the shop colours (CC1); More… opens the system picker. The main Colour chart sets line / border / fill together | [x] built 2026-11-08; in-app check pending |
| UR1 | **Undo / Redo buttons** (Mark, 2026-11-08, drawing with a pen on the touch screen): a row at the top of the CAD tools (canvas + cabinet editor) calling the shared canvas history (`handleUndo` / `handleRedo`, same as Ctrl+Z / Ctrl+Y); greyed out when there is nothing to undo / redo | [x] built 2026-11-08; in-app check pending |
| UR2 | **Delete button** (Mark, 2026-11-08) next to Undo / Redo: `cad.deleteSelected()` (same as the Delete key, one undo step); greyed out with nothing selected or while typing text | [x] built 2026-11-08; in-app check pending |
| NG1 | **Arrow-key nudge** (Mark, 2026-11-08): with CAD selected (Select tool, nothing being drawn), the arrow keys move it 10 mm, Shift 100 mm, Ctrl 1 mm (not Alt - Alt+Left is browser Back), in the view's frame (up = up on screen). `nudgeSelection`: one undo step per burst (`snapshotForBurst`), saved 400 ms after the last press (`persistSoon`) | [x] built 2026-11-08; in-app check pending |
| DF1 | **Dimension rows fixed in mm** (Mark, 2026-11-08: markup on wall dims moved when zooming). Elevation canvas: every dim row / column (wall + bulkhead chains, floor chain, openings, overall, height + bench + wall-height columns, kick + opening height ticks) sits at the printed sheet's paper-mm offset x the room CAD scale (`dm()` in ElevationSVG; openings row at 12 paper mm, outside the bulkhead row), no longer screen px. Plan: `dimStep` keeps 150 mm spacing with no max-px cap (only an 18 px minimum when zoomed right out). Text / ticks stay screen-sized. Checked headless on Construct Building Wall 2: height chain 260 mm / wall height 420 mm off the wall at both zooms | [x] built 2026-11-08; plan not shot |
| SZ1 | **Snaps hold through a zoom** (Mark, 2026-12-02: zooming before placing a dim, the snaps lost their reference). Drags and a carried dim (click a dim grip, it follows the cursor) listen on the window with the pointer mapping from when they started. `useAnnotationTool` now reads `toWorld` / `snap` / `zoom` through refs, so a wheel zoom or pan mid-move uses the live view | [x] built 2026-12-02; typecheck only, in-app check pending |
| KS1 | **Kick + added-part snaps** (Mark, 2026-12-02): every kick board (faces, backs, spreaders, returns, joined kicks) and added part (fillers, panels) is a snap target under Cabinets. Plan: `planSnapGeometry` (true corners, turned / mitred too), gated by the layer set (`show`). Elevation: added parts join the kick boards already there. Cabinet editor CAD: kick boards + added parts on Elevation / Top / Side | [x] built 2026-12-02; lib test, in-app check pending |
| A8 | Room copy remap, tutorial lesson (incl. a **continue / baseline dims** lesson — Mark 2026-10-22), mobile view check | [ ] |

## CAD blocks + live fields (phase C) — decided 2026-10-21

Replaces the two "Later" ideas (saved CAD symbols, text spec docs) with one
feature. First use: the finishes **spec block** on the plan (RHK6570 vanities).

### Locked (Mark, 2026-10-21)

1. **Any CAD selection can be saved as a block**: text boxes, lines, arrows, shapes,
   dims, in any mix. A spec block is one block; a north arrow is another.
2. **One shop-wide library** (`cad_blocks`). Everyone signed in reads it; admins
   write it (same RLS as the other library tables).
3. **Live fields.** Text can hold `{field}` tokens that always show the job's /
   room's current values. Change the door colour and the block changes too. The
   editor shows the raw tokens; the canvas and the reports show the values. Plain
   typed text sits next to the fields (e.g. `{benchtop} - Alpha Opal Mist`).

### Defaults (Claude, 2026-10-21; Mark to overrule)

- **Paper-size blocks.** Saved in paper mm, relative to the selection's top-left.
  They drop in at the room's annotation scale, so a 75mm-wide spec block is 75mm on
  paper at 1:20 or 1:50.
- **Plain copies.** Inserting copies the items into the room. Editing the library
  block later doesn't change placed copies (their fields still stay live).
- **Insert place.** It drops to the right of the outermost wall, 25mm (paper)
  outside the wall's outer face, clear of the dimension rows. It goes below any CAD
  note already in that column, and arrives selected so it can be dragged.
- **Spec block layout** (Mark, RHK6570): BENCHTOP (name + thickness only) /
  FRONTS + PANELS / HANDLES / CARCASS / DRAWERS / HARDWARE (hinges + runners incl.
  length) / BASIN last. Sections for items the room doesn't have are left off
  (Mark, 2026-10-22: no drawers → no DRAWERS / Runners; no basin, no
  benchtop → no section). The client approval signature goes on the shop-drawings
  title block (z_shop_drawings S1), not in this block.

### Fields (room value first, then job)

| Token | Value |
|---|---|
| `{job}` / `{job_number}` / `{client}` / `{room}` / `{date}` | job no. + client / job no. / client / room name / today |
| `{benchtop}` | the room's benchtop material(s), e.g. "40mm Stone" (+ " - colour" when the material has one) |
| `{fronts}` | door style + colour, e.g. "Laminex 18mm ABS Grain - Elegant Oak"; one line per class when base / wall / tall differ |
| `{panels}` | exposed material (end panels, floating bottoms) |
| `{handles}` | handle schedule |
| `{carcass}` | cabinet boxes only (gables / tops / bottoms / backs / rails — not end panels, fillers, bulkheads): `Internal: <usual board> (BC-03, WC-02: <other board>)` + `External: <exposed board> (BC-07)` only when a box is built in the exposed colour (exposed interior / finished gable). Usual board = cabinets with no material overrides. `carcassSpec.ts` (Mark 2026-10-28) |
| `{carcass_internal}` / `{carcass_external}` | the two lines on their own |
| `{drawer_box}` | drawer box system + material |
| `{runners}` | slide schedule + the lengths used in the room, e.g. "DTC Dragon Pro 400mm" |
| `{hinges}` | hinge schedule |
| `{basins}` | sinks / basins placed in the room: name + W x D x H |

| `{sinks}` / `{taps}` | sinks / taps placed in the room, one per line: the fixture's **Label** when set (Mark 2026-10-25: placeholder models until the client confirms; ✕ Remove override under the field clears it), else brand (if not in the name) + name + model no. + (W x D x H); repeats as "2 x …" |
| `{ovens}` / `{cooktops}` / `{rangehoods}` / `{dishwashers}` | appliances by fixture kind (Oven + Cooker → ovens), same line format |
| `{fridges}` / `{freezers}` / `{microwaves}` | by kind (Mark 2026-11-05); a Fridge-kind fixture named "…freezer" (no "fridge") counts as a freezer — the catalog has no Freezer kind yet |
| `{appliances_other}` / `{appliances}` | appliances of any other kind (washer, dryer, BBQ…) / every appliance |
| `{bins}` | pull-out bins behind the room's bin fronts (brand + product, e.g. "Nikpol Teramo 74L"; "2 x" for repeats). Bins are no longer counted in `{runners}` lengths (Mark 2026-10-25) |

An unknown token stays as typed; a field with no value shows `-`.
**Empty fixture sections hide** (Mark 2026-11-05): when a section (heading + lines up to the
next blank line) holds only fixture fields (`{sinks}` … `{microwaves}`, `{appliances_other}`, `{bins}`,
`{appliances}`) and none has a value, the heading and section are left out on the canvas / print
(`fillFields`). Typed text in the section keeps it. Other fields (runners, hinges…) still show `-`.

**Appliance spec block** (Mark, 2026-10-25, trial on RHK6581 J05): a second
library block, placed under the finishes Spec block — APPLIANCES + SINKS /
SINK / TAPWARE / OVENS / COOKTOP / RANGEHOOD / DISHWASHER / BIN / FRIDGE / FREEZER /
MICROWAVE / OTHER APPLIANCES (standard from 2026-11-05, Mark, after RHK6478 Kitchen).
Lists only fixtures actually placed (cabinet gaps like a fridge space or an
integrated DW slot need a fixture to show); sections with nothing placed hide
themselves, so there's no need to trim. Type a line under a heading to keep it
for an appliance that isn't placed as a fixture.

### Phases

| Phase | Scope | Status |
|---|---|---|
| C1 | `cad_blocks` table + RLS (`migration_c1_cad_blocks.sql`, applied live); save selection as block (right-click → Save as CAD block…, or the panel button); CAD blocks list in the CAD panel: insert (auto place), delete. `src/lib/annotations/blocks.ts`, `CadBlocksSection.tsx` | [x] built 2026-10-21; save + insert checked headless, checked in-app by Mark 2026-10-22 |
| C2 | Live fields: token fill on the plan canvas + Plan View report (`useCadFields.ts`, `withFieldsFilled`); Fields list in the CAD panel inserts a token at the caret while editing text | [x] built 2026-10-21; canvas fill checked headless (RHK6570 Bed 3), checked in-app by Mark 2026-10-22 |
| C3 | Seed the "Spec block" from RHK6570; switch the RHK6570 blocks to fields; tutorial `cad_spec_block` | [x] built 2026-10-21; checked in-app by Mark 2026-10-22 |
| C4 | Elevations / sheets once A6 / A7 land | [ ] |
| C5 | **Block library** (Mark, 2026-10-22, after C1 check): the blocks list becomes a library with **editable categories** (add / rename / delete, move a block between them) and a **search bar**, so spec blocks etc. are filed and easy to find | [ ] |

## RESUME HERE

**A1 built 2026-10-18.** Migration `cad_a1_room_annotations` applied live (SQL in
`migration_a1_room_annotations.sql`).
- Files: `src/lib/annotations/{style,geometry}.ts` (17 tests in
  `src/lib/__tests__/annotationGeometry.test.ts`), `app/canvas/[roomId]/AnnotationLayer.tsx`
  (the one renderer), and `canvasDB.ts` helpers (`dbLoadAnnotations` /
  `dbInsertAnnotation` / `dbUpdateAnnotation` / `dbDeleteAnnotations`).
- Wiring: `page.tsx` loads the rows → CanvasClient `annotations` state (no setter yet)
  → CanvasSVG `annotationsLayer` (after fixtures). ReportsModal → PlanViewReport →
  PlanViewReportSVG draws them above the chains, under the title block, and fits the
  viewBox to them. They print black until A2 adds the colour toggle.
- Test data: 8 sample rows (one of each kind + a second arrow) on **Test Kitchen →
  "Void Corner Demo"** (room `edb6c46b…`). Delete them once A2 can author real ones.
- Verified by rendering `AnnotationLayer` to static SVG and screenshotting, in colour
  and print-black. Not yet seen inside the running app: headless sign-in needs
  `AUTOMATION_*` in `.env.local`.
- Layer Manager shows its normal colour / weight controls on the annot items. They do
  nothing (annotations keep their own style); hide them there in A2 if it confuses.

**A2 built 2026-10-18** (not yet seen in the running app: the Chrome extension can't
reach localhost and there's no `AUTOMATION_*` login for headless runs).
- **Mode:** `Mode` gained `'cad'`. F7, the sidebar **CAD** header (rose tone, after
  Fixtures) and the ribbon ✕ toggle it. While on, an invisible full-canvas rect
  inside `annotationsLayer` takes left clicks (tools / marquee). Wheel, pinch and
  right-drag pan still reach the svg.
- **Files:** `useAnnotationTool.ts` (tools, selection, drags, editor state,
  clipboard, keys), `CadRibbon.tsx`, `AnnotTextEditor.tsx` (fixed-position
  textarea styled like the drawn text). `AnnotationLayer` gained `edit` props (hit
  areas, selection outline, rotate + text-box width grips).
- **Keys** (capture-phase listener, CAD mode only, ignored in inputs):
  - S / T / B pick Select / Text / Text box.
  - Del deletes the selection.
  - Ctrl+C / Ctrl+V copy and paste (pasted copies sit 5 paper mm down-right);
    Ctrl+D duplicates; Ctrl+A selects all.
  - Enter edits the selected text.
  - Esc clears the selection, then drops back to Select, then exits CAD.
  - Ctrl+Z / Y fall through to the shared canvas undo; annotations are in
    `useCanvasHistory` snapshots.
- **Text tool:** click = point text. Text box tool: drag = a box whose width is in
  paper mm (a drag narrower than 8 paper mm makes point text). In the editor, Enter
  is a new line; Ctrl+Enter, a click away, or blur finishes. Esc cancels. An empty
  new note is discarded; emptying an existing one deletes it.
- **Moving and rotating:** placement and moves snap with the canvas snap settings
  (Shift = free). Rotation is about the block's top-left `at`, snapping to quarter
  turns within 4° (Shift = free).
- **Plain select mode:** clicking an annotation opens CAD mode on it (decision 9);
  double-click edits.
- **Ribbon:**
  - Colour palette + picker.
  - Text: size presets / custom, B / I / U, alignment, line spacing, rotation.
  - Background: none / mask / solid + colour + padding.
  - Border: none / box / round + colour / weight / dash.
  - For the A1 seeded kinds: line weight / dash, arrowheads per end + size, fill
    none / solid / tint.
  - Front / back, delete, reset.
  - Room annotation scale (writes `rooms.annotation_scale` directly; deliberately
    not `handleUpdateRoom`, which re-resolves every cabinet).
  - Edits apply to the selection or the edit in progress, and become that kind's
    default (`userPrefs.annotStyleDefaults`). Buttons keep focus, so the editor
    stays open.
- **Plan View report:** new "Annotation colours" page toggle (default off = black).
- **Elevation:** the ribbon shows there with a note that elevation annotations come
  in A6; tools are disabled.
- **Known rough edges:**
  - Rotated box / ellipse selection outline is axis-aligned.
  - The editor textarea's baseline sits within about 1px of the drawn text, not
    exact.
  - Layer Manager still shows its colour / weight controls on the annot items.
  - Annotation text drawn in black is hard to see on the dark canvas.

A2 checked in-app by Mark 2026-10-18 ("looks good").

**A3 built 2026-10-18** (1865f72; in-app check pending).
- **Tools:** Leader (Q), Line (L), Arrow (A); their ribbon buttons are now live.
  - Line / Arrow: click points. Double-click, Enter or right-click finishes;
    Backspace steps back a point; Esc cancels. A rubber-band preview draws through
    **Picking another tool** (panel button or shortcut key, e.g. back to Select)
    also finishes it up to the last clicked point — same for a freehand cloud
    (Mark, 2026-11-16, `pickTool`).
    **Line never starts with arrowheads, Arrow always has one** (Mark, 2026-11-20):
    heads added to a selected line no longer leak into the Line tool's saved
    defaults (`defaultsFor`).
    `AnnotationLayer`. Arrow = a `line` row with `arrowEnd: 'closed'` (`ARROW_TOOL`).
  - Leader: click the tip, then click the landing. The text editor opens just past
    the landing (`leaderTextAt`), and the row is a `text` with `leader: [tip, landing]`.
- **Snapping:** a point uses the canvas snap. If nothing snaps, the segment from the
  previous point locks to 15° within 4° (`angleSnap`). Shift = free.
- **Remembered styles:** lines remember their style apart from arrows
  (`StyleKey = kind | 'arrow'`, `styleKeyOf`; `userPrefs.annotStyleDefaults` keyed by
  StyleKey). The arrow defaults are `ARROW_TOOL` + saved.
- **Grips** (single selection): every vertex of a line or leader is a draggable
  circle; segment midpoints are diamonds that insert a vertex once dragged.
  `AnnotGrip` = `rotate | width | v<N> | m<N>`.
- **Ribbon, Leader group** (text):
  - leader arrowhead, size and line weight when the text has a leader;
  - **+ Add** (next click = tip, `leader: [tip]`) / **Remove** for a single selected
    text;
  - a hint line while drawing.
- `8f776b0` (tutorial session) committed the A3 ribbon before its hook; 1865f72
  restored a consistent main.

A3 checked in-app by Mark 2026-10-18.

**A4 built 2026-10-18** (in-app check pending).
- **Tools:** Box (R) and Ellipse (E): drag corner to corner, with a live preview of
  the real shape. Cloud (C) works two ways:
  - drag = a rectangular cloud (`rectPts`, stored as `pts`);
  - click without dragging = start a freehand cloud: click the corners;
    double-click / Enter / right-click closes it (3+ points). This reuses the line
    drawing path (`AnnotDrawing.tool = 'cloud'`).
- **Grips** (single selection):
  - unrotated box / ellipse: 4 square corner grips (`c0–c3`, `setBoxCorner` keeps the
    opposite corner). Rotated ones move / rotate only.
  - cloud: vertex grips, plus midpoint diamonds that include the closing segment.
- **Ribbon:** a "Turn" rotation field for a single box / ellipse (rotates about the
  centre; `applyRotation` now covers them), and "Arcs" (new style key `cloudBump`,
  paper mm, default 6) for clouds. The Fill group (none / solid / tint) was already
  there from A2.

A4 checked in-app by Mark 2026-10-19.

**A5 built 2026-10-19** (in-app check pending).
- **Tool:** Dimension (D). Click point 1, click point 2, move to pull the dim line out,
  then click (or Enter) to place it. Points use the canvas snaps (cabinet corners,
  wall ends…); the placing move snaps too, but with no 15° lock.
- **Modes** (ribbon "Dim" group, per session, for new dims):
  - **Linear** (default): `DimGeom.axis` 'x' / 'y'. The axis is picked from where
    the line is pulled (`dimAxisFor`, DIMLINEAR-style: above / below = horizontal,
    beside = vertical; sticky while the cursor is between the points). The offset is
    then a y- / x-offset from p1.
  - **Aligned:** no axis, as in A1.
- **Text override:** ribbon field for a single selected dim. Blank = the measured
  value; `<>` stands for it (`dimText`: "<> TBC" → "600 TBC").
- **Text:** the size picker is in the Dim group. Vertical dim text now reads
  bottom-to-top (`readableAngle` range is [-90, 90)).
- **Grips:** p1 / p2 vertex grips (no midpoint inserts), plus a bar grip on the dim
  line that slides its offset (`'offset'` grip, `dimOffsetFor`, axis kept).
- Verified by a static render: linear horizontal + vertical with override, and
  aligned.

**B1 built 2026-10-19** (in-app check pending).
- **Leader fix:** `onCaptureDown` now `preventDefault()`s, so the browser's mousedown
  focus move can't blur an editor that click just opened. `AnnotTextEditor` also
  re-focuses on the next frame and ignores a blur in its first 250 ms.
- **Click-click:** a place-tool click with no drag arms a `pending` shape: it
  previews to the cursor and the next click finishes it (`finishPlace`). Esc or a
  tool change cancels; a drag still finishes straight away. Point text still opens
  on its click.
- **Text box height:** `TextGeom.height` (paper mm) comes from the frame's height
  (when ≥ 3 mm). `layoutText` treats it as a minimum, so text grows past it. New
  bottom-right `size` grip (width + height); the right-edge `width` grip stays.
- **Cloud:** ribbon "Cloud" option — Rectangle (two corners / drag) or Freehand
  (click the corners); hook `cloudMode`.

B1 checked in-app by Mark 2026-10-19, with one follow-up: the leader vanished while
the note was typed. Fixed in B2: the note being typed is drawn live
(`withEditing`). Its text block is hidden under the editor but the leader stays
(`renderOne(…, textHidden)` / `TextNote leaderOnly`), and new notes are included.

**B2 built 2026-10-19** (in-app check pending).
- **Engine** `src/lib/annotations/cadSnap.ts` (pure, tested): kinds end / mid / centre /
  intersection / perpendicular / nearest. Point snaps outrank perpendicular, which
  outranks nearest. Intersections are between edges near the cursor; perpendicular
  is from the shape's previous point. Every target is tagged with a source (walls /
  cabinets / fronts / fixtures / benchtops / annotations) and an optional owner
  annotation id, so an item never snaps to itself while edited.
- **Plan targets** `planSnapGeometry.ts`:
  - walls: mitred face outlines (islands: centreline);
  - cabinets: footprint + centre;
  - fronts: resolved `face_zones` rects through `cabinetToPlan` (turned AY zones
    skipped);
  - fixtures: footprint + centre;
  - benchtops: polygon;
  - notes: lines, cloud / box outlines + centres, ellipse ring + quadrants + centre,
    dim line + its points, text block + leader.
  CanvasClient caches room targets and note targets separately (drags rebuild only
  the notes).
- **Hook:** `snap(p, prev, exclude)` works in frame mm (ready for A6 frames). The
  angle lock now only applies when nothing snapped. Drags exclude the item being
  edited. `snapHit` drives `CadSnapMarker` (CAD glyphs, yellow); hovering a drawing
  tool shows what the first click would hit.
- **Ribbon:** a Snap toggle + ▾ menu of kinds and sources (`userPrefs.cadSnap`;
  fixed-position popover so the ribbon scroll can't clip it). Shift = free, as
  before. The canvas's own SnapToolbar settings no longer drive CAD.

**B2b built 2026-10-19** (Mark: "we need to be able to see how long cad lines are… x
and y coordinates on canvas"). In-app check pending.
- `CadMeasureOverlay.tsx` (screen-only, inside the CAD capture group):
  - while drawing: "len mm  angle°" by the cursor (`hook.liveMeasure`: the segment
    being placed, not a dim's offset click), or W × H for a box / ellipse / cloud /
    text box being placed;
  - a single selected line / cloud labels each side (offset along the side's
    normal); an unrotated box / ellipse shows W and H.
- **Ribbon readout:** X / Y of the cursor (frame mm, the snapped point when a snap
  shows; `hook.cursor`), and ΔX / ΔY from the last point while drawing
  (`hook.fromPt`).
- **Ribbon "Size":** Length + Angle for a selected 2-point line (end point moves:
  `withLength` / `withAngle`; angles 0 = right, anticlockwise on screen,
  `segAngle`); W + H for a box / ellipse (`withBoxSize`, first corner fixed). Burst
  undo + debounced save like the style fields.
- Not yet: typing a length *while* drawing (CAD direct distance entry). Candidate
  for B4 alongside the typed offset distance.

**B2c built 2026-10-19** (Mark: "we need a cad side bar when drawing… coordinates,
length, width etc. … on the right hand side when cad f7 is selected"). In-app check
pending.
- `CadPanel.tsx`, docked in the canvas's right panel row (where WallPanel /
  FixturePanel go; CAD mode already clears the canvas selection, so they never show
  together).
- **Sections:**
  - **Cursor:** X / Y, plus ΔX / ΔY / distance / angle from the last point; the snap
    kind.
  - **Drawing:** a point table that follows the cursor; the placing corner + W × H.
  - **Selected:** a typed `Field` commits on Enter / blur (Esc reverts), one undo
    step each via new `hook.patchGeom`.
    - line / cloud: point table (X / Y editable, side lengths), total length /
      perimeter, cloud area, Length + Angle for 2-point lines;
    - box / ellipse: first corner (moves the box), W, H, rotation, centre, area;
    - text: top-left, rotation, text-box W / H (paper mm + plan mm), leader points;
    - dim: both points, offset, type, measured value and shown text.
  - **Multi-select:** extents.
  - **Objects:** every plan note (newest first; colour swatch, kind, summary); click
    to select.
- The ribbon's Size group and X / Y readout moved here (removed from the ribbon).

**B2d built 2026-10-19** (Mark: "when tab is pressed it sends it to the length field so
the user can type in a size"). In-app check pending.
- **Hook state:** `typed` (`TypedEntry`: length / angle / w / h / offset),
  `rawCursorRef` (the unlocked cursor), and `focusReq` for the panel.
  - `typedSeg`: the segment end from the last point; unset parts follow the cursor.
  - `typedBox`: the opposite corner; the cursor picks the direction.
  - A typed dim offset keeps the cursor's side.
  - `typedFields` lists what's offered now; `setTyped` re-locks the preview at once;
    `commitTyped` (Enter) places via `drawClick` / `finishPlace`.
- **Keys** (canvas): Tab or a digit while drawing → focus the first field (a digit
  seeds it). Esc clears typed values first, then cancels. A mouse click while values
  are typed places the locked point. A canvas click blurs a focused panel field
  (pointerdown's preventDefault would otherwise leave it focused).
- **Panel** `TypedEntryFields` in the Drawing section: Tab / Shift+Tab cycle, Enter
  places, Esc clears. Placeholders show the live value; a locked field turns yellow.
- B3's arc / circle tools add a Radius field to `TypedEntry` the same way.

**B2e built 2026-10-19** (Mark: "can you have cad lines snap to each other when close,
mid points etc."). In-app check pending.
- Snapping to other notes was already in B2. The gap was the shape itself: the notes
  set skips it by owner id, so a polyline could not snap back to its own start.
- `ownShapeGeometry(pts, moving, closed, keepSegs)` in `cadSnap.ts` builds targets
  from the shape: every point but the moving one, plus the segments and midpoints.
  While drawing, the point just placed is left out, but its segment back is kept.
  A dragged vertex also drops the two segments that run into it.
- `cadSnap` takes several geometry sets. CanvasClient passes room + notes (+ own),
  with no per-move concatenation. The hook's `toFrame` defaults `own` to the
  drawing in progress; the vertex drag passes its own.

**B3 built 2026-10-19** (in-app check pending). Migration `cad_b3_arc_circle` applied
live (`migration_b3_arc_circle.sql`: kind check widened to add `arc`, `circle`).
- **Geometry:** `ArcGeom { c, r, a0, a1 }` runs from a0 to a1 in degrees, svg
  orientation (increasing = clockwise on screen); `CircleGeom { c, r }`. Helpers:
  `arcFrom3` (circumcentre; the direction is picked so it passes the middle point),
  `arcFromCentre` (anticlockwise on screen, start → end, the CAD default),
  `arcFromEndsRadius` (shorter arc bulging to the cursor side, minimum a half
  circle), plus `arcSvgPath` (flipY flips the sweep flag, ready for A6), sample,
  length.
- **Tools:** Arc (K), with a ribbon "Arc" method: 3-point (start · through · end),
  Centre-start-end, Ends + radius (start · end · bulge side). Circle (O): centre,
  then a point on it.
  - Typed (Tab): circle Radius; centre-mode Sweep (end = start turned anticlockwise
    on screen); ends-mode Radius; earlier clicks use Length / Angle.
  - The helpers live in the hook: `lockPoint`, `typedFieldsFor`, `arcFromDrawing`
    (exported + tested).
- **Render:** an arc path with arrowheads that point along it (Ends group applies);
  circles take Fill.
- **Grips:** arc start / end / middle (re-bend through the three points, `arcFrom3`)
  and a centre dot; circle radius grip. Drag kind `arcGrip`.
- **Snaps:** arc ends + middle + centre and its sampled edge; circle quadrants +
  centre + its ring.
- **Panel:**
  - arc: centre, R, From / To angles shown the drawing way (anticlockwise, 0° right),
    sweep, arc length, chord, and "Flip to the other side" (swaps a0 / a1);
  - circle: centre, R, Ø, circumference, area;
  - live labels: R · sweep · length on the arc, R / Ø on the circle.

B3 fix 2026-10-19 (2c3a891): arc / circle clicks fell through to the text-box path
(missing from the hand-written point-tool list). Clicks now route through `clickRoute`
(named tool sets; an unknown tool does nothing); a test covers every keyboard tool.

**B4 built 2026-10-19** (in-app check pending).
- **Offset tool (F):**
  - Click an item to pick it; a dashed copy follows the cursor on its side; click
    places it. The new copy becomes the source, so clicks repeat outward; Esc picks
    another.
  - Tab → Distance (it keeps the cursor's side and is kept for the next placement).
  - Hit areas stay clickable with the Offset tool (pick); once something is picked,
    any click places.
  - Copies keep the source's style. Geometry: `offsetGeom` / `offsetDistanceFor`.
    Polylines and clouds use mitred corners (`offsetPolyline`); a box or ellipse
    grows / shrinks about its centre; circles and arcs change radius. Not text /
    dims.
- **Side drag:** the midpoint diamonds became **side bars** (`e<N>` grip).
  - Drag = slide that side parallel. `moveEdge` keeps the neighbouring sides on
    their own lines and intersects them with the moved side, so squares stay square.
  - **Ctrl + drag** on the bar still inserts a corner (`m<N>`).
  - Unrotated boxes / ellipses get side bars too (move one edge). Leaders use the
    same bars.

**B4b built 2026-10-19** (Mark: "join line functions, corner radius and fillet
chamfer when clicking on 2 lines … add it in as a right click option too"). In-app
check pending.
- **LineGeom** gains `bulges?: number[]` (per segment, tan(θ/4), + bulges to the
  segment's left normal (-u.y, u.x) in svg coords) and `closed?: boolean`. Fillets are
  arc segments *inside* the line, so it stays one item for offset, snaps, side drag
  and lengths.
- **Geometry:** `bulgeMid / bulgeTangent / bulgeArc / bulgeSegLength / sampleBulged /
  bulgedPath` (flipY flips the bulge side), `filletAt / chamferAt / allCorners /
  reversePoly / joinPolys / cornerJoin / boxToPoly / nearestSegIndex`.
  `offsetPolyline` was rewritten on tangents: sides mitre and tangent arc joins
  just shift, so fillet arcs offset concentric (bulges unchanged).
- **Tools:** Fillet (G, radius on the ribbon, 0 = sharp corner), Chamfer (H, D1 / D2),
  Join (J). Picks come through the items' hit areas (`clickRoute` 'modify').
  - The same line, adjacent sides → that corner.
  - Two lines → `cornerJoin`: each line's end nearer the other pick is trimmed or
    extended to the crossing, they join into one line, then the corner is
    filleted / chamfered. The second line is deleted.
  - A box with Fillet / Chamfer → every corner (it becomes a closed line).
  - Join: the nearest pair of ends (merged if touching, else bridged); the same line
    twice → closed.
  - Problems show as an amber `modMsg` on the ribbon. `replaceShape` can change
    kind (`AnnotationPatch` now allows `kind`).
- **Right-click menu** (`CadContextMenu.tsx`, `edit.onMenu` on the hit areas; also
  opens CAD mode from plain select):
  - fillet / chamfer this corner (nearest interior vertex within 16 px) or all
    corners;
  - join with…, close / open the outline, convert a box to lines, offset…;
  - duplicate, front / back, delete.
- **Bulges everywhere else:**
  - render: a path with arrowheads along the ends; closed lines take Fill;
  - hit areas and bounds use the sampled outline;
  - snaps: corners, straight mids, arc mids + centres, the sampled edge;
  - measure overlay and panel: arc lengths (⌒) and closed area;
  - no side bar on arc segments; midpoint insert splits `bulges`; side drag honours
    closed lines.

**B5 built 2026-10-20** (in-app check pending).
- **Data:** no migration. The newer dims stay kind `dim` with `dt` geometry
  (`SpecialDim`, `isSpecialDim`); linear / aligned keep `DimGeom`.
  - `AngularDim { c, a, b, at }`: `angularSector` picks which of the four angles
    the two lines make from where `at` falls.
  - `RadialDim { dt: radius | diameter, c, r, at }`.
  - `ArcLenDim { c, r, a0, a1, off }`.
  - All are measured when placed and never follow the shape (decision 4).
- **Dimension tool Type** (ribbon): Linear · Aligned · Angular · Radius · Diameter ·
  Arc length · Continue · Baseline (`DimMode`, stored on the drawing as `dimType`).
  - Angular: four clicks (corner, a point on each side, then where the arc sits).
    Snaps make it work on walls / cabinets too.
  - Radius / Diameter / Arc length: pick a circle, an arc or a rounded line corner
    (bulge → `bulgeArc`), then click where the text / dim arc goes
    (`PICK_DIM_MODES`, `arcSourceOf`, `placeRadial`).
  - Continue / Baseline (`chainedDim`): click a linear / aligned dim (or just click —
    it carries on from the last dim drawn, `lastDimId`); each click adds the next.
    Continue = from the previous end, on the same dim line; Baseline = from the
    first dim's start, each one 8 paper mm further out. Esc ends the chain.
  - Changing Type drops a half-done pick / chain (`setDimMode` wrapper).
- **Render** (`SpecialDimShape`): arcs with heads along them (a tick end draws as a
  closed arrow on these), radial extension lines with gap / overshoot, radius /
  diameter leader + tail with horizontal text. Text: `90.0°`, `R300`, `Ø600`,
  `⌒471`; overrides with `<>` still work.
- **Grips:** angular corner + both ray points + `dimAt`; radial `dimAt`; arc length
  `offset`.
- **Panel:** type / measures / shows / centre, plus a note that they don't follow
  the shape.

Next: Mark's real test of the whole plan toolset, then A6 (elevations) (elevations: wall-local frame, canvas +
Elevation Views report, wall-split remap).

## RO1 — Rotate the selection (Mark, 2026-11-12)

Right-click a CAD item (or inside a multi-selection) › **Rotate ▸**:

- **90° anticlockwise / 90° clockwise / 180°**: turns about the centre of the selection's extents.
- **Typed angle** + Turn (or Enter): same pivot. + = anticlockwise, the same as the drawing-convention angle fields.
- **About a point…**: click the base point (object snaps on, Shift = free). Then move the cursor to turn
  it, with a live preview in 15° steps (Shift = free), or type the angle and press Enter. A click places it and Esc cancels.
  Leaving CAD, switching drawing or picking a tool cancels it.
- Every kind turns (`rotateGeom` in `src/lib/annotations/geometry.ts`). Text and turned boxes / ellipses
  carry it in `rot`. A box turned onto a quarter swaps W / H and stays unrotated, so its grips work.
  Linear dims swap axis on quarter turns. Any other angle makes them aligned. Arcs and arc-length dims
  shift `a0 / a1`. Elevation frames (y up) flip the sign, so the turn is the same on screen.
- Each rotate is one undo step and is saved straight away.

| Step | What | Status |
|---|---|---|
| RO1 | Rotate submenu + about-a-point pick + `rotateGeom` + tests | [x] built 2026-11-12; check pending (Mark) |

## ER1 — Eraser (Mark, 2026-11-12)

Mark picked the partial eraser. Deleting whole items was already possible with select + Delete,
or a marquee + Delete.

- **Eraser tool** (ribbon, key **X**): press and rub. Only the part under the round eraser is
  removed, and what's left stays as separate pieces. The eraser size is a radius in screen px
  (ribbon, default 8, remembered per browser), so it feels the same at any zoom. The canvas
  shows a red ring in place of the cursor.
- **What it cuts** (`eraseGeom` in `src/lib/annotations/erase.ts`):
  - **Lines, sketches and arrows**: they split into pieces. Bulged (filleted) segments stay
    curved and keep a sub-arc bulge. A closed outline that's cut opens into one line starting
    after the gap. A cut end loses its arrowhead, and the shape's own ends keep theirs.
  - **Boxes and ellipses**: once touched they become lines. An ellipse becomes 72 straight
    segments, so it loses its exact curve.
  - **Circles**: they become arcs. **Arcs** split into arcs.
  - **Clouds**: they stay clouds. A cut piece becomes an *open* cloud
    (`CloudGeom.open` + `side` = the closed outline's frame shoelace sign, so the bumps stay
    outside). It has no fill. Grips, offset, snaps and side tags treat it as open.
  - **Text and dimensions are not cut**: select them and press Delete.
- Only rows this drawing owns on selectable CAD layers are cut, so locked or hidden layers are safe.
- **One stroke = one undo step.** The first rubbed item keeps its row id (updated with
  `kind` / `geom` / `style`), extra pieces are inserted, and rows rubbed away are deleted,
  all saved when you let go.
- Maths: the stroke is a row of discs ≤ r/2 apart. Each segment's rubbed part is the union
  of exact segment–disc (or arc–disc) intersections. Pieces shorter than r/10 are dropped.

| Step | What | Status |
|---|---|---|
| ER1 | Eraser tool + `erase.ts` + open clouds + tests (`cadErase.test.ts`) | [x] built 2026-11-12; check pending (Mark), tutorial owed |
