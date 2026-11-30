// RHK6478 Kitchen (Mark 2026-12-01): TC-02 (18 2pac panel right of the pocket unit) now sits ON the bench like TC-07
// (920 -> 2672, dy 1752) instead of running to the floor; BC-02 drawers take its 18 below: 973 -> 991, 1666-2657
// (joint with BC-03 stays at 2657, cooktop is linked to BC-03). KICK 1 follows: 1666-3630 (1964).
// TC-02's Nikpol notches move with the panel bottom: top 1009, bottom 11 from the part bottom (same heights AFF).
// Run: node z_plan_automation/_tmp-6478-kit-tc02-bench.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const TC02 = '1e535dc0-a006-4358-99e8-bc2da34ed072', BC02 = 'f4c07395-caaf-422d-bbdc-b9b8bee0be58', KICK1 = 'a9d845e4-f2fc-4403-86fc-3e3162b6bb8e'
const NOTCH_TOP = '4b76fa0f-6afb-430c-b3da-50157b31f49e', NOTCH_BOT = '00643897-6c7e-4292-9704-04caf048e490'
const get = async ids => chk('get', await sb.from('cabinet_instances').select('id,label,dx,dy,dz,pos_x,pos_y,pos_z').in('id', ids))
const before = await get([TC02, BC02, KICK1])
console.log('before', JSON.stringify(before))
const t = before.find(c => c.id === TC02), b = before.find(c => c.id === BC02)
if (Number(t.pos_z) !== 0 || Number(t.dy) !== 2672 || Number(b.dx) !== 973 || Number(b.pos_x) !== 1684) { console.log('unexpected state - stop'); process.exit(1) }
if (process.argv[2] !== 'go') process.exit(0)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const open = async () => {
  const page = await browser.newPage(); page.on('dialog', d => d.dismiss()); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 })
  await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000)
  return page
}
const upd = (page, id, a) => page.evaluate(([i, a]) => window.__canvasApi.updateCabinet(i, a), [id, a]).then(() => sleep(2500))
try {
  let page = await open()
  await upd(page, TC02, { dy: 1752 })
  await upd(page, BC02, { dx: 991, offset: 1666 })
  await page.close()
  chk('tc02', await sb.from('cabinet_instances').update({ pos_z: 920, dy: 1752, notes: '# 6 18 2pac panel, pocket unit / cooktop overheads, ON the bench (920) to the shadowline. Nikpol pocket door notches in its left face' }).eq('id', TC02))
  chk('n1', await sb.from('part_operations').update({ pos_y: 1009 }).eq('id', NOTCH_TOP))
  chk('n2', await sb.from('part_operations').update({ pos_y: 11 }).eq('id', NOTCH_BOT))
  const mid = await get([BC02, KICK1]); console.log('mid', JSON.stringify(mid))
  const b2 = mid.find(c => c.id === BC02), k = mid.find(c => c.id === KICK1)
  if (Number(b2.pos_z) !== 100 || Number(b2.dy) !== 800) chk('bc02 z', await sb.from('cabinet_instances').update({ pos_z: 100, dy: 800 }).eq('id', BC02))
  page = await open()
  if (Number(k.pos_x) !== 1666 || Number(k.dx) !== 1964) await upd(page, KICK1, { dx: 1964, offset: 1666 })
  await upd(page, TC02, { dz: 630 })
  await upd(page, BC02, { dz: 630 })
  const iss = await page.evaluate(() => window.__canvasApi.getIssues())
  for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/BC-02|TC-02|KICK 1|BC-01/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }
} finally { await browser.close() }
console.log('after', JSON.stringify(await get([TC02, BC02, KICK1])))
for (const p of chk('cu', await sb.from('cabinet_custom_parts').select('name,dx,dy,dz,x,y,z').eq('cabinet_instance_id', TC02))) console.log('TC-02 part', JSON.stringify(p))
for (const z of chk('z', await sb.from('face_zones').select('row_index,dx,dy,x,y').eq('cabinet_instance_id', BC02).order('row_index'))) console.log('BC-02 front', JSON.stringify(z))
for (const p of chk('k', await sb.from('case_parts').select('part_key,dx,dy,x').eq('cabinet_instance_id', KICK1))) console.log('KICK 1', JSON.stringify(p))
process.exit(0)
