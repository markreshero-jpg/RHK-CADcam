// RHK6478 Kitchen (Mark 2026-12-02): Box raise -16 on the top + middle drawers (rows 2 + 1; row 0 = bottom) of
// BC-01 / BC-02 / BC-03 / BC-05, then re-resolve. Also re-resolves today's DB-only edits (TC-11, WC-03, WC-07, TC-07)
// and prints the resolver issues.
// Run: node z_plan_automation/_tmp-6478-kit-boxraise.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', RAISE = -16
const LABELS = ['BC-01', 'BC-02', 'BC-03', 'BC-05'], EXTRA = ['TC-11', 'WC-03', 'WC-07', 'TC-07']
const cabs = chk('c', await sb.from('cabinet_instances').select('id,label,dx,dy,dz,face_grid').eq('room_id', R).in('label', [...LABELS, ...EXTRA]))
const by = Object.fromEntries(cabs.map(c => [c.label, c]))
const dump = async tag => { for (const l of LABELS) { const c = chk('d', await sb.from('cabinet_instances').select('face_grid,resolved_drawer_hw').eq('id', by[l].id).single()); console.log(tag, l, 'raise', JSON.stringify(c.face_grid.zones.map(z => z.box_raise ?? 0)), 'box_Y', JSON.stringify((c.resolved_drawer_hw?.drawer_stacks ?? []).map(s => [s.face_zone_row, s.box_height, s.box_Y])), 'warn', JSON.stringify(c.resolved_drawer_hw?.warnings ?? [])) } }
await dump('before')
if (process.argv[2] !== 'go') process.exit(0)
for (const l of LABELS) {
  const g = by[l].face_grid
  if (g.zones.length !== 3 || g.zones.some(z => z.face_type !== 'drawer_face')) { console.log(l, 'grid not 3 drawers - stop'); process.exit(1) }
  chk('fg ' + l, await sb.from('cabinet_instances').update({ face_grid: { ...g, zones: g.zones.map(z => z.row_index >= 1 ? { ...z, box_raise: RAISE } : z) } }).eq('id', by[l].id))
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const logs = []; page.on('console', m => { const t = m.text(); if (/hand ops not drawn/.test(t)) logs.push(t) })
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  for (const l of [...LABELS, ...EXTRA]) {
    await open()
    const r = await api('updateCabinet', by[l].id, { dy: Number(by[l].dy) })
    console.log(l, 're-resolve', typeof r === 'string' ? r : 'ok')
  }
  await open()
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
  const st = await api('getState')
  if (st?.fixtures) for (const f of st.fixtures) if (/oven/i.test(f.name ?? f.kind ?? '')) console.log('fixture', f.name, 'z', f.z, 'cab', f.cabinet, 'clash', JSON.stringify(f.clash))
  for (const l of logs) console.log('console:', l)
} finally { await browser.close() }
await dump('after')
for (const x of chk('a', await sb.from('cabinet_instances').select('label,dy,pos_z,face_grid').eq('room_id', R).in('label', ['BC-13', 'TC-11', 'WC-06']).order('pos_z'))) console.log(x.label, Number(x.pos_z), '-', Number(x.pos_z) + Number(x.dy))
for (const p of chk('p', await sb.from('cabinet_custom_parts').select('name,dx,dy,dz,y,cutouts').in('cabinet_instance_id', [by['TC-11'].id, by['WC-07'].id]))) console.log(' part', p.name, `${p.dx}x${p.dy}x${p.dz}`, 'y', p.y, p.cutouts ? 'skin ' + JSON.stringify(p.cutouts.map(k => k.skin)) : '')
for (const f of chk('f', await sb.from('room_fixtures').select('name,z,height').eq('room_id', R).eq('kind', 'Oven').order('z'))) console.log(' oven', f.name, f.z, '-', Number(f.z) + Number(f.height))
process.exit(0)
