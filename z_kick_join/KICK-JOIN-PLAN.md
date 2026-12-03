# Join Kicks Across a Run — Implementation Plan

Status: **built (Stages 1–4 + 6), pending manual test**
Branch: `feature/cabinet-library` (current)
Date: 2026-06-16

> **ARCHITECTURE PIVOT (2026-06-16):** the joined kick is now a **standalone
> "kick assembly"** — its own `cabinet_instances` row (toe-kick only,
> `is_kick_assembly = true`), sized to the run, that you select/move/delete on its
> own and that lists as its own labelled assembly ("KICK n"). This replaces the
> original "lead cabinet owns the merged kick" model. Member cabinets resolve no
> kick; the assembly owns it. Migration `kick_run_separate_assembly` adds
> `kick_runs.kick_cabinet_id` + `cabinet_instances.is_kick_assembly`.
> Resolver: `KickRunInput.role` ('assembly' builds from its own DX/DZ, 'member'
> resolves nothing). Orchestration: `dbJoinKickRun` creates the assembly,
> `syncKickAssembly` re-fits it on member change, `dissolveKickRun`/
> `dbSeparateKickRun` remove it, `dbDeleteCabinet` reconciles. UI: `KickRunMutation`
> (add/patch/remove assembly + merge resolved) applied via `applyKickMutation`;
> assembly excluded from collision/slotting + hidden in plan view.

## Goal

Let the user right-click a base cabinet and join all toe kicks in a straight
run into **one continuous kick** (face + ladder), instead of an individual kick
per cabinet. Oversized runs split into segments at a user-entered size.

### Agreed decisions
- **Merge scope:** whole kick continuous (face *and* interior ladder; spreaders
  respaced over the full run length).
- **Run selection:** auto-detect the contiguous straight run from the clicked
  cabinet.
- **Depth steps:** if members differ in depth, show a warning (OK/Cancel); on OK
  build the whole run's kick to the **deepest** cabinet's front line.
- **Split-to-size:** user can enter the max segment length; oversized runs split
  at that size (seams placed away from cabinet boundaries).

---

## Key architectural insight

The resolver is **per-cabinet**: `resolveCabinet(cab)` knows nothing about
siblings, and `persistResolved` writes `toekick_parts` keyed by
`cabinet_instance_id`. Every consumer (3D, elevation SVG, PartsView, cut list,
optimiser, edge-override cache) already reads `toekick_parts` per cabinet.

So the cheapest, most robust approach is **not** a new parts table — it is:

> **The leftmost cabinet in a run ("lead") owns the entire continuous kick.
> Every other member resolves zero kick parts.** The merged face/ladder are
> written into the lead's `toekick_parts` with a large `DY` (the full run
> length). They are flagged `is_detached` (flag already exists), so extending
> beyond the lead's own footprint is fine — and *every downstream view / report
> / optimiser works unchanged* because it is still just `toekick_parts`.

New table is only for run-level **settings**.

---

## 1. Data model (migration via Supabase MCP)

```sql
create table kick_runs (
  id                 uuid primary key default gen_random_uuid(),
  room_id            uuid references rooms(id) on delete cascade,
  max_segment_length numeric,          -- null = use sheet-length default
  split_mode         text default 'equal',   -- 'equal' | 'exact'
  build_to_depth     numeric,          -- captured deepest DZ at join time
  created_at         timestamptz default now()
);
alter table cabinet_instances
  add column kick_run_id uuid references kick_runs(id) on delete set null;
```

- Members share one `kick_run_id`. Lead = member with smallest `cabT` along the
  wall (computed, never stored — survives moves/deletes).
- `on delete set null` means deleting a member auto-drops it from the run.

## 2. Run auto-detection (the "Join" action)

New helper `app/canvas/[roomId]/useKickRunOps.ts`, reusing `wallDir` / `cabT` /
`cabsBlock` from `geometry.ts` (same toolkit `useMultiSelectOps` uses):

```
detectKickRun(clickedCab, cabinets, wall):
  candidates = cabinets on same wall, floor band (base/tall, not wall, not
               corner v1), has_toekick, toe_type !== 'none', sorted by cabT
  walk left + right from clickedCab collecting neighbours whose edges
  touch within tol (~2mm); stop at a gap or non-kick cabinet
  → return contiguous member list
```

