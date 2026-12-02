# Fixtures & Appliances — Spec

Status: **P1–P11 built and on main; P4–P11 checked in-app by the user (2026-10-20: "P5-P11 is good"). 2026-10-20: 3D right-click, simulator cutout carve, ovens seat in tower openings — built, not checked in-app.** Open items in "RESUME HERE".

Bought-in things placed in a room: ovens, cooktops, dishwashers, fridges,
rangehoods, sinks, taps, decorative items. Catalogue lives in the Settings →
Library group ("Fixtures & Appliances"); placed into a job from the canvas with **F6**.

Wall openings (doors, windows, archways) are a fixtures sub-category (`opening`,
decided 2026-10-18) — see "Openings (P5)" at the bottom.

## Locked decisions (2026-10-14)

1. **One library**, own Settings tab `fixtures_library` ("Fixtures & Appliances",
   group Library). Not part of the Materials library — materials are things cut or
   fitted per cabinet; fixtures are placed room objects with geometry.
2. **Category tabs** inside the library: `appliance`, `sink`, `tap`, `decorative`,
   `opening` (added 2026-10-18 — doors/windows/archways, see P5).
   Free-text `kind` under a category (Oven, Cooktop, Dishwasher…) for grouping.
3. **3D models**: GLB / glTF-binary / STL / OBJ, same loader stack as drawer slides.
   The loader is shared (`src/components/three/ModelAsset.tsx`); slides keep their
   own anchor convention. GLB recommended (keeps colours); STL/OBJ take the item colour.
   No model → a plain box at the catalogue size.
4. **Model fitting**: the model's bounding box is auto-aligned to the item box
   (centred left-right and front-back, bottom on the floor of the box) after
   `model_scale` + `model_rot_x` (90° steps, fixes Z-up exports) + `model_rot_y`.
   "Fit to size" button computes the scale from the bbox; "Size from model" does
   the reverse (sets W/D/H from a correctly-sized export). Offsets X/Y/Z nudge after.
   Item-box convention: origin = **back-bottom-left** corner, +X width, +Y up,
   **+Z toward the front** (glTF's forward, so most GLB exports face the room
   without turning — matches the cabinet 3D local frame). Maths: `src/lib/fixtureFit.ts`.
5. **Storage**: public bucket `fixture-models` (public read, admin write — same as
   the slide/hinge model buckets).
6. **Placed fixtures copy the catalogue row into the job** (name, sizes, model,
   colour) — jobs stay as-built ([[job version pinning]]); a placed fixture keeps
   working if the catalogue row is deleted (`catalog_id` → null).
7. **Mount** decides default height: `floor` (0), `under_bench` (0), `benchtop`
   (sits on the benchtop: default z = shop bench height), `wall` (default z from the
   catalogue `mount_height`). Per-placement `z` can always be edited.
8. **Layers**: new layer group `fixtures` with items `fixture_appliances`,
   `fixture_sinks`, `fixture_taps`, `fixture_decorative` (all views, on). Per the
   display-layers rule.
9. **Access**: `fixture_catalog` = `library_read` + `admin_write`;
   `room_fixtures` = `job_access` via `can_access_room(room_id)`.

- **Integrated dishwasher (Mark 2026-11-05, RHK6478 kitchen):** a Dishwasher fixture
  linked to a cabinet (`cabinet_id`) — or named "integrated" (not "semi") — is integrated:
  it labels **"Integrated DW"** on the drawings (unless it has its own display name) and is
  **not drawn in elevation** (screen or print); the cabinet front in front of it is all that
  shows. Plan still draws its footprint. `fixtureIntegrated()` in `src/lib/fixtureDisplayName.ts`.

## Data model

`fixture_catalog` (library)
| column | type | notes |
|---|---|---|
| id | uuid pk | |
| category | text | appliance / sink / tap / decorative / opening (P5) |
| kind | text null | Oven, Cooktop, Dishwasher… |
| name | text | |
| brand, model_no | text null | |
| width, depth, height | numeric | mm, outside size |
| mount | text | floor / under_bench / benchtop / wall |
| mount_height | numeric null | wall items: underside height from floor |
| colour | text null | box + STL/OBJ colour |
| model_url, model_format | text null | glb / stl / obj |
| model_scale | numeric 1 | |
| model_rot_x, model_rot_y | numeric 0 | degrees |
| model_off_x/y/z | numeric 0 | mm nudge after auto-fit |
| notes | text null | |
| active | bool true | |
| sort_order | int 0 | |

`room_fixtures` (job)
| column | type | notes |
|---|---|---|
| id | uuid pk | |
| room_id | uuid → rooms, cascade | |
| catalog_id | uuid → fixture_catalog, set null | |
| snapshot fields | | category, kind, name, width, depth, height, mount, colour, model_* (copied at placement) |
| x, y | numeric | plan position (mm) of the back-left corner (same as cabinet pos_x/pos_y) |
| rotation | numeric | degrees, plan |
| z | numeric | underside height from floor |
| wall_id | uuid null | wall it was snapped to (elevation membership) |
| label | text null | |

## Phases

- **P1 — Library** ✅ built 2026-10-14 (uncommitted). Migration
  `fixtures_p1_catalog_and_room_fixtures` (both tables, policies, `fixture-models`
  bucket added to the shared `models_admin_*` storage policies). Files:
  `src/components/three/ModelAsset.tsx` (shared loader — SlideModel now uses it),
  `src/components/three/FixtureModel.tsx` (fitted model / box fallback / error
  boundary), `src/lib/fixtureFit.ts` (+ test), `src/lib/modelFormat.ts`,
  `app/library/fixtures/` (Settings tab `fixtures_library` + standalone
  `/library/fixtures`), types `FixtureCatalogItem` / `RoomFixture` in types.ts.
  Model files are never deleted (placed fixtures point at them).
- **P2 — Placement** ✅ built 2026-10-14 (committed in c7d1633) — F6 picker, place/snap to wall, move/rotate/delete,
  plan + elevation + 3D rendering, layer items, object tree.
- **P3 — Benchtop cutouts** ✅ built 2026-10-15 — sink/cooktop cutout template on the
  catalogue row cuts the benchtop under it; benchtop-mount height from the real top.
