// RHK6478 Kitchen (Mark 2026-12-02): box-out carcasses behind the island seating-side back panel BC-14.
// On Wall 5 (island), BACK side, between the cabinet backs (y 2400) and the back face of BC-14 (y 2832): 432 deep,
// floor to 900 (BC-14 height), offset 780-3140 (BC-14's 2360) = 4 x 590. Carcass only: no fronts, no kick, no shelves.
// Board: new library material "HMR Packer 16.5mm" = a copy of Whiteboard 16.5mm with a green face.
// Run: node z_plan_automation/_tmp-6478-kit-boxout.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', W5 = 'c6531864-e0a3-45a8-a8f3-d5218464da86', WB = 'd081b2a1-38a8-472c-a415-f179699a1347'
const NAME = 'HMR Packer 16.5mm', GREEN = '#4f9d69'
const N = 4, START = 780, LEN = 2360, D = 432, H = 900, W = LEN / N
const b14 = chk('b14', await sb.from('cabinet_instances').select('pos_x,pos_y,dx,dy,dz').eq('room_id', R).eq('label', 'BC-14').single())
console.log('BC-14', JSON.stringify(b14), '-> boxes', N, 'x', W, 'x', H, 'x', D)
if (Number(b14.dx) !== LEN || Number(b14.pos_y) !== 2400 + D || Number(b14.dy) !== H || Number(b14.pos_x) !== 4430 - START) { console.log('BC-14 not as expected - stop'); process.exit(1) }
if (process.argv[2] !== 'go') process.exit(0)

// material
let mat = chk('m', await sb.from('materials').select('id,name').eq('name', NAME))[0]
if (!mat) {
  const { id, created_at, updated_at, ...wb } = chk('wb', await sb.from('materials').select('*').eq('id', WB).single())
  mat = chk('ins', await sb.from('materials').insert({ ...wb, name: NAME, finish: 'Green', face_colour: GREEN, back_colour: GREEN, notes: 'HMR packer board (green). Settings copied from Whiteboard 16.5mm' }).select('id,name').single())
  console.log('material created', mat.id)
} else console.log('material exists', mat.id)

const cabsNow = async () => chk('cabs', await sb.from('cabinet_instances').select('id,label,notes').eq('room_id', R))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
const made = []
try {
  for (let i = 0; i < N; i++) {
    const tag = `BC-14 box-out ${i + 1} of ${N}`
    let c = (await cabsNow()).find(x => (x.notes ?? '').startsWith(tag))
    if (!c) {
      await open()
      const before = new Set((await cabsNow()).map(x => x.id))
      const r = await api('placeCabinet', { def: 'B1D', wall: W5, offset: START + i * W, dx: W, back: true })
      if (typeof r === 'string') { console.log('place', i, r); process.exit(1) }
      await sleep(1500)
      c = (await cabsNow()).find(x => !before.has(x.id))
      if (!c) { console.log('placed cabinet not found', i); process.exit(1) }
      chk('upd', await sb.from('cabinet_instances').update({
        has_face: false, has_toekick: false, pos_z: 0, kick_run_id: null,
        material_overrides: { interior: mat.id, exposed: mat.id, back: mat.id, shelf: mat.id },
        internal_grid: { tree: { type: 'open', fittings: [] } },
        notes: `${tag}: carcass only (no fronts / kick / shelves) in 16.5 HMR packer, 432 deep from the island cabinet backs to the back face of BC-14, floor to 900. Supports the tiled back panel`,
      }).eq('id', c.id))
    }
    made.push(c); console.log('box', i + 1, c.label)
  }
  for (const c of made) {
    await open()
    const r = await api('updateCabinet', c.id, { dx: W, dy: H, dz: D })
    console.log(c.label, 'size', typeof r === 'string' ? r : 'ok')
  }
  await open()
  const st = await api('getState')
  for (const c of (st?.cabinets ?? []).filter(c => made.some(m => m.label === c.label) || ['BC-14', 'BC-15'].includes(c.label))) console.log('state', c.label, 'offset', c.offset, c.dx, c.dy, c.dz)
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
  // look at it
  await page.setViewport({ width: 1600, height: 1000 })
  await page.screenshot({ path: process.env.SHOT ?? 'boxout-plan.png' })
} finally { await browser.close() }
for (const c of chk('a', await sb.from('cabinet_instances').select('id,label,pos_x,pos_y,pos_z,rotation,dx,dy,dz,has_face,has_toekick,kick_run_id,material_overrides').in('id', made.map(m => m.id)).order('pos_x', { ascending: false }))) {
  console.log(c.label, `x ${c.pos_x} y ${c.pos_y} z ${c.pos_z} rot ${c.rotation}`, `${c.dx}x${c.dy}x${c.dz}`, 'face', c.has_face, 'kick', c.has_toekick, c.kick_run_id)
  for (const p of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,dz,material_id').eq('cabinet_instance_id', c.id))) console.log('   ', p.part_key, `${p.dx}x${p.dy}x${p.dz}`, p.material_id === mat.id ? 'HMR' : 'mat ' + p.material_id)
  const fz = chk('fz', await sb.from('face_zones').select('id').eq('cabinet_instance_id', c.id)); const ip = chk('ip', await sb.from('internal_parts').select('part_type').eq('cabinet_instance_id', c.id))
  console.log('    fronts', fz.length, 'internal', ip.map(p => p.part_type).join(',') || 'none')
}
process.exit(0)
