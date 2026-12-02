// RHK6571 Splashbacks room: 3 loose splashback panels, 3mm White composite, GPO cut-outs (Mark's sketches 2026-12-02).
// Flat WUP carriers on Wall 2 (bottom edge = front, top edge at the wall), cut-out dims are to the CENTRE.
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (w, r) => { if (r.error) throw new Error(w + ': ' + r.error.message); return r.data }
const R = 'b53876eb-134e-4c57-abcc-d7322cb53eca', sleep = ms => new Promise(r => setTimeout(r, ms))
const GW = 95, GH = 55   // GPO cut-out size - TBC with Mark
const PIECES = [
  { n: 1, offset: 100,  L: 2448, H: 596, gpo: [['left', 165], ['right', 220]] },
  { n: 2, offset: 2698, L: 1400, H: 596, gpo: [] },
  { n: 3, offset: 4248, L: 2445, H: 590, gpo: [['left', 480], ['right', 480]] },
]
// material
const NAME = 'Composite Panel 3mm – White'
let mat = chk('mq', await sb.from('materials').select('id').eq('name', NAME))[0]
if (!mat) {
  const src = chk('src', await sb.from('materials').select('*').eq('id', '9e6a1484-69e6-4f19-9365-93952a1f52a7').single())
  const { id, created_at, updated_at, ...rest } = src
  mat = chk('mi', await sb.from('materials').insert({ ...rest, name: NAME, finish: 'White', sheet_dx: 3050, sheet_dy: 1220, face_colour: '#f4f4f2', back_colour: '#f4f4f2', edge_colour: '#c8c8c8',
    notes: 'White composite panel 3mm (splashbacks, RHK6571, 2026-12-02). Sheet size 3050 x 1220 + tool 8mm Downshear (T110) copied from MDF 3mm - both TBC with Mark.' }).select('id').single())
  console.log('material added', mat.id)
}
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 600000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); await page.setViewport({ width: 1800, height: 1000, deviceScaleFactor: 2 })
page.on('dialog', d => { console.log('dialog', d.message()); d.dismiss() })
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(90000).then(() => 'TIMEOUT')]); await sleep(1500); return r }
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 300000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 300000 }); await sleep(5000) }
try {
  await open()
  let cabs = chk('c', await sb.from('cabinet_instances').select('id,label,dx').eq('room_id', R))
  if (!cabs.length) {
    const w2 = chk('w', await sb.from('walls').select('id').eq('room_id', R).eq('name', 'Wall 2').single())
    for (const p of PIECES) console.log('place', p.n, JSON.stringify(await api('placeCabinet', { def: 'WUP', wall: w2.id, offset: p.offset, dx: p.L })).slice(0, 200))
    await sleep(3000)
    cabs = chk('c', await sb.from('cabinet_instances').select('id,label,dx').eq('room_id', R))
  }
  for (const p of PIECES) {
    const c = cabs.find(c => Math.abs(c.dx - p.L) < 1); if (!c) throw new Error('no cabinet for piece ' + p.n)
    const parts = chk('p', await sb.from('cabinet_custom_parts').select('*').eq('cabinet_instance_id', c.id))
    if (parts.length !== 1) throw new Error(c.label + ' parts ' + parts.length)
    if (process.argv[2] === 'dump') console.log(JSON.stringify(parts[0]))
    const name = `Splashback ${p.n} - ${p.L} x ${p.H} x 3 White composite`
    const cut = p.gpo.map(([from, off], i) => ({ id: 'gpo' + (i + 1), kind: 'hole', shape: 'rect', w: GW, d: GH, radius: 0, x: { from, off: off - GW / 2 }, y: { from: 'front', off: 153 - GH / 2 }, depth: null, source: 'user' }))
    chk('part', await sb.from('cabinet_custom_parts').update({ name, expressions: { ...(parts[0].expressions ?? {}), dz: '3' }, dz: 3, material_id: mat.id, material_override_id: mat.id, grain_across: false,
      edge_top: false, edge_bottom: false, edge_left: false, edge_right: false, part_cutouts: cut }).eq('id', parts[0].id))
    chk('cab', await sb.from('cabinet_instances').update({ notes: `SPLASHBACK ${p.n} - ${p.L} x ${p.H} x 3mm White composite${p.gpo.length ? `. ${p.gpo.length} GPO cut-outs ${GW} x ${GH} (size TBC): centres ${p.gpo.map(([f, o]) => `${o} from the ${f} end`).join(', ')}, 153 up from the bottom edge` : ', no cut-outs'}. Drawn flat: bottom edge to the front.`, pos_z: 900 }).eq('id', c.id))
    p.label = c.label
  }
  await open()
  for (const p of PIECES) console.log(p.label, JSON.stringify(await api('updateCabinet', p.label, { dz: p.H })).slice(0, 120))
  await sleep(3000)
  for (const p of PIECES) {
    const rp = await api('getResolved', p.label)
    console.log(p.label, JSON.stringify((rp.custom_parts ?? []).map(q => ({ name: q.name, DX: q.DX, DY: q.DY, DZ: q.DZ, mat: q.material_id?.slice(0, 8), edges: [q.edge_top, q.edge_bottom, q.edge_left, q.edge_right], cutouts: q.cutouts }))))
  }
  const issues = await api('getIssues'); for (const ci of issues ?? []) for (const e of [...ci.errors, ...ci.warnings]) console.log('  ISSUE', ci.label, e.code, e.message)
  const st = await api('getState'); for (const c of st.cabinets) console.log(c.label, c.wall, c.offset, c.dx, c.dy, c.dz, c.pos_z)
  if (process.argv[3]) await page.screenshot({ path: process.argv[3] })
} finally { await browser.close() }
process.exit(0)
