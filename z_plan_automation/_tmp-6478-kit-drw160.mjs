// RHK6478 Kitchen (Mark 2026-12-02):
//  1. Top drawer front 160 (was 150), taken out of the middle: BC-01 / 02 / 03 / 05 rows 330 / 210 / 160.
//     BC-10 (side unit, 740 high, 20 top gap): top 130 -> 160 out of the middle 220 -> 190, bottom stays 330;
//     Box raise -16 on its top + middle drawers like the others.
//  2. Side unit fillers TC-08 / TC-09: 30 TFKW -> 18 TFK side-on (70 x 18 on the kick, front flush with the fronts,
//     front edge taped only); cupboards widened: BC-10 1050 -> 1074, BC-11 / BC-12 525 -> 537.
//     Wall 6 runs from y 3425 down (rot 270: a cabinet spans [pos_y - dx, pos_y]).
//  3. BC-12 (PTO since today): top reveal 2 (the base-class reveal left 44 over a PTO door, no apron here) + PTO tag.
// Run: node z_plan_automation/_tmp-6478-kit-drw160.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', W6 = '5e7a8bef-471d-46b1-8bc2-1aed128ccdb8', TFK = '48ab05ae-eca2-4058-bc41-a17ae81800e6', CADLAYER = '2931a12f-666e-4f16-9840-8a8b4e09da50'
const ALL = ['BC-01', 'BC-02', 'BC-03', 'BC-05', 'BC-10', 'BC-11', 'BC-12', 'TC-08', 'TC-09', 'KICK 5']
const cabs = chk('c', await sb.from('cabinet_instances').select('*').eq('room_id', R).in('label', ALL))
const by = Object.fromEntries(cabs.map(c => [c.label, c]))
const dump = async tag => {
  for (const l of ALL) {
    const c = chk('d', await sb.from('cabinet_instances').select('pos_y,dx,dy,resolved_drawer_hw').eq('id', by[l].id).single())
    const z = chk('z', await sb.from('face_zones').select('row_index,dx,dy,y').eq('cabinet_instance_id', by[l].id).order('row_index'))
    console.log(tag, l, `y${Math.round(c.pos_y * 10) / 10} ${c.dx}x${c.dy}`, 'fronts', JSON.stringify(z.map(f => [f.dx, f.dy, f.y])), 'boxes', JSON.stringify((c.resolved_drawer_hw?.drawer_stacks ?? []).map(s => [s.box_height, s.box_Y])), 'warn', JSON.stringify(c.resolved_drawer_hw?.warnings ?? []))
  }
}
await dump('before')
if (process.argv[2] !== 'go') process.exit(0)
const near = (a, b) => Math.abs(Number(a) - b) < 0.5
const sideOk = near(by['TC-08'].pos_y, 3425) && near(by['TC-08'].dx, 30) && near(by['BC-10'].pos_y, 3395) && near(by['BC-10'].dx, 1050) && near(by['TC-09'].pos_y, 2345) && near(by['TC-09'].dx, 30)
  && near(by['BC-11'].pos_y, 3395) && near(by['BC-11'].dx, 525) && near(by['BC-12'].pos_y, 2870) && near(by['BC-12'].dx, 525)
if (!sideOk) { console.log('side unit not as expected - stop'); process.exit(1) }
fs.writeFileSync('z_plan_automation/_tmp-6478-kit-drw160.backup.json', JSON.stringify(cabs.map(({ resolved_drawer_hw, ...c }) => c), null, 2))

