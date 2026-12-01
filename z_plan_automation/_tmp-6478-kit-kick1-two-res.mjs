// RHK6478 Kitchen: re-resolve the two kick assemblies after the KICK 1 split (the first run timed out opening the canvas).
// Run: node z_plan_automation/_tmp-6478-kit-kick1-two-res.mjs
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const ks = chk('k', await sb.from('cabinet_instances').select('id,label,pos_x,dx,dy,dz,kick_run_id').eq('room_id', R).eq('is_kick_assembly', true).in('label', ['KICK 1', 'KICK 6']).order('label'))
console.log(ks.map(k => `${k.label} ${k.pos_x}+${k.dx} run ${k.kick_run_id.slice(0, 8)}`).join(' | '))
const tk = async id => (chk('tk', await sb.from('toekick_parts').select('part_key,sort_order,dx,dy,dz,x,z').eq('cabinet_instance_id', id).order('part_key').order('sort_order'))).map(p => `${p.part_key}#${p.sort_order} x${p.x} z${p.z} ${p.dx}x${p.dy}x${p.dz}`).join('\n    ')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  page.on('pageerror', e => console.log('PAGEERROR', String(e.message).slice(0, 300)))
  page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)) })
  const resp = await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); console.log('status', resp.status())
  await page.waitForFunction('!!window.__canvasApi', { timeout: 200000 }); await sleep(4000)
  for (const k of ks) { const r = await Promise.race([page.evaluate(([i, d]) => window.__canvasApi.updateCabinet(i, { dz: d }), [k.id, Number(k.dz)]).then(() => 'ok', e => 'ERR ' + e.message), sleep(90000).then(() => 'TIMEOUT')]); console.log('resolve', k.label, r); await sleep(3000) }
  const iss = await page.evaluate(() => window.__canvasApi.getIssues())
  for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/KICK/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }
  console.log('issues checked:', iss.length, 'cabinets')
} catch (e) { console.log('FAILED', String(e.message).slice(0, 300)) } finally { await browser.close() }
for (const k of ks) { console.log(JSON.stringify(chk('k2', await sb.from('cabinet_instances').select('label,pos_x,dx,dy,dz').eq('id', k.id).single()))); console.log('   ', await tk(k.id)) }
for (const m of chk('m', await sb.from('cabinet_instances').select('label,pos_x,pos_z,dy,kick_run_id,has_toekick').in('kick_run_id', ks.map(k => k.kick_run_id)).eq('is_kick_assembly', false).order('pos_x'))) console.log('  ', m.label, 'x', m.pos_x, 'z', m.pos_z, 'dy', m.dy, m.kick_run_id.slice(0, 8), 'own kick', m.has_toekick)
process.exit(0)