Corners and appliance-gap bridging are **out of v1** (deferred). Fillers/panels
that carry a toekick and touch are included.

## 3. Run-level resolver — `src/lib/resolver/resolveKickRun.ts`

New module mirroring `resolveToekick.ts` but spanning the run:

```ts
resolveKickRunParts(lead: CabinetInput, members: KickRunMember[], r): { parts, errors }
```

- `L` = total run length (Σ member widths).
- `Z` uses **max DZ** across members → `kickFrontZ = maxDZ - TOESCF - TF`
  (agreed "build to deepest"). One straight kick line; under shallower cabinets
  the detached plinth sits proud — correct.
- Scribes: only outer ends keep `TOESCL`/`TOESCR`; internal = 0.
- Spreaders respaced across the whole `L` at `TOESP` centres (fewer verticals).
- Materials: lead cabinet's `toekick_face_material` / `interior_material`.
- Emits `kick_front_face`, `kick_sub_front`, `kick_back`, spreaders — same
  `part_key`s, so rendering/cut-list are unchanged.

`resolveToekick.ts` gets a guard at the top:

```ts
if (cab.kick_run) {
  if (!cab.kick_run.is_lead) return { parts: [], errors: [] }   // members empty
  return resolveKickRunParts(cab, cab.kick_run.members, r)       // lead owns all
}
// ...existing per-cabinet path unchanged
```

## 4. Loading run context — `loadCabinetInput.ts`

When a cabinet has `kick_run_id`, also load the run row + sibling members (id,
order, DX, DZ, materials), compute `is_lead`, and attach
`cab.kick_run = { is_lead, members, max_segment_length, split_mode }`. New field
on `CabinetInput` types.

## 5. Split-to-size

`kick_runs.max_segment_length` drives splitting inside `resolveKickRunParts`:

```
if L <= maxSeg → 1 piece
else:
  n = ceil(L / maxSeg)
  split_mode 'equal' → n pieces of L/n        (no sliver offcut — default)
  split_mode 'exact' → floor(L/maxSeg) pieces of maxSeg + remainder
```

- Each segment = its own `kick_front_face` (+ matching `sub_front`/`back`) row,
  with `sort_order`/X offset per segment.
- ~~A **vertical spreader is forced at every split seam**~~ (dropped 2026-11-03, KS1: seams get no extra spreader) so segments butt over a
  fixing point.
- Seams land at `L/n` — deliberately **not** at cabinet boundaries.
- Default `maxSeg` = sheet length (materials config) when run value is null.

**UX:** right-click joined kick → **"Kick run settings…"** popover with a
`CalcInput` for *Max segment length* + equal/exact toggle, live
"→ 3 pieces @ 1067mm" preview. The **Join** flow, if the run is already
oversized, prompts inline: *"Run is 3200mm, exceeds 2440mm sheet — split into
pieces of [____]"*. Either change re-resolves the run.

## 6. Context-menu actions — `canvasContextItems.ts`

