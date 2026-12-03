// RHK6339 J07 rev C step 2 (Mark 2026-12-04): 32 solid Spotted Gum nosing on every front edge of the open shelving WC-01
// (2 ends, 3 shelves, 6 divisions) + the front edge of the WC-02 top. Panels 32 short, front tape off, nosings = custom
// parts (hand made, No CNC), same as J04 WC-03. Usage: node ... [go] [shotPrefix]
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = '3bd26e44-cc9a-4c6f-bbae-a4fa0d59aeef', J04 = 'b2252689-fdc9-4fd7-be9a-f29853f0391e'
const GO = process.argv[2] === 'go', SHOT = process.argv[3]
const chk = (t, r) => { if (r.error) throw new Error(t + ': ' + r.error.message); return r.data }
const cab = async l => chk(l, await sb.from('cabinet_instances').select('*').eq('room_id', R).eq('label', l).single())
const wc1 = await cab('WC-01'), wc2 = await cab('WC-02')
const j4 = chk('j4', await sb.from('cabinet_instances').select('id').eq('room_id', J04).eq('label', 'WC-03').single())
const tmpl = chk('t', await sb.from('cabinet_custom_parts').select('*').eq('cabinet_instance_id', j4.id).ilike('name', '%shelf bottom%').single())
const has = chk('h', await sb.from('cabinet_custom_parts').select('id,name').in('cabinet_instance_id', [wc1.id, wc2.id]))
if (has.some(p => /nosing/i.test(p.name))) throw new Error('nosings already there')
const N = 32, FRONT = 305, none = { top: false, bottom: false, left: false, right: false }
const sides = chk('case', await sb.from('case_parts').select('part_key,x,y,dx,dy').eq('cabinet_instance_id', wc1.id)).filter(p => /_side$/.test(p.part_key))
const ints = chk('int', await sb.from('internal_parts').select('part_type,sort_order,x,y,z,dx,dy').eq('cabinet_instance_id', wc1.id))
const ppo = { ...wc1.part_pos_overrides }, eo = { ...wc1.edge_overrides }, rows = []
const { id: _i, created_at: _c, updated_at: _u, ...T } = tmpl
const nose = (cid, name, o) => rows.push({ ...T, cabinet_instance_id: cid, name: `Solid timber nosing 32 x 33 - ${name} (Spotted Gum Qld, hand made)`, dx: N, dz: 33, z: FRONT - N, sort_order: 10 + rows.length, ...o })
for (const s of sides) {
  ppo['case_' + s.part_key] = { ox: 0, oy: 0, oz: 0, ...ppo['case_' + s.part_key], sd: FRONT - N }
  eo['case_' + s.part_key] = none
  nose(wc1.id, s.part_key === 'left_side' ? 'left end' : 'right end', { orientation: 'side', x: s.x, y: 0, dy: Number(wc1.dy) })
}
for (const p of ints) {
  const k = `int_${p.part_type}_${p.sort_order}`
  ppo[k] = { ox: 0, oy: 0, oz: 0, ...ppo[k], sd: FRONT - N - p.z }
  eo[k] = none
  if (p.part_type === 'fixed_shelf') nose(wc1.id, `shelf ${p.sort_order + 1}`, { orientation: 'flat', x: p.x, y: p.y, dy: p.dy })
  else nose(wc1.id, `division ${p.sort_order + 1}`, { orientation: 'side', x: p.x, y: p.y, dy: p.dy })
}
nose(wc2.id, 'J07 top front edge', { orientation: 'flat', x: 0, y: 0, dy: Number(wc2.dx), sort_order: 1 })
console.log(JSON.stringify(ppo)); for (const r of rows) console.log(r.name, r.orientation, 'x', r.x, 'y', r.y, 'z', r.z, r.dx, r.dy, r.dz)
if (!GO) process.exit(0)
chk('u1', await sb.from('cabinet_instances').update({ part_pos_overrides: ppo, edge_overrides: eo }).eq('id', wc1.id))
chk('u2', await sb.from('cabinet_instances').update({ dz: FRONT - N, notes: wc2.notes.replace('flush with the door faces + open shelves (305,', 'flush with the door faces + open shelves (273 panel + 32 solid Spotted Gum nosing on the front edge = 305,') }).eq('id', wc2.id))
chk('u3', await sb.from('cabinet_custom_parts').update({ edge_top: false, edge_bottom: false, edge_left: false, edge_right: false }).eq('cabinet_instance_id', wc2.id).eq('name', 'Top'))
chk('ins', await sb.from('cabinet_custom_parts').insert(rows))
const puppeteer = (await import('puppeteer-core')).default
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run'], defaultViewport: { width: 1600, height: 1000 }, protocolTimeout: 300000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  page.on('dialog', d => d.dismiss()); page.on('pageerror', e => console.log('PAGEERR', e.message))
  const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'networkidle2', timeout: 180000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 180000 }); await sleep(4000) }
  const api = async (fn, ...a) => { const r = await page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message); await sleep(2500); return r }
  await open()
  console.log(JSON.stringify(await api('updateCabinet', 'WC-01', { dz: 305 })))
  console.log(JSON.stringify(await api('updateCabinet', 'WC-02', { dz: FRONT - N })))
  await open()
  for (const ci of await api('getIssues')) for (const e of [...ci.errors, ...ci.warnings]) console.log('  !', ci.label, e.code, e.message)
  if (SHOT) {
    const click = (t) => page.evaluate(t => { const b = [...document.querySelectorAll('button')].filter(e => e.textContent.trim() === t && e.offsetParent); b[0]?.click(); return b.length }, t)
    await page.screenshot({ path: SHOT + 'plan.png' })
    await click('3D'); await sleep(9000); await click('Reset view'); await sleep(4000); await page.screenshot({ path: SHOT + '3d.png' })
  }
} finally { await browser.close() }
for (const p of chk('c2', await sb.from('case_parts').select('part_key,x,y,z,dx,dy,dz,edge_band_top,edge_band_bottom,edge_band_left,edge_band_right').eq('cabinet_instance_id', wc1.id))) console.log(JSON.stringify(p))
for (const p of chk('i2', await sb.from('internal_parts').select('part_type,sort_order,x,y,z,dx,dy,edge_band_front').eq('cabinet_instance_id', wc1.id).order('sort_order'))) console.log(JSON.stringify(p))
for (const p of chk('p2', await sb.from('cabinet_custom_parts').select('name,x,y,z,dx,dy,dz').eq('cabinet_instance_id', wc2.id))) console.log(JSON.stringify(p))
