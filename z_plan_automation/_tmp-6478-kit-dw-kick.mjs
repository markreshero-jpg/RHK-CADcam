// RHK6478 Kitchen island BC-07 (integrated D/W front, no carcass): D/W kick face, as on the WIP BC-07 (2026-11-22).
// 600 x 100 x 18 custom part "D/W kick face" in the kick face board, in line with KICK 3 / KICK 4 (572 back from the
// cabinet back = 60 behind the fronts), floor to 100. The kicks either side keep their returns.
// Run: node z_plan_automation/_tmp-6478-kit-dw-kick.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', BC07 = 'b2c13936-2a4f-44ee-a4af-3358c567a4a6'
const KICKFACE = 'b07a7e40-facd-4cdf-8856-60712e940b44', LIB = '0b364a0a-9018-4852-8ef5-172ab05dac32'
const cab = chk('cab', await sb.from('cabinet_instances').select('dx,dy,dz,pos_z').eq('id', BC07).single())
const have = chk('have', await sb.from('cabinet_custom_parts').select('id,name').eq('cabinet_instance_id', BC07))
if (have.some(p => /kick/i.test(p.name))) { console.log('already has a kick part', JSON.stringify(have)); process.exit(1) }
if (Number(cab.pos_z) !== 100 || Number(cab.dz) !== 630) { console.log('BC-07 not as expected', JSON.stringify(cab)); process.exit(1) }
chk('ins', await sb.from('cabinet_custom_parts').insert({
  cabinet_instance_id: BC07, part_library_id: LIB, name: 'D/W kick face', orientation: 'front',
  x: 0, y: -Number(cab.pos_z), z: 572, dx: Number(cab.dx), dy: Number(cab.pos_z), dz: 18, expressions: {},
  material_id: KICKFACE, material_override_id: KICKFACE, edge_top: false, edge_bottom: false, edge_left: false, edge_right: false,
  visible: true, show_in_room: true, no_cnc: false, sort_order: 10, hide_views: [], part_cutouts: [], grain_across: false,
}))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000)
  await page.evaluate(([i]) => window.__canvasApi.updateCabinet(i, { dz: 630 }), [BC07]); await sleep(2500)
  const iss = await page.evaluate(() => window.__canvasApi.getIssues())
  for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/BC-07/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }
  console.log('issues checked:', Array.isArray(iss) ? iss.length + ' cabinets' : iss)
} finally { await browser.close() }
for (const p of chk('cp', await sb.from('cabinet_custom_parts').select('name,orientation,dx,dy,dz,x,y,z').eq('cabinet_instance_id', BC07))) console.log(JSON.stringify(p))
process.exit(0)
