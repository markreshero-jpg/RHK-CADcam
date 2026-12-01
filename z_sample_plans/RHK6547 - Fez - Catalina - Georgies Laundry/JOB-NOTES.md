# RHK6547 - Fez - 1/18 Catalina Dr Mudjimba - Georgie's Laundry (Supply Only, QUOTE)

Sources (`_JOBS\RHK6500 - 6599\RHK6547- Fez- Catalina\ARCHITECTURALS`): `Laundy Sketch.pdf` (Georgie's hand
sketch from 21 Sep, copy here) + `ChatGPT Image Oct 6...png` (reference render). Emails: 21/23 Sep (LHS against
a wall, no handles - she'll sort, 600 deep OK), 06.10.26 (no benchtop - she gets a stone offcut; add 1 floating
shelf; room 2190 long; urgent). Quote Issue 2 Rev A 14/10/2026 $2,227 ex: Elegant Oak doors/panels + floating shelf.

## Drawn 2026-11-16
- Project 0e903bed-7a27-4278-a2b1-71e051e14290 (created, defaults cloned from RHK6351), room Laundry 20601f2b-4fa7-49c1-bfff-36d1d53ed308.
  Layout `z_plan_automation/layouts/rhk6547-fez-catalina-laundry.json`, `_tmp-6547-setup.mjs` / `-post.mjs` / `-cad.mjs`.
