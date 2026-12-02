// RHK6583 rev (2026-12-02): TC-02 hinges re-spaced for the 2300 doors + re-resolve (mirror profile 300 top).
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = '33e64c8a-ebf9-498f-86d1-9879b1ccba0d', PORT = process.env.PORT || 3001
const H = JSON.parse(process.argv[2]), shot = process.argv[3]
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--window-size=1700,1100'], protocolTimeout: 900000 })
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1700, height: 1100 }); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  await page.goto(`http://localhost:${PORT}/canvas/${R}`, { waitUntil: 'networkidle2', timeout: 300000 })
  await page.waitForFunction(() => window.__canvasApi, { timeout: 300000 }); await sleep(4000)
  // page is healthy: only now write
  const c = (await sb.from('cabinet_instances').select('id,face_grid,dy,dz').eq('room_id', R).eq('label', 'TC-02').single()).data
  const fg = { ...c.face_grid, zones: c.face_grid.zones.map(z => ({ ...z, hinges: H })) }
  const up = await sb.from('cabinet_instances').update({ face_grid: fg }).eq('id', c.id); if (up.error) throw up.error
  await page.reload({ waitUntil: 'networkidle2' }); await page.waitForFunction(() => window.__canvasApi, { timeout: 300000 }); await sleep(3000)
  await page.evaluate((dz) => window.__canvasApi.updateCabinet('TC-02', { dz }), c.dz); await sleep(6000)
  const issues = await page.evaluate(() => window.__canvasApi.getIssues())
  console.log('ISSUES', JSON.stringify(issues.flatMap(ci => [...ci.errors, ...ci.warnings].map(e => `${ci.label} ${e.code}: ${e.message}`))))
  console.log('API', Object.keys(await page.evaluate(() => Object.fromEntries(Object.keys(window.__canvasApi).map(k => [k, 1])))).join(','))
  if (shot) await page.screenshot({ path: shot })
  const hs = (await sb.from('hinge_instances').select('hinge_edge,y_position_mm').eq('cabinet_instance_id', c.id).order('y_position_mm')).data
  console.log('HINGES', JSON.stringify(hs.map(h => h.hinge_edge[0] + h.y_position_mm)))
  const zs = (await sb.from('face_zones').select('col_index,dx,dy,door_profile').eq('cabinet_instance_id', c.id)).data
  for (const z of zs) console.log('ZONE', z.col_index, z.dx, z.dy, JSON.stringify(z.door_profile?.ops?.map(o => ({ t: o.offset_top_mm, b: o.offset_bottom_mm, l: o.offset_left_mm, r: o.offset_right_mm, pane: o.pane }))))
} finally { await browser.close() }