// 1. drawer grids
for (const l of ['BC-01', 'BC-02', 'BC-03', 'BC-05']) {
  const g = by[l].face_grid
  if (g.rows[1].height !== 220 || g.rows[2].height !== 150) { console.log(l, 'rows not 220 / 150 - stop'); process.exit(1) }
  chk('g ' + l, await sb.from('cabinet_instances').update({ face_grid: { ...g, rows: g.rows.map(r => r.row_index === 1 ? { ...r, height: 210 } : r.row_index === 2 ? { ...r, height: 160 } : r) } }).eq('id', by[l].id))
}
const g10 = by['BC-10'].face_grid
if (g10.rows[0].height !== 330 || g10.rows[1].height !== 220 || g10.rows[2].height_locked) { console.log('BC-10 rows not as expected - stop'); process.exit(1) }
chk('g BC-10', await sb.from('cabinet_instances').update({
  pos_y: 3407, dx: 1074,
  face_grid: { ...g10, rows: g10.rows.map(r => r.row_index === 1 ? { ...r, height: 190 } : r), zones: g10.zones.map(z => z.row_index >= 1 ? { ...z, box_raise: -16 } : z) },
  notes: '# 26 S / M / L drawers, 100-840, fronts 330 / 190 / 160, 1074 wide between the 18 fillers',
}).eq('id', by['BC-10'].id))

// 2. fillers + uppers
const cps = chk('cps', await sb.from('cabinet_custom_parts').select('*').in('cabinet_instance_id', [by['TC-08'].id, by['TC-09'].id]))
for (const [l, y] of [['TC-08', 3425], ['TC-09', 2333]]) {
  const mine = cps.filter(p => p.cabinet_instance_id === by[l].id)
  if (mine.length !== 1 || mine[0].orientation !== 'front') { console.log(l, 'filler part unexpected'); process.exit(1) }
  chk('cp ' + l, await sb.from('cabinet_custom_parts').update({
    orientation: 'side', x: 0, dx: 70, edge_top: false, edge_bottom: false, edge_left: false, edge_right: true,
    expressions: { y: 'cab.kick', z: 'cab.d + t.door + 2 - 70', dx: '70', dy: 'cab.h - cab.kick', dz: 't.exposed' },
  }).eq('id', mine[0].id))
  chk('f ' + l, await sb.from('cabinet_instances').update({
    cabinet_definition_id: TFK, pos_y: y, dx: 18,
    notes: '18 side-on filler (TFK, on the kick) to the stringer bay wall, top 1300: 70 x 18 2pac, front flush with the fronts, taped front only (Mark 2026-12-02, was 30)',
  }).eq('id', by[l].id))
}
chk('bc11', await sb.from('cabinet_instances').update({ pos_y: 3407, dx: 537 }).eq('id', by['BC-11'].id))
// 3. BC-12
chk('bc12', await sb.from('cabinet_instances').update({ pos_y: 2870, dx: 537, rule_overrides: { ...(by['BC-12'].rule_overrides ?? {}), REVT: 2 } }).eq('id', by['BC-12'].id))
const tags = chk('tags', await sb.from('room_annotations').select('id').eq('room_id', R).eq('wall_id', W6).eq('text', 'PTO'))
if (!tags.length) chk('pto', await sb.from('room_annotations').insert({ room_id: R, wall_id: W6, wall_side: 'face', view: 'elevation', kind: 'text', text: 'PTO', style: { size: 2.5 }, geom: { at: { x: 555 + 30, y: -(840 + 60) } }, cad_layer_id: CADLAYER, sort_order: 80 }))

const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  for (const l of ALL) { await open(); const r = await api('updateCabinet', by[l].id, { dy: Number(by[l].dy) }); console.log(l, 're-resolve', typeof r === 'string' ? r : 'ok') }
  await open()
  const st = await api('getState')
  for (const c of (st?.cabinets ?? []).filter(c => ['BC-10', 'BC-11', 'BC-12', 'TC-08', 'TC-09', 'KICK 5'].includes(c.label))) console.log('state', c.label, 'offset', c.offset, c.dx, c.dy, c.dz)
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
  await page.setViewport({ width: 1600, height: 1000 })
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
} finally { await browser.close() }
await dump('after')
for (const l of ['TC-08', 'TC-09']) for (const p of chk('p', await sb.from('cabinet_custom_parts').select('name,orientation,x,y,z,dx,dy,dz').eq('cabinet_instance_id', by[l].id))) console.log(l, JSON.stringify(p))
process.exit(0)
