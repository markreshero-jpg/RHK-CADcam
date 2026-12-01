// RHK6478 Kitchen (Mark 2026-12-02): BC-12 (side unit cupboard 840-1300) handle = PTO, not finger pull.
// Same way as WC-06: hardware_overrides.handle_schedule_id = the PTO handle schedule. `resolve` re-resolves via the app.
// Run: node z_plan_automation/_tmp-6478-kit-bc12-pto.mjs go | resolve
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', PTO = '9440a3f0-63db-4085-9042-1c728298b49a'
console.log('schedule', JSON.stringify(chk('s', await sb.from('handle_schedules').select('id,name').eq('id', PTO))))
const c = chk('c', await sb.from('cabinet_instances').select('id,label,dy,hardware_overrides,rule_overrides,face_grid,notes').eq('room_id', R).eq('label', 'BC-12').single())
console.log('BC-12', JSON.stringify({ hw: c.hardware_overrides, rules: c.rule_overrides, zones: c.face_grid?.zones, notes: c.notes }))
if (process.argv[2] === 'go') chk('u', await sb.from('cabinet_instances').update({ hardware_overrides: { ...(c.hardware_overrides ?? {}), handle_schedule_id: PTO }, notes: (c.notes ?? '').replace(/, PTO$/, '') + ', PTO' }).eq('id', c.id))
if (process.argv[2] === 'resolve') {
  const puppeteer = (await import('puppeteer-core')).default
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  try {
    await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000)
    const r = await page.evaluate(([id, dy]) => window.__canvasApi.updateCabinet(id, { dy }), [c.id, Number(c.dy)]).catch(e => 'ERR ' + e.message); await sleep(4000)
    console.log('re-resolve', typeof r === 'string' ? r : 'ok')
  } finally { await browser.close() }
}
for (const z of chk('z', await sb.from('face_zones').select('face_type,dx,dy,handle').eq('cabinet_instance_id', c.id))) console.log(' front', z.face_type, `${z.dx}x${z.dy}`, 'handle', z.handle?.name, z.handle?.grip_kind, 'gap', z.handle?.finger_gap_mm)
console.log(' hw now', JSON.stringify(chk('a', await sb.from('cabinet_instances').select('hardware_overrides').eq('id', c.id).single()).hardware_overrides))
process.exit(0)
