// RHK6478 Kitchen TC-07 (Mark 2026-12-01): pocket doors = Nikpol POCKETCJ130158A (z_hardware/Nikpol_POCKETCJ13_*.pdf),
// one L + one R set. End panels TC-12 / TC-02 are the pocket sides (1000 between them):
//   58 pocket | 884 carcass (600 deep, 30 off the wall so the doors stay flush with the 650 panels) | 58 pocket
//   doors 496 x 1002 (W/2 + 54, H - 18): 2 to the panels, 4 between, 9 top + bottom, 2 off the carcass front
//   4 hinges a door at 194 / 508 / 658 / 808 from the door top (Mark), cups 35 x 12 at 25 in, 3 x 5 pilots 48 apart 6 further in
//   hinge strips ("vertical sheet") 80 x 776 (H - 244) Sublime Teak 16, pilot pairs 32 apart, 22 in from the front edge
//   notch 33 x 22 x 13 deep in the INNER face of TC-12 / TC-02, 34 back from the panel front, at TC-07's top + bottom
//   tracks / cable holders / limiters fixed by hand; doors PTO, catches on the fixed shelf (handle none)
// Run: node z_plan_automation/_tmp-6478-kit-pocket.mjs        (dry: prints the rows)
//      node z_plan_automation/_tmp-6478-kit-pocket.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const GO = process.argv[2] === 'go'
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', WALL2 = '59df77b8-5806-4626-8a0c-8ef2abc3f3ce'
const TC07 = '93cbba8e-5220-4899-98d7-6d55f473c58f', TC12 = '96a77767-fb6d-46dc-88ef-65a2c8c85055', TC02 = '1e535dc0-a006-4358-99e8-bc2da34ed072'
const P12 = '820d2a3a-425e-43fd-84c7-939a4321e97e', P02 = '4d7f9851-439d-49a0-b9e9-ed1ceeee0c05'   // their Applied Panel parts
const TEAK = '67ecbeff-98ac-41e1-9b1a-618a5bf6a96b', LIB = '0b364a0a-9018-4852-8ef5-172ab05dac32', T110 = '12163452-ea8f-407e-85a9-340204dc0e5f'
const NOTE = 'e46aaa7b-098f-49ec-a934-59151dfa8ef9', CADLAYER = '2931a12f-666e-4f16-9840-8a8b4e09da50'
const TAG = 'nikpol_pocket'

// ── sizes ────────────────────────────────────────────────────────────────────
const SPAN = 1000, POCKET = 58, W = SPAN - 2 * POCKET, C = 600, H = 1020, OFFWALL = 30
const DW = W / 2 + 54, DH = H - 18, STRIP_L = H - 244, STRIP_W = 80
const HINGES_FROM_TOP = [194, 508, 658, 808]
const hingeY = HINGES_FROM_TOP.map(t => DH - t).sort((a, b) => a - b)          // from the door bottom
const stripY = hingeY.map(y => y + 9 - 122)                                      // from the strip bottom
console.log({ W, DW, DH, STRIP_L, hingeY, stripY })

const cab = chk('cab', await sb.from('cabinet_instances').select('*').eq('id', TC07).single())
const opBase = { operation_role: 'local', output_to_cnc: true, angle_ax: 0, angle_ay: 0, angle_az: 0, repeat_count: 1, is_master: false }

// Door cups + pilots. Stored as seen from the FRONT (x from the door's left edge, y from its bottom); the 'hinge_' key
// makes the CNC mirror them onto the back-face-up door like the generated cups (drills.mirrorsOnDrawerFront).
const doorOps = []
for (const [col, left] of [[0, true], [1, false]]) {
  const cx = left ? 25 : DW - 25, px = left ? 31 : DW - 31
  hingeY.forEach((y, n) => {
    const key = `hinge_pocket_0_${col}_${n}`
    const b = { ...opBase, source_table: 'face_zones', source_cabinet_id: TC07, source_part_key: `zone_0_${col}`, operation_type: 'drill', operation_key: key,
      plane_kind: 'face_back', output_face: 'front', auto_tool: true }
    doorOps.push({ ...b, pos_x: cx, pos_y: y, diameter: 35, depth: 12, sort_order: n * 3, parameters: { tag: TAG, note: 'Nikpol pocket door hinge cup 35 x 12, 25 in from the hinge edge' } })
    for (const dy of [-24, 24]) doorOps.push({ ...b, pos_x: px, pos_y: y + dy, diameter: 3, depth: 5, sort_order: n * 3 + 1, parameters: { tag: TAG, note: 'Nikpol hinge pilot 3 x 5' } })
  })
}