Add to the single-cabinet group:
- **"Join kicks in this run"** — `detectKickRun`; if depths differ show the
  agreed confirm dialog (*"This run mixes depths (560/580/600mm). Build one kick
  to the deepest (600mm)?"* OK/Cancel) → create `kick_runs` row, set
  `kick_run_id` on members, resolve run.
- When already in a run: **"Separate kicks"** (clear `kick_run_id`, delete run
  row, re-resolve members) and **"Kick run settings…"**.

Guards (disabled with reason): wall units, single-cabinet runs, mixed `toe_type`
where any is `leg` (v1 requires ladder run).

## 7. Orchestration / re-resolve fan-out

Critical wiring — the lead owns all members' kick:

- New `resolveKickRun(runId)` → re-resolves **every** member via
  `resolveCabinetFromDB`. Re-resolving all (not just lead) is self-correcting:
  if the lead changed (leftmost deleted/moved), old lead clears its kick, new
  lead builds it.
- `dbUpdateCabinet` / `dbResolveAndPersistCabinet`: if the cabinet has a
  `kick_run_id`, route through `resolveKickRun(runId)` instead of the
  single-cabinet **fast resize path** (`canvasDB.ts` ~lines 553–560) — the fast
  path skips siblings and would leave the lead's merged kick stale.
- Member delete → `on delete set null` drops it; trigger `resolveKickRun`; if
  <2 members remain, dissolve the run.

## 8. Rendering verification (low-risk, must check)

Parts stay in `toekick_parts`, so plan/elevation/3D/PartsView render
automatically. Confirm no view **clips toekick parts to the cabinet's own
width** — the merged face legitimately extends past the lead's footprint. Audit
`Cabinet3DView.tsx`, `ElevationSVG.tsx`, `PartsView.tsx`.

---

## Build sequence

1. ✅ **DONE** — Migration `kick_runs_join_kicks` (table + `cabinet_instances.kick_run_id`
   + RLS) applied to project `xivrjteialwqmleahkfq`; types added to
   `src/lib/resolver/types.ts` (`KickSplitMode`, `KickRunMember`, `KickRunInput`,
   `CabinetInput.kick_run`). `tsc --noEmit` clean.
2. ✅ **DONE** — `src/lib/resolver/resolveKickRun.ts` (merged ladder, build-to-deepest,
   equal/exact `splitKickSegments`, forced seam spreaders — dropped in KS1); guard in `resolveToekick.ts`
   (member → empty, lead → `resolveKickRunParts`); kick-run context loaded in
   `loadCabinetInput.ts` (`loadKickRunInput`, orders members by along-wall cabT,
   dissolves runs with <2 live members). 6 unit tests added to `test.ts`, all pass.
   `tsc --noEmit` clean. (Pre-existing unrelated failure: CASE-module "back panel
   full height" test — untouched by this work.)
3. ✅ **DONE** — `canvasDB.ts`: `resolveKickRun(runId)` (re-resolves ALL members,
   returns `Map<id, ResolvedCabinet>`) + `reconcileKickRun(runId)` (dissolves a
   run with <2 members: clears survivor `kick_run_id`, deletes the `kick_runs`
   row, re-resolves). `dbUpdateCabinet` fast-path now skips run members
   (`cached && !cached.kick_run`). `dbDeleteCabinet` captures membership and
   returns reconciled siblings. `CanvasClient`: `applyKickSiblings` helper merges
   re-resolved siblings into `resolvedParts`; `handleUpdateCabinet` fans out via
   `cabinetsRef…kick_run_id`; all 3 delete sites refresh siblings (batch deletes
   made sequential to avoid reconcile races). `CabinetInstance.kick_run_id` added
   to types; room load is `select('*')` so it's carried. `tsc` clean.
   NB still pending: "leave run on drag-away" membership maintenance is a step-4
   concern (a move currently keeps membership and just re-stretches the kick).
4. ✅ **DONE** — `useKickRunOps.ts` (new): `detectKickRun` (contiguous run from the
   clicked cabinet, base/tall + ladder, ≤2mm gap), `runIsContiguous`,
   `eligibleForKickRun`, and the `useKickRunOps` hook (`handleJoinKicks` with the
   mixed-depth `window.confirm` → build to deepest; `handleSeparateKicks`).
   `canvasDB.ts`: `dbJoinKickRun` (create run row + stamp members + resolve) and
   `dbSeparateKickRun` (clear + delete row + re-resolve standalone). Context-menu
   item in `canvasContextItems.ts` (shows "Join kicks in run" / "Separate kicks"
   by `kick_run_id`). `CanvasClient` wires the hook + menu handlers and updates
   `cabinets` membership; `handleUpdateCabinet` now **dissolves the run when a move
   breaks contiguity** (drag-away maintenance) via `runIsContiguous`. `tsc` clean,
   new files lint-clean.
5. ✅ **DONE** — `KickRunSettingsModal.tsx` (right-click kick assembly → "Kick split…"):
   `CalcInput` for max segment length (blank/0 = one piece), equal/exact toggle, live
   "→ N pieces — a / b / c mm" preview via the exported `splitKickSegments`.
   `canvasDB`: `dbLoadKickRunSettings` / `dbUpdateKickRunSettings` (writes `kick_runs`
   then re-resolves the assembly). Wired through `canvasContextItems` (`onKickSettings`)
   + `CanvasClient` (`kickSettingsRunId` state, modal render via `applyKickMutation`).
   `tsc` + lint clean.
6. ✅ **DONE (audit)** — verified no renderer clips toekick parts to cabinet width:
   ElevationSVG `tkElevRect` (rect at `rx+ex`, no clamp), Cabinet3DView/Room3DScene
   `tkBox` (mesh from `p.X/DY`, no bound), ResolvedViews sheet helpers (no clip);
   plan view doesn't draw toekick parts. App compiles + boots (canvas route → 307
   auth redirect, not 500). **Known limitation:** the merged kick lays out from the
   lead's local +X toward the run, which assumes the lead is wall-aligned (local +X
   points along the wall toward the other members). A 180°-flipped lead would extend
   the kick the wrong way — fine for standard straight runs; revisit if it bites.
   Still TODO: visual confirmation in the app + optional group-highlight polish.

