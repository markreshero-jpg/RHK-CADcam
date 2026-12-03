// RHK6339 J06 + J07 rev C step 1 (Mark 2026-12-04): redraw to Croft WD 74 / 75 rev C 29.04.26 + Croft's 19/11 review.
// Site widths stay. Desk + bench 750 FFL (was 735), desk full depth 960 (no trough), cable slots 250 x 80,
// top of the J07 top = beam U/S 2240 (rev C, measure on site), top flush with the fronts (305, no overhang, no LED route),
// open shelving staggered 4 rows. Usage: node ... [go] [shotPrefix]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = '3bd26e44-cc9a-4c6f-bbae-a4fa0d59aeef'
const GO = process.argv[2] === 'go', SHOT = process.argv[3]
const chk = (t, r) => { if (r.error) throw new Error(t + ': ' + r.error.message); return r.data }
const DESK = 750, TOPT = 35, CARC = DESK - TOPT /* 715 */, US = 2240, T33 = 33
const UP = US - T33 - DESK // 1457: cabinets standing on the desk / bench, up to the underside of the top
const cabs = Object.fromEntries(chk('cabs', await sb.from('cabinet_instances').select('*').eq('room_id', R)).map(c => [c.label, c]))
const open_ = () => ({ type: 'open', fittings: [] })
const centre = () => ({ separator: 'fixed_shelf', section: { type: 'vsplit', children: [{ divider: 'single', section: open_() }, { section: open_() }] } })
const stag = () => ({ separator: 'fixed_shelf', section: { type: 'vsplit', children: [{ size: 463, divider: 'single', section: open_() }, { divider: 'single', section: open_() }, { size: 463, section: open_() }] } })
const grid = { tree: { type: 'hsplit', children: [centre(), stag(), centre(), stag()] } }   // bottom -> top
const upd = {
  'BC-01': { dy: CARC - 100, notes: 'J07 cupboard under the J06 desk, FIXED veneer front (rev C). Lighting transformer under the desk: reached through BC-02 next door (access opening in the shared gables, size TBC with the electrician).' },
  'BC-02': { dy: CARC - 100, notes: 'J07 pair of doors under the bench. Access to the lighting transformer under the desk (BC-01) is through this cupboard.' },
  'BC-03': { dy: CARC - 100 },
  'TC-01': { pos_z: DESK, dy: UP, notes: 'J07 150 window filler (veneer panel to the window reveal), desk top to the underside of the J07 top' },
  'TC-02': { pos_z: DESK, dy: UP },
  'TC-03': { dy: US - T33 - 100 },
  'WC-01': { dy: UP, rule_overrides: { ...cabs['WC-01'].rule_overrides, WALLZ: DESK }, internal_grid: grid,
    notes: 'J07 open shelving on the bench (rev C): 33 veneer box, 4 equal rows, staggered divisions (centre / quarter points), 17 veneer back, no bottom, no top (the J07 top sits on it). 32 solid Spotted Gum nosing on every front edge. LF-9 recessed downlights in the shelves BY THE ELECTRICIAN - no cut-outs yet.' },
  'WC-02': { pos_y: 0, dx: 3697, dz: 305, pos_z: US - T33,
    notes: 'J07 top: 33 veneer Spotted Gum (Qld Variety, FSC), window wall to the door jamb, flush with the door faces + open shelves (305, no overhang, no LED route - rev C). TOP FACE = underside of the lintel beam, 2240 FFL (rev C, MEASURE ON SITE). 3697 long: needs stock longer than the 2700 sheet.' },
  'BC-05': { pos_z: US, notes: cabs['BC-05'].notes.replace('underside 2227 FFL (735 + 1492, WD 75)', 'underside 2240 FFL (WD 75 rev C, measure on site) = top face of the J07 top') },
}
for (const [l, u] of Object.entries(upd)) console.log(l, JSON.stringify(u).slice(0, 260))
const tops = chk('tops', await sb.from('benchtop_instances').select('*').eq('room_id', R))
const rect = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
const deskNote = 'J06 desk (rev C WD 74): 35 solid laminated timber QLD Spotted Gum, clear matt lacquer, 2mm arris edges, made by hand, stiffeners under. Full depth 960 to the wall / window (rev C 950, NO trough) - back edge detail measured on site. Top 750 FFL, 683 clear under the 32 recessed solid timber trim (set back from the front edge, hides the supports). Cable slot 250 x 80 at 920 from each end, at the back. Lux Echo Trio 3 x GPO (ETIA1A1A1T10DBK) recessed at the centre - cut-out to the maker\'s template. Cable baskets 650 x 100 under (CMS Electra). Steel outriggers + desk supports BY OTHERS. '
const tupd = {
  'Desk A': { P: rect(0, 0, 2248, 960), edges: [true, true, false, true], cut: [rect(920, 25, 1170, 105)], notes: deskNote + 'Left half: W17 wall to the JOIN at 2248 (centre for now - to line up with the outrigger, position from the next site visit).' },
  'Desk B': { P: rect(2248, 0, 4496, 960), edges: [true, true, false, true], cut: [rect(4191 - 920 - 250, 25, 4191 - 920, 105)], notes: deskNote + 'Right half: JOIN at 2248 to the J07 wall, runs under the J07 left cupboard (TC-02, no bottom).' },
  'Bench': { notes: 'J07 bench (rev C WD 75): 35 solid timber QLD Spotted Gum, clear matt lacquer, 2mm arris edges, made by hand. 310 deep (5 over the doors), 750 FFL, lines up with the J06 desk. Butts the desk front edge and TC-03.' },
}
const trows = tops.map(t => {
  const u = tupd[t.label]; const row = { height_mm: CARC, notes: u.notes }
  if (u.P) Object.assign(row, { polygon: u.P, segments: u.P.map((p0, i) => ({ type: 'line', p0, p1: u.P[(i + 1) % 4], edge: { wall: u.edges[i] } })), edge_tags: u.edges.map((w, i) => ({ type: w ? 'wall' : 'exposed', edge_index: i })), cutout_polygons: u.cut })
  console.log('TOP', t.label, JSON.stringify(row).slice(0, 300)); return [t.id, row]
})
const ops = chk('ops', await sb.from('part_operations').select('id,operation_type,pos_x,pos_y,size_dx,size_dy').eq('source_cabinet_id', cabs['WC-02'].id))
console.log('WC-02 ops to remove (LED route):', JSON.stringify(ops))
if (!GO) process.exit(0)