// Hinge strips: loose parts, drawn at the front of each pocket (position nominal - they hang on the Nikpol carriages).
const strips = [
  { name: 'Pocket door hinge strip L', x: -26.5, face: 'face_back' },     // hinge plates on the face toward the end panel
  { name: 'Pocket door hinge strip R', x: W + 10, face: 'face_front' },
].map((s, i) => ({ ...s, row: {
  cabinet_instance_id: TC07, part_library_id: LIB, name: s.name, orientation: 'side', x: s.x, y: 122, z: C - 15 - STRIP_W,
  dx: STRIP_W, dy: STRIP_L, dz: 16.5, expressions: {}, material_id: TEAK, material_override_id: TEAK,
  edge_top: true, edge_bottom: true, edge_left: true, edge_right: true, visible: true, show_in_room: true, no_cnc: false,
  sort_order: 10 + i, hide_views: [], part_cutouts: [], grain_across: false,
} }))
const stripOps = (id, face) => stripY.flatMap((y, n) => [-16, 16].map(d => ({
  ...opBase, source_table: 'custom_parts', source_cabinet_id: TC07, source_part_key: `custom_${id}`, operation_type: 'drill',
  plane_kind: face, pos_x: STRIP_W - 22, pos_y: y + d, diameter: 3, depth: 5, auto_tool: true, sort_order: n,
  parameters: { tag: TAG, note: 'Nikpol hinge plate pilot 3 x 5, pair 32 apart, 22 in from the front edge' },
})))

// Notches in the end panels' inner faces. Side part frame: pos_x = depth from the back, pos_y = height from the part bottom.
// TC-12 stands LEFT of TC-07: inner face = its right (+x) face = face_front; TC-02 on the right: face_back.
const PANEL_D = 650, nx = PANEL_D - 34 - 33 / 2
const notch = (cabId, partId, face, partBottomAff) => [['top', 920 + H - 11], ['bottom', 920 + 11]].map(([end, aff], i) => ({
  ...opBase, source_table: 'custom_parts', source_cabinet_id: cabId, source_part_key: `custom_${partId}`, operation_type: 'route', operation_action: 'pocket',
  plane_kind: face, pos_x: nx, pos_y: aff - partBottomAff, size_dx: 33, size_dy: 22, size_dz: 13, depth: 13,
  router_tool_id: T110, auto_tool: false, fill_strategy: 'raster', raster_angle_deg: 0, raster_stepover_pct: 40, sort_order: i,
  parameters: { tag: TAG, note: `Nikpol pocket door notch (${end} of TC-07): 33 x 22 x 13 deep in the inner face, 34 back from the panel front` },
}))
const notchOps = [...notch(TC12, P12, 'face_front', 100), ...notch(TC02, P02, 'face_back', 0)]

const face_grid = { ...cab.face_grid, zones: cab.face_grid.zones.map(z => ({ ...z, hinges: [], handle_id: 'none' })) }
const rule_overrides = { ...cab.rule_overrides, REVT: 9, REVB: 9, REVSL: -(POCKET - 2), REVSR: -(POCKET - 2), GAPC: 4 }
const notes = '# 14 POCKET DOOR unit on the bench (920-1940): Nikpol POCKETCJ130158A, 1 L + 1 R set. 884 carcass 600 deep, 30 off the wall, 58 pocket each side to the end panels TC-12 / TC-02. Doors 496 x 1002, 4 hinges each on 80 x 776 Teak hinge strips, PTO catches on the fixed shelf. Tracks / cable holders fixed by hand. Timbergrain inside, fixed shelf top 1550 AFF for the microwave (model TBC).'

if (!GO) {
  console.log(JSON.stringify({ rule_overrides, zones: face_grid.zones, strips: strips.map(s => s.row), doorOps: doorOps.length, door0: doorOps.slice(0, 3), strip0: stripOps('ID', 'face_back').slice(0, 2), notchOps }, null, 1))
  process.exit(0)
}
const have = chk('have', await sb.from('part_operations').select('id').in('source_cabinet_id', [TC07, TC12, TC02]).eq('parameters->>tag', TAG))
if (have.length) { console.log('already applied:', have.length, 'tagged ops'); process.exit(1) }
fs.writeFileSync('z_plan_automation/_tmp-6478-kit-pocket.backup.json', JSON.stringify(cab, null, 1))

