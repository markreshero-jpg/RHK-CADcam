// RHK6478 Kitchen: after the Wall 2 kick join the TEPK panels TC-10 / TC-12 sat at pos_z 150 / dy 2522 (50 high).
// Back onto the 100 kick: pos_z 100, dy 2572 (top 2672), then a no-op re-resolve. Run: node <this> 
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', IDS = ['81010495-57db-4055-9f73-84111843d1cc', '96a77767-fb6d-46dc-88ef-65a2c8c85055']
const rows = async () => chk('r', await sb.from('cabinet_instances').select('id,label,pos_z,dy,rule_overrides,has_toekick,kick_run_id').in('id', IDS))
console.log('before', JSON.stringify(await rows()))
chk('fix', await sb.from('cabinet_instances').update({ pos_z: 100, dy: 2572 }).in('id', IDS))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000)
  for (const id of IDS) { await page.evaluate(([i]) => window.__canvasApi.updateCabinet(i, { dz: 630 }), [id]); await sleep(2500) }
  const iss = await page.evaluate(() => window.__canvasApi.getIssues())
  for (const x of iss) for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message)
  const st = await page.evaluate(() => window.__canvasApi.getState())
  for (const c of st.cabinets.filter(c => /^KICK 1$|^TC-1[02]$/.test(c.label))) console.log('state', c.label, JSON.stringify({ off: c.offset, dx: c.dx, dy: c.dy, pos_z: c.pos_z }))
} finally { await browser.close() }
for (const c of await rows()) for (const p of chk('cp', await sb.from('cabinet_custom_parts').select('id,y,dy').eq('cabinet_instance_id', c.id))) {
  console.log(c.label, 'pos_z', c.pos_z, 'dy', c.dy, 'panel AFF', Number(c.pos_z) + Number(p.y), 'to', Number(c.pos_z) + Number(p.y) + Number(p.dy))
  for (const o of chk('o', await sb.from('part_operations').select('pos_y,parameters').eq('source_part_key', `custom_${p.id}`))) console.log('   notch centre AFF', Number(c.pos_z) + Number(p.y) + Number(o.pos_y))
}
process.exit(0)
