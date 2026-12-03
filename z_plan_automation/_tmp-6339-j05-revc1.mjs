// RHK6339 J05 rev C (Croft WD 73 rev C 29.04.26 + Croft's 19/11 review, Mark 2026-12-04):
//  - Doors hinged at the centre division as WD 73: BC-02 hinged RIGHT, BC-03 hinged LEFT (were left / right).
//  - Kick stays vertical grain in 2 pieces; the join is hidden on the drawings by the new layer item `kick_joins`
//    (off in the Line Drawing Print set, elevation). Spec block wording follows.
//  - Notes: 2mm arris + mitred top / waterfall, sharknose detail = see J04 sheet (one detail per set), top 914 is
//    site measured (Mark: leave it), DGPOs / switches / LF-8 by the electrician shown on the Wall 1 elevation.
// Nothing deleted except this script's own tagged notes on a re-run. Dry run unless argv[2] = go.
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = 'ab417075-b6e2-4189-93c5-c281e1f05f9b', WALL1 = '863581fd-8134-41c0-aded-c1440f85c1a3'
const GENERAL = '9768e64f-5133-4558-8375-b293405b976c', LDP = '13f599e5-ab15-4a88-b54c-f11c312b9f24', TAG = 'j05-revc'
const DRY = process.argv[2] !== 'go'
const chk = (t, r) => { if (r.error) throw new Error(t + ': ' + r.error.message); return r.data }

// ---- compute everything first ----
const cab = async l => chk(l, await sb.from('cabinet_instances').select('id,label,face_grid,notes').eq('room_id', R).eq('label', l).single())
const hinge = (c, side) => ({ ...c.face_grid, zones: c.face_grid.zones.map(z => z.face_type === 'door' ? { ...z, hinge_side: side } : z) })
const bc2 = await cab('BC-02'), bc3 = await cab('BC-03')
const cabUpd = [
  [bc2.id, { face_grid: hinge(bc2, 'right'), notes: 'J05 1 door, hinged right (at the centre division, WD 73 rev C)' }],
  [bc3.id, { face_grid: hinge(bc3, 'left'), notes: 'J05 1 door hinged left (at the centre division, WD 73 rev C) + 100 false panel behind the portal column (100 nominal - TO CHECK WITH BUILDER)' }],
]

const subs = [
  ['1de862f2-2124-4037-9b4b-e36b686c44ab', [
    ['35mm Solid Timber QLD Spotted Gum - clear matt lacquer', '35mm Solid Laminated Timber QLD Spotted Gum - clear matt lacquer\nTop + waterfall side, mitred corner, 2mm arris edges'],
    ['vertical grain (2 pieces)', 'vertical grain,\n100 high, continuous - no visible joins'],
    ['Sharknose finger pull', 'Sharknose finger pull - typical detail on the J04 Sink Unit sheet'],
  ]],
  ['d564dd60-b188-4977-9fb5-bd9d45944523', [
    ['Top 914 off finished floor: 928 raw floor to underside of W16 less 14 timber floor - TBC', 'Top 914 off finished floor (site measured): 928 raw floor to underside of W16 less 14 timber floor\nBench 2170 long to the W16 window frame (site measure)\nDrawn to Croft WD 73 rev C 29.04.26'],
  ]],
]
const ann = chk('ann', await sb.from('room_annotations').select('id,text,style,sort_order').eq('room_id', R))
const textUpd = subs.map(([id, pairs]) => {
  let t = ann.find(a => a.id === id)?.text; if (t == null) throw new Error('annotation gone ' + id)
  for (const [a, b] of pairs) { if (t.includes(b)) continue; if (!t.includes(a)) throw new Error('not found: ' + a); t = t.replace(a, b) }
  return [id, t]
})
const top = chk('top', await sb.from('benchtop_instances').select('id,notes').eq('room_id', R).single())
const topNotes = '35 solid laminated timber QLD Spotted Gum, clear matt lacquer, made by hand. Top + waterfall side, mitred corner, 2mm arris edges. 700 deep x 2170 incl 35 waterfall leg at the left end. Butts into the W16 window frame at the right. Top at 914 FFL, site measured (928 raw floor to window underside - 14 timber floor).'

