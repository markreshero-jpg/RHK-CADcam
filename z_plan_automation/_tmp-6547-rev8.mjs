// RHK6547 Laundry rev 8 (Mark 2026-12-02): overhead WC-01 600 -> 570 (stack opening 1770 -> 1800 high) so the
// F&P stack + kit fits. Floating shelf stays at 1770. Updated in place.
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (w, r) => { if (r.error) throw new Error(w + ': ' + r.error.message); return r.data }
const R = '20601f2b-4fa7-49c1-bfff-36d1d53ed308'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 300000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
page.on('dialog', d => { console.log('dialog', d.message()); d.dismiss() })
page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 200)))
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 120000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(1500); return r }
try {
  await open()
  console.log('WC-01', JSON.stringify(await api('updateCabinet', 'WC-01', { dy: 570 })))
  const cabs = chk('c', await sb.from('cabinet_instances').select('id,label,notes,dy,pos_z,face_grid').eq('room_id', R))
  const wc1 = cabs.find(c => c.label === 'WC-01'), sh = cabs.find(c => c.label === 'WC-03')
  console.log('WC-01 db', wc1.dy, wc1.pos_z, JSON.stringify(wc1.face_grid?.zones?.map(z => z.hinges ?? null)))
  chk('n1', await sb.from('cabinet_instances').update({ notes: 'Over the dryer, 1800-2370' }).eq('id', wc1.id))
  chk('n3', await sb.from('cabinet_instances').update({ notes: sh.notes.replace(' (in line with the overhead)', '') }).eq('id', sh.id))
  const ann = chk('a', await sb.from('room_annotations').select('id,kind,geom,text').eq('room_id', R))
  for (const a of ann) {
    const u = {}
    if (a.kind === 'dim' && a.geom.p1.x === 0) {
      const f = y => (y === -1770 ? -1800 : y)
      if (a.geom.p1.y === -1770 || a.geom.p2.y === -1770) u.geom = { ...a.geom, p1: { ...a.geom.p1, y: f(a.geom.p1.y) }, p2: { ...a.geom.p2, y: f(a.geom.p2.y) } }
    }
    if (a.text?.includes('654W x 1770H')) u.text = a.text.replace('654W x 1770H', '654W x 1800H')
    if (a.text?.startsWith('SITE NOTES')) u.text = a.text
      .replace('stack opening 654 between the panels', 'stack opening 654 between the panels x 1800 high (overhead 570)')
      .replace(' (in line with the overhead)', '')
    if (Object.keys(u).length) { chk('ann', await sb.from('room_annotations').update(u).eq('id', a.id)); console.log('CAD updated', a.kind, (u.text ?? '').split('\n')[0]) }
  }
  await open()
  const st = await api('getState')
  for (const x of st.cabinets) console.log(x.label, 'off', x.offset, 'dx', x.dx, 'dy', x.dy, 'dz', x.dz, 'z', x.pos_z)
  const issues = await api('getIssues'); let m = 0
  for (const ci of issues) for (const e of [...ci.errors, ...ci.warnings]) { m++; console.log(`  ${ci.label} ${e.code}: ${e.message}`) }
  console.log('issues', m)
  // elevation shot
  await page.setViewport({ width: 1600, height: 1000 })
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Elevation'); b?.click() })
  await sleep(4000)
  await page.screenshot({ path: process.argv[2] })
} finally { await browser.close() }
process.exit(0)