const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const open = async () => {
  const page = await browser.newPage(); page.on('dialog', d => d.dismiss())
  page.on('console', m => { if (/handOpMarkers/.test(m.text())) console.log('CONSOLE', m.text().slice(0, 300)) })
  await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 })
  await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000)
  return page
}
try {
  // 1. size + move through the app
  let page = await open()
  await page.evaluate(([i, a]) => window.__canvasApi.updateCabinet(i, a), [TC07, { dx: W, dz: C, offset: 666 + POCKET }]); await sleep(2500)
  await page.close()
  // 2. what the bridge doesn't carry
  chk('cab', await sb.from('cabinet_instances').update({ pos_y: OFFWALL, rule_overrides, face_grid, notes }).eq('id', TC07))
  const ins = chk('strips', await sb.from('cabinet_custom_parts').insert(strips.map(s => s.row)).select('id,name'))
  // 3. re-resolve, then the hand ops (zones exist at their new size by then)
  page = await open()
  await page.evaluate(([i, d]) => window.__canvasApi.updateCabinet(i, { dz: d }), [TC07, C]); await sleep(2500)
  const ops = [...doorOps, ...strips.flatMap(s => stripOps(ins.find(r => r.name === s.name).id, s.face)), ...notchOps]
  chk('ops', await sb.from('part_operations').insert(ops))
  console.log('ops in:', ops.length)
  await page.close()
  // 4. resolve once more: the hand ops must survive it
  page = await open()
  await page.evaluate(([i, d]) => window.__canvasApi.updateCabinet(i, { dz: d }), [TC07, C]); await sleep(2500)
  for (const id of [TC12, TC02]) { await page.evaluate(([i]) => window.__canvasApi.updateCabinet(i, { dz: 630 }), [id]); await sleep(1500) }
  const iss = await page.evaluate(() => window.__canvasApi.getIssues())
  for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/TC-07|TC-12|TC-02|WC-01|BC-01/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }
} finally { await browser.close() }

// CAD: the elevation note (update in place) + PTO tags at the fixed shelf, meeting edges
chk('note', await sb.from('room_annotations').update({ text: 'POCKET DOORS - Nikpol POCKETCJ13 (1 L + 1 R set). PTO catches on the fixed shelf. Timbergrain inside' }).eq('id', NOTE))
const pto = [1166 - 110, 1166 + 30].map((x, i) => ({ room_id: R, wall_id: WALL2, wall_side: 'face', view: 'elevation', kind: 'text', text: 'PTO', style: { size: 2.5 }, geom: { at: { x, y: -1610 } }, cad_layer_id: CADLAYER, sort_order: 60 + i }))
chk('pto', await sb.from('room_annotations').insert(pto))

// ── verify ───────────────────────────────────────────────────────────────────
const c2 = chk('c2', await sb.from('cabinet_instances').select('dx,dy,dz,pos_x,pos_y,pos_z,rule_overrides,resolved_drawer_hw').eq('id', TC07).single())
console.log('TC-07', c2.dx, c2.dy, c2.dz, 'pos', c2.pos_x, c2.pos_y, c2.pos_z, 'hinges', c2.resolved_drawer_hw?.hinge_instances?.length)
for (const z of chk('z', await sb.from('face_zones').select('col_index,dx,dy,dz,x,y,z,handle').eq('cabinet_instance_id', TC07).order('col_index'))) console.log('door', JSON.stringify(z))
for (const p of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,dz,x,y,z').eq('cabinet_instance_id', TC07))) console.log('case', JSON.stringify(p))
for (const p of chk('ip', await sb.from('internal_parts').select('part_type,dx,dy,dz,x,y,z').eq('cabinet_instance_id', TC07))) console.log('int', JSON.stringify(p))
for (const p of chk('cu', await sb.from('cabinet_custom_parts').select('name,orientation,dx,dy,dz,x,y,z').eq('cabinet_instance_id', TC07))) console.log('custom', JSON.stringify(p))
const left = chk('left', await sb.from('part_operations').select('source_part_key,operation_type,parameters').in('source_cabinet_id', [TC07, TC12, TC02]))
const tagged = left.filter(o => o.parameters?.tag === TAG)
console.log('tagged ops after resolve:', tagged.length, '(expect', doorOps.length + 16 + 4, ')', 'old hinge ops left:', left.filter(o => /^hinge_/.test(o.parameters?.kind ?? '') && !o.parameters?.tag).length)
process.exit(0)