- Job colour: style Laminex 18mm ABS Grain, colour Elegant Oak, exposed LX Abs Grain 18mm Elegant Oak (job_materials).
- Wall 2 (2190): TEPF 18 on the left wall (full height to 2370) | 654 washer/dryer stack opening | TEPF 18 | B1D 500 | B2D 1000 sink, tight to the right wall.
  (Mark's layout A; sketch shows 630 to the base run, render 690.)
- 100 kick, bases 880 incl kick (900 bench with a 20 top), carcass 580 = 600 OA. Kick joined under BC-01/02.
- WC-01 W2D 654 x 600 over the dryer 1770-2370. 30 BH (h_adjust 10) 0-672, front carcase, right return 580.
- Adj shelf in every cupboard. BC-02 rails on edge, hinges [100, 646] under the rail.
- Handles TBC: all door zones handle 'none' (the cloned schedule was Maleny C138).
- Floating shelf left off for now (Mark).
- CAD: spec block + SITE NOTES (plan x 2880), stack space / stack kit / sink / stone notes, TBC clouds (handles, wall filler, W/D models), height dims.
- Resolver 0 issues. Check pending: Mark to look over in the app.

## Open / TBC
- Handles (Georgie "I'll take care of that").
- ~~Right wall: tight or a filler.~~ 18 filler (rev 3).
- Washer / dryer models (opening 654).
- Sink: 450 x 450 drop-in by others, cut-out on site (answered).
- Floating shelf size / height when it goes back in.

## Rev 1 (Mark 2026-11-16): 18 LX Elegant Oak benchtop
- Top = WC-03 flat WUP (UNDER_PANEL) 1500 x 605 x 18 at 882-900, Elegant Oak (job exposed), 690 -> right wall,
  5 past the doors, one edge taped (WUP default; check it's the front). `_tmp-6547-top.mjs`.
- Bases BC-01/02 carcass 780 -> 782 so the bench stays 900. Stone-by-others notes changed to the Elegant Oak top.
- Sink: 450 x 450 drop-in by others; cut-out size TBC (cut on site or CNC once the sink spec is in).
- Resolver 0 issues. Check pending.

## Rev 2 (Mark 2026-11-16): sink for the visual only, top edging
- Sink = new catalog row "Generic 450 x 450 drop-in sink" (no GLB), centre 1690 / 320 off the wall, rim on the top.
  Tap = Abey Lucia gooseneck as a stand-in. Both room fixtures cut_benchtop false: cut-out done on site. `_tmp-6547-sink.mjs`.
- WC-03 top edged front + both ends (edge_top/left/right), back raw. CAD notes updated. Resolver 0 issues.

## Rev 3 (Mark 2026-11-16): our sink + shown cut-out, 18 wall filler
- Sink = our normal single bowl (Abi Ohelu, stretched to 450 x 450, cut-out 420 x 420); generic box sink removed.
  Still cut_benchtop false (the top is a WUP part anyway): the cut-out shows as a dashed 420 x 420 CAD rect on the plan,
  "SINK CUT-OUT 420 x 420 / CUT ON SITE - NOT MACHINED". `_tmp-6547-sink2.mjs`, `_tmp-6547-cad.mjs`.
- Right wall filler 18 (BC-03, BFK side-on board), BC-02 1000 -> 982. Already-joined run, so BC-03 was added to
  KICK 1's run by hand (kick_run_id, has_toekick false, pos_z 100, dy 782) and re-resolved; kick still 1500 wall to wall.
  Sink + tap re-centred on BC-02 (1681). Filler TBC cloud removed. `_tmp-6547-filler*.mjs`. Resolver 0 issues (9 cabinets).

## Rev 4 (Mark 2026-11-16): stone top by others again + floating shelf
- 18 Oak WUP top (WC-03) removed; BC-01/02/03 back to 780 carcass (100 kick + 780 + 20 = 900). Stone top drawn as a
  benchtop_instance "Laundry top" (20mm Stone, 20mm Reconstituted Stone - Colour TBC schedule), 1500 x 620 at 880,
  panel to wall, BY OTHERS. Sink still cut_benchtop false; dashed 420 cut-out now reads "BY OTHERS".
- Floating shelf FLSHLF (new WC-03) 1500 x 250, double build LX Elegant Oak = 36, panel to wall (no seen ends),
  underside 1770 in line with the overhead (Georgie's render: full length of the wall). Height TBC cloud.
  `_tmp-6547-rev4.mjs`, `_tmp-6547-cad.mjs`. Resolver 0 issues (9 cabinets).
- Approval PDF saved to PDF\Drawings to be Approved (oak-top version moved to _Superseeded); reply draft to Georgie in
  the QUOTE RHK6547 thread (PDF to attach by hand).

## Rev 6 (Mark 2026-12-02): Georgie's reply 23.11.26 - room 2185, stone top 600 deep
- Georgie 23/11: good to go with production, room length 2185, F&P washer WH9060P4 + dryer DH9060P2 + stack kit 428122,
  wants a lead time (not answered yet).
- Room 2190 -> 2185: Wall 2 length, Wall 3 pos_x, BC-02 982 -> 977, BC-03 filler offset 2167, KICK 1 + floating shelf
  WC-03 1500 -> 1495, sink + tap re-centred on BC-02 (1678.5). `_tmp-6547-rev6.mjs`. Resolver 0 issues.
- Stone top drawn 620 -> 600 deep (1495 x 600). The 620 was never specified: it was our standard 20 past the doors
  (580 + 18 + 2 + 20). 600 = flush with the doors and the TEPF panels. Stone is by others.
- CAD updated in place (site notes, right-hand height dims, sink notes). "W/D MODELS TBC" cloud left on.
- W/D fit check (opening 654 W x 1770 H x 600 D): washer 850 x 600 x 655, dryer 840-855 x 600 x 665 (F&P wants 640 W,
  705 D in a cupboard, 20 clear top / sides / rear). Width OK. Height OK only if the kit adds <= 50 (kit height not
  found). Depth: machines sit 55-65+ proud of the 600 panels. F&P stacking sheet 428355A lists kit 428122 for
  DH8060P / DE8060P only; DH9060 = kit 428159. Not yet raised with Georgie.
- Approval PDF NOT re-saved after rev 6.

## Rev 7 (Mark 2026-12-02): 600 top with a 20 overhang, handles by owner
- Stone top stays 1495 x 600. BC-01 / BC-02 / KICK 1 carcass 580 -> 560 (560 + 18 door + 2 = 580 door face, top 20 past),
  BC-03 filler 560 -> 540. End panels TC-01 / TC-02 stay 600 (top flush with TC-02). `_tmp-6547-rev7.mjs`. Resolver 0 issues.
- Handles by owner (Mark): spec block HANDLES = By owner. Door zones stay handle 'none'.
- Stack kit check: F&P SG page gives kit 428122 as 50 high (a quick reference guide says 80), compatible DH9060P + WH9060P;
  F&P NZ page gives kit 428159 as 65 high, names DH9060P2. Stack = 850 + kit + 840-855 dryer: 1740-1755 with a 50 kit
  (15-30 under the 1770 overhead), 1770-1785 with 80 (does not fit). Added height not confirmed by F&P. Not raised with Georgie.
- Approval PDF NOT re-saved after rev 6 / 7.

## Rev 9 (Mark 2026-12-02): production
- Mark replied to Georgie himself. "W/D MODELS TBC" cloud + note deleted (Mark), shelf "height TBC" wording dropped.
- Prenest FIX: TC-01 / TC-02 applied panel back edge untaped (edge_left false), re-resolved. Prenest all clear.
  `_tmp-6547-rev9.mjs`.
- Production PDFs saved to `_JOBS\RHK6500 - 6599\RHK6547- Fez- Catalina\PDF\Production`:
  `RHK6547 - Fez Con - Catalina Laundry - Shop Drawings.pdf` + `... Shop Drawings KICK PLAN.pdf`.
- PRODUCTION R1 2026-12-02 (Mark checked Stage 5): 42 parts, 6 sheets 2415 x 1211 - Whiteboard 16.5 x 3 (87 / 93 / 66 %),
  LX Elegant Oak 18 x 3 (90 / 89 / 7 %; sheet 3 = 2 kick face JOIN pieces + bulkhead fascia). Floating shelf cleats hand cut.
  Files: `CNCFiles\RHK6547 - Fez Con - Catalina Vanities\Laundry\` (16mm Whiteboard, 18mm Lx Elegant Oak ABS Grain,
  cut sheets + labels PDFs, RHK6547-R1.rhkrun).

## Rev 8 (Mark 2026-12-02): overhead 570, stack opening 1800
- WC-01 600 -> 570 high (1800-2370), stack opening 654 x 1800 so the F&P stack fits with either kit (850 + up to 80 + 850
  = 1780, 20 clear). Depth OK per Mark (machines sit proud of the 600 panels). Floating shelf stays at 1770 (Mark), no
  longer in line with the overhead. `_tmp-6547-rev8.mjs`. CAD: stack space note 1800H, left height dims, site notes.
  Resolver 0 issues. Approval PDF still not re-saved.

## Rev 5 (Mark 2026-11-16): sink cut-out in the stone top
- Ohelu sink fixture cut_benchtop true -> 420 x 420 cut-out derived in the stone "Laundry top" (stone by others, not ours to
  machine). Dashed CAD outline removed (the real cut shows); note "SINK CUT-OUT 420 x 420 BY OTHERS" kept. Tap hole not cut.
  `_tmp-6547-cut.mjs`. Approval PDF re-saved (previous one to _Superseeded). Resolver 0 issues.