- **P4 — Cabinet links + schedule** ✅ built 2026-10-18 — fixtures dropped over a cabinet
  link to it and follow it (no centring); overlap warning; appliance schedule report.
  See "P4 — what was built".
- **P6 — Categories with icons** ✅ built 2026-10-18 — see "P6 / P7" below.
- **P7 — Stretching like cabinets** ✅ built 2026-10-18 — see "P6 / P7" below.
- **P5 — Openings** ✅ built 2026-10-18 — doors / windows / sliding doors / openings as the
  `opening` category, sitting in a wall (see "Openings (P5)" at the bottom).

## P2 — what was built (2026-10-14)

- **Geometry** `src/lib/fixtureGeometry.ts` (+ test): axes from rotation
  (a = (cos r, sin r) width, n = (−sin r, cos r) front), corners, centre,
  `snapFixture` (back onto the nearest wall face within 600 mm on the cursor's side,
  centred on the cursor, clamped to the wall; none in range → free), `fixtureOnFace`
  (elevation membership: faces the viewer within ~45°, back within 1200 mm of the
  face), `defaultFixtureZ` (benchtop mount = 900 placeholder, wall = catalogue
  mount_height), `fixtureLayer(category)`.
- **Canvas** `useFixtureInteraction.ts`: carry state (place / move), ghost, insert /
  update / rotateBy / remove, all through captureSnapshot. Mode `place_fixture`;
  Selected `{ type: 'fixture' }`. Keys: **F6** sidebar section, **R** turn 90° while
  carrying free, **Shift** = don't snap, **M** = move selected (double-click opens the viewer),
  **Del** delete, **Esc** stop. Placing stays armed for repeat drops.
- **Views**: `FixturesPlan` (CanvasSVG `fixturesLayer` slot; symbols: appliance box +
  cross, cooktop burners, sink bowl, tap circle, decorative ellipse; heavy front edge),
  `FixturesElevation` (ElevationSVG), `Fixtures3D` (Room3DScene `fx` prop; hides
  with its wall). `FixturePanel` (right dock): label, per-placement size, off-floor,
  centre X/Y, rotation, Move, Turn 90°.
- **Undo**: `useCanvasHistory` takes optional fixtures (Snapshot.fixtures optional so
  old drag snapshots still work).
- **Layers**: group `fixtures` — `fixture_appliances`, `fixture_sinks`,
  `fixture_taps`, `fixture_decorative`, `fixture_labels` (all on by default; no
  shop layer-set rows changed).
- Object tree: room-level "Fixtures" section (read-only details). Room delete dialog
  counts fixtures (cascade already deletes them).
- Verified in the dev app (Kitchen Test Room, scripted events — Chrome tab was in the
  background, so no 3D screenshot yet): place snaps to wall + elevation position,
  turn, undo, delete + undo-delete (DB restored), move free with R. Test row removed.

## Fixture viewer (2026-10-15)

Double-click a placed fixture in plan (or **View 3D / elevations** in its panel) →
`FixtureViewModal`: PreviewCanvas with 3D + Front / Back / Left / Right / Top ortho
views (Back/Left added to PartViewer as opt-in `views`/`viewLabels`), measure tool,
"Size box" outline toggle, and the same FixturePanel fields beside it. Checked in-app
with the Miele oven GLB.

## P3 — what was built (2026-10-15)

- **Columns** (migration `fixtures_p3_cutout_template`, applied live; copy in
  `z_fixtures/migration_p3_cutout_template.sql`) on both `fixture_catalog` and
  `room_fixtures` (placed copy, like the rest of FixtureBody): `cutout_shape`
  (null | rect | round), `cutout_w`, `cutout_d`, `cutout_radius`, `cutout_off_x`
  (+ right), `cutout_off_y` (+ forward), `bench_drop`.
- **Locked: cutouts are derived, never stored.** `withFixtureCutouts(bt, fixtures)`
  (fixtureGeometry.ts) appends a fixture's cutout polygon to the benchtop whose
  outline holds the cutout centre. Used by CanvasClient `benchtopsDrawn` (plan
  CanvasSVG + Room3DScene — render only, state/saves untouched) and by
  `loadBenchtopInput` (resolver now loads room_fixtures). So the hole follows the
  sink when it moves; `benchtop.cutout_polygons` stays the hand-drawn ones only.
  Supply / reports read stored `meta.cutouts` → they update on the next Resolve.
- Resolver round test was "≥16 points" — misread rounded-corner rects. Now
  `isRound`: vertices + edge midpoints all within 3% of one radius.
- **Height**: placing / moving a benchtop-mount fixture sets
  z = top of the benchtop under its centre − `bench_drop` (CanvasClient passes
  `benchTopAt` → `btInfo(b).topZ`). No benchtop there → 900 placeholder − drop.
  Not re-run when the benchtop height changes later (edit Off floor or move it).
- Library editor: "Drops below top" (benchtop mount) + "Benchtop cutout" section
  (None / Rectangle / Round, size, corner radius, offsets). FixturePanel shows it.
- Test item: "Test sink 600 single bowl (inset)" — generated GLB (600×500 rim,
  450×380×190 bowl), cutout 580×480 R15, drop 190. Placed in the "Kichen" test
  room; plan hole + resolver meta (580×480, not round) checked in-app.

## P4 — what was built (2026-10-18)

Locked with the user 2026-10-18:
- **No auto-centring.** Sinks are off-centre on their cabinet about half the time, so a
  fixture stays exactly where it's dropped. It only *remembers* its spot on the cabinet.
- **Link by position, no appliance cabinet codes.** Real jobs draw a plain B2 for the
  sink and leave oven voids / D/W gaps as space between panels.
  *Changed 2026-10-18:* appliance cabinets now exist as library cabinets with default
  contents (`UBO` first) — see `z_ubo/UBO-SPEC.md`. Linking by position is unchanged.
- ~~Ovens in an open zone of a tower: later~~ — built 2026-10-20 on z_ubo's `open_zones`
  + `link_zone` (see RESUME HERE).
