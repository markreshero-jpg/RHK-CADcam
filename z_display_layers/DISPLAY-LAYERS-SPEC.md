# Display Layers — User-Defined Layer Sets

Status: **Phases 1–3 built (3c complete 2026-09-18), pending manual test**
Date: 2026-09-16

> **Named CAD layers (2026-10-28):** CAD items also sit on the job's named CAD layers
> (Electrical, Plumbing…): [z_cad_layers/CAD-LAYERS-SPEC.md](../z_cad_layers/CAD-LAYERS-SPEC.md).
> They're a second gate inside the Annotations group, applied in `AnnotationLayer` / `ReportsModal`
> next to the `annot_*` items: an item draws only if both are on. They aren't layer-set items,
> because on/off is per job, not per set.
>
> **Per-part hiding (2026-10-18):** hiding one part on one cabinet per view
> (Plan / Elev / 3D ticks in the Parts tab) lives in
> [PART-HIDE-SPEC.md](PART-HIDE-SPEC.md). It gates through `filterHiddenMap`,
> not through layer items.

## ▶ RESUME HERE (handoff 2026-09-18)

**Where we are:** Phases 1, 2, 3a, 3b, opacity and **all of 3c** are built — reports
follow a layer set, dimension chains measure only drawn cabinets, the old reports are
retired, and 3D honours ghost + opacity. Type-check, lint (no new errors) and all 207
tests pass. Everything below this section is up to date.

**Verified headless:**
- `verify-layers-opacity.mjs` — 2D per-item opacity. ✅
- `verify-layers-p3c.mjs` — report layer-set picker, kicks-only set, chains. ✅
- `verify-layers-p3c-3d.mjs` — ghost doors read 102 lighter than solid; the manager’s
  3D tab offers opacity + solid/ghost. ✅

**Not verified yet:**
- Canvas *elevation* chains with a partial set (same filter as the reports).
- The downloaded report PDFs after the 3c changes (previews only).
- **For the user to try by hand:** drag / stretch a kick run in plan; hardware models
  (hinges, runners) in a big room, including ghosted; editor edits refreshing room 3D.

**NOT COMMITTED.** The working tree mixes this work with ~90 files of other uncommitted
work (formulas, Replace Cabinet, pinch zoom, benchtops, CNC settings…). User chose to
wait. Options offered: everything on a new branch / everything on
`gcode-post-processor-fixes` / layer files only. Ask again before committing.
The DB side (`drawing_layer_sets` table + rows, incl. the recreated "Design" set) is live.

**Next work:** nothing queued for display layers. Open threads: benchtops are not drawn
in the plan report (not passed to it), and 3D wall labels ignore wall opacity.
**Queued (Mark 2026-10-25):** the cabinet edit modal's Top / Elevation / Side views should move onto
layers (colour, line weight, visibility per part type). Interim: their line colours come from the
Settings part palette via `paletteRC()` (cabinetEditSvgHelpers); fills + line weights still hard-coded.
**Stage 1 built 2026-11-22 (check pending):** the modal's Top view takes the active set's plan
`background` + `invert`, Front / Side take the elevation ones (`planLayers` / `elevLayers` props on
`CabinetEditModal`; the drawing wrapper carries `.canvas-keep-dark` + `INVERT_FILTER`). So an inverted
set (Line drawing white) gives a white modal drawing, same rule as the canvas. **Stage 2 (not built):**
per-item colour + line weight through `layers.color()` / `layers.w()`; visibility — open question
(a Kicks-only set would hide most of the cabinet in its own editor).

**Environment notes:**
- Supabase MCP disconnected mid-session. DB reads / writes to `drawing_layer_sets` work
  via node + anon key (see the verify scripts). DDL needs the MCP / dashboard.
- Headless checks: `z_plan_automation/verify-layers-*.mjs`, `verify-kick-plan.mjs`.
  Rooms: Mark Johnson kitchen `daf9a3e4-0d95-4982-af11-ddee1a8e11c3` (default);
  Void Corner Demo `edb6c46b-4049-4c1b-8d9d-a01b6a05fcf9` (has fillers).
  Scripts that need a temporary set create and delete "ZZ …" sets themselves.
- `window.__canvasApi` has no view switch — click the Plan / Elevation / 3D buttons.
- Headless 3D: drei `<Text>` font CDN is unreachable, but wall labels are in their own
  Suspense so scenes still render.
- Source files are CRLF; exact-match edit scripts must normalise line endings.

## Goal

Replace the hard-coded "Detail" presets with **layer sets that users can create,
save, edit and delete**. A layer set says which parts and objects each view shows
and how it draws them. Example: the "Kicks" set shows only toe kicks.

## Locked decisions (2026-09-16)

1. **Shared across the shop.** All layer sets live in Supabase
   (`drawing_layer_sets`). **Every set is editable and deletable — no locked /
   built-in sets** (revised 2026-09-16). The active set is a per-user preference
   (`userPrefs.layerSetId`), remembered when changed in the canvas or Settings.
2. **One active set for all views** (revised 2026-09-16 — per-view active sets
   were annoying). A layer set still holds separate item settings for **plan**,
   **elevation** and **3D**; choosing a set in the header "Layers" dropdown applies
   it to every view.
3. **Colour and line weight: phase 3** (was phase 2; hardware moved ahead of it
   2026-09-16). Phases 1–2 cover show/hide and line style (solid / dashed / ghost).
   Phase 3 adds per-item colour, line weight and the **background colour of each view**.
