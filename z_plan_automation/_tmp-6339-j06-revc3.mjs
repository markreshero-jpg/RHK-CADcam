// RHK6339 J06 + J07 rev C step 3 (Mark 2026-12-04): desk edge trim shown (Croft item 5) + CAD notes reworded IN PLACE
// to rev C + new notes (cable slots, GPO, baskets, transformer access, nosings, kick). Usage: node ... [go]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = '3bd26e44-cc9a-4c6f-bbae-a4fa0d59aeef', GENERAL = '9768e64f-5133-4558-8375-b293405b976c', NOSE = '3dc332c0-3696-4336-8484-45425593b348'
const GO = process.argv[2] === 'go'
const chk = (t, r) => { if (r.error) throw new Error(t + ': ' + r.error.message); return r.data }
const walls = Object.fromEntries(chk('w', await sb.from('walls').select('id,name').eq('room_id', R)).map(w => [w.name, w.id]))
const ann = chk('a', await sb.from('room_annotations').select('*').eq('room_id', R))
const byId = p => { const a = ann.find(a => a.id.startsWith(p)); if (!a) throw new Error('no annotation ' + p); return a }
const SPEC = `SPECIFICATIONS - {room}
{job}

FRONTS + PANELS
Veneer Spotted Gum Qld Variety, FSC sourced 17, vertical grain
Kick: Veneer Spotted Gum Qld Variety, FSC sourced, continuous
J07 top: Veneer Spotted Gum Qld Variety, FSC sourced 33

OPEN SHELVING
Veneer Spotted Gum Qld Variety, FSC sourced 33 (sides, divisions, shelves)
Back: Veneer Spotted Gum Qld Variety, FSC sourced 17
Nosing: 32 solid QLD Spotted Gum to every front edge, 2mm arris

DESK + BENCH
35 solid laminated timber QLD Spotted Gum, clear matt lacquer
2mm arris edges
32 recessed solid timber trim under the desk front

HANDLES
Base doors: Sharknose finger pull
Tall doors: Custom Timber Pull 450, solid QLD Spotted Gum

HARDWARE
Hinges: Blum soft close

CARCASS
PT Black Matt`
const SITE = `SITE NOTES
Drawn to Croft WD 74 / 75 rev C 29.04.26. Site widths kept.
J06 wall 4508 - 12 gyprock = 4496 (Rory).
J07 wall 3547 beam to frame (Rory final measure)
+ 150 veneer panel to the window reveal = 3697.
305 frame to back of jamb. J07 wall NOT gyprocked,
cabinets fix straight to the frame.
Desk + bench 750 FFL. Top face of the J07 top =
underside of the lintel beam, 2240 FFL - MEASURE ON SITE.
Desk 960 to the wall / window (rev C 950), NO trough.
Back edge of the desk at the window: measure on site.
Window frame, steel outriggers + desk supports BY OTHERS.
Desk join at the centre for now - to line up with the
outrigger, position from the next site visit.
Cable slots, GPO + baskets: see the Wall 2 elevation.
LF-9 downlights in the shelves + transformer: electrician.
TBC: J07 left bay 810 (drawing 817), open bays 1008.5
(drawing 915 + 32), right cupboard 720 (drawing 768).
Door jamb 31 x 220 on the 305 return: existing, by others.`
const edits = [
  ['e9c5f18e', { text: SPEC }], ['d7a44317', { text: SITE }],
  ['1fadd087', { text: 'J06 DESK - 35 SOLID LAMINATED TIMBER QLD SPOTTED GUM, 2mm ARRIS EDGES, 750 FFL, FULL DEPTH TO THE WALL (NO TROUGH). 32 RECESSED SOLID TIMBER TRIM UNDER THE FRONT EDGE, 683 CLEAR UNDER. JOIN AT THE CENTRE FOR NOW - TO LINE UP WITH THE OUTRIGGER (SITE MEASURE).' }],
  ['ef9f5b8a', { text: 'WINDOW FRAME, STEEL OUTRIGGERS + DESK SUPPORTS BY OTHERS. NO TROUGH (REV C).' }],
  ['4e6bb7ab', { text: 'BEAM 150 x 215 (EXISTING, BY OTHERS) - U/S 2240 FFL (REV C, MEASURE ON SITE), SIZE TBC' }],
  ['c4829957', { geom: g => ({ ...g, p1: { ...g.p1, y: -2240 }, p2: { ...g.p2, y: -2240 } }) }],
  ['4da03462', { text: 'FIXED VENEER PANEL - CUPBOARD UNDER THE J06 DESK' }],
  ['7b304189', { text: '150 VENEER PANEL TO THE WINDOW REVEAL' }],
  ['f0108cc0', { text: '33 VENEER SPOTTED GUM TOP, FLUSH WITH THE DOORS + OPEN SHELVES\n32 SOLID NOSING ON THE FRONT EDGE. TOP FACE = U/S BEAM 2240 (MEASURE ON SITE)', geom: g => ({ ...g, leader: [{ ...g.leader[0], y: -2240 }, g.leader[1]] }) }],
  ['4ffb1d5c', { text: 'LF-9 RECESSED CABINET DOWNLIGHTS IN THE SHELVES\nBY ELECTRICIAN. CUT-OUT SIZE + POSITION TBC - NOT CUT YET\nNO LED ROUTE IN THE TOP (REV C)', geom: g => ({ ...g, leader: [{ ...g.leader[0], y: -1850 }, g.leader[1]] }) }],
  ['56688cdb', { geom: g => ({ ...g, at: { ...g.at, y: -1690 } }) }],
  ['4f434119', { geom: g => ({ ...g, at: { ...g.at, y: -1690 } }) }],
]
for (const [p, e] of edits) { const a = byId(p); e.row = {}; if (e.text) e.row.text = e.text; if (e.geom) e.row.geom = e.geom(a.geom); e.id = a.id; console.log(p, JSON.stringify(e.row).slice(0, 200)) }
const TAG = 'rhk6339-j06-revc'
const so0 = Math.max(0, ...ann.map(a => a.sort_order ?? 0))
const mk = (view, wall, text, geom, style = {}) => ({ room_id: R, view, wall_id: wall ? walls[wall] : null, wall_side: wall ? 'face' : null, kind: 'text', cad_layer_id: GENERAL, text, geom, style: { size: 2.5, src: TAG, ...style } })
const news = [
  mk('elevation', 'Wall 3', '32 SOLID SPOTTED GUM NOSING TO EVERY FRONT EDGE OF THE OPEN SHELVING + THE TOP. 2mm ARRIS.', { at: { x: 3740, y: -1950 }, width: 30, leader: [{ x: 2960, y: -1700 }, { x: 3720, y: -1925 }] }),
  mk('elevation', 'Wall 3', 'KICK CONTINUOUS, NO VISIBLE BREAKS', { at: { x: 3740, y: -260 }, width: 30, leader: [{ x: 3500, y: -50 }, { x: 3720, y: -235 }] }),
  mk('elevation', 'Wall 3', 'LIGHTING TRANSFORMER UNDER THE DESK (BY ELECTRICIAN) - ACCESS THROUGH BC-02, OPENING IN THE GABLES, SIZE TBC', { at: { x: -900, y: -290 }, width: 30, leader: [{ x: 250, y: -200 }, { x: -280, y: -200 }] }),
  mk('elevation', 'Wall 2', 'CABLE SLOTS 250 x 80 IN THE DESK AT THE BACK, 920 FROM EACH END. LUX ECHO TRIO 3 x GPO (ETIA1A1A1T10DBK) RECESSED AT THE CENTRE - CUT-OUT TO THE MAKER\'S TEMPLATE. CABLE BASKETS 650 x 100 UNDER + PLASTERBOARD RECESS IN THE WALL BY OTHERS.', { at: { x: 1200, y: -560 }, width: 95 }, { align: 'center', bgPad: 1, border: 'box' }),
  mk('plan', null, 'CABLE SLOT 250 x 80', { at: { x: 800, y: 420 }, leader: [{ x: 1045, y: 105 }, { x: 1045, y: 380 }] }),
  mk('plan', null, 'CABLE SLOT 250 x 80', { at: { x: 2900, y: 420 }, leader: [{ x: 3146, y: 105 }, { x: 3146, y: 380 }] }),
  mk('plan', null, 'LUX ECHO TRIO 3 x GPO\nRECESSED IN THE DESK', { at: { x: 1800, y: 620 }, leader: [{ x: 2095, y: 65 }, { x: 2095, y: 580 }] }),
  mk('plan', null, 'DESK 35 SOLID TIMBER, 750 FFL, NO TROUGH. 32 RECESSED TRIM UNDER THE FRONT EDGE.', { at: { x: 300, y: 780 } }),
].map((r, i) => ({ ...r, sort_order: so0 + 1 + i }))
if (ann.some(a => a.style?.src === TAG)) throw new Error('new notes already inserted')
for (const n of news) console.log('NEW', n.view, n.text.slice(0, 60))
if (!GO) process.exit(0)
for (const [, e] of edits) chk('edit ' + e.id, await sb.from('room_annotations').update(e.row).eq('id', e.id))
chk('ins', await sb.from('room_annotations').insert(news))

