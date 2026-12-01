// RHK6547 Laundry rev 7 (Mark 2026-12-02): stone top stays 600 deep, bases back 20 for a 20 overhang
// (carcass 580 -> 560: 560 + 18 door + 2 = 580 door face). Handles by owner. Updated in place.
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
  for (const [l, dz] of [['BC-01', 560], ['BC-02', 560], ['BC-03', 540], ['KICK 1', 560]]) console.log(l, JSON.stringify(await api('updateCabinet', l, { dz })))
  const ann = chk('a', await sb.from('room_annotations').select('id,text').eq('room_id', R))
  for (const a of ann) {
    let t = a.text
    if (t?.startsWith('SPECIFICATIONS')) t = t.replace('HANDLES\nTBC', 'HANDLES\nBy owner')
    if (t?.startsWith('SITE NOTES')) t = t
      .replace('Bench 900: 100 kick + 780 carcass + 20 stone top by others (drawn 600 deep, flush with the doors and panels)',
        'Bench 900: 100 kick + 780 carcass + 20 stone top by others, 600 deep: bases 560 carcass, top 20 past the doors, flush with the end panel')
    if (t === 'HANDLES TBC') t = 'HANDLES BY OWNER'
    if (t !== a.text) { chk('ann', await sb.from('room_annotations').update({ text: t }).eq('id', a.id)); console.log('CAD updated', t.split('\n')[0]) }
  }
  await open()
  const st = await api('getState')
  for (const x of st.cabinets) console.log(x.label, 'off', x.offset, 'dx', x.dx, 'dy', x.dy, 'dz', x.dz)
  for (const l of ['BC-01', 'BC-02', 'BC-03', 'KICK 1']) {
    const r = await api('getResolved', l)
    const ps = (r?.parts ?? []).map(p => [p.name, p.z, p.dz, p.dx, p.dy])
    console.log(l, 'parts', JSON.stringify(ps).slice(0, 900))
  }
  const issues = await api('getIssues'); let m = 0
  for (const ci of issues) for (const e of [...ci.errors, ...ci.warnings]) { m++; console.log(`  ${ci.label} ${e.code}: ${e.message}`) }
  console.log('issues', m)
  await page.setViewport({ width: 1600, height: 1000 }); await sleep(1500)
  await page.screenshot({ path: process.argv[2] })
} finally { await browser.close() }
process.exit(0)
