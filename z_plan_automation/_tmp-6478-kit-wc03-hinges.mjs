// RHK6478 Kitchen (Mark 2026-12-02): WC-03 rangehood cupboard - 2 hinges a door, both above the fixed shelf
// (shelf 400-416.5 from the door bottom, hood body below it). Was 3 at 1042 / 571 / 100 -> 1042 / 520
// (top one unchanged 100 from the top, lower one ~100 above the shelf top). Same zone `hinges` list as WC-06.
// Run: node z_plan_automation/_tmp-6478-kit-wc03-hinges.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', HINGES = [1042, 520]
const c = chk('c', await sb.from('cabinet_instances').select('id,dy,face_grid,notes').eq('room_id', R).eq('label', 'WC-03').single())
const shelf = chk('s', await sb.from('internal_parts').select('y,dz').eq('cabinet_instance_id', c.id).eq('part_type', 'fixed_shelf'))
console.log('shelf', JSON.stringify(shelf), 'zones', JSON.stringify(c.face_grid.zones))
if (process.argv[2] !== 'go') process.exit(0)
if (shelf.length !== 1 || Number(shelf[0].y) + Number(shelf[0].dz) > HINGES[1] - 60) { console.log('shelf not where expected - stop'); process.exit(1) }
chk('u', await sb.from('cabinet_instances').update({
  face_grid: { ...c.face_grid, zones: c.face_grid.zones.map(z => ({ ...z, hinges: HINGES })) },
  notes: (c.notes ?? '').replace(/ \| 2 hinges a door.*$/, '') + ' | 2 hinges a door at 1042 / 520 from the door bottom, both above the fixed shelf',
}).eq('id', c.id))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  await open()
  console.log('re-resolve', typeof (await api('updateCabinet', c.id, { dy: Number(c.dy) })) === 'string' ? 'ERR' : 'ok')
  await open()
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
} finally { await browser.close() }
const a = chk('a', await sb.from('cabinet_instances').select('resolved_drawer_hw').eq('id', c.id).single())
console.log('hinges now', JSON.stringify((a.resolved_drawer_hw?.hinge_instances ?? []).map(h => [h.col_index, h.hinge_edge, h.y_position_mm])), 'warn', JSON.stringify(a.resolved_drawer_hw?.warnings ?? []))
process.exit(0)