for (const [l, u] of Object.entries(upd)) chk(l, await sb.from('cabinet_instances').update(u).eq('id', cabs[l].id))
for (const [id, row] of trows) chk('top', await sb.from('benchtop_instances').update(row).eq('id', id))
for (const o of ops.filter(o => o.operation_type === 'route')) chk('op', await sb.from('part_operations').delete().eq('id', o.id))

const puppeteer = (await import('puppeteer-core')).default
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run'], defaultViewport: { width: 1600, height: 1000 }, protocolTimeout: 300000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  page.on('dialog', d => { console.log('DIALOG', d.message()); d.dismiss() }); page.on('pageerror', e => console.log('PAGEERR', e.message))
  const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'networkidle2', timeout: 180000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 180000 }); await sleep(4000) }
  const api = async (fn, ...a) => { const r = await page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message); await sleep(2500); return r }
  await open()
  for (const l of Object.keys(upd)) console.log('resolve', l, JSON.stringify(await api('updateCabinet', l, { dz: Number(upd[l].dz ?? cabs[l].dz) })).slice(0, 160))
  // pulls 770-1220 AFF + TC-02 hinges
  for (const label of ['TC-02', 'TC-03']) {
    const cab = chk('c', await sb.from('cabinet_instances').select('*').eq('id', cabs[label].id).single())
    const fz = chk('fz', await sb.from('face_zones').select('col_index,y,dy').eq('cabinet_instance_id', cab.id))
    const zones = cab.face_grid.zones.map(z => {
      const f = fz.find(q => q.col_index === z.col_index)
      const out = { ...z, handle_inset: Math.round((Number(cab.pos_z) + Number(f.y) + Number(f.dy) - 1220) * 10) / 10 }
      if (label === 'TC-02') out.hinges = [100, 850, Math.round(Number(f.dy) - 100)]
      return out
    })
    console.log(label, 'pos_z', cab.pos_z, 'dy', cab.dy, JSON.stringify(zones.map(z => [z.handle_inset, z.hinges])))
    chk('fg', await sb.from('cabinet_instances').update({ face_grid: { ...cab.face_grid, zones } }).eq('id', cab.id))
  }
  await open()
  for (const l of ['TC-02', 'TC-03']) console.log('resolve', l, JSON.stringify(await api('updateCabinet', l, { dz: 286 })).slice(0, 160))
  await open()
  for (const ci of await api('getIssues')) for (const e of [...ci.errors, ...ci.warnings]) console.log('  !', ci.label, e.code, e.message)
  if (SHOT) {
    const click = (t) => page.evaluate(t => { const b = [...document.querySelectorAll('button')].filter(e => e.textContent.trim() === t && e.offsetParent); b[0]?.click(); return b.length }, t)
    await page.screenshot({ path: SHOT + 'plan.png' })
    await click('Elevation'); await sleep(4000)
    await page.evaluate(() => { const b = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && e.textContent.trim() === 'Wall 3' && e.offsetParent); b[0]?.click() }); await sleep(4000)
    await page.screenshot({ path: SHOT + 'elev3.png' })
    await page.evaluate(() => { const b = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && e.textContent.trim() === 'Wall 2' && e.offsetParent); b[0]?.click() }); await sleep(4000)
    await page.screenshot({ path: SHOT + 'elev2.png' })
    await click('3D'); await sleep(9000); await click('Reset view'); await sleep(4000); await page.screenshot({ path: SHOT + '3d.png' })
  }
} finally { await browser.close() }
for (const c of chk('after', await sb.from('cabinet_instances').select('label,pos_x,pos_y,pos_z,dx,dy,dz').eq('room_id', R).order('label'))) console.log(JSON.stringify(c))
for (const p of chk('i', await sb.from('internal_parts').select('part_type,sort_order,x,y,z,dx,dy,dz').eq('cabinet_instance_id', cabs['WC-01'].id).order('sort_order'))) console.log('  int', JSON.stringify(p))
