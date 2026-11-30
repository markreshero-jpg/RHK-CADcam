// RHK6478 Kitchen TC-07: Bottom Type none dropped the fixed shelf 16.5 (top 1533.5 AFF). Section size 597 -> 613.5 so the
// shelf top is back at 1550 AFF for the microwave. Run: node z_plan_automation/_tmp-6478-kit-pocket-shelf.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', TC07 = '93cbba8e-5220-4899-98d7-6d55f473c58f'
const cab = chk('cab', await sb.from('cabinet_instances').select('internal_grid,bottom_type').eq('id', TC07).single())
const g = cab.internal_grid
if (cab.bottom_type !== 'none' || g.tree.children[0].size !== 597) { console.log('unexpected state', cab.bottom_type, g.tree.children[0].size); process.exit(1) }
g.tree.children[0].size = 613.5
chk('grid', await sb.from('cabinet_instances').update({ internal_grid: g }).eq('id', TC07))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
try {
  const page = await browser.newPage(); page.on('dialog', d => d.dismiss()); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 })
  await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000)
  await page.evaluate(([i]) => window.__canvasApi.updateCabinet(i, { dz: 630 }), [TC07]); await sleep(2500)
  const iss = await page.evaluate(() => window.__canvasApi.getIssues())
  for (const x of iss) for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message)
} finally { await browser.close() }
for (const p of chk('ip', await sb.from('internal_parts').select('part_type,dx,dy,y').eq('cabinet_instance_id', TC07))) console.log('int', JSON.stringify(p), 'top AFF', 920 + Number(p.y) + 16.5)
const left = chk('left', await sb.from('part_operations').select('id').eq('source_cabinet_id', TC07).eq('parameters->>tag', 'nikpol_pocket'))
console.log('tagged ops on TC-07:', left.length)
process.exit(0)