// Desk edge trim: BUP + one custom part (display, No CNC), like the beam BC-05.
const TL = 4191, TH = 32, TT = 19, BACK = 50
const tpart = chk('tp', await sb.from('cabinet_custom_parts').select('*').ilike('name', 'Beam 150 x 215%').limit(1).single())
const puppeteer = (await import('puppeteer-core')).default
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run'], defaultViewport: { width: 1600, height: 1000 }, protocolTimeout: 300000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  page.on('dialog', d => d.dismiss()); page.on('pageerror', e => console.log('PAGEERR', e.message))
  const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'networkidle2', timeout: 180000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 180000 }); await sleep(4000) }
  const api = async (fn, ...a) => { const r = await page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message); await sleep(2500); return r }
  await open()
  let bc = (await sb.from('cabinet_instances').select('id,label').eq('room_id', R).ilike('notes', 'DESK EDGE TRIM%').maybeSingle()).data
  if (!bc) {
    const before = new Set((await api('getState')).cabinets.map(c => c.label))
    console.log(JSON.stringify(await api('placeCabinet', { def: 'BUP', wall: walls['Wall 2'], offset: 1000 })))
    const lbl = (await api('getState')).cabinets.map(c => c.label).find(l => !before.has(l))
    bc = chk('bc', await sb.from('cabinet_instances').select('id,label').eq('room_id', R).eq('label', lbl).single())
  }
  console.log('trim cabinet', bc.label)
  await open()
  chk('row', await sb.from('cabinet_instances').update({ dx: TL, dy: TH, dz: 960 - BACK, pos_x: 0, pos_y: 0, pos_z: 750 - 35 - TH, rotation: 0, no_cnc: true,
    has_carcass: false, has_internal: false, has_face: false, has_toekick: false, rule_overrides: { UNDER_PANEL: true },
    notes: 'DESK EDGE TRIM (Croft item 5, WD 74 rev C): 32 recessed solid timber trim under the J06 desk front edge, solid QLD Spotted Gum, hand made, No CNC. Set back 50 from the desk front, hides the desk supports / outriggers, 683 clear under. W17 wall to the J07 fixed panel (4191). Thickness 19 + set-back scaled off the section - TBC.' }).eq('id', bc.id))
  const { id: _i, cabinet_instance_id: _c, created_at: _a, updated_at: _u, ...part } = tpart
  const row = { ...part, name: 'Recessed solid timber trim 32 x 19 under the desk front (Spotted Gum Qld, hand made)', orientation: 'front', x: 0, y: 0, z: 960 - BACK - TT, dx: TL, dy: TH, dz: TT, expressions: {}, material_id: NOSE, material_override_id: NOSE, no_cnc: true, sort_order: 0 }
  const cps = chk('parts', await sb.from('cabinet_custom_parts').select('id').eq('cabinet_instance_id', bc.id))
  if (cps.length) { chk('upd', await sb.from('cabinet_custom_parts').update(row).eq('id', cps[0].id)); for (const p of cps.slice(1)) chk('del', await sb.from('cabinet_custom_parts').delete().eq('id', p.id)) }
  else chk('ins', await sb.from('cabinet_custom_parts').insert({ ...row, cabinet_instance_id: bc.id }))
  await open()
  console.log(JSON.stringify(await api('updateCabinet', bc.label, { dz: 960 - BACK })))
  await open()
  for (const c of (await api('getState')).cabinets) console.log(' ', c.label, c.wall, 'off', c.offset, 'dx', c.dx, 'dy', c.dy, 'dz', c.dz)
  for (const ci of await api('getIssues')) for (const e of [...ci.errors, ...ci.warnings]) console.log('  !', ci.label, e.code, e.message)
} finally { await browser.close() }