4. **Decorative items and appliances are future modules.** Nothing is decorative
   today. Decorative items (plants, tables, etc.) and bought-in appliances will
   each get their own module, and **each must add its own layer items** (see
   "Adding a new object type").

### Implementation decisions (Phase 1)

- **No built-in sets.** The six former presets (Full parts, Line drawing,
  Schematic, Design, Working drawing, Face elevation) are ordinary seeded rows
  (sort order 0–5; Kicks = 6). Old prefs holding preset keys (`full_parts`,
  `builtin:full_parts`) resolve by name via `findLayerSet` in
  `src/lib/displayLayers/legacy.ts`, falling back to the first set. The manager won't
  delete the last remaining set. With no sets at all, views use registry defaults.
- **"Full parts" and "Line drawing" are NOT identical** (the first draft was
  wrong): elevation used the preset id to switch to outline-only rendering. That
  is now a per-view set option, `lineDrawing` (elevation only).
- The old elevation annotation "Internal parts (elevation)" (show internals as a
  ghost while the internal layer is off) is gone. Set the internal items to style
  `ghost` instead.
- The Annotations menu is replaced by **Layers → Manage Layers…**.
- 3D honours show/hide, colour, opacity and the ghost style (3c part 2). Dashed and
  line weight mean nothing in 3D; weight is hidden on the 3D tab and dashed is
  filtered out of its style picker.
- Room 3D **Solid / Wire view** (dropdown on the 3D tab, 2026-10-12) is a render
  style, not visibility: a user pref (`room3DStyle`), not a layer-set option. Wire
  draws every shown part as a faint see-through panel with edges (CabinetScene
  `wire`, same as the cabinet editor) and ghosts walls + benchtops. Layer show/hide
  still gates what is drawn.
- A user set containing "hide everything but X" stores explicit `visible:false`
  entries. Items added by future modules fall back to their registry default, so
  they will **appear** in such sets until someone edits the set.

## Architecture

| File | Role |
|---|---|
| `src/lib/displayLayers/registry.ts` | Item registry, groups, stored-shape types, part-key → item helpers (`casePartItem`, `kickPartItem`, `internalPartItem`, `faceZoneItem`) |
| `src/lib/displayLayers/legacy.ts` | `findLayerSet(sets, pref)`: id → legacy preset name → first set |
| `src/lib/displayLayers/resolve.ts` | `resolveLayerView(set, view)` → `LayerView` (`show`, `style`, `props`, `any`, `setting`, `lineDrawing`); `layerSVGProps`; `sparseViewSettings` |
| `src/lib/displayLayers/useLayerSets.ts` | Hook: built-ins + DB sets, `create` / `update` / `remove` |
| `app/canvas/[roomId]/LayerManagerPanel.tsx` | Right-docked manager; edits preview live on the canvas |
| `CanvasClient.tsx` | Single active set (saved to prefs), preview, header dropdown, passes each view its `layers` |
| `CanvasSVG.tsx` / `ElevationSVG.tsx` / `Room3DScene.tsx` / `WallDimensionChain.tsx` | Renderers — gate everything through `LayerView` |
| `src/lib/displayLayers/cabinetShown.ts` | Does a set draw anything of a cabinet (plan / elevation) — chains + reports |
| `src/components/three/PartViewer.tsx` | `PartAlphaContext` / `PartAlpha` / `alphaMat` — 3D ghost + opacity (3c) |
| `PlanViewReportSVG.tsx` / `ElevationPrintSVG.tsx` + `ReportLayerSetPicker.tsx` | Print reports (3c) — take a `LayerView`; picker in each report toolbar |

Removed: `src/lib/displayConfig.ts` (presets, `LayerId`, `AnnotationId`).

### Stored shape — `drawing_layer_sets`

Migration `drawing_layer_sets`: `id uuid`, `name text unique`, `sort_order int`,
`settings jsonb`, `created_at`, `updated_at`. RLS: `anon_all_` + `authenticated_all_`.

```ts
settings = { plan?: ViewLayerSettings, elevation?: ViewLayerSettings, '3d'?: ViewLayerSettings }
ViewLayerSettings = { items?: { [itemId]: { visible?, style?, color?, weight? } }, lineDrawing?: boolean, background?: string, cabinetFill?: { base?, wall?, tall? } }
```

- Saving from the manager stores **sparse** settings: only differences from
  the registry default. Missing items resolve to the default.
- Unknown item ids are kept on save (they may come from a newer build).
- Shop set **Benchtops** (2026-10-27, for the Benchtop Quote report): plan shows walls, tops + edges + joins + sizes, fixtures, CAD, benchtop / overall / openings dims; no cabinets at all (Mark 2026-10-27: no cabinet outlines); ovens hidden in every view; everything else hidden. Elevation / 3D at defaults.
- Seeded rows: the six former presets + **Kicks** (every item hidden except
  `kick_faces` + `kick_spreaders`, all views).

### Item registry (Phases 1–2)

