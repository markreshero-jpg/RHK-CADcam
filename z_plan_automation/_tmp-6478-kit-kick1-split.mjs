// RHK6478 Kitchen (Mark 2026-12-01): KICK 1 (0-3630) too long as it was split - seam on the right side of BC-01 (1666 from
// the kick's left end): kick_runs split_mode manual, face + sub seams [1666] -> pieces 1666 + 1964. Run: node <this>
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', RUN = '005e17e0-c81d-4dcd-980a-9fffadcb836d'
const run = chk('run', await sb.from('kick_runs').select('*').eq('id', RUN).single())
const k = chk('k', await sb.from('cabinet_instances').select('id,label,dx,pos_x').eq('id', run.kick_cabinet_id).single())
const bc01 = chk('b', await sb.from('cabinet_instances').select('pos_x,dx').eq('room_id', R).eq('label', 'BC-01').single())
const seam = Number(bc01.pos_x) + Number(bc01.dx) - Number(k.pos_x)
console.log(k.label, 'x', k.pos_x, 'dx', k.dx, 'seam at', seam, 'was', run.split_mode, run.face_splits, run.sub_splits)
const parts = async () => { const r = await sb.from('toekick_parts').select('part_key,sort_order,dx,dy,dz,x').eq('cabinet_instance_id', k.id).order('sort_order'); return r.error ? ('(toekick_parts: ' + r.error.message + ')') : r.data.map(p => `${p.part_key}#${p.sort_order} x${p.x} ${p.dx}x${p.dy}x${p.dz}`).join('\n  ') }
console.log('before\n ', await parts())
chk('upd', await sb.from('kick_runs').update({ split_mode: 'manual', face_splits: [seam], sub_splits: [seam] }).eq('id', RUN))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000)
  await page.evaluate(([i]) => window.__canvasApi.updateCabinet(i, { dz: 630 }), [k.id]); await sleep(3000)
  const iss = await page.evaluate(() => window.__canvasApi.getIssues())
  for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/KICK 1/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }
} finally { await browser.close() }
console.log('after\n ', await parts())
const k2 = chk('k2', await sb.from('cabinet_instances').select('label,dx,dy,dz,pos_x,pos_z').eq('id', k.id).single()); console.log(JSON.stringify(k2))
process.exit(0)