## Open decisions before step 4
- **Leg-type runs:** require converting to ladder, or join only the visible face
  and leave legs per-cabinet?
- **Default split mode:** equal pieces (no sliver) or exact-size + remainder?

## Touched files (reference)
- `src/lib/resolver/resolveToekick.ts` — guard, delegate to run resolver
- `src/lib/resolver/resolveKickRun.ts` — **new**
- `src/lib/resolver/resolver.ts` — toe-kick step already calls resolveToekick
- `src/lib/resolver/loadCabinetInput.ts` — load run context
- `src/lib/resolver/types.ts` — `CabinetInput.kick_run`, `KickRunMember`
- `src/lib/resolver/resolveCabinetFromDB.ts` / `app/canvas/[roomId]/canvasDB.ts`
  — `resolveKickRun(runId)`, fast-path bypass
- `app/canvas/[roomId]/canvasContextItems.ts` — Join / Separate / Settings
- `app/canvas/[roomId]/useKickRunOps.ts` — **new** (detect + actions)
- `app/canvas/[roomId]/{Cabinet3DView,ElevationSVG,PartsView}.tsx` — render audit

## Kick end returns (built 2026-10-28, in-app check pending)

Mark, RHK6586 kitchenette: "kick has to stop at end of drawers and start again at sink. we need kick
returns on both of them into dishwasher opening."

- Rules `TOERETL` / `TOERETR` (booleans, cabinet `rule_overrides` — on the kick assembly for a joined
  run, on the cabinet for its own kick; not method rules). Sidebar: Kick Returns Left / Right under the
  kick scribes.
- Part `kick_return`: kick face board, kick height, at the run end, from the kick back (TOESCB) to the
  face's front plane, **mitred 45° to the face** like a bulkhead return (Mark 2026-10-28, rev 2): a
  face-kind board turned AY ∓90 with bevel_hi / bevel_lo 45 at the front; the face keeps its outer
  length and is bevelled 45 at a returned end (joined runs: only the end face boards). Sub front, back
  and the end spreader step in by the face thickness. Straight kicks (`resolveToekick`) and joined runs
  (`resolveKickRun`); not shaped / curved kicks yet.
- **Grain** `TOEGRAIN` ('vertical' default | 'horizontal') on the face + returns (shaped / leg faces too),
  persisted as `toekick_parts.grain_direction` (`migration_kr2_toekick_grain.sql`, applied). Optimiser
  (normalize): a grain-locked kick nests with h along the grain — vertical = h is the kick height,
  horizontal = h is the board's length.
- UI: sidebar Kick Returns ticks + Kick Grain select; canvas right-click › **Kick** (Left / Right return,
  Grain vertical / horizontal) on any cabinet with its own kick, or a joined run's member (edits the
  run's kick assembly).
- `toekick_parts_part_key_check` widened (`migration_kr1_kick_return_key.sql`, applied). Gable-like
  orientation via `isKickSidePart` (3D, sheets, optimiser). Tutorial `kick_returns`.

## Set kick seams — KS1 (built 2026-11-03, in-app check pending)

> **Hiding the join on drawings (2026-12-04):** layer item `kick_joins` (elevation) off = a split kick draws as one
> board; the pieces themselves are unchanged. Off in Line Drawing Print. See z_display_layers/DISPLAY-LAYERS-SPEC.md.