- **Overlaps warn, never block.**
- Future, separate module (no spec yet): **cabinet groups / assemblies** — save e.g. a
  WOT (oven tower) as a group of cabinets in the library, drop it as one, then edit each
  cabinet on its own. The integrated D/W assembly on the roadmap fits the same idea.

Built:
- **Columns** on `room_fixtures` (migration `fixtures_p4_cabinet_links`, applied live;
  copy in `z_fixtures/migration_p4_cabinet_links.sql`): `cabinet_id` (→ cabinet_instances,
  on delete set null), `link_x` / `link_z` (footprint centre in the cabinet's frame: x from
  its left along the width, z from its back) and `link_rot` (turn vs the cabinet frame).
- **Geometry** `src/lib/fixtureLinks.ts` (+ test): `cabinetPlans` (frame per cabinet from
  `cabinetPlanFrame`), `linkFor` (benchtop / under-bench → base+tall cabinets, wall → wall
  cabinets, floor → never; kick assemblies skipped; centre-in-footprint),
  `linkedPose`, `followLinks`, `fixtureClashes` (plan overlap with 1 mm tolerance + height
  overlap via `cabBottomZ`, now exported from elevationSnap; benchtop-mount items and the
  fixture's own cabinet ignored).
- **Linking**: place / move / turn / panel centre edits all re-link to the cabinet under the
  new pose (`linkAt` in useFixtureInteraction; `update` re-links any x / y / rotation patch
  without an explicit link). Panel shows "On BC3 · follows it" + **Unlink**.
- **Follow**: an effect in CanvasClient watches the cabinets (covers drag, resize, panels,
  elevation, wall drag, undo) — state follows live, DB write debounced 400 ms, flushed on
  unmount. No own undo snapshot (the cabinet change's snapshot holds the old fixtures).
  Deleted cabinet → link cleared locally (DB does it via FK).
- **Overlap warning**: red outline in plan (`FixturesPlan` `clashIds`) + red note in the
  panel naming the cabinets.
- **Appliance schedule** report (ReportsModal, room + job scope;
  `ApplianceScheduleReport.tsx`): appliances, sinks, taps (no decorative) — item, name,
  brand + model no. (looked up from the catalogue row via `catalog_id`; blank if that row
  was deleted), W×D×H, location (linked cabinet, else wall, else free-standing). Print = HTML.
- Dev bridge: `getState().fixtures` + `updateFixture` (canvas-api-bridge.md).

## P6 / P7 — what was built (2026-10-18)

**P6 — categories.** User asked for finer categories (sinks, taps, ovens, fridges,
windows, doors…) with an icon, and an icon picker for new ones. Locked with the user:
**Lucide icons** (lucide-react added; a curated ~60-icon set in
`src/components/FixtureIcon.tsx`, imported by name so the bundle stays small — the full
`icons` map / `lucide-react/dynamic` were avoided); **starter list** Ovens, Cooktops,
Rangehoods, Dishwashers, Fridges, Microwaves, Laundry, Sinks, Taps, Windows, Doors,
Decorative.
- Table `fixture_groups` (name, icon, `category` = behaviour type, sort_order; library_read +
  admin_write) + `fixture_catalog.group_id` (on delete set null → "Other"). Migration
  `fixtures_p6_groups` (copy `z_fixtures/migration_p6_groups.sql`) seeded the 12 and sorted
  the existing rows by kind.
- The old fixed `category` stays as the **type** that drives behaviour (mount defaults,
  cutouts, wall hosting, layers, links). A category's type can only change while it's empty;
  an item can move to another category of the same type.
- Library: tabs = categories with icon + count, "Other" tab when anything's unsorted,
  "+ Category", ✎ on the active one → GroupEditor (name, icon grid, type, move left/right,
  delete → items go to Other). F6 picker lists by category with the icon.
- Placed fixtures don't store the group (schedule still groups by type).

**P7 — stretching.** "Same stretching behaviour as cabinets" for every fixture incl.
windows / appliances: click an edge handle, the edge follows the cursor, click sets it;
Esc cancels; one undo step.
- Plan (`FixturesPlan` StretchHandles): left / right (blue, width), front (purple, depth;
  not openings). Elevation (`FixturesElevation` ElevHandles): left / right, top (height),
  bottom = sill for openings (head stays). Elevation rounds to 10 like cabinets.
- `fixtureGeometry.ts`: `stretchPatch`, `stretchBounds` (wall ends + nearest obstacle in the
  depth band), `elevationFrame`, `elevLeftSide`; `fixtureLinks.ts` `stretchObstacles`
  (openings → other openings in the wall; benchtop items → none; else cabinets + free-standing
  fixtures at an overlapping height, not the linked cabinet). Test `fixtureStretch.test.ts`.
- Hook: `startStretch` (snapshot) / `stretchMove` (state only, re-links live so a linked
  sink doesn't snap back) / `commitStretch` (one DB write) / `cancelStretch`. Plan commits on
  the canvas click (like `commitResize`); elevation on pointer-up (like `confirmResize`).

## RESUME HERE — open items

- 2026-10-21 (user): **Multi-select, align, lock together** — built, **not checked in-app**. Locked:
  - **Shift+click** fixtures in plan / elevation adds / removes them from a pick (`fixtureMulti` in
    CanvasClient, separate from the cabinet `multiSelect`); picked + locked-with items draw lit
    (`highlightIds`). 3D click selects one (no Shift there yet).
  - **Align: the right-clicked fixture is the anchor and stays put**; the rest move to it, in the
    anchor's own frame: centres along the wall (its width), centres front-to-back, left / right
    edges (as seen from its front, = elevation left / right), same height (underside z).
    `alignPatches` in `src/lib/fixtureGroups.ts` (+ test).
  - **Lock = rigid group**, no reference point: column `room_fixtures.lock_group` (uuid; migration
    `fixtures_lock_group`, applied live; copy `z_fixtures/migration_lock_group.sql`). Whichever
    member moves (Move, panel fields, Turn 90°, align, benchtop re-fit) carries the others by the
    same turn about its centre + shift + rise (`rigidFollow` / `groupFollow`); a mate on the
    mover's old wall goes to its new wall. All in one undo step (`updateMany` in
    useFixtureInteraction). Cabinet follow (P4) carries unlinked mates too (wall tap follows the
    basin that follows its vanity); a mate linked to its own cabinet follows that instead.
    Locking items already in groups merges them. Right-click → **Unlock (n locked)** splits the
    whole group. Stretching one member doesn't move the others. While carrying (Move) only the
    picked item shows as the ghost; the mates jump on the drop.
  - Tutorial `fixture_align_lock`.

- 2026-10-20 (user: "P5-P11 is good" — P5–P11 checked in-app). Then built, **not checked in-app**:
  - **Right-click menu in 3D** — `Fixtures3DProps.onContextMenu`; Room3DScene guards it like a
    cabinet hit (no wall menu, right-drag pans) and CanvasClient opens the same
    `CanvasContextMenu` as plan / elevation. Move from 3D switches to plan first (as before).
  - **Simulator 3D carve cuts the cutouts** — Stage 6 passes each sheet's `holes` to the
    Simulator (`SimFile.holes`) → SimCanvas3D: the inside of a cutout is waste-coloured, its loop
    is outlined, and the slug drops out (inside lowered to the underside, dark) at the time of the
    last through-depth cut inside the loop. Scrub back puts it back. 2-D simulator unchanged.
  - **Ovens seat in a tower's open zone** — dropping (F6 place or Move) an appliance that links
    to a cabinet with open face cells seats it like cabinet contents (z_ubo U4: centred, on the
    cell bottom, front on the face plane, `link_zone` so it re-seats on every resolve).
    `pickOpenZone` (cabinetContents.ts, tested): fits when ≤ 80 wider than the cell (fascia over
    the gables) and ≤ cell height + 5; in elevation the cell under the cursor wins, else the
    snuggest fit by height (oven → oven opening, microwave → compact opening). Nothing fits →
    position link as before. The page-load resolve map has no `open_zones`, so the cabinet is
    resolved once on the drop when they're missing. Linking still follows `linkFor` (floor-mount
    items never link, so never seat). Sinks / taps / benchtop items never seat.

- 2026-10-18 (user): **library rows from supplied GLBs** — Abi Ohelu 380 + Seba 550 U/M sinks,
  Abi pull-out tap, gas + induction cooktops 600 / 900 (7 rows). Models served from the app's
  `public/fixture-models/` (model_url `/fixture-models/<file>.glb`) — no bucket write access
  from the session; re-uploading in the library editor moves one into the bucket. Sizes from
  the model bbox (metres → scale 1000); all benchtop-mount: sinks drop 205 (rim at the top
  surface), cutout = rim − 15 each side R10 (as Zalo); cooktops drop 45 gas / 55 induction,
  cutout = body size; tap 35 round hole under its base. Plan / elev shapes traced headless
  (vitest + GLTFLoader.parse). Not checked in-app.
  - 2026-10-18: **sink models updated** from `z_fixtures/models/Sinks/` (Ohelu 380, Seba 550,
    Zalo double). Same bbox + traced outlines as before, so sizes / cutouts / shapes unchanged;
    files replaced in `public/fixture-models/`. Zalo's library row moved off the bucket to
    `/fixture-models/ABI_Zalo_Double_Bowl.glb`; the one already-placed Zalo keeps the old
    bucket copy (jobs are as-built).
  - 2026-10-20 (user): **Abi Elysian Minimal wall mixer + spout set** (`z_fixtures/models/Taps/`) —
    tap row, **wall mount**, 161 W × 213.7 D × 119 H from the bbox (scale 1000, no rotation: the GLB is
    already +Z out of the wall, back on the wall face). mount_height 1060 (outlets ~250 above a 900 top;
    underside = mixer lever, 88 below the outlet centres). No benchtop cutout. Shapes traced headless.
    Not checked in-app.
  - 2026-10-21 (user): **Mizu Soothe MK2 wall outlet 250** (Reece 2265233, `z_fixtures/models/Taps/`) —
    tap row, **wall mount**, spout only (mixer is a separate item), 65 W × 251.5 D × 65 H from the bbox
    (scale 1000, no rotation: GLB already +Z out of the wall, origin = wall face at the Ø65 plate centre).
    mount_height 1117.5 (outlet centre 1150, ~250 above a 900 top). No benchtop cutout. Shapes traced
    headless. Not checked in-app.
  - 2026-10-22 (user): **LG front load washer 12kg** (WX10-1412W, `z_fixtures/models/Washing Machines/`) —
    appliance row, kind Washing machine, Laundry group, **floor mount**, 600 W × 660 D × 850 H from the
    bbox (660 = closed door; body 615, door open 1135). Scale 1000, no rotation (GLB origin back-left
    floor, +Z front). Served from `/fixture-models/LG_WX10-1412W_Front_Loader.glb`. No benchtop cut.
    Shapes traced headless. Not checked in-app.
  - 2026-10-25 (user): **batch of 8 + LG re-export** dropped in `z_fixtures/models/New for import…`,
    sorted into Taps / Sinks / Basins + new folders Rangehoods, Cookers, Toilets. All GLBs carry
    scene extras (maker, model, origin, dims) — sizes from the bbox, scale 1000, no rotation,
    served from `/fixture-models/<file>.glb`, shapes traced headless. Not checked in-app.
    - Taps (benchtop, Ø35 hole at the GLB origin = tap-hole centre): **Abey Lucia gooseneck**
      109.1 × 249 × 376.8, hole off −24.6 / −94.5; **Phoenix Vivid slimline basin mixer** VS770
      52 × 141 × 158.8, hole off 0 / −44.5.
    - Sinks group: **Argent Tempo 450 round** (Kitchen sink, 450² × 260 incl. waste tail) and
      **Caroma Liano II 440 round basin** (Vanity basin, 440² × 182) — undermount like the Abi
      sinks: drop = height (rim at the top surface), round cutout = rim less 15 a side (Ø420 / Ø410).
    - Rangehoods group: **Artusi AUM60 / AUM90** under-cupboard, **wall** mount, 600/900 × 292.5 ×
      329 (box includes the 30 duct spigot), mount_height 1550 (650 above a 900 top).
    - Ovens group: **Smeg CS9GMMBA2 90 cm freestanding cooker**, kind Cooker, **floor**,
      900 × 676 × 898, no benchtop cut.
    - New group **Toilets** (decorative, icon Toilet): **Caroma Urbane II wall-faced suite**
      746250W, kind Toilet, **floor**, 384 × 652.9 × 834. Decorative (not sink) so it stays a solid
      obstacle — cabinets stop at it.
    - **LG washer** file re-exported (same geometry, some triangle windings flipped): replaces
      `public/fixture-models/LG_WX10-1412W_Front_Loader.glb` in place (same URL, no row change);
      folder copy renamed `Washing Machines/LG_WX10-1412W.glb`.
  - 2026-10-25 (user): **Miele G 5210 SC** 60 cm freestanding dishwasher (CleanSteel) dropped in
    `z_fixtures/models/Models for import…` (folder kept for future drops), filed to `Dishwasher/`.
    Dishwasher group, **floor**, 598 × 598 × 845 from the bbox, scale 1000, no rotation (origin
    back-left floor, +Z front), no benchtop cut, sort 20 (above the generic). Served from
    `/fixture-models/Miele_G5210SC_Dishwasher.glb`, shapes traced headless. Not checked in-app.
  - 2026-10-28 (user): **Miele CS 7612 FL** 38 cm 2-zone induction CombiSet dropped in the import
    folder, filed to new `Cooktops/`. Put on the existing row (made 2026-10-27 as a plain box for
    RHK6586) rather than a new one: Cooktop group, sort 70, **benchtop**, 378 × 520 × 51.5 from
    the bbox, **bench_drop 46.5** (GLB origin = back-left of the glass at the top surface, body
    hangs 46.5 below), raised cut-out 358 × 500 kept, scale 1000, no rotation. The one placed copy
    (RHK6586 Kitchenette) got the model + sizes too, since it was only a placeholder. Served from
    `/fixture-models/Miele_CS7612FL_Induction_CombiSet.glb`, shapes traced headless. Not checked in-app.
  - 2026-10-31 (user): **Big Green Egg Large** (built-in package) + **Weber Q QX2800N+** Smart LPG
    dropped in the import folder (for RHK9999 BBQ), filed to new `BBQ/`. New group **BBQs**
    (appliance, icon ChefHat, sort 75), kind BBQ, **benchtop**, no benchtop cut, bench_drop 0,
    scale 1000, no rotation; sizes from the bbox. Colours set in the GLB materials (GLB ignores the
    row colour): Egg body BGE green #1F5A32 (glossy glaze, steel bands kept); Weber Midnight Black
    (lid/cookbox #141414, frames #1E1E20, side tables #1A1A1A, knobs #2A2A2A; grate kept).
    Egg 506 × 590.5 × 826 (incl. rear hinge); Weber 1260 (both side tables) × 520 × 420, lid
    closed. Egg built-in drop left at 0 — set per install. Shapes traced headless. Not checked in-app.
  - 2026-11-01 (user): **BeefEater Proline integrated BBQ with roasting hood, BSH158** — no model
    supplied, so a GLB was **generated** from the BMAN Proline manual (Jun26, pdf p7 = pp 12–13, the
    3rd drawing from the left, hood up): `z_fixtures/make-beefeater-bsh-glb.mjs` →
    `BeefEater_Proline_BSH158_HoodOpen.glb` (public + `BBQ/`). Drawn **hood open**: flange
    1053 × 540, 924 hood swung 86° about a rear pivot to 615 above the top with its back 59 behind
    the cut-out, body 177 below × 464 deep, grill / hotplate / grill, 4 knobs right. Item box
    1053 × 582.5 × 801.9 (bbox), BBQs group sort 30, **benchtop**, **bench_drop 177**, **benchtop
    cut 1025 × 502 rect**, cutout_off_y +21 (box runs from the open hood's back to the flange front).
    Stainless at metalness 0.25 — the canvas 3D has no environment map, full metal renders near
    black. Shapes traced headless. Not checked in-app.
  - 2026-11-14 (user): **Zip HydroTap H5L783Z03AU matte black** — Zip supplied only a DWG
    (`Models for import…/Zip-Hydrotap.dwg`, AutoCAD 2004, three 2D views as blocks of LINEs, no
    3D solid). Read with LibreDWG WASM (npm `@mlightcad/libredwg-web`, scratch install, not a
    project dependency), GLB **generated** from the side + plan views by
    `z_fixtures/make-zip-hydrotap-glb.mjs` → `Zip_HydroTap_H5L783Z03AU_MatteBlack.glb` (public +
    `Taps/`): column Ø46, 204 at the back / 170 at the front (sloped touch pad, 6 strips), spout
    34 × 22 at 134–156, nose tip 123 forward of the column centre. Origin = tap-hole centre, +Z
    spout. Taps group sort 60, **benchtop**, 46 × 146 × 204, Ø35 hole, cutout_off_y −50. Under-bench
    unit not modelled. Swapped onto the RHK6468 Kitchen placeholder (was the Abey Lucia
    stand-in), moved so the tap hole stays put. Not checked in-app.
  - 2026-12-02 (user, RHK6563): **Roca Diverta 550 in-countertop basin** (Ref 327116..0 = Reece
    9503109) — Roca publishes a 3DS (export.roca.com product page; also 3D DWG / DXF / FBX), kept
    in `Basins/Roca_Diverta_550_327116.3ds`. `z_fixtures/make-roca-diverta-glb.mjs` converts it
    (cm, Z up → metres, Y up, +Z front; creased normals) → `Roca_Diverta_550_Inset_Basin.glb`
    and writes the plan / elevation outlines (`Roca_Diverta_550.shapes.json`). Put on the
    existing row (was the semi-recessed stand-in): 550 × 425 × 168.6, **bench_drop 151.5** (rim
    underside from the mesh, rim 17 above the top), cut-out 520 × 390 R20 kept. Placed copy in
    RHK6563 Bathroom Vanity got the same (z +3.5). Supplier 3DS → same route. Not checked in-app
    (dev server wedged).
  - 2026-11-23 (user, RHK6593): **Weber Baby Q Premium Q1200N LPG, Charcoal Grey** — no supplier
    model. `z_fixtures/make-weber-babyq-glb.mjs` re-colours the QX2800N+ GLB (lid / cookbox
    #141414 → #4B4E52) → `Weber_BabyQ_Q1200N_CharcoalGrey.glb` (public + `BBQ/`); the row sizes it
    to the Baby Q box 1050 (side tables out) × 440 × 380 lid closed (Weber spec sheet v2), shapes
    copied from the QX2800N+ row (normalised, same geometry). BBQs group sort 25, **benchtop**,
    drop 0, **no benchtop cut on the library row** — it is a portable unit, the manual forbids
    building it in. A gas hose hole is per install: a round cut-out on the placed fixture
    (RHK6593: Ø60, off +330 / −100). Not checked in-app.
  - 2026-11-25 (user, RHK6593): Baby Q now **set down in a stone well** (grill flush with the top),
    side tables off. The make script also writes `..._NoTables.glb` (side-table nodes dropped). On
    the PLACED fixture only: width 660, that model, plan / elevation shapes cropped to the body
    (x 0.2–0.8). No new fixture feature: the well is a notch in the main top with an apron edge
    profile for the stone sides (MA215) + a second, lower top for the bottom; the BBQ sits on that
    lower top (z follows it) and its round cut-out lands in it. Library row unchanged.

- 2026-10-18 (user): **P11 resizable models** — "Resizable" tick on the library item (model
  section). Columns `resizable` + `stretch` (jsonb) on `fixture_catalog` and `room_fixtures`
  (migration `fixtures_p11_resizable`, applied live; copy `z_fixtures/migration_p11_resizable.sql`),
  in BODY_KEYS. `stretch` = the GLB scene extras `stretch` block (per native axis: nominal, bands,
  min; rigid_nodes), read by the library trace (`traceShapes`); a spec'd model is traced at its
  nominal size. `src/lib/fixtureStretch.ts` (+ `fixtureResizable.test.ts`): one piecewise map
  (extra length shared between bands, re-centred) drives
  - 3D (`FixtureModel` → `stretchObject`: vertices mapped, rigid clips moved not stretched);
  - plan / elevation shapes (`stretchedPlanShape` / `stretchedElevShape`, at draw time);
  - the cutout (`stretchedCutout`: edges back to nominal, out to the new size) — written live
    during a stretch and on a typed width / depth, so the panel numbers stay true.
  Resizable without a spec → the model scales to fill width / depth. Height never stretches.
  Works at rot_x 0 + rot_y in 90° steps; anything else doesn't stretch. Below the spec `min`
  the model stops shrinking (the box doesn't — no handle limit yet). Abi Ohelu / Seba / Zalo
  ticked + specs stored (catalogue + placed copies on the same file). Not checked in-app.

- 2026-10-18 (user: "lets work through the known gaps"):
  - **Brand / model no. copied onto placed fixtures** — `room_fixtures.brand` + `model_no`
    (migration `fixtures_brand_snapshot`, applied live + backfilled; copy in
    `z_fixtures/migration_brand_snapshot.sql`), in BODY_KEYS, editable per placement in the
    panel (job copy only). Schedule reads the job copy, library row as fallback.
  - **Link button** — an unlinked fixture sitting on a cabinet (placed before P4, or Unlinked)
    shows "Sits on B3 · not linked" + **Link** in the panel. No automatic re-link on load (it
    would undo a deliberate Unlink).
  - **Slide-clear uses the fixture's own off-wall band** — `bandOccupancy(…, depth, near)`;
    a sink pulled forward no longer slides away from something only behind it.
  - **Overlap warning in elevation + 3D** — `fixtureClashIds` → FixturesElevation (red
    outline) and Fixtures3D (red box outline when not selected).
  - **Door swing warning** — `doorSwingPolygon` (fixtureGeometry, test `doorSwing.test.ts`):
    quarter disc the leaf sweeps (in / out, hinge side). `fixtureClashes` checks hinged doors
    against every cabinet in it (base or wall — the leaf is full height); door goes red in plan,
    panel says "Door swing hits B3". Sliding doors / windows / archways aren't checked.
  - **Elevation PDF sill + opening height** at each right jamb (same as the canvas).
  - **Door & Window Schedule** report (`OpeningScheduleReport.tsx`, test `openingSchedule.test.ts`):
    Mark (label, else D1 / S1 / W1 / O1 per room), type, name, W × H, sill, head, wall,
    hinge + swing for hinged doors. Room or job scope, print like the appliance schedule.
  - **Right-click menu in elevation** (View 3D / elevations, Move, Turn 90°, Delete) — same
    menu as plan, via ElevationSVG `onFixtureContextMenu`. 3D added 2026-10-20.
  - **Appliances in the dimension rows** — `fixtureChainSpans` (fixtureGeometry, test
    `fixtureChainSpans.test.ts`): wall-snapped solid fixtures (not openings / benchtop / linked)
    within 300 of a face. Floor items → base row (plan) / floor chain (elevation); wall-mount
    (rangehood) → wall-cabinet row / overhead chain. Canvas plan + elevation and both PDFs; gated
    by the fixture's layer. Depth dims still from cabinets only.
  - **Benchtop cutouts cut on the CNC** (gap 1; Mark: "we do cutouts sometimes … we dont need
    build up rails cut around it but if one lands inside a cut then it should move across").
    Resolver: the worktop + subtop panels carry the piece's cutouts as `holes` (part frame,
    like `outline`; new column `benchtop_resolved_parts.holes` jsonb — migration
    `benchtop_resolved_parts_holes`, applied live, copy `z_fixtures/migration_benchtop_holes.sql`).
    Build-up strips / rails are never cut: `crossMemberPositions` (construction.ts) moves a cross
    member whose band lands in a cutout to the nearer side, CUTOUT_CLEARANCE 10 mm clear, still
    between the end members; no room either side, or landing on another member → left out.
    Perimeter rails don't move. Optimiser: `cut_holes` on the benchtop OptiPart (op frame);
    `shapes.placedHoles` places them like the outline (EB-shifted blank + rotation); Stage 4 / 5
    sheets draw them; Stage 6 passes `GcodeInput.holes`. G-code: each hole is an inside profile
    (`routePerimeter(…, inside)`; `toolPathLoop(…, inside)` offsets inward) cut just before
    its part's perimeter, both onion-skin phases; climb = CW in a hole. Ramp entry zig-zags
    along the start edge (a straight ramp would run out of the hole into the part) and lifts
    straight out. A hole the bit can't get round → WARN comment, not cut. Tests
    `cutoutHoles.test.ts` (resolver) + `holeGcode.test.ts` (optimiser). **Existing tops need
    Resolve pressed once** to get holes. Simulator 3D carve drops the slug out since 2026-10-20 (the toolpath
    shows). Same routing bit as the perimeter.

- 2026-10-18 (user): **P10 Cut benchtop tick box + per-placement cutout override.** Column
  `cut_benchtop` (bool, default true) on fixture_catalog + room_fixtures (migration
  `fixtures_p10_cut_benchtop`, applied live; copy in `z_fixtures/migration_p10_cut_benchtop.sql`),
  copied on placement (BODY_KEYS). Unticked → `benchtopFixtureCutouts` skips it (plan, 3D,
  resolver). FixturePanel: tick box + editable shape / size / radius / offsets on the placed copy
  (overrides the library for this job only). Library editor: tick box = default for new
  placements. Not checked in-app. No "reset to library" button yet.

- 2026-10-18 (user): **elevation true shape** — `elev_shape` (same format, v down from the top;
  migration `fixtures_p8_elev_shape`), traced with the plan shape (`traceShapes`): front view =
  nearest surface toward +Z per cell, outline + step-back contours (oven door / glass / knobs).
  FixturesElevation draws it instead of the box (+ inner panel); mirrored if the item's width runs
  against the elevation. Library shows both previews. Backfilled the three models. Very thin
  parts (< grid cell, e.g. a 1 mm sink flange) barely show.

- 2026-10-18 (user): **P9 wall reference** — FixturePanel "Wall position" block like CabinetPanel for
  wall-backed items (not openings): From left end / From right end (its own left / right, looking
  at its front), Clear left / Clear right (from the clearance dims), **Off wall** (back → wall face,
  pull a sink forward). `fixtureWallRef` (fixtureGeometry, + test). Moving along the same wall keeps
  the off-wall distance; linked items re-link so they keep following their cabinet.

- 2026-10-18 (user): **P8 true plan shape** — plan draws the model's top view instead of the box +
  symbol. `fixturePlanShape.ts` (+ test): fitted triangles → top-down height map (2–6 mm grid) →
  marching squares for the outline + a contour midway between neighbouring height plateaus
  (≥ 6 mm apart: sink bowls, drains, burners), shared stretches de-duplicated, Douglas–Peucker,
  stored normalised (`plan_shape` jsonb on fixture_catalog + room_fixtures, migration
  `fixtures_p8_plan_shape`) so stretching scales it. Library editor traces it automatically
  (`fixturePlanShapeLoad.ts`) when the model / fit / size changes or an item without one is
  opened, shows a preview + Re-trace, and copies it to placed fixtures with the same model.
  Existing three models backfilled 2026-10-18. Openings and model-less items keep their symbols.
  - 2026-10-25 (user: "side, top, front views in cabinet edit modal show proper outlines of
    fixtures"): the modal's ortho views trace linked fixtures live from the fitted model —
    top / front / side, at the placed size (stretch / resizable scale) and turn (yaw), via
    `fixtureViewShapes.ts` (+ test) + `useFixtureViewShapes` (models + traces cached). Stored
    `elev_shape` → box remain the fallbacks while loading / with no model.

- 2026-10-18 (user): **clearance dims on the selected fixture** (cyan, dashed, value chip).
  Plan (`fixtureClearances` + FixturesPlan `ClearanceDims`): left / right / front / back to the
  nearest stretch obstacle (cabinets + solid fixtures at its height) or wall; doors / windows to
  the wall ends + other openings. Elevation (FixturesElevation `ElevClearance`): left / right to
  boxes at its height or the wall ends, below to the box under it or the floor, above to the box
  over it or the ceiling. Shown in Select and while stretching; < 1 mm (touching) hidden.

- **Decision changed 2026-10-18 (user: "appliances aren't being recognised by the cabinets and
  overlapping is occurring")** — replaces P4's "overlaps warn, never block":
  - Cabinets treat appliances as obstacles: `fixtureOccupancy` (cabinetObstacles.ts) is in
    CanvasClient `wfOcc`, so plan place / move / stretch and elevation (via `waterfallOcc`) all
    stop at them. Obstacle = `solidFixtures`: not an opening, not benchtop-mount, not linked.
  - Appliances avoid cabinets: on place / move a wall-snapped non-benchtop item that doesn't
    link slides to the nearest free gap (`slideClear` + `bandOccupancy` over cabinets + other
    solid fixtures; `clearOf` in useFixtureInteraction). Dropped over a cabinet it links to
    (under-bench oven / wall rangehood) it links instead. The red clash warning stays for
    anything that still overlaps (e.g. after a stretch / resize elsewhere).
  - 2026-10-20 (user: "allow cabinets to be placed/stretched under sinks and taps"): sinks and
    taps are never obstacles whatever their mount (an undermount sink stored as `under_bench`
    blocked its cabinet). One rule, `sitsOnCabinets` (fixtureGeometry): benchtop mount OR
    category sink / tap — used by solidFixtures, fixtureClashes, stretchObstacles,
    fixtureChainSpans and the place / move slide-clear.

- 2026-10-18 (user): **move like a cabinet** — selected fixture shows the white centre
  crosshair (plan + elevation); click it → follows the cursor (same carry as Move / M), next
  click drops. The carried one is hidden in elevation while its ghost shows.

- 2026-10-18 (user): **sidebar preview of the armed fixture** (`FixturePreview3D`, pinned at the
  sidebar bottom like `CabinetPreview3D`) — fitted model / box / opening frame + size, brand.

- 2026-10-18 (user): picking a fixture (F6) or Move while in **elevation** no longer jumps to
  plan — it's carried in that elevation (cursor → plan point 1 mm off the face, so it snaps to
  this wall / side; dashed ghost at the landing spot; drop on pointer-up). And placing is
  **one drop, then Select with it selected** (like cabinets) — no longer stays armed.

- ~~P5–P11 in-app checks~~ done by the user 2026-10-20 ("P5-P11 is good").
- ~~**P6 / P7 not checked in the app.**~~ Check: library tabs + icons, + Category / ✎ editor,
  F6 picker headings; stretch a dishwasher between two cabinets (stops at them), a window
  in plan + its sill in elevation, a linked sink (stays linked).

- ~~P4 in-app check~~ done by the user 2026-10-18 ("works well").
- **P5 not yet checked in the app** (no AUTOMATION_* creds for headless). Check: F6 →
  Doors & windows → drop a window and a door on a wall (gap in plan, swing arc); panel
  Sill / From start / Hinge / Swings; elevation hole on both faces + dims; 3D hole with
  frame + glass / leaf; drag the wall / change its thickness → openings follow;
  Reports → Plan View + Elevation Views PDFs.
- P5 gaps: ~~elevation print draws the width row only~~ sill + height added 2026-10-18; the
  elevation canvas width row sits above the overhead chain — check it isn't clipped;
  ~~openings aren't in any schedule~~ Door & Window Schedule 2026-10-18;
  ~~a door's swing doesn't warn when it hits a cabinet~~ done 2026-10-18.
- Dishwasher: "Generic dishwasher 600 freestanding" catalogue row added 2026-10-18;
  GLB `z_fixtures/models/Dishwasher/generic-dishwasher-600-freestanding.glb` (generator
  `build_dishwasher.mjs`, any W × D × H) to be uploaded by the user in the library.
- ~~Elevation / 3D don't show the overlap warning~~ done 2026-10-18.
- ~~Existing placed fixtures aren't linked until moved once~~ — Link button 2026-10-18.

- ~~Live visual check of a real uploaded model~~ done 2026-10-15 in the fixture viewer (Miele oven GLB); room 3D view still not eyeballed.
- ~~Right-click context menu~~ done 2026-10-15 in plan: View 3D / elevations, Move, Turn 90°, Delete (undoable); elevation 2026-10-18; 3D 2026-10-20.
- ~~Fixtures don't avoid cabinets~~ P4 said warn only; changed 2026-10-18 — they now block / slide (see top).
- Room 3D: sink-in-hole not clearly eyeballed yet (plan + resolver verified).
- ~~Cutout as a CNC op~~ done 2026-10-18 (see the gaps block). Not checked on the machine.
- ~~Per-placement cutout edits~~ done in P10.
- ~~Elevation: fixtures aren't placeable from elevation~~ done 2026-10-18. ~~Dimension chains don't include appliances~~ done 2026-10-18.

## Openings (P5 — built 2026-10-18)

**Decision changed 2026-10-18 (user):** doors, windows and archways are a
**fixtures sub-category** (`opening`), not a separate Wall-tool module. This
replaces the 2026-10-14 "Wall tool (F2)" decision.

Built as proposed below (user: "lets go p5"). Kinds: Window / Door / Sliding door /
Opening. Starter library rows: Window 1200×1200 + 1800×1200 (sill 900), Door 820×2040,
Sliding door 2400×2100, Opening 900×2100.

- **DB** (migration `fixtures_p5_openings`, applied live; copy in
  `z_fixtures/migration_p5_openings.sql`): `fixture_catalog` category check gains
  `opening`; `room_fixtures.hinge_side` (left/right, from inside the room) + `swing`
  (in/out).
- **Geometry** (`fixtureGeometry.ts`, test `openings.test.ts`): `snapOpening` — in the
  nearest real wall (cursor in the body or ≤ 600 either side; islands skipped), back on the
  outer face, depth = thickness, rotation from the inward normal; never free (Shift
  ignored). `openingSpans` (per wall, inside-face t, merged), `openingOnWall` (both
  faces, back mirrored, + hinge jamb x), `refitOpenings` (re-seat after the wall moves /
  changes thickness — run in CanvasClient's follow effect). `geometry.ts`: `wallPieces`
  (footprint split around spans, mitred ends kept) + `wallSpanQuad`.
- **Plan**: CanvasSVG `wallOpenings` → wall drawn as pieces; `OpeningSymbol`
  (FixturesPlan) — window glazing lines, door leaf + dashed swing arc, sliding panels,
  opening dashed head; no box / front edge / label. Moving one closes its old gap.
- **Elevation**: `OpeningHoles` cut after the wall face (under cabinets), frame +
  `OpeningElev` symbol on top; both faces. 3D: `WallMesh` `holes` → prisms around each
  hole; `OpeningModel` (frame, glass / leaf) when there's no GLB.
- **Dims**: layer item `dim_openings` (plan + elevation, on). Plan: a row to the jambs
  between the kick row and the overall (canvas + Plan View PDF). Elevation canvas: width
  row above the wall + sill / opening height at each right jamb. Elevation PDF: width row.
- **Panel**: Width / Height, Sill, From start (left jamb from the wall start), Hinge
  Left/Right + Swings Into room/Out for doors; no Turn / free X-Y. Openings never link to
  cabinets and are left out of the overlap check.

Original proposal:
- Catalogue: `category = 'opening'`, `kind` = Window / Door / Archway / Servery…;
  width + height + default sill (`mount = wall`, `mount_height` = sill; doors/archways 0).
  Optional 3D model (frame/sash) like any fixture; no model → frame outline only.
- Placement: F6 picker like other fixtures, but an opening **must** snap to a wall
  (`wall_id` required); depth follows the wall thickness, not the catalogue.
- Per placement: offset along wall, sill height, hinge side + swing (doors).
- Drawing: wall gap + swing/glazing symbol in plan; hole through the wall in
  elevation + 3D; dimension strings can measure to opening edges.
- Layers: new item `fixture_openings` in the `fixtures` group.
- Needs `'opening'` added to `FixtureCategory` (types.ts), the category tabs, and
  the category → layer map in `fixtureGeometry.ts`.
