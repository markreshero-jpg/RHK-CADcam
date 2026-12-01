// RHK6478 Kitchen (Mark 2026-12-02): island box-outs BC-16 / 17 / 18 - no back scribe (SCRBK 0) and rails on edge
// (RAIL_ORIENT vertical; Mark had already set BC-18's rail). Rules only: `resolve` re-resolves them through the app
// (needs the dev server).  Run: node z_plan_automation/_tmp-6478-kit-boxout3.mjs go | resolve
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', LABELS = ['BC-16', 'BC-17', 'BC-18']
const cabs = chk('c', await sb.from('cabinet_instances').select('id,label,dy,notes,rule_overrides').eq('room_id', R).in('label', LABELS))
if (cabs.length !== 3 || cabs.some(c => !(c.notes ?? '').startsWith('BC-14 box-out'))) { console.log('not the box-outs - stop'); process.exit(1) }
if (process.argv[2] === 'go') for (const c of cabs) chk('u', await sb.from('cabinet_instances').update({ rule_overrides: { ...(c.rule_overrides ?? {}), SCRBK: 0, RAIL_ORIENT: 'vertical' } }).eq('id', c.id))
if (process.argv[2] === 'resolve') {
  const puppeteer = (await import('puppeteer-core')).default
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
  const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
  try {
    for (const c of cabs) { await open(); const r = await api('updateCabinet', c.id, { dy: Number(c.dy) }); console.log(c.label, typeof r === 'string' ? r : 'ok') }
    await open()
    const iss = await api('getIssues')
    if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
  } finally { await browser.close() }
}
for (const c of chk('a', await sb.from('cabinet_instances').select('id,label,rule_overrides').eq('room_id', R).in('label', LABELS).order('label'))) {
  console.log(c.label, JSON.stringify(c.rule_overrides))
  for (const p of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,dz,y,z').eq('cabinet_instance_id', c.id))) if (/rail|back|bottom/.test(p.part_key)) console.log('   ', p.part_key, `${p.dx}x${p.dy}x${p.dz}`, 'y', p.y, 'z', p.z)
}
process.exit(0)