Mark, RHK6542 Danny's Robe KICK 1 (2984): "sometimes kicks are easier to be made in one if they are close
but over 2400 … the pieces can be max 2400 … split line for back kick and sub front, then another field of
kick face split."

**Locked decisions (Mark 2026-11-03)**
- Joined runs only (a kick assembly). A cabinet's own kick never splits.
- Sub front seams in **round numbers** (2400, 2300, 2200 …): the default is full pieces of the max length
  rounded down to 100, from the left, remainder last.
- The **back is the sub front mirrored** end for end (seam at L − x), so the longest pieces start at
  opposite ends: stronger, and drawn that way in 3D / elevation.
- The face splits on its own seams. The default is the cabinet joint nearest the middle whose pieces fit the
  max, so the seam lines up with the doors / panels above. Else the even split.
- A split face / sub front / back gets **"JOIN"** on its name (optimiser labels + stickers, Parts tab, Reports
  cut list) so the shop knows to join it.
- **No length warning.** A piece longer than the sheet shows in the optimiser as "too large for any configured
  sheet", and that prompts the change.

**Built**
- `kick_runs.face_splits` / `sub_splits` (numeric[], mm from the kick's left end, face start) + split_mode
  `'manual'` (`migration_ks1_manual_seams.sql`, applied as `kick_runs_manual_seams`).
- Resolver `resolveKickRun.ts`: `kickRunSegments` returns face / sub / back segments (equal / exact keep one
  seam set for all three, manual takes its own); `seamsToSegments`, `roundSubSeams`, `mirrorSeams`. A vertical
  split only cuts the face / sub front / back: **no extra spreaders at the seams** (Mark 2026-11-03: they
  overlapped the spaced ones; applies to Even / Full too). Returns step in the end sub / back pieces as
  before. `isKickJoinPiece` names the JOIN pieces.
- Kick split… modal: a third mode **Set seams** with face seams (cabinet-joint chips) and sub front seams
  (round chip), and a live Face / Sub front / Back piece list. CanvasClient passes the kick length + start
  from the resolved face, and the member joints.
- Tests `src/lib/resolver/__tests__/kickSeams.test.ts`. Tutorial `kick_seams`.
- RHK6542 Danny's Robe KICK 1 set to face 2059.5 (2059.5 / 924.5), sub 2400 (2400 / 584), back 584 / 2400.
  Open Kick split… › Save to re-resolve it (the row was set in the DB).

**Known limits:** seams are absolute mm. If the kick is resized they stay where they are, and a seam past the
new end is dropped. Joint chips assume the assembly runs along the wall's +t (same limit as the run layout).

**Fix 2026-11-03 (Mark: "changing the drop down nothing happens, default vertical but it shows horizontal"):**
the resolver and optimiser already used TOEGRAIN, but the 3D texture (`grainExtents` ran every `tk_` board along
its length) and the elevation ghost grain (`dir="h"` hard-coded, screen + print) ignored it. Now
`Cabinet3DView` `tkGrainExt` turns the face up the board for vertical (a return along its depth for
horizontal), and both elevations draw `dir` from the part's `grain_direction`.

**Vertical-grain face max (Mark 2026-11-03: "the kick front in grain can be no wider than 1200mm"):**
a grained face board with Kick Grain vertical runs its length across the sheet, so a face piece can be no
longer than the sheet width rounded down to 100 (`kickFaceMaxLength`: walnut 2415 x 1211 -> 1200). Plain
boards and horizontal grain have no limit. The sub front and back are not affected.
- Even / Full split the face on their own to fit, even with no max length set (an 1800 walnut kick ->
  2 x 900 faces, JOIN).
- Set seams: the default face seams and the **fit 1200** button pick the fewest cabinet joints that keep
  every face piece within the limit (joints within 100 of an end are skipped; no joint set fits -> even
  split). Seams typed by hand are kept as entered: over-length pieces show in the optimiser.
- Joined runs only. A cabinet's own kick over 1200 in a grained vertical face isn't split (it shows in the
  optimiser as too large).
- RHK6542 Study KICK 3 face re-split on the joints: 517 / 770 / 770 / 786.5.

**Fix 2026-11-03 (Mark: "face split, fit 1200 … click save it doesn't work"):**
- "fit 1200" used the 2400 max. The box read the grain limit from the cached resolver input, which usually
  isn't loaded when the box opens, so it came back empty. It now looks up the face board itself (the
  resolved face part's material + grain_direction) when it opens.
- Save took ~9s to close (it re-resolved every cabinet in the run). It now writes the seams, closes at once,
  and re-resolves only the kick assembly (members resolve no kick). The kick redraws when the resolve lands
  (~7s, the normal single-cabinet resolve).
- The chips light up (blue) while their field holds the seams they set: a joint, fit 1200, round 2400, none.
- Canvas API `kickSplit(ref)` opens the box headlessly (`z_plan_automation/_tmp-kick-split-ui.mjs`).
- Face chips (Mark 2026-11-03, "I thought fit 1200 meant cut 1200 lengths then the remainder"): **1200 lengths**
  = full face pieces of the limit from the left, remainder last (KICK 3: 1200 / 1200 / 443.5); **joints ≤1200**
  (was "fit 1200") = seams on the fewest cabinet joints that keep every piece within it (KICK 3: 517 / 770 /
  770 / 786.5). The default when you first switch to Set seams is still the joints version.
- **JOIN part comment** (Mark 2026-11-03): split face / sub front / back pieces also get "JOIN" as their part
  comment (optimiser labels / stickers / cut sheets via `OptiPart.comment`, Parts tab comment column). A comment
  typed on the part keeps its text with "JOIN. " in front (`withJoinComment`), unless it already starts with JOIN.

## Shaped joined kick (built 2026-11-09, in-app check pending)

Mark, RHK6586 Bed 1 KICK 1: the run ends on a 45 wall. A kick assembly with a `footprint` now resolves through
`resolveShapedKick`, then the straight face and sub front are cut at the run's seams (`resolveShapedRunKick` in
`resolveToekick.ts`; backs stay whole). New footprint edge field `kick_inset`: the frame stands that much further in
from the edge, the face still runs on to it. No UI: the footprint is set by script, and moving a member re-fits the
assembly's dx without touching the footprint, so put it back by hand.