| Group | Items (id — views) |
|---|---|
| Carcase | `carcass_outline` (P,E), `exposed_solid` (E — Open parts solid, see below), `carcass_gables`, `carcass_top`, `carcass_bottom` (P,E,3D), `carcass_back` (P,3D) |
| Kicks | `kick_faces` (the face board only), `kick_backs` (sub front + back, incl. curved `crv:kick_back`; split out 2026-10-26), `kick_spreaders` (P,E,3D; **plan default hidden**) |
| Fronts | `doors`, `drawer_fronts`, `false_panels` (P,E,3D — false panels listed in plan 2026-11-20 so the Kicks set can hide them), `door_swings`, `drawer_lines` (P), `door_chevrons`, `drawer_labels` (E), `front_routes` (3D, default on — hand-drawn routes / grooves / pockets on doors + drawer fronts cut into the front, also in the colour render + shop-drawing 3D; independent of `machining`, Mark 2026-11-01), `grain` (E,3D — timber grain on grained colours: ghost shade + grain lines in elevations / prints, lines in 3D; layer colour / opacity restyle it; z_material_colours MC11, 2026-10-25) |
| Internals | `internal_outline` (P, default hidden), `adj_shelves`, `fixed_shelves`, `dividers`, `inner_drawers`, `accessories` (E,3D), `shelf_labels`, `inner_drawer_labels` (E) |
| Hardware | `drawer_boxes` (sides / bottom / front), `drawer_box_backs` (db_back only — split out 2026-10-26 so a set can show just the back as a rough drawer outline in elevation; `drawerBoxPartItem()`), `drawer_runners` (P,E,3D), `inner_drawer_runners`, `hinges`, `machining` (E,3D), `drawer_front_drilling` (E — drawer_front slide bores; also in elevation reports), `drawer_markers` (E — drawer front marker pricks, z_handles D22; shown by default), `bifold` (E,3D — sliding bi-fold fitting holes on the doors + the 3D top / bottom tracks, z_bifold_slide; shown in 3D by default — plain geometry, no model load) — **all default hidden in plan + 3D**; `bins` (E,3D — z_bin_cabinet bin + its outline in elevation / sheet / editor views, default shown; a bin's rails never draw as runners) |
| Panels | `applied_panels`, `fillers`, `custom_panels` (P,E,3D) — by parts_library key (3b) |
| Benchtops | `benchtops` (P / E / 3D), `benchtop_edges` (P: profile colour + code, wall edges; E: code on the front edge), `benchtop_joins` (P / E) — edges + joins added by benchtop Phase 3; elevation + 3D views by Phase 3b; `benchtop_sizes` (P, default off — top name + every edge length inside the edge, canvas + plan prints; Benchtop Quote, 2026-10-27; overall length × depth under the name, or after it on a shallow top, 2026-11-02). Plan prints now also print profile codes on exposed edges under `benchtop_edges` (when the report passes the profiles: Plan View + Benchtop Quote) |
| Fixtures | `fixture_appliances` (all appliances except cooktops + ovens), `fixture_cooktops` (kind Cooktop), `fixture_ovens` (kind Oven / Cooker) — split by catalogue `kind` in `fixtureLayer(category, kind)` (2026-10-27, Mark: no ovens on benchtop drawings; stored sets that hid Appliances (Kicks, No tops) got the same setting copied — not via SPLIT_FROM, whose save drops the parent id), `fixture_sinks`, `fixture_taps`, `fixture_decorative`, `fixture_openings`, `fixture_labels` (ALL; labels P,E) |
| Room | `walls` (P,E,3D — plan + elevation: wall outline lines; 3D: wall meshes), `wall_fill` (P,E — infill with a **pattern** pick, see "Wall layers"), `wall_names` (P,E), `island_line` (P — plan prints only; the canvas always draws it to pick the island; was 4× the wall pen, now the wall pen; 2026-10-26), `soffit_line` (E — soffit / wall-cab top dashed line, canvas + prints; 2026-10-26) |
| Labels | `cabinet_labels`, `cabinet_sizes` (P,E) |
| Dimensions | `dim_wall_overall` (row name WALL — the wall length), `dim_base_chain`, `dim_benchtop` (P, default on — BENCHTOP row just outside the base row, each top anchored to the wall projected onto it, plus the benchtop depth at the wall ends in place of the base carcass depth (overhead depth stays on `dim_wall_chain`), canvas + Plan View report, `src/lib/benchtopDims.ts`; 2026-10-21), `dim_wall_chain`, `dim_row_labels` (P; row names at each chain's wall-start end), `dim_elev_height`, `dim_elev_wall_height` (E, default on in every set — floor to ceiling (`wall.height ?? room_dy`), always the outermost dimension on the left: one lane past the height chain + bench dims; canvas + Elevation Views report + shop drawings; not on islands; 2026-10-28), `dim_elev_floor_chain`, `dim_elev_wall_chain` (E), `dim_elev_bench` (E, default on — floor to benchtop top + vessel basin rim, canvas + Elevation Views report, `benchDims.ts`; 2026-10-21), `dim_kicks` (P,E; default off — plan: kick board chain between the base row and the overall + kick depth at the wall ends on lane 2; elevation: kick height per kick, `src/lib/kickDims.ts`; not in reports yet) — chain items to be replaced by user-defined rows (`settings.<view>.dimRows`), see `z_dimension_rows/DIMENSION-ROWS-SPEC.md` |
| Annotations | `annot_text`, `annot_markup`, `annot_dims` (P,E — z_CAD_tool notes), `item_cad` (E, default on — z_item_cad: notes drawn on a cabinet in its edit window + library notes on bin fronts / cabinet codes, drawn in each cabinet's elevation group; the three annot items still apply inside; 2026-10-25) |

Retired ids: `hardware` (Phase 1: hinges + inner-drawer slides, elevation) was
split into `hinges` + `inner_drawer_runners`. Stored rows were migrated
2026-09-16, and the old `drawer_boxes` setting also seeded `drawer_runners`.
`shelves` was split into `adj_shelves` + `fixed_shelves` (user request,
2026-10-11) so each can be styled on its own. No row migration: `SPLIT_FROM` in
the registry lets each new item inherit a stored `shelves` setting until it has
its own, and `sparseViewSettings` moves the old setting onto both on the next save.
Elevation's placeholder shelf lines (cabinet not yet resolved) follow `adj_shelves`.

Notes:
- Plan draws toe-kick parts (outline, toekick colour), including kick assemblies
  (which behave like cabinets; see below).
- **Wall layers (2026-10-26, user request) — built, headless-checked, in-app check pending:**
  `walls` = outline, `wall_fill` = infill, `wall_names` = names; colour / weight / opacity /
  style as usual. New `ItemSetting.pattern` (`FillPattern` = solid / hatch / cross, sparse-saved)
  for items flagged `fills: true` (only `wall_fill` so far); `LayerView.pattern(id, fallback)`;
  unset = the renderer's default: **plan canvas solid** (#1f2937), **plan report hatch**,
  **elevation = the cut return walls, default hatch** (canvas + report), cross-section wall
  hatch. The elevation wall face rect keeps its fill (backdrop + click target); only its
  outline follows `walls`. Shared `<FillPatternDef>` / `fillPaint` in
  `app/canvas/[roomId]/FillPattern.tsx`. Plan walls stay clickable when both items are hidden
  (transparent fill); the selected wall's blue outline always draws. Prints ignore colour
  (hatch / solid in black ink). Island reference line on the canvas still always draws
  (`island_line` = prints); island name follows `wall_names`.
  Test: `displayLayers/__tests__/wallLayers.test.ts`; headless: `z_plan_automation/verify-wall-layers.mjs`.
  **Nib walls** (z_nib_wall, 2026-11-02) use the same three items - plan polygon, 3D, and the cut strip on the main wall's elevation (canvas + print); no new registry item.
- **Only what's shown is selectable, and only what's shown gets labels** (user
  decision, 2026-09-16; replaces the Phase 1 "hit targets always stay" rule):
  - Plan / elevation: a cabinet's hit area is the extent (union bbox) of everything
    it currently draws, e.g. kick parts only in a kicks set. Nothing drawn means no
    hit area, and no cabinet name / size text even when those items are on.
    Clicking where a hidden cabinet would be falls through to the wall.
  - Plan kick assemblies behave like cabinets (user request, 2026-09-16): name +
    size labels, click / right-click / double-click, drag to move, move crosshair
    and left / right / front stretch markers. They draw only their kick parts (no
    full-depth footprint, except a dashed footprint while stretching, when resolved
    parts are stale). The label sits 150mm behind the kick face, clear of member
    cabinet labels and the front marker. They render under the other cabinets, so
    where members are also shown the member wins the click.
  - 3D: no bounding-box overlay. The drawn part meshes are the hit targets.
  - Selection shows a dashed ring around the hit extent when the carcase is hidden.
  - Dimension chains (plan + elevation, canvas + reports) measure only cabinets the
    set draws (user decision, 2026-09-17): `planShowsCabinet` / `elevationShowsCabinet`
    in `src/lib/displayLayers/cabinetShown.ts` mirror the hit-extent rules above —
    keep them in step.
- 3D's unresolved-cabinet placeholder box follows the carcase items.
- Elevation section cut past the face still reveals internals regardless of set.
- Measure tools (plan, elevation and the 3D plane-to-plane tool, `Measure3D.tsx`,
  added 2026-10-11) are transient tool overlays, not layer items. 3D picks
  raycast the rendered meshes, so only faces the set draws can be measured.

## Phases

### Phase 1 — foundation ✅ built
- Registry, built-ins, `drawing_layer_sets` table + Kicks seed + RLS, prefs
  migration (old preset names → built-in ids; new `3d` default).
- Plan / elevation / 3D gated through `LayerView`; `displayConfig.ts` removed.
- Layer Manager panel (new / duplicate / rename / delete / show-all / hide-all /
  group toggles / per-item style / line drawing / "Use this set") + one header
  dropdown for all views + Settings default set.
- Plan draws kicks.
- Verification: `z_plan_automation/verify-layers-p1.mjs` (headless screenshots).
  (Phase 1 note, fixed in Phase 2: 3D with walls visible rendered blank headless because the drei
  `<Text>` font CDN (cdn.jsdelivr.net) is unreachable from headless Chrome here.
  Wall labels now have their own Suspense.)

### Phase 2 — hardware + room 3D fidelity ✅ built (2026-09-16, pending manual test)
Decisions (2026-09-16): hardware before appearance; real hardware models in
3D; hidden hardware must cost nothing. No extra hardware types for now
(handles, shelf pins, legs, LEDs register later with their own modules).
- Hardware group split out (see registry). Elevation gates hinges / drawer boxes /
  drawer runners / inner-drawer runners / hand-added machining separately.
- Plan draws drawer box + runner footprints (optional, default hidden). Metal-sided
  drawer systems only have `db_bottom` + `db_back` parts, so that is all plan shows.
- **Room 3D renders every cabinet with `CabinetScene`** (exported from
  `Cabinet3DView.tsx`, the cabinet editor renderer) instead of its own simplified
  part renderer. The room now matches the editor: part position / size / rotation
  overrides, drawn shapes (Shape Editor), added parts (`show_in_room`), door
  profiles, real hinge + plate + runner models, drawer boxes, drilling and hand ops.
  `CabinetScene` takes `layers?: LayerView`; omitted (editor) = show everything.
- Hidden hardware is not rendered, so its GLB models are never fetched. Each room
  cabinet has its own `<Suspense>`, so a loading model only hides that cabinet.
- Room overrides + shapes load in two queries (`dbLoadRoomPartDetails` in
  `canvasDB.ts`) and refetch when the resolved-parts map changes (after an edit).
  Hand-added ops (`useHandOpMarkersMulti`) load while `machining` or `front_routes` is shown;
  with only `front_routes` on, just the fronts' routes / grooves / pockets come through (no drills).
- Room selection: parts are **passive** in the room (`PassivePartsContext` in
  `PartViewer.tsx`: no part-level pointer handlers or hover). R3F raycasts every
  descendant of the cabinet group (which has the handlers), so clicking or
  right-clicking any drawn part selects the cabinet, and hidden parts can't be hit.
  A bounding-box overlay was tried and removed: it made hidden parts selectable.
  Without passive parts, editor handlers swallowed door clicks and right-clicks.
  Selected cabinet = whole-cabinet amber tint, via a proxy material map (user
  preference, 2026-09-16).
- Room outlines: `CabinetScene roomOutlines` uses the part-palette colours (carcase /
  toekick / internal / door / drawer_face / drawer_box) the room used before, not the
  editor's black `PANEL_OUTLINE`. Edge-tape strip outlines are skipped for passive
  parts.
- Wall labels (drei `<Text>`, font from CDN) are in their own `<Suspense>`: the
  room 3D no longer blanks while the font loads, and headless 3D now renders.
- Shared hardware box maths: `src/lib/drawerHardwareBoxes.ts` (`dbBox`, `slideBox`).
- Verification: `z_plan_automation/verify-layers-p2.mjs` (needs a temporary set
  showing 3D hardware) + `verify-layers-p2-select.mjs` (3D click / right-click).
- Not done: plan / elevation don't apply part overrides or shapes yet (3D only).

### Phase 3 — appearance + gaps (split 2026-09-16)

#### 3a — colour, line weight, background ✅ built (2026-09-16, pending manual test)
- **Invert colours (2026-11-08, check pending):** `ViewLayerSettings.invert` (plan +
  elevation, checkbox beside Background colour) puts `INVERT_FILTER`
  (`invert(1) hue-rotate(180deg)`) on the plan / elevation `<svg>` — every colour
  flips, hard-coded ones included, so a dark-screen set reads as dark lines on white.
  Colour / background picks are flipped too (background #000000 → white). Screen only.
  Set "Line drawing white" = copy of Line drawing with invert on, 3D background white.
- **Canvas light mode (2026-11-08, check pending):** the app ThemeToggle sits at the
  top right of the canvas bar. The canvas UI uses raw Tailwind grays, so globals.css
  flips `--color-gray-*` + `--color-white` on `.light:has([data-canvas-theme])`
  (coloured buttons keep white text). Plan / elevation `<svg>`s carry
  `.canvas-keep-dark` so the drawing keeps its layer-set colours — pair light menus
  with an inverted set (Line drawing white).
- `ItemSetting` gains optional `color` (#rrggbb) and `weight` (multiplier;
  `WEIGHT_OPTIONS` ½/1/1½/2/3). `ViewLayerSettings` gains optional `background`.
  All unset = renderers draw exactly as before. Sparse save keeps only set values.
- `LayerView`: `color(id, fallback)`, `colorOf(id)`, `w(id, base)` (base × weight),
  `background`.
- **Plan / elevation:** colour replaces the item's stroke, and its fill where the
  renderer fills with the part colour (gables / back strips, custom panels,
  runners, elevation part rects). Weight scales line width. For text items
  (cabinet names / sizes, drawer / shelf / inner-drawer labels) weight scales
  font size. Selected / hover / multi-select highlight colours still win.
  Cabinet-outline fill keeps the per-class fill (colour = outline stroke only);
  the per-class fill itself is a per-view set setting — see "Cabinet fill" below.
  Dimension chains (plan `WallDimensionChain`, elevation chains) take colour +
  weight. Their label backing chips follow the view background.
- **3D:** colour = part outline colour (room palette fallback) via
  `makeOutline(room, palette, layers)`. `walls` colour = wall material. Weight and
  style are not used in 3D (hidden on the 3D tab).
- **Background:** plan `<svg>`, elevation wrapper + `<svg>`, 3D `<Canvas>`.
- **Layer Manager:** per-item colour swatch (dashed chip = default; × resets),
  weight select, style select, plus a "Background colour" swatch per view tab.
  Panel widened to 540px.
- Verification: `z_plan_automation/verify-layers-p3.mjs` (needs a temporary set
  with overrides).

- **Cabinet fill (added 2026-10-12, user request) — built, not verified in the app:**
  `ViewLayerSettings.cabinetFill { base?, wall?, tall? }`, plan + elevation only
  (corner classes follow their parent). Replaces the hard-coded `CAB_FILL` lookups in
  `CanvasSVG` / `ElevationSVG`, including the place / drag / follow previews, via
  `LayerView.cabFill(cls)` / `cabFillSel(cls)`. Unset = `CAB_FILL` / `CAB_FILL_SEL`.
  With an override, the selected fill is derived (`selectedFill`: lighter, at least
  60% saturation), so there's no second picker. Layer Manager: Base / Wall / Tall swatches
  under Background colour on the **Plan tab only**, plus a fill-only opacity
  select (`cabinetFillOpacity`, multiplies the outline style's fillOpacity; the
  outline stroke keeps the Cabinet outline opacity). Reports ignore it (prints
  ignore colours). Test: `__tests__/cabinetFill.test.ts`.
  Elevation (2026-10-12, user choice, trial): controls hidden on the Elevation tab,
  because resolved cabinets draw in part-palette colours and the class fill only
  shows on the loading / resize fallback rect. `ElevationSVG` still reads the
  elevation values, so with nothing stored it draws the defaults. Open: the user may
  later want a class tint behind resolved elevation cabinets instead.

- **Dimension offset (added 2026-10-15, user request) — built, not verified in the app:**
  `ItemSetting.offset` (mm, unset = 0; sparse-saved), `LayerView.offset(id)`. Layer
  Manager: an Offset number box (step 25; negative allowed, pulls the dim in; focus and
  Enter select the whole value) on Dimensions-group rows. Plan
  (`WallDimensionChain`): rows are cumulative, so each row moves out by its own offset
  plus every row inside it (wall-cab → base → kicks → overall), and the end-of-wall
  depth dims move out by their own item's offset. Depth-dim lanes now sit at
  half steps (`0.5 + lane`) so they fall between a return wall's chain rows instead
  of on top of them (the likely cause of the back-wall overlap the user reported; unconfirmed). Elevation: wall chain
  up, floor chain down (the overall wall length follows it), height chain left, kick
  marks right. Reports ignore offsets (own chain copies).

- **Opacity (added 2026-09-17, user request):** `ItemSetting.opacity` (multiplier;
  `OPACITY_OPTIONS` 100/75/50/25/10%), `LayerView.op(id)`. `props()` multiplies the
  style opacity by it, so it works with solid / dashed / ghost. Also applied to
  items that don't use props: cabinet names / sizes, door swings, drawer lines,
  benchtops, plan + elevation dimension chains, chevrons and drawer / shelf /
  inner-drawer labels. Plan + elevation only (hidden on the 3D tab, like weight and
  style; 3D transparency belongs with 3c "ghost in 3D").
  Verification: `z_plan_automation/verify-layers-opacity.mjs`.

#### 3b — added-part categories ✅ built (2026-09-17, pending manual test)
- **No schema change.** Added parts (`cabinet_custom_parts`) already point at
  `parts_library`, whose `key` says what they are. The planned new column was
  unnecessary. There is no separate "end panel" part: end panels are applied panels.
- Items (group Panels): `applied_panels` (key `applied_panel`), `fillers`
  (`filler_strip`), `custom_panels` (kept id, relabelled "Other added parts" = any
  other key: scribe mould, nailer, gusset…).
- `src/lib/displayLayers/customPartKinds.ts`: `customPartItem(part)`,
  `ROOM_CUSTOM_PART_COLS` (select incl. `parts_library(key)`), `withLibraryKey(rows)`,
  and a `part_library_id → key` cache (`rememberLibraryKeys`, fed by the join and by
  PartsView's library list) so live editor updates without the join still classify.
- `ResolvedCustomPart` gains optional `part_library_id` / `library_key` (room
  loaders: `useMaterialColours`, `dbResolveAndPersistCabinet`).
- Plan / elevation / 3D (`CabinetScene`) pick the item per part for show / hide,
  style, colour, weight, hit area and 3D outline colour.
- Stored sets: each view's existing `custom_panels` setting was copied to
  `applied_panels` + `fillers` (only Kicks had one) so hide-everything sets stay hidden.
- Verification: `z_plan_automation/verify-layers-p3b.mjs` (creates and deletes its
  own temp set; use `ROOM_ID=edb6c46b-…` Void Corner Demo for fillers, the default
  Mark Johnson kitchen for applied panels).

#### 3c — reports + 3D ghost (part 1 ✅ built 2026-09-17; part 2 not started)
Decisions (2026-09-17, user):
1. **Picker per report, default = active set.** "Plan View" and "Elevation
   Views" (formerly "… (New)") each get a Layer set dropdown. It starts on the canvas's active set;
   the last pick is remembered per report (localStorage `plan-view-layer-set` /
   `elevation-print-layer-set`, falls back to the active set). Their old drawing
   toggles (labels / dimensions / faces / door swings / drawers / shelves / drawer
   boxes / toe kick) are gone.
2. **Reports honour show / hide, style, weight, opacity** (+ elevation "line
   drawing" = no face shading). **Colours and background are ignored** so prints
   stay black on white. With style `solid`, internals / hardware / door swings /
   drawer lines / chevrons keep the report's own print dash; `dashed` uses a
   1.6 / 0.8 paper-mm dash (`props(id, 5 / scale)`).
3. **Page extras stay report toggles, not layer items:** plan = title block;
   elevation = return walls, title block. (Wall names + wall hatch moved to the layer
   items `wall_names` / `wall_fill`, 2026-10-26 — the plan report toggles are gone.) Walls, ceiling /
   soffit reference lines and the wall title always draw.
4. **Chains measure only drawn cabinets** (also on the canvas — see Notes).

Built:
- Plan report now draws resolved parts like the canvas: carcase parts, kick parts
  (kick assemblies under members, labelled behind the kick face), drawer boxes /
  runners, added parts, interior marker, cabinet sizes. The class-shaded footprint
  = `carcass_outline`; its inset line only when the cabinet isn't resolved.
- Elevation report: every kick part (not just the front face), added parts, inner
  drawer runners, cabinet sizes; items split as on the canvas (faces by zone type,
  chevrons, drawer labels, hinges, internals by type). The overall wall length goes
  with `dim_elev_floor_chain`. Cabinets the set doesn't draw are skipped entirely.
- **Old reports retired (2026-09-17, user):** the original "Plan View" (`PlanDrawingSVG`,
  SVG download) and "Elevation Views" (`ElevationReportSVG` + `generateElevationPDF`)
  were deleted; the layer-aware reports took their names (ids stay `plan_view_v2` /
  `elevation_view_v2`).
- Benchtops in the plan report: done (outline, joins; edge codes + sizes 2026-10-27).
- Verification: `z_plan_automation/verify-layers-p3c.mjs`.

#### 3c part 2 — ghost + opacity in 3D ✅ built (2026-09-18)
- `LayerView.alpha(id)` (resolve.ts) = ghost style (`GHOST_ALPHA` 0.25) × item opacity.
  3D has no line style, so **dashed draws solid** there.
- `PartAlphaContext` / `<PartAlpha a={…}>` + `alphaMat(a)` in `PartViewer.tsx`: the room
  3D view wraps each drawn thing in the provider, and `Part` (panels + edge tape),
  `HingeModel`, `SlideModel` (GLB / STL / OBJ / fallback box), the wall meshes and the
  unresolved-cabinet placeholder all render see-through from it. Transparent panels set
  `depthWrite: false` so they do not occlude what is behind them. A GLB reuses shared
  materials, so `GlbInner` clones them before going transparent.
  The cabinet editor passes no layers → alpha 1 → unchanged.
- **Gotcha (cost an hour):** three keeps a material’s compiled program when
  `transparent` flips on a live instance, so switching sets left parts opaque. Every
  affected mesh is now keyed by whether it is transparent (`meshKey` in `Part`, and a
  `key` on the wall / placeholder / STL / fallback meshes), which remounts the material.
  Don’t remove those keys.
- Layer Manager: the 3D tab now shows **opacity** and **style (solid / ghost)** —
  dashed is filtered out there; line weight stays 2D-only.
- Verification: `z_plan_automation/verify-layers-p3c-3d.mjs` — ghost doors must read
  much paler than solid ones (mean colour of the door run), plus manager screenshots.
- Not covered: the drei `<Text>` wall labels ignore wall opacity.

### Open parts solid ✅ built 2026-11-05 (pending Mark's check)
- Mark 2026-11-05: open cupboards (no doors) should show their gables, tops, bottoms and
  shelves solid, not dashed. Locked: **solid wherever no shown front covers the part,
  the layer's own style behind a front** — so an open shelf above doors is solid only in
  the open part.
- Layer item `exposed_solid` (Carcase, elevation only, default ON). Off = every part in its
  own style, as before. Its style / colour do nothing; only visible matters.
- `src/lib/exposedEdges.ts`: `rectEdgeSegs(rect, covers)` splits a part outline into
  open / hidden runs against the shown face zones; open slivers under 6 mm on a part that
  is otherwise hidden (gaps between doors, reveals) stay hidden. Tests in
  `src/lib/__tests__/exposedEdges.test.ts`.
- Print (`ElevationPrintSVG` — Elevation Views + shop drawings): case parts and internals
  (shelves, dividers, inner drawers, accessories) draw as edge lines when any run is open;
  open runs use the front pen, solid. Drawer boxes / runners / hinges unchanged.
- Canvas (`ElevationSVG`): internals already draw solid; case parts only change when their
  layer style is dashed. Section past the face (no fronts drawn) → no covers.
- Checked headless on RHK6478 Study Wall 1 + 3 (open WC boxes solid, doored WC-12 / WC-14
  adjustable shelves still dashed).
- **Rev 2026-11-05 (Mark: "doesn't show exposed parts as I wanted")** — the shop-drawing set
  Line Drawing Print *hides* gables / tops / bottoms and Face elevation ghosts them, so open
  boxes printed with no sides at all. Now: (1) **a hidden or ghosted board item still draws
  its open runs, solid and full strength** — `EXPOSED_BOARD_ITEMS` = gables, top, bottom,
  adj / fixed shelves, dividers; hidden runs of a hidden item aren't drawn, a ghosted item's
  hidden runs stay ghosted. (2) **Covers = every front the cabinet has**, shown or not —
  hiding doors in a set no longer makes a cabinet "open" (supersedes the line above).
  Canvas follows the same rules (case parts as edge lines; open shelves full strength).
  Checked headless: Study Wall 1 with Line Drawing Print — open WC-06/07/08 print sides,
  top, bottom, shelves; doored base cabs still have no gables.

### Plan draw order — ceiling down ✅ 2026-11-07
- Locked (Mark 2026-11-07): plans draw **as seen looking down from the ceiling**, not in
  stored order. Canvas plan + plan print share `planDrawOrder` (`src/lib/geometry.ts`):
  cabinets sort by real top height (`cabBottomZ` + dy, the elevation rule — needs the room,
  passed as `room` to CanvasSVG / PlanViewReportSVG), lowest first, so the higher one
  draws over (and on the canvas, clicks before) the lower one. Ties: higher underside on
  top. Kick assemblies always underneath. So: bases → desk tops / benches → talls →
  overhead under panels → overheads → bulkheads (to the ceiling, on top).
- History: the print used DB order, so the RHK6478 Study desk top painted over the
  overheads (2026-11-05).

### Kick names (`kick_labels`) ✅ built 2026-11-15 (pending Mark's check)
Mark (RHK6581 J11 KICK PLAN): "we can't tell which kick is which". Joined kicks (is_kick_assembly)
now take their name from their own item `kick_labels` (Labels group, plan, default on) instead of
`cabinet_labels`, on the canvas plan and the Plan View print. The Kicks set turns it on with cabinet
names still off; the Benchtops set (cabinet names off) turns it off to look as before. Shop drawings
strip it with `cabinet_labels` (no names on their plan).

### Kick joins (`kick_joins`) ✅ built 2026-12-04 (pending Mark's check)
- Mark 2026-12-04 (RHK6339, the architect won't accept visible breaks in the kick): keep a vertical-grain kick
  in 2 pieces but hide the join on the drawings - "once the join is done you won't be able to see it".
- Layer item `kick_joins` (Kicks, elevation only, default ON). Off = the face / sub front / back boards of one
  kick that butt end to end at one height draw as **one board** (`mergeKickJoins`, `src/lib/displayLayers/kickJoins.ts`,
  tests beside it). Only visible matters; style / colour do nothing. Spreaders and returns are untouched.
- Drawing only: the kick is still cut in pieces. Parts list, JOIN names, optimiser and the KICK PLAN (Kicks set,
  plan) don't change.
- Canvas (`ElevationSVG`) + print (`ElevationPrintSVG`: Elevation Views, shop drawings).
- **Line Drawing Print** has it off (DB, 2026-12-04), so every job's shop-drawing elevations show kicks unbroken.
  Every other set still shows the joins.
- Limit: only joins inside one kick (a joined KICK n run, or one cabinet's own kick). Two cabinets with their own
  kicks side by side still show the line between them - join the kicks.
- Tutorial lesson owed (lessons.ts had another session's edits in it on the day).

### Kick dims on the prints ✅ built 2026-11-05 (pending Mark's check)
- Mark 2026-11-05: shop drawings on the Kicks set didn't show kick depths / lengths; put the
  kick height on the plan too ("normally the only sheet that gets printed off").
- `dim_kicks` now prints. Plan View / shop drawings plan (`PlanViewReportSVG`): KICK row
  (boards + gaps, in the base row's place when that row is hidden), kick depth at the wall
  ends (stacked past the overhead / benchtop depths), and `KICK H 100` on each kick run
  (`kickRuns`: butting kicks of one height + depth share a label; ` D …` added when a run's
  depth differs from the wall-end depths; skipped when it won't fit along the run).
- Elevation print (`ElevationPrintSVG`): kick length row under the floor-cabinet widths (the
  overall steps out a row) + kick height marks. `kickHeightMarks` now also merges kicks of
  one height across a gap under 60 (an end panel to the floor) — canvas too.
- Kicks layer set: elevation `dim_kicks` switched on (DB, 2026-11-05).
- Canvas plan unchanged (no height labels on screen).
- Angled kicks past a wall end (Mark 2026-11-17, RHK6586 KICK 2, 45 leg 210 back past the corner):
  the KICK row's line now runs out to the kick's real end (it stopped at the wall end, so the
  overall 1063 looked like it measured to the short point), and a **KICK SP** row just inside it
  gives the length at the back from the wall end (short point), 853 (`kickShortSegs`). Not shown
  when the kick runs past both ends (that's the wall length). Plan View print + canvas plan.
- Same day: joined-kick names sit 150 behind the middle of the LONGEST face board, turned with it
  (`kickLabelAnchor`; the first board could be a short return - KICK 2's name landed in the DW gap).
  Island / back-side rows clear a cabinet standing off its wall (`cabWallGap`; KICK 3 is 180 off
  the Pantry BH line and its KICK / WALL rows sat on the kick).
- 0.1 mm everywhere (Mark 2026-11-05): kick row labels were whole mm (`Math.round` in
  `kickChain`); benchtop sizes / edge lengths (`BenchtopEdgeLabels`) too; a few elevation
  height-chain labels printed the raw value. All now `roundMm` like every other dim row.

### Per-wall dim row outset ✅ built 2026-11-17 (pending Mark's check)
- `walls.dim_offset` (real mm, `z_walls/migration_wall_dim_offset.sql`), Wall panel "Dim rows out".
  Added to the side's row offset (`wallDimOffset`, geometry.ts) in `WallDimensionChain` (canvas) and
  `PlanViewReportSVG` (print) — every width row of that wall moves out; wall-end depth dims don't.
- Why: at an angled corner (RHK6586 Kitchenette, 45°) the next wall's rows run past its start (top
  longer than the wall) straight across this wall's rows. Manual per wall, not automatic — Mark
  sets it where it clashes. Kitchenette Wall 2 = 300.
- Not a layer item: it is drawing data on the wall, like `soffit_height`; layer offsets (per row, every
  wall) stay as they are.

### Later modules (must register their items)
- Decorative items (plants, tables…) → `Decorative` group.
- Appliances (bought-in) → `Appliances` group.

## Adding a new object type (rule for every future module)

Any module that adds something drawn on the canvas (plan / elevation / 3D) must:
1. Add its item(s) to `LAYER_ITEMS` in `registry.ts` with a sensible `default`, correct
   `views`, and a new `LayerGroup` if needed. Never rename an existing id.
2. Gate its rendering with `layers.show(id)` / `layers.props(id, zoom)` in each view
   that draws it.
3. Decide whether existing shop layer sets should hide or restyle it. They're shop
   data in `drawing_layer_sets`, not code, so update the rows or tell the user.
4. Not add ad-hoc visibility booleans or annotation flags.
