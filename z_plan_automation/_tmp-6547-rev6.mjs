// RHK6547 Laundry rev 6 (Mark 2026-12-02, Georgie's email 23/11): room 2190 -> 2185 (BC-02 982 -> 977),
// stone top drawn 620 -> 600 deep (flush with the doors / panels). Everything updated in place.
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (w, r) => { if (r.error) throw new Error(w + ': ' + r.error.message); return r.data }
const R = '20601f2b-4fa7-49c1-bfff-36d1d53ed308'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const L = 2185, D = 600

// 1. walls
const walls = chk('w', await sb.from('walls').select('id,name,length,pos_x').eq('room_id', R))
const W2 = walls.find(w => w.name === 'Wall 2'), W3 = walls.find(w => w.name === 'Wall 3')
chk('w2', await sb.from('walls').update({ length: L }).eq('id', W2.id))
chk('w3', await sb.from('walls').update({ pos_x: L }).eq('id', W3.id))

// 2. cabinets through the app
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 300000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
page.on('dialog', d => { console.log('dialog', d.message()); d.dismiss() })
page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 200)))
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 120000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(1500); return r }
try {
  await open()
  console.log('BC-02', JSON.stringify(await api('updateCabinet', 'BC-02', { dx: 977 })))
  console.log('BC-03', JSON.stringify(await api('updateCabinet', 'BC-03', { offset: 2167 })))
  console.log('KICK 1', JSON.stringify(await api('updateCabinet', 'KICK 1', { dx: 1495 })))
  console.log('WC-03', JSON.stringify(await api('updateCabinet', 'WC-03', { dx: 1495 })))
  // sink + tap stay centred on BC-02 (centre 1681 -> 1678.5)
  const st0 = await api('getState')
  for (const f of st0.fixtures ?? []) console.log('fx', f.kind, JSON.stringify(await api('updateFixture', f.id, { x: f.x - 2.5, y: f.y })))

  // 3. stone top 1495 x 600
  const pt = (x, y) => ({ x, y }), WALL = { wall: true }, EXP = { wall: false }
  const segs = [[pt(690, 0), WALL], [pt(L, 0), WALL], [pt(L, D), EXP], [pt(690, D), WALL]]
  chk('bt', await sb.from('benchtop_instances').update({ polygon: segs.map(s => s[0]),
    segments: segs.map((s, i) => ({ type: 'line', p0: s[0], p1: segs[(i + 1) % segs.length][0], edge: s[1] })),
    notes: '20 stone offcut BY OTHERS (Georgie). 1495 x 600, panel to wall. Sink cut-out by others.' }).eq('room_id', R))

  // 4. notes
  const cabs = chk('c', await sb.from('cabinet_instances').select('id,label,notes').eq('room_id', R))
  const id = l => cabs.find(c => c.label === l).id
  chk('n2', await sb.from('cabinet_instances').update({ notes: 'Sink cupboard (450 x 450 sink by others). 18 wall filler BC-03 to the right wall' }).eq('id', id('BC-02')))
  chk('n3', await sb.from('cabinet_instances').update({ notes: cabs.find(c => c.label === 'WC-03').notes.replace('1500 x 250', '1495 x 250') }).eq('id', id('WC-03')))

  // 5. CAD, in place
  const ann = chk('a', await sb.from('room_annotations').select('id,view,kind,geom,text').eq('room_id', R))
  let n = 0
  for (const a of ann) {
    const u = {}
    if (a.kind === 'dim' && (a.geom.p1.x === 2190 || a.geom.p2.x === 2190)) u.geom = { ...a.geom, p1: { ...a.geom.p1, x: L }, p2: { ...a.geom.p2, x: L } }
    if (a.text?.startsWith('SITE NOTES')) u.text = a.text
      .replace(/Room 2190 long.*/, 'Room 2185 long (confirmed by Georgie 23.11.26)')
      .replace('(drawn 620 deep, 20 past the doors)', '(drawn 600 deep, flush with the doors and panels)')
      .replace(/Washer \/ dryer stack opening 654.*/, 'Washer / dryer stack opening 654 between the panels: F&P WH9060P4 washer + DH9060P2 dryer, stack kit by others')
      .replace('(BC-02 982)', '(BC-02 977)')
      .replace('Floating shelf 1500 x 250', 'Floating shelf 1495 x 250')
    if (a.text?.startsWith('450 x 450 SINGLE BOWL SINK')) u.geom = { ...a.geom, width: (977 - 60) / 20 }
    if (a.text?.startsWith('SINK CUT-OUT')) u.geom = { ...a.geom, at: { ...a.geom.at, x: a.geom.at.x - 2.5 } }
    if (Object.keys(u).length) { chk('ann', await sb.from('room_annotations').update(u).eq('id', a.id)); n++ }
  }
  console.log('CAD rows updated', n)

  await open()
  for (const l of ['BC-02', 'BC-03', 'KICK 1']) console.log('re', l, JSON.stringify(await api('updateCabinet', l, { dz: l === 'BC-03' ? 560 : 580 })))
  const st = await api('getState')
  for (const w of st.walls) console.log('wall', w.name, w.length, w.pos_x ?? w.x, w.pos_y ?? w.y)
  for (const x of st.cabinets) console.log(x.label, 'off', x.offset, 'dx', x.dx, 'dy', x.dy, 'dz', x.dz)
  for (const f of st.fixtures ?? []) console.log('fx', f.kind, f.x, f.y, f.cabinet_id ?? f.cabinetId ?? '')
  const k = await api('getResolved', 'KICK 1')
  console.log('kick parts', JSON.stringify((k?.parts ?? []).map(p => [p.name, p.x, p.dx, p.dy, p.dz])))
  const issues = await api('getIssues'); let m = 0
  for (const ci of issues) for (const e of [...ci.errors, ...ci.warnings]) { m++; console.log(`  ${ci.label} ${e.code}: ${e.message}`) }
  console.log('issues', m)
  await page.setViewport({ width: 1600, height: 1000 }); await sleep(1500)
  await page.screenshot({ path: process.argv[2] })
} finally { await browser.close() }
console.log(JSON.stringify(chk('b', await sb.from('benchtop_instances').select('polygon,notes').eq('room_id', R))))
process.exit(0)