## Kick edges + corners — KE1 (built 2026-11-10, in-app check pending)

Mark: "can we have shaped kicks act the same way shaped cabinets do, eg. face, sides, backs etc so they follow some
sort of resolver rule and how each junction is joined?"

**Locked decisions (Mark 2026-11-10)**
- Each edge has its **own kick type**, defaulting from the cabinet edge's role (front / open = Face, back = Back,
  side = Side). Types: Face (+ sub front), Face only (no frame behind), Back, Side (end spreader), None.
- **Separate kick corner choices** (`footprint.kick_joins`), never read from the cabinet's `joins`. Unset corners keep
  what the kick built before, so existing jobs don't change.
- Edited in **Edit shape** with a Cabinet / Kick switch. Right-click › Kick › Edit kick shape; on a joined run it
  edits the KICK n assembly.

**Built**
- `footprint.kick_edges` (`{ type?, inset? }` per edge id) + `footprint.kick_joins`; no DB migration. `kick_inset` on
  a segment's edge is still read where no inset is set. Helpers in `src/lib/cabinetShape/kickJunctions.ts`.
- `resolveShapedKick`: types drive which boards each edge gets and its setback. Corner options: Face/Face mitre
  (default), through A, through B. Back/Back default butt, through A/B, mitre. Face/Back default, through A/B (no mitre:
  a two-layer face + sub front can't mitre into one back). Face/Side or None, off-square: bevelled flush (default) or
  square. A butt at an inside corner runs the through board past it.
- A face meeting a back where a kick type was set by hand: the back stops behind the face + sub front. Footprints with
  no kick types keep the old cut.
- Sub fronts follow the face's corner. A sub front next to a Face only edge doesn't mitre into it.
- A side set to Face with the default mitre is a shaped kick return (`TOERETL` / `TOERETR` still don't apply to shaped
  kicks; the panel says so if they're ticked).
- Kick back bevels are stored negated: `tkBevelOutline` measures from z = 0, which on a kick back is the outer face.
- Tests `src/lib/resolver/__tests__/shapedKickEdges.test.ts`. Tutorial `kick_edges`.

**Known limits:** moving a run member still re-fits the assembly's dx without touching its footprint. Editing a plain
assembly gives it a rectangle footprint, which moves it to the shaped kick (Kick Returns ticks stop applying). Angled
board seams: only the straight face / sub front are cut at the run's seams, as before.

## Kick round an angled filler — KA1 (built 2026-11-28, in-app check pending)

Mark (AI helper "Can't do yet": "fix the kick join in the back corner on the angle", RHK6586). Tested from scratch
in RHK6542 DHID › Living Room (Wall 1 3000 + Wall 2 1800 at 45°; B2D B2D | BFKANG | B2D): Join kicks only took
Wall 1 and built a straight kick; the Wall 2 cabinet kept its own.

**Locked decisions (Mark 2026-11-28)**
- Join kicks carries on through an **angled corner filler** onto the next wall, taking the cabinets that butt the
  filler's far side.
- The **face mitres** at the filler's front corner (where the two walls' front lines meet — BFKANG's two 40 faces are
  in line with them); the **back mitres** where the walls meet.

**Built**
- `src/lib/kickRunCorner.ts`: `kickRunLegs` (a run whose end member is a BFKANG — footprint preset / from_preset
  `angled_filler` — at a wall end carries on along the wall joined there, head-to-tail walls, both directions, up to
  4 legs) and `kickCornerShape` (the assembly's footprint: backs along each wall to where they cross, ends square to
  their walls, fronts along each wall's cabinet fronts at that leg's depth, joined by the filler's own front edges;
  points that are straight on are dropped). `kick_joins` back|back2 = mitre; faces mitre by default.
- `useKickRunOps.handleJoinKicks` → `dbJoinKickRun(…, shape)`: the assembly gets that footprint and box (pos = the
  first cabinet's back-left, wall = the first wall). The mixed-depth question leaves the filler out.
- `footprint.kick_spreaders: 'along_fronts'` (set on these runs only): internal spreaders at TOESP centres along each
  face, square to it, instead of across the overall width (`resolveShapedKick`). Other shaped kicks unchanged.
- `syncKickAssembly` leaves a run on more than one wall alone (no straight re-fit): after moving its cabinets,
  Separate and Join kicks again.
- Bridge `separateKicks(ref)` for scripts. Tests `src/lib/__tests__/kickRunCorner.test.ts`.
- Result on the test room: face 1272 (Wall 1, split 2 × 636.1) + 672.2 (Wall 2), 22.5° mitre at the front corner;
  sub fronts 1279 + 679; backs 1523 + 923, 22.5° mitre in the wall corner; end spreaders square to each wall.

**KA2 (2026-11-28, Mark's check):** the corner was open — the TOESP spacing per face left no spreader near the mitre
(DHID: nothing from 624 on Wall 1 to Wall 2's end spreader). Now each leg gets a spreader right behind the corner of the
sub fronts (where the inner lines cross), square to its own face, and the rest are spaced at TOESP between those and
the end spreaders. Each corner spreader's brace (spreader_horizontal) runs away from the corner, never into the
mitre (fixed same day — Wall 2's ran across it). DHID KICK 1 re-resolved: 1249 on Wall 1 + 1694/194 on Wall 2. In-app check pending.

**Not yet:** an AI step for it (the chat still logs "kick pieces"); walls that meet tail-to-tail; a filler that isn't
BFKANG (a plain filler at a 90° corner is the normal L corner, untouched).

## AI chat: join_kicks (2026-11-28)

The Ask AI `join_kicks` step (src/lib/ai/server/cabinetBatch.ts) joins the touching run of floor cabinets each named one is in, round an angled corner filler via kickRunLegs / kickCornerShape, as Join kicks does. Unlike the canvas it can take in a joined kick that is already there: it separates that run and re-joins all of them as one, keeping its label, max segment / split mode and the assembly's colours / rules / notes (hand-set seam positions are reset, with a warning). A floor unit on its own kick but raised off the floor (sitting on a plinth) is left out. Undo deletes the new run + assembly and restores the old runs, assemblies (same ids) and members' dy / pos_z / has_toekick / kick_run_id / rule_overrides. A step that moves / resizes a member re-fits its kick (syncKickAssembly), as the canvas does after a move.
