// RHK6339 J07 (Mark 2026-12-04): the D5 door frame (BC-04) stood 20 higher than the J07 top. WD 75 rev C: top of
// shelf = U/S lintel beam 2240 = D5 transom, one line. Door frame top 2260 -> 2240 (jambs 2229 -> 2209, head at
// 2209-2240). WC-02 top (top face 2240) and the TIMBER BEAM (U/S 2240) already sit on that line. Display-only parts.
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = '3bd26e44-cc9a-4c6f-bbae-a4fa0d59aeef', TOP = 2240, T = 31
const chk = (t, r) => { if (r.error) throw new Error(t + ': ' + r.error.message); return r.data }
const bc4 = chk('bc4', await sb.from('cabinet_instances').select('id,dy,notes').eq('room_id', R).eq('label', 'BC-04').single())
const parts = chk('parts', await sb.from('cabinet_custom_parts').select('id,name,y,dy').eq('cabinet_instance_id', bc4.id))
const upd = parts.map(p => /head/i.test(p.name) ? [p.id, p.name, { y: TOP - T }] : [p.id, p.name, { dy: TOP - T }])
const notes = 'DOOR FRAME (D5) timber 31 x 220 - existing, fitted on site (by others). Display only, No CNC. Near jamb on the end of the 305 return (Wall 4), 800 head across the top (2209-2240), far jamb at its end. Top of the frame 2240 = top face of the J07 top = U/S lintel beam (WD 75 rev C: shelf aligns with the D5 transom, MEASURE ON SITE). The J07 33 top butts the near jamb.'
console.log(JSON.stringify(upd)); if (process.argv[2] !== 'go') { console.log('dry run'); process.exit(0) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run'], defaultViewport: { width: 1900, height: 1100 }, protocolTimeout: 300000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'networkidle2', timeout: 180000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 120000 }); await sleep(4000) }
  await open()
  console.log(JSON.stringify(await page.evaluate(d => window.__canvasApi.updateCabinet('BC-04', { dy: d }), TOP))); await sleep(4000)
  for (const [id, , u] of upd) chk('part', await sb.from('cabinet_custom_parts').update(u).eq('id', id))
  chk('notes', await sb.from('cabinet_instances').update({ notes }).eq('id', bc4.id))
  await open()
  const click = t => page.evaluate(t => { const b = [...document.querySelectorAll('button')].filter(e => e.textContent.trim() === t && e.offsetParent); b[0]?.click(); return b.length }, t)
  await click('Elevation'); await sleep(3000)
  for (const w of ['Wall 2', 'Wall 3', 'Wall 4']) { await click(w); await sleep(4000); await page.screenshot({ path: process.argv[3] + w.replace(' ', '') + '.png' }) }
} finally { await browser.close() }
console.log('BC-04', JSON.stringify(chk('c', await sb.from('cabinet_instances').select('dy').eq('id', bc4.id).single())), JSON.stringify(chk('p', await sb.from('cabinet_custom_parts').select('name,y,dy,dx,dz').eq('cabinet_instance_id', bc4.id))))
