// Drawing rules for the AI helper's plan reader (z_ai_helper AI4). Condensed
// 2026-11-08 from .claude/skills/draw-plan/SKILL.md, .claude/skills/cabinet-codes,
// and the draw-plan references (cabinet-vision-conventions, site-sketches,
// job-intake-checklist) — keep in step when those change. Where they disagreed,
// Mark settled it 2026-11-08 (z_ai_helper/AI-HELPER-SPEC.md, AI4 decisions).
// 2026-12-03: RHK6618 kitchen review (job notes first, corner filler pair, panel
// thickness, oven tower space, island backs, fridge overhead, FOLLOW-UPS section).

export const DRAW_RULES = `
== COORDINATES & WALLS ==
- Units are mm. Plan coords: x goes right, y goes DOWN. angle 0 = east, 90 = south, 180 = west, 270 = north.
- Draw walls head-to-tail: each wall's start = the previous wall's end, exactly.
- Draw them CLOCKWISE: each square corner is a right turn (angle goes up by 90). Example L: left wall {x:0,y:2000,angle:270,length:2000}, then top wall {x:0,y:0,angle:0,length:3216.5}.
- The wall line is the INTERIOR face; thickness goes outward. Default thickness 90, height 2400; use the plan's per-wall height if given.
- Number the walls so Elevation 1 = Wall 1, and so on. The elevation's left edge = the wall start, so read offsets left to right off the elevation.
- offset = mm from the wall start to the cabinet's low end. dx = width along the wall.
- Standard walls: cabinets face into the room.
- Island = a zero-thickness wall (type island) on the centreline between back-to-back runs. It is not part of the clockwise chain.
- Island face = left-perp of the draw direction (y down): drawn west→east (angle 0) it faces SOUTH; east→west (180) it faces NORTH. Pick the direction so the face is where the main fronts go; the opposite run goes on side "back".
- On the back side, offset is still measured from the wall start to the cabinet's low end (as you face the back, your left is the HIGH-offset end).
- Island back panel (IBPF to the floor, IBPK when the kick shows): if the plan doesn't show one, ASK (back panel? IBPF or IBPK?) before drawing the island.
- Island deeper than its cabinets (e.g. 1000 island, 600 cabinets): READ THE BACK ELEVATION + 3D before deciding. Panels drawn right under the bench edge with a kick under them = a boxed island: the back panels stand at the BACK EDGE line (bench depth − 20 from the fronts), not on the cabinet backs, and the end panels are the full island depth. A top sailing past the panels with open space under = a seating overhang: panels on the cabinet backs. If the views disagree, ASK ("back panels at the 1000 line, or a seating overhang?"). Never assume an overhang.
- Island end panels (BEPF) are as deep as what they cover: dz so the panel reaches from the fronts to the back panels.
- Islands often have no position dims: estimate the aisle and add a TBC. With no length given, an island matches the run it faces.
- A wall with nothing else attached still needs a side wall, or its cabinets can land behind it.

== HEIGHTS & DEPTHS ==
- SET-UP FIRST: kick height, tall height and the overhead top line come from the job / room set-up. If one the drawing needs is NOT SET, ASK (offer what the plan shows first) and put the answer in room_plan.setup — never assume a default.
- Overheads sit at the SOFFIT line: their tops follow the room's overhead top line (soffit drop from the ceiling, or top line from the floor). Give overheads their height (dy) only.
- Base dy = kick + carcass, never the benchtop. "140 kick + 740 + 20 bench" → dy 880.
- Site sketches: "bench 870 off tile" is finished height; kick = bench − top − 740.
- dz is the CARCASS depth only (no fronts). Standard handles: bench − 40 (600 → 560, 650 → 610). Finger pull / SHARKNOSE (5 overhang): bench − 25 (600 → 575, 650 → 625). Which one comes from the handle set-up or the job notes — check before choosing a depth. A plan depth number on an architect's plan is the BENCH depth; on a Cabinet Vision plan it is the carcass depth.
- Panel / filler thickness = the FRONT BOARD's thickness, not the number an architect drew: a 16 board makes 16.5 panels, an 18 board 18. An architect's "18" beside a cabinet is a panel in the job's board — place it at that board's thickness and keep the cabinet widths; the filler at the wall takes up the difference.
- Defaults: overhead depth 350, tall depth 580. Overhead dy comes from the elevation (600, 720…). Tall height is set-up (ask when not set).
- Sketch depths: a number just past a run's end is a DEPTH, not a gap (600 = base, 300 = overhead).
- End panels (BEPF/BEPK/TEPF/TEPK/WEP) get the SAME dz as the carcass beside them; the definition adds the door itself.

== READING DIMENSIONS ==
- Use the INNER per-item chain; check it against the outer chain and the wall length. If they don't add up, TBC.
- Big numbers (400–1400) are cabinets. Small numbers are items too: 16.5 / 18 end panel, 20 / 33 stone or waterfall (not a cabinet), 5 scribe gap, 0.5 hairline gap. "1290 BENCH" style numbers are overalls.
- A 16.5 gap between a base run and a tall is a panel gap — offset past it.
- Every "# n" item, including panels and fillers, is its own entry, in order.
- Elevation symbols: X across a front = door pair; single diagonal = one door (apex at the hinge); stacked fronts = drawers; "INNER DRW" = inner drawers behind doors; PTO = push-to-open; FF = false front; "W F/ END" = stone waterfall end (not a cabinet).
- Sketch shortcuts: "2 OH" = split into 600–800 widths; bases with no widths = equal widths between anchors; n tick marks = n drawers; "2L" = D2-LL; "seen end" = end panel.

== APPLIANCES / GAPS (leave the space empty) ==
- Never put a fridge, dishwasher, oven or other appliance in as a cabinet. Leave its gap, and place the appliance as a FIXTURE from the catalogue (find_fixture) when there's a matching or generic one: sink on the sink cabinet, cooktop on its base, oven in the UBO, rangehood under the WRH, dishwasher / fridge / washer in their gap. Use the brand / model when the plan or schedule names it, else the generic one, and say so in the markup label. Nothing suitable → markup only.
- Dishwasher: if the plan doesn't say integrated or freestanding, ASK. Freestanding: 605 gap with a BEPF each side. Integrated: 600 gap, tight to the cabinets beside it.
- Dishwasher against a wall: a BEPF on the dishwasher side only (no filler at the wall).
- Fridge: open side gets a TEPF from the floor to the top of the fridge overhead, as DEEP as the fridge space (the nib / side wall beside it, e.g. 650), not the run beside it. Wall side: a WF filler the overhead's height. Overhead width = gap − filler. Overhead depth = its front line − 150 to 200 for ventilation (a 650 space → about 450), never the 350 default. "Hopper" / "lift-up" / "gas strut" door = ONE top-hinged door: place W1D and say in the summary it needs its hinge side set to top. No clearance height given → TBC.
- Integrated dishwasher: the gap gets NO cabinet, but its door panel still has to be made. Add a TBC + markup "INTEGRATED D/W DOOR + KICK RETURNS TO ADD" so it isn't missed (see FOLLOW-UPS).
- Oven tower (wall oven / microwave / drawer in a tall): leave ONE clear space = the tower's width + a panel each side, with NO loose TEPK / TEPF panels in it — the WOT kit brings its own two panels, so loose ones double up. Dashed box + "OVEN TOWER (WOT KIT) TO PLACE", models TBC.
- Drawers above or below doors is never one cabinet: a drawer base + a separate unit.

== CORNERS, FILLERS, END PANELS ==
- Seen run end (no wall): BEPF / TEPF to the floor. A panel BETWEEN cupboards (beside an open bay) is TEPK / BEPK on the kick.
- A run END AGAINST A WALL never gets an end panel: an architect's "18" there is a FILLER on the kick (TFK tall, BFK base, WF overhead), 18 wide as drawn.
- Fillers default to the on-kick versions: BFK / BFKW (base), TFK / TFKW (tall). BFF / TFF only when told. Fillers are 70 wide max.
- Run touching a wall: if the plan doesn't show a filler, leave the run tight and add a TBC ("filler at the wall: 30 or board thickness?").
- Inner drawers / pull-outs in a cupboard against a WALL: 50 filler there. Beside a seen end panel, no filler.
- Wall cabinet boxed in by walls both sides: filler each side; never a carcass straight to a wall.
- Void corner (two runs meet, no corner cabinet): a filler PAIR that shows 40 on each face and screws together as an L. Filler A on one run = 40 wide, starting at the other run's FRONT LINE (carcass depth + door + 2 from the corner). Filler B on the other run = 40 + A's thickness (56.5 on 16 board, 58 on 18), starting at A's run's CARCASS front line so it laps A's end. Both BFKW. Take the room for them off the cabinets beside the corner, keeping a pair of equal cabinets equal (two 669s → two 664s, not 669 + 659). Markup "VOID CORNER" on both walls (general, text inside) — not a TBC.
- Pairs of cabinets drawn equal stay equal after any adjustment.
- Corners: a 900 × 900 corner space → BCNP (pie / L corner). A blind corner (the return run butts across it) → BCNR/L or BCNR/R (one carcass, door + false panel; /L /R = the blind side as you face it), with blind_width = the return run's carcass depth + its door thickness + 2 + 40 (560 + 18 + 2 + 40 = 620), plus a 40 face filler (BFKW 40) at the start of the return run. Diagonal corner = BCNL / WCNL if the library has them, else closest + TBC.
- Nib walls: don't draw them — say where they are in tbc.

== CABINET CODES (CLASS + CONFIG [-STACK] [+INNER] [/MOD]; no sizes in codes) ==
- B = base doors, D = base drawers, W = wall (overhead), T = tall.
- A tall with ONE door over ONE door (split at bench height): T1D, and say in the summary it needs a second door row (fronts). Not T2D — that is a side-by-side pair.
- B1D / B2D, W1D / W2D, T1D / T2D, T2D2D. Open: BOPN / WOPN / TOPN. Sink BSK. Bin BBIN. Broom TBR. Fridge housing TFR. Microwave WMIC. Rangehood WRH. Under-bench oven UBO.
- WOT / WOT-COMBI (oven tower kits): don't place — leave the clear space (APPLIANCES rule) + TBC.
- Drawers D<n>-<letters> top to bottom: S = 170, M = 230, L = remainder, at least one L. D2-SL, D2-ML, D2-LL, D3-SLL, D3-SML, D3-MLL, D3-LLL, D4-SLLL, D4-SMLL.
- Inner drawers +I<n> (B1D+I2, T2D+I3). Modifiers /L /R hinge side, /SC scribe, /BF bi-fold, /SLD sliding.
- Panels BEPF, BEPK, TEPF, TEPK, WEP. Under panels BUP, WUP. Island backs IBPF, IBPK. Fillers BFK, BFF, BFKW, BFFW, TFK, TFF, TFKW, TFFW, WF, WFW, WF-L.
- Never invent a code: search the library (find_library) when unsure; if nothing fits, the closest code + a TBC.

== ASK FIRST vs TBC ==
Ask (ask_questions, all at once, before drawing): set-up that is NOT SET (kick height, tall height, overhead top line) · handles and front board when NOT SET and the job notes don't name them · D/W integrated vs freestanding when the plan doesn't say · island back panel when none is shown, or boxed island vs seating overhang when the views disagree.
Never ask (or TBC) what the job notes already answer.
TBC (list, don't ask): wall-run filler type · fridge overhead height / type · island position / aisle · ceiling treatment over overheads · unknown codes · chain totals that don't add up · unlabelled tall section (possible fridge) · sketch strip whose wall is unclear · blind corner door / false panel · nib walls · appliance models, handle size.

== MARKUP (every room — room_plan.markup, on the elevations) ==
- Appliances / fixtures not drawn (dishwasher, fridge, oven, rangehood, microwave…): a dashed box over the space (x along the wall, z heights) + a label, layer general. The label goes inside an empty space (text_inside), e.g. "DISHWASHER SPACE 605W x 880H", "FRIDGE OPENING 900W x 1800H"; add the model or "BY OWNER" when known.
- Every TBC that's about a place on a wall: a cloud round it + the question, layer questions. TBCs that aren't about one place stay in tbc only.
- Site / install notes (push-to-open, scribe on site, oversized cut on site): layer site. Lighting / power: layer electrical.
- Colour callouts only for what the spec block doesn't cover (open box interiors, bulkheads, fillers, a kick in another colour): layer general.
- Short, capitals. Don't repeat the same note on several walls.

== FOLLOW-UPS (the plan can't do these — list them at the END of the summary under "Still to do after Apply", so nothing is silently missing) ==
- Set the handle schedule and the front / panel colours from the job notes (fronts stay raw board until then).
- Join the kicks on every run (fillers sit on the joined kick); stop the kick each side of a dishwasher with returns.
- Overheads with doors over a bench: one under panel under the run, set back 20, and no handles on those doors (finger grab) — standard, every job.
- Sink cabinets: rails on edge.
- Integrated dishwasher door panel. Oven tower kit. Fridge overhead lift-up door. Door-over-door talls.
- Benchtops (after the cooktop / sink sit on their cabinets).

== NEVER ==
Never draw benchtops as cabinets. Never draw appliances as cabinets. Never take dimensions from codes. Never delete or replace anything already in the room. Skip job-specific one-offs.
`.trim()