// Wall 1 elevation notes (x along the wall, y = -(height off the floor)); positions of the electrical items are
// scaled off WD 73 (nominal). Text width is paper mm (x20 on the 1:20 sheet).
const rows = []
const add = (kind, geom, style = {}, text = null) => rows.push({ room_id: R, view: 'elevation', wall_id: WALL1, wall_side: 'face', cad_layer_id: GENERAL, kind, geom, style: { src: TAG, ...style }, text })
const note = (x, y, w, text, tip, elbow) => add('text', { at: { x, y }, width: w, ...(tip ? { leader: [tip, elbow ?? { x: x - 20, y: y + 25 }] } : {}) }, { size: 2.5 }, text)
const box = (cx, cz, w, h) => add('rect', { a: { x: cx - w / 2, y: -(cz + h / 2) }, b: { x: cx + w / 2, y: -(cz - h / 2) } }, { weight: 0.25 })
const lbl = (cx, y, text) => add('text', { at: { x: cx - 150, y }, width: 15 }, { size: 2.5, align: 'center' }, text)
for (const cx of [874, 2553]) { box(cx, 1022, 116, 76); lbl(cx, -1150, 'DGPO') }
box(143, 1051, 88, 137); lbl(143, -1190, 'SWITCHES')
note(60, -1560, 28, 'DGPOs, SWITCHES + LF-8 LIGHT BY ELECTRICIAN. POSITIONS NOMINAL (WD 73).')
note(60, -800, 26, 'SOLID LAMINATED QLD SPOTTED GUM TOP + WATERFALL SIDE, MITRED CORNER. 2mm ARRIS EDGES.', { x: 672, y: -905 }, { x: 40, y: -840 })
note(3000, -1900, 30, 'LF-8 SURFACE MOUNT TWIN SPOTLIGHT ON THE PORTAL COLUMN - BY ELECTRICIAN', { x: 2740, y: -1830 })
note(3000, -1300, 30, 'BENCH BUTTS INTO THE W16 WINDOW FRAME', { x: 2830, y: -905 })
note(3000, -820, 30, 'SHARKNOSE FINGER PULLS GENERALLY - TYPICAL DETAIL ON THE J04 SINK UNIT SHEET', { x: 2000, y: -872 })
note(3000, -330, 30, 'VENEER KICK 100 HIGH, CONTINUOUS - NO VISIBLE JOINS', { x: 2600, y: -50 })

const ldp = chk('ldp', await sb.from('drawing_layer_sets').select('id,name,settings').eq('id', LDP).single())
const ldpSettings = { ...ldp.settings, elevation: { ...(ldp.settings.elevation ?? {}), items: { ...(ldp.settings.elevation?.items ?? {}), kick_joins: { visible: false } } } }

console.log('cabinets', JSON.stringify(cabUpd.map(([id, u]) => [id.slice(0, 8), u.face_grid.zones.map(z => z.face_type + ':' + (z.hinge_side ?? '-'))])))
for (const [id, t] of textUpd) console.log('text', id.slice(0, 8), JSON.stringify(t))
console.log('new notes', rows.length, '| set', ldp.name, 'elevation kick_joins ->', JSON.stringify(ldpSettings.elevation.items.kick_joins))
if (DRY) { console.log('dry run'); process.exit(0) }

// ---- write ----
for (const [id, u] of cabUpd) chk('cab', await sb.from('cabinet_instances').update(u).eq('id', id))
for (const [id, text] of textUpd) chk('text', await sb.from('room_annotations').update({ text }).eq('id', id))
chk('top', await sb.from('benchtop_instances').update({ notes: topNotes }).eq('id', top.id))
const own = ann.filter(a => a.style?.src === TAG)
if (own.length) chk('own', await sb.from('room_annotations').delete().in('id', own.map(a => a.id)))
let so = Math.max(0, ...ann.map(a => a.sort_order ?? 0))
for (const row of rows) chk('note', await sb.from('room_annotations').insert({ ...row, sort_order: ++so }))
// 'PORTAL COLUMN (IN FRONT)' label up out of the right-hand DGPO's way (was y -1150).
chk('portal', await sb.from('room_annotations').update({ geom: { at: { x: 2340, y: -1500 }, width: 18 } }).eq('id', '8c514576-de5b-4d1a-bf14-7b358004c18b'))
chk('set', await sb.from('drawing_layer_sets').update({ settings: ldpSettings }).eq('id', LDP))

const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 300000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  page.on('dialog', d => d.dismiss())
  const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'networkidle2', timeout: 180000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 120000 }); await sleep(4000) }
  await open()
  for (const l of ['BC-02', 'BC-03']) { console.log(l, JSON.stringify(await page.evaluate(l => window.__canvasApi.updateCabinet(l, { dz: 676 }), l))); await sleep(2500) }
  await open()
  for (const ci of await page.evaluate(() => window.__canvasApi.getIssues())) for (const e of [...ci.errors, ...ci.warnings]) console.log('  !', ci.label, e.code, e.message)
} finally { await browser.close() }
for (const l of ['BC-02', 'BC-03']) {
  const c = chk(l, await sb.from('cabinet_instances').select('face_grid,resolved_drawer_hw').eq('room_id', R).eq('label', l).single())
  console.log(l, c.face_grid.zones.map(z => z.face_type + ':' + (z.hinge_side ?? '-')).join(' '), 'hinges', (c.resolved_drawer_hw?.hinge_instances ?? []).map(h => h.hinge_edge + '@' + h.mount_target?.part_key).join(' '))
}
