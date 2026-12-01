// RHK6478 Kitchen (Mark 2026-12-02): BC-01 / 02 / 03 / 05 top + middle drawer boxes were too tall - after the -16
// box raise the resolver picked 178 (middle) and 127 (top), only 6.5 / 7.5 under the finger pull rails: they clash.
// Runner size dropped back: middle = Dragon Pro 500x127, top = Dragon Pro 500x95, forced per drawer
// (Face Grid zone drawer_type_config, the same way Mark set the BC-10 top drawer).
// Run: node z_plan_automation/_tmp-6478-kit-drw-runners.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const DP127 = 'e049e805-85fd-4a18-8ce9-7e6a1f9beb99', DP95 = 'bacd2f97-4771-4ddd-a3ae-ea76f5367f32'
const LABELS = ['BC-01', 'BC-02', 'BC-03', 'BC-05'], SEE = [...LABELS, 'BC-10']
const cabs = chk('c', await sb.from('cabinet_instances').select('id,label,dy,face_grid').eq('room_id', R).in('label', SEE))
const by = Object.fromEntries(cabs.map(c => [c.label, c]))
const dump = async tag => {
  for (const l of SEE) {
    const c = chk('d', await sb.from('cabinet_instances').select('resolved_drawer_hw').eq('id', by[l].id).single())
    const rails = chk('r', await sb.from('case_parts').select('part_key,dx,y').eq('cabinet_instance_id', by[l].id).like('part_key', 'fprail%')).map(p => [Number(p.y), Number(p.y) + Number(p.dx)]).sort((a, b) => a[0] - b[0])
    const rows = (c.resolved_drawer_hw?.drawer_stacks ?? []).map(s => {
      const top = s.box_Y + s.box_height, over = rails.find(r => r[0] >= top - 0.01), under = [...rails].reverse().find(r => r[1] <= s.box_Y + 0.01)
      return `row ${s.face_zone_row}: ${s.box_height} box ${s.box_Y}-${top}, ${over ? Math.round((over[0] - top) * 10) / 10 + ' under the rail' : 'no rail over'}${under ? ', ' + Math.round((s.box_Y - under[1]) * 10) / 10 + ' over the rail below' : ''}`
    })
    console.log(tag, l, '|', rows.join(' | '), 'warn', JSON.stringify(c.resolved_drawer_hw?.warnings ?? []))
  }
}
await dump('before')
if (process.argv[2] !== 'go') process.exit(0)
for (const l of LABELS) {
  const g = by[l].face_grid
  if (g.zones.length !== 3) { console.log(l, 'not 3 drawers - stop'); process.exit(1) }
  const zones = g.zones.map(z => z.row_index === 1 ? { ...z, drawer_type_config: { type: 'system', slide_product_id: DP127 } } : z.row_index === 2 ? { ...z, drawer_type_config: { type: 'system', slide_product_id: DP95 } } : z)
  chk('u ' + l, await sb.from('cabinet_instances').update({ face_grid: { ...g, zones } }).eq('id', by[l].id))
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  for (const l of LABELS) { await open(); const r = await api('updateCabinet', by[l].id, { dy: Number(by[l].dy) }); console.log(l, 're-resolve', typeof r === 'string' ? r : 'ok') }
  await open()
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
  // look at one in 3D
  await api('openCabinet', by['BC-01'].id); await sleep(5000)
  await page.setViewport({ width: 1600, height: 1000 }); await sleep(1000)
  const tab = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].filter(x => x.textContent.trim() === 'Side'); const t = b[b.length - 1]; if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })
  if (tab) { await page.mouse.click(tab.x, tab.y); await sleep(4000) }
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
} finally { await browser.close() }
await dump('after')
process.exit(0)
