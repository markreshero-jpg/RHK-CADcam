// RHK6618 Walk-in Pantry + Laundry, after draw-plan (2026-12-03). Modes: lau | pan | kit | state <room>
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (what, r) => { if (r.error) throw new Error(what + ': ' + r.error.message); return r.data }
const ROOMS = { kit: '66e9897a-2062-49c7-9de7-8e57dac99923', pan: '50f3fe9d-3c36-4ad7-8c35-0f882bad9251', lau: '5198d00a-090a-4719-8c41-c8638ca62010' }
const OAK = 'c1fc0bd9-89c2-4146-a4f4-51063bd3880a'
const mode = process.argv[2] ?? 'state'
const R = ROOMS[mode === 'state' ? process.argv[3] : mode === 'lau2' ? 'lau' : mode]
const cabsNow = async () => chk('cabs', await sb.from('cabinet_instances').select('*').eq('room_id', R))
const byLabel = async l => { const c = (await cabsNow()).find(c => c.label === l); if (!c) throw new Error('no ' + l); return c }
const upd = async (label, patch) => { const c = await byLabel(label); chk(label, await sb.from('cabinet_instances').update(patch).eq('id', c.id)); return c }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
page.on('dialog', d => { console.log('dialog', d.message()); d.dismiss() })
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 120000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(90000).then(() => 'TIMEOUT')]); await sleep(1500); return r }
const U = async (label, patch) => console.log(label, JSON.stringify(await api('updateCabinet', label, patch)))
const reres = async labels => { for (const l of labels) { const c = await byLabel(l); await U(l, { dz: c.dz }) } }
const placeNew = async (p, patch, note) => {
  const before = new Set((await cabsNow()).map(c => c.id))
  console.log(JSON.stringify(await api('placeCabinet', p))); await sleep(2500)
  const c = (await cabsNow()).find(c => !before.has(c.id)); if (!c) throw new Error('not placed ' + JSON.stringify(p))
  chk('patch', await sb.from('cabinet_instances').update({ ...patch(c), notes: note }).eq('id', c.id))
  await open(); await U(c.label, { dz: patch(c).dz ?? c.dz }); return c.label
}
const join = async labels => { for (const l of labels) { console.log('join', l, JSON.stringify(await api('joinKicks', l))); await sleep(3000); await open() } }
try {
  if (mode === 'lau') {
    for (const l of ['BC-01', 'BC-02', 'TC-04']) await upd(l, { dx: 16.5 })
    const bsk = await byLabel('BC-03'); const fg = structuredClone(bsk.face_grid); for (const z of fg.zones) if (z.face_type === 'door') z.hinges = [100, 646]
    await upd('BC-03', { face_grid: fg })
    const adj = n => Array.from({ length: n }, () => ({ type: 'adj_shelf', y_locked: false }))
    const tree = { type: 'hsplit', children: [
      { size: 755, section: { type: 'open', fittings: adj(2) }, separator: 'fixed_shelf' },
      { size: 684, section: { type: 'open', fittings: adj(1) }, separator: 'fixed_shelf' },
      { section: { type: 'open', fittings: adj(1) } }] }
    for (const l of ['TC-01', 'TC-02', 'TC-03']) await upd(l, { internal_grid: { tree } })
    await upd('WC-01', { material_overrides: { exposed: OAK } })
    await open()
    await reres(['BC-01', 'BC-02', 'TC-04', 'BC-03', 'TC-01', 'TC-02', 'TC-03', 'WC-01'])
    await join(['BC-03', 'BC-05', 'BC-08', 'TC-01'])
    for (const run of [['WC-02', 'WC-03', 'WC-04'], ['WC-07']]) {
      const before = new Set((await cabsNow()).map(c => c.id))
      console.log('under', JSON.stringify(await api('addUnderPanel', run))); await sleep(3500)
      const wup = (await cabsNow()).find(c => !before.has(c.id)); if (!wup) { console.log('NO WUP', run); continue }
      await open(); await U(wup.label, { dz: 330 })
      await upd(wup.label, { notes: 'Under panel under the overheads, set back 20 for finger grab (doors hang past it, no handles)' })
    }
  }
  if (mode === 'lau2') {
    // linen door joins: 880 and 1600 AFFL (the top join lines up with the overhead undersides), fixed shelf centred on each
    page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 300)))
    page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)) })
    for (const l of ['TC-01', 'TC-02', 'TC-03']) {
      const c = await byLabel(l); const fg = structuredClone(c.face_grid), ig = structuredClone(c.internal_grid)
      fg.rows.find(r => r.row_index === 1).height = 720; ig.tree.children[1].size = 704
      await upd(l, { face_grid: fg, internal_grid: ig })
    }
    await open(); await reres(['TC-01', 'TC-02', 'TC-03'])
  }
  if (mode === 'pan') {
    await open()
    const FS = { stop: 30, build: 'double', cleat: true, strip_w: 90, tape_id: null, radius_l: 0, radius_r: 0, rebate_h: 10, seen_left: false, seen_right: false, rebate_depth: 30, strip_spacing: 600 }
    for (const z of [1250, 1600, 1950]) {
      console.log(await placeNew({ def: 'FLSHLF', wall: 'Wall 2', offset: 0, dx: 1450 }, () => ({ pos_z: z, dy: 36, dz: 350, float_shelf: FS }),
        'Floating shelf 36 Natural Oak (2 x 18), wall to wall. LED extrusion routed in the underside 18.5 x 9, 60 back from the front - NOT machined yet, extrusion only by RHK (no lights / power supply)'))
      console.log(await placeNew({ def: 'FLSHLF', wall: 'Wall 3', offset: 350, dx: 1350 }, () => ({ pos_z: z, dy: 36, dz: 350, float_shelf: { ...FS, seen_left: true } }),
        'Floating shelf 36 Natural Oak (2 x 18), butts the north shelf. LED extrusion routed in the underside 18.5 x 9, 60 back from the front - NOT machined yet, extrusion only by RHK (no lights / power supply)'))
    }
    // 36 oak top = 2 layers of 18 Ravine Natural Oak per run (panels at their own height)
    for (const [i, z] of [864, 882].entries()) {
      console.log(await placeNew({ def: 'WUP', wall: 'Wall 2', offset: 0, dx: 1450 }, c => ({ pos_z: z, dy: 18, dz: 500, rule_overrides: { ...(c.rule_overrides ?? {}), UNDER_PANEL: true } }),
        `36 Natural Oak benchtop, layer ${i + 1} of 2 (2 x 18 glued, edge after). North run 1450 x 500, wall to wall`))
      console.log(await placeNew({ def: 'WUP', wall: 'Wall 3', offset: 500, dx: 1200 }, c => ({ pos_z: z, dy: 18, dz: 500, rule_overrides: { ...(c.rule_overrides ?? {}), UNDER_PANEL: true } }),
        `36 Natural Oak benchtop, layer ${i + 1} of 2 (2 x 18 glued, edge after). East run 1200 x 500, butt joint to the north run`))
    }
    await join(['BC-02', 'BC-04'])
  }
  if (mode === 'kit') {
    // Set Back SQ Edge on the whole job: overhead doors get no finger pull (shop rule) - under panels are already there
    const cabs = await cabsNow()
    for (const c of cabs) if (c.assembly_class === 'wall' && c.face_grid?.zones?.some(z => z.face_type === 'door' && !z.handle_id)) {
      const fg = structuredClone(c.face_grid); for (const z of fg.zones) if (z.face_type === 'door' && !z.handle_id) z.handle_id = 'none'
      chk(c.label, await sb.from('cabinet_instances').update({ face_grid: fg }).eq('id', c.id)); console.log(c.label, 'overhead doors: handle none')
    }
    await open()
    await reres(cabs.filter(c => !c.is_kick_assembly && c.face_grid?.zones?.length).map(c => c.label))
  }
  await open()
  const st = await api('getState')
  for (const c of st.cabinets.sort((a, b) => a.wall.localeCompare(b.wall) || a.offset - b.offset)) console.log(c.label, '|', c.wall, '|', c.offset, c.dx, c.dy, c.dz)
  const iss = await api('getIssues')
  console.log('issues', JSON.stringify(Array.isArray(iss) ? iss.filter(i => i.errors?.length || i.warnings?.length).map(i => [i.label, ...i.errors.map(e => 'E ' + e.message), ...i.warnings.map(e => 'W ' + e.message)]) : iss).slice(0, 4000))
} finally { await browser.close() }
