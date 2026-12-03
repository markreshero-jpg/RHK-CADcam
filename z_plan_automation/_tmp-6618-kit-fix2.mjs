// RHK6618 Kitchen fix-up 2 (2026-12-03): geometry in place. Finger-pull depths (575 / 625), 16.5 panels,
// 40 + 56.5 corner filler pair with equal drawer pairs, fridge panel + overhead, island (boxed to 1000), oven tower kit.
// Modes: geo | kit | faces | under | kick | state
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (what, r) => { if (r.error) throw new Error(what + ': ' + r.error.message); return r.data }
const R = '66e9897a-2062-49c7-9de7-8e57dac99923'
const mode = process.argv[2] ?? 'state'
const cabsNow = async () => chk('cabs', await sb.from('cabinet_instances').select('*').eq('room_id', R))
const byLabel = async l => { const c = (await cabsNow()).find(c => c.label === l); if (!c) throw new Error('no ' + l); return c }
const upd = async (label, patch) => { const c = await byLabel(label); chk(label, await sb.from('cabinet_instances').update(patch).eq('id', c.id)); return c }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 300000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
page.on('dialog', d => { console.log('dialog', d.message()); d.dismiss() })
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 120000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(1500); return r }
const U = async (label, patch) => console.log(label, JSON.stringify(await api('updateCabinet', label, patch)))
const reres = async labels => { for (const l of labels) { const c = await byLabel(l); await U(l, { dz: c.dz }) } }
try {
  if (mode === 'geo') {
    // the two loose oven-tower panels go: the WOT kit brings its own
    for (const l of ['TC-03', 'TC-04']) { const c = (await cabsNow()).find(c => c.label === l); if (c) { chk('del ' + l, await sb.from('cabinet_instances').delete().eq('id', c.id)); console.log('deleted', l) } }
    await open()
    // Wall 1: bases 1251-2567 (2 x 658), filler A 40 to Wall 2's front line (625 + 16 + 2 = 643 -> 2607)
    await U('BC-01', { offset: 1251, dx: 658, dz: 575 })
    await U('BC-02', { offset: 1909, dx: 658, dz: 575 })
    await U('BC-03', { offset: 2567, dx: 40, dz: 575 })
    await U('WC-01', { offset: 1251, dx: 330 })
    await U('WC-02', { offset: 1581, dx: 660 })
    await U('WC-03', { offset: 2241, dx: 659 })
    // Wall 2: filler B 56.5 from Wall 1's carcass line (575), bases 2 x 882 to the fridge panel at 2395.5
    await U('BC-04', { offset: 575, dx: 56.5, dz: 625 })
    await U('BC-05', { offset: 631.5, dx: 882, dz: 625 })
    await U('BC-06', { offset: 1513.5, dx: 882, dz: 625 })
    await U('TC-05', { offset: 2395.5, dx: 16.5, dz: 632 })      // panel 650 deep = the fridge nib
    await U('WC-06', { offset: 1031, dx: 682 })
    await U('WC-07', { offset: 1713, dx: 682.5 })
    // Island (offsets from the east end): 16.5 | bin 400 | D/W 600 | sink 500 | drawers 467 | 16.5 = 2000
    await U('BC-07', { offset: 0, dx: 16.5, dz: 575 })
    await U('BC-08', { offset: 16.5, dx: 400, dz: 575 })
    await U('BC-09', { offset: 1016.5, dx: 500, dz: 575 })
    await U('BC-10', { offset: 1516.5, dx: 467, dz: 575 })
    await U('BC-11', { offset: 1983.5, dx: 16.5, dz: 575 })
    // fridge overhead: 450 deep, 182 off the wall so its door lines up with the 650 panel; the 18 filler with it
    await upd('WC-08', { pos_y: 182, dz: 450 }); await upd('WC-09', { pos_y: 182, dz: 450 })
    // island: end panels run on 380 past the cabinet backs to the back panels; back panels at the 1000 line less the 20 overhang
    for (const l of ['BC-07', 'BC-11']) {
      const c = await byLabel(l)
      chk('ep', await sb.from('cabinet_custom_parts').update({ expressions: { z: '-380', dx: 'cab.d + t.door + 2 + 380', dy: 'cab.h', dz: 't.exposed' } }).eq('cabinet_instance_id', c.id).eq('name', 'Applied Panel'))
      chk('ep note', await sb.from('cabinet_instances').update({ notes: 'Island end panel: full 973 deep, from the drawer fronts to the back panels (island boxed to 1000)' }).eq('id', c.id))
    }
    const X = { 'BC-15': 1566.5, 'BC-14': 2058.25, 'BC-13': 2550, 'BC-12': 3041.75 }
    for (const [l, x] of Object.entries(X)) await upd(l, { pos_x: x, pos_y: 3213.5, dx: 491.75, notes: 'Fixed island back panel at the back edge (3230 line, 20 under the top), 380 behind the cabinet backs - void framing + back kick to detail' })
    await open()
    await reres(['WC-08', 'WC-09', 'BC-07', 'BC-11', 'BC-12', 'BC-13', 'BC-14', 'BC-15', 'BC-04', 'WC-07', 'TC-05'])
  }

  if (mode === 'kit') {
    await open()
    const before = new Set((await cabsNow()).map(c => c.id))
    console.log('kit', JSON.stringify(await api('placeCabinet', { def: 'WOT', wall: 'Wall 1', offset: 618 })))
    await sleep(5000)
    const kit = (await cabsNow()).filter(c => !before.has(c.id)).sort((a, b) => a.created_at.localeCompare(b.created_at))
    const defs = chk('defs', await sb.from('cabinet_definitions').select('id,name').in('id', kit.map(c => c.cabinet_definition_id)))
    const nameOf = c => defs.find(d => d.id === c.cabinet_definition_id)?.name
    console.log('kit members', kit.map(c => `${c.label} ${nameOf(c)} ${c.dx}x${c.dy}x${c.dz} @${c.pos_x},${c.pos_y} z${c.pos_z}`).join(' | '))
    fs.writeFileSync('z_plan_automation/_tmp-6618-kit-ids.json', JSON.stringify(kit.map(c => ({ id: c.id, label: c.label, def: nameOf(c) }))))
  }

  if (mode === 'kit2') {
    // tower as drawn (E1): tray drawer 100-490, microwave niche 490-900, oven 900-1500, cupboard 1500-2300
    const ids = JSON.parse(fs.readFileSync('z_plan_automation/_tmp-6618-kit-ids.json', 'utf8'))
    const dr = ids.find(k => k.def === 'D2-LL'), core = ids.find(k => k.def === 'WOT'), up = ids.find(k => k.def === 'W2D')
    chk('dr', await sb.from('cabinet_instances').update({ dy: 490,
      face_grid: { cols: [{ col_index: 0, width_locked: false }], rows: [{ row_index: 0, height_locked: false }], zones: [{ col_index: 0, row_index: 0, face_type: 'drawer_face', hinge_side: 'left' }] },
      notes: 'Oven tower: one tray drawer, 100-490' }).eq('id', dr.id))
    chk('core', await sb.from('cabinet_instances').update({ pos_z: 490, dy: 1010,
      notes: 'Oven tower core: open microwave niche 490-900 (393.5 clear), wall oven 900-1500 on cleats (600 niche, generic 600 oven). MODELS TBC - check niche sizes' }).eq('id', core.id))
    const parts = chk('core parts', await sb.from('cabinet_custom_parts').select('*').eq('cabinet_instance_id', core.id))
    console.log(JSON.stringify(parts.map(p => [p.name, p.orientation, p.x, p.y, p.z, p.dx, p.dy, p.dz, p.expressions])))
    for (const p of parts) {
      const ex = { ...(p.expressions ?? {}) }
      if (/Oven Cleat/.test(p.name)) { delete ex.y; chk(p.name, await sb.from('cabinet_custom_parts').update({ y: 410, expressions: ex }).eq('id', p.id)) }
      else if (/Microwave Shelf/.test(p.name)) { delete ex.y; chk(p.name, await sb.from('cabinet_custom_parts').update({ y: 393.5, name: 'Microwave Niche Top', expressions: ex }).eq('id', p.id)) }
      else if (/Back Panel/.test(p.name)) { delete ex.y; chk(p.name, await sb.from('cabinet_custom_parts').update({ y: 0, dy: 393.5, expressions: { ...ex, dy: '393.5' } }).eq('id', p.id)) }
    }
    chk('up', await sb.from('cabinet_instances').update({ dy: 800, notes: 'Cupboard over the wall oven, 1500-2300 (colour board, not oak)' }).eq('id', up.id))
    await open()
    for (const k of [dr, core, up]) { const c = (await cabsNow()).find(c => c.id === k.id); await U(c.label, { dz: c.dz }) }
  }

  if (mode === 'reres') {
    const WHITE_BOARD = 'fcfa8ede-490a-4dfc-bee9-42923d1e9c0f'
    const up = await byLabel('WC-10')
    chk('up col', await sb.from('cabinet_instances').update({ material_overrides: { ...(up.material_overrides ?? {}), door_face: WHITE_BOARD, exposed: WHITE_BOARD } }).eq('id', up.id))
    await open()
    await reres(['BC-16', 'TC-08', 'WC-10', 'TC-02', 'WC-08', 'WC-09', 'BC-09'])
  }
  if (mode === 'kick') {
    await open()
    for (const l of ['TC-02', 'BC-01', 'BC-05', 'BC-09']) { console.log('join', l, JSON.stringify(await api('joinKicks', l))); await sleep(3000); await open() }
    const cabs = await cabsNow()
    const runs = cabs.filter(c => c.is_kick_assembly)
    console.log('kick assemblies', JSON.stringify(runs.map(r => [r.label, r.pos_x, r.pos_y, r.dx, r.dz, cabs.filter(c => c.kick_run_id === r.kick_run_id && !c.is_kick_assembly).map(c => c.label).join('+')])))
    // D/W opening: mitred kick returns each side (bin = low-offset side of the opening -> its right; sink run -> its left)
    const bin = cabs.find(c => c.label === 'BC-08')
    chk('bin', await sb.from('cabinet_instances').update({ rule_overrides: { ...(bin.rule_overrides ?? {}), TOERETR: true } }).eq('id', bin.id))
    const sink = cabs.find(c => c.label === 'BC-09'), k = runs.find(r => r.kick_run_id && r.kick_run_id === sink.kick_run_id)
    if (k) { chk('k', await sb.from('cabinet_instances').update({ rule_overrides: { ...(k.rule_overrides ?? {}), TOERETL: true } }).eq('id', k.id)); console.log(k.label, 'TOERETL') } else console.log('NO island kick run')
    await open()
    await reres(['BC-08', ...(k ? [k.label] : [])])
  }
  if (mode === 'dw') {
    await open()
    const before = new Set((await cabsNow()).map(c => c.id))
    console.log(JSON.stringify(await api('placeCabinet', { def: 'B1D', wall: 'Island 1', offset: 416.5, dx: 600 })))
    await sleep(4000)
    const dw = (await cabsNow()).find(c => !before.has(c.id))
    console.log('dw', dw.label, dw.pos_x, dw.pos_y, dw.dx, dw.dy, dw.dz, dw.pos_z, dw.has_toekick, dw.kick_run_id)
    chk('dw', await sb.from('cabinet_instances').update({ has_carcass: false, has_internal: false, has_toekick: false, pos_z: 100, dy: 780, dz: 575, kick_run_id: null,
      face_grid: { cols: [{ col_index: 0, width_locked: false }], rows: [{ row_index: 0, height_locked: false }], zones: [{ col_index: 0, row_index: 0, face_type: 'door', hinge_side: 'bottom', hinges: [] }] },
      notes: 'INTEGRATED D/W door panel only (fixed to the dishwasher). Model TBC - check the door size against the appliance' }).eq('id', dw.id))
    await open(); await U(dw.label, { dz: 575 })
  }
  if (mode === 'under') {
    await open()
    for (const run of [['WC-01', 'WC-02', 'WC-03'], ['WC-05', 'WC-06', 'WC-07']]) {
      const before = new Set((await cabsNow()).map(c => c.id))
      console.log('under', JSON.stringify(await api('addUnderPanel', run))); await sleep(3500)
      const wup = (await cabsNow()).find(c => !before.has(c.id))
      if (!wup) { console.log('NO WUP for', run); continue }
      await open(); await U(wup.label, { dz: 330 })
      await upd(wup.label, { notes: 'Under panel under the overheads, set back 20 for finger grab (doors hang past it, no handles)' })
    }
  }
  if (mode === 'fx') {
    await open()
    const st0 = await api('getState')
    console.log(JSON.stringify(st0.fixtures))
    const ct = st0.fixtures.find(f => /cooktop/i.test(f.name)), ov = st0.fixtures.find(f => /oven/i.test(f.name))
    // cooktop centred on the drawer joint (offset 1909 -> room y 1341), 45 in from the bench front (600 - 510) / 2
    console.log('cooktop', JSON.stringify(await api('updateFixture', ct.id, { x: 45, y: 1341 + 450 })))
    if (ov) console.log('oven', JSON.stringify(await api('updateFixture', ov.id, { z: 900 })))
  }
  if (mode === 'hinge') {
    const c = await byLabel('TC-02'); const fg = structuredClone(c.face_grid)
    const z = fg.zones.find(z => z.row_index === 1); z.hinges = JSON.parse(process.argv[3])
    chk('fg', await sb.from('cabinet_instances').update({ face_grid: fg }).eq('id', c.id))
    await open(); await U('TC-02', { dz: c.dz })
  }

  await open()
  const st = await api('getState')
  for (const c of st.cabinets.sort((a, b) => (a.wall + a.offset).localeCompare(b.wall + b.offset) || a.offset - b.offset)) console.log(c.label, '|', c.wall, '|', c.offset, c.dx, c.dy, c.dz, c.class ?? '')
  console.log('fixtures', JSON.stringify(st.fixtures?.map(f => [f.name?.slice(0, 22), f.x, f.y, f.cabinet, f.clash])))
  const iss = await api('getIssues')
  console.log('issues', JSON.stringify(Array.isArray(iss) ? iss.filter(i => i.errors?.length || i.warnings?.length) : iss).slice(0, 3000))
  await page.setViewport({ width: 1600, height: 1000 })
  await sleep(1500); await page.screenshot({ path: 'C:/Users/mark/AppData/Local/Temp/claude/s/988426929923/scratchpad/6618-plan.png' })
} finally { await browser.close() }
