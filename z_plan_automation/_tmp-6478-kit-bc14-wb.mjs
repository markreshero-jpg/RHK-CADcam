// RHK6478 Kitchen (Mark 2026-12-02): BC-14 island back panels = Whiteboard 16.5 (covered for tiling), was Satin Board 18.
// The tiled face stays where it was (y 2850, flush with the curved end face), so the 1.5 comes off the back:
// BC-14 pos_y 2832 -> 2833.5, dz 18 -> 16.5; the box-outs BC-16 / 17 / 18 behind it 432 -> 433.5 deep.
// Run: node z_plan_automation/_tmp-6478-kit-bc14-wb.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', WB = 'd081b2a1-38a8-472c-a415-f179699a1347'
const FACE = 2850, T = 16.5, ISLAND = 2400
const cabs = chk('c', await sb.from('cabinet_instances').select('id,label,pos_y,dx,dy,dz,material_overrides,notes').eq('room_id', R).in('label', ['BC-14', 'BC-16', 'BC-17', 'BC-18']))
const by = Object.fromEntries(cabs.map(c => [c.label, c]))
console.log(cabs.map(c => `${c.label} y${c.pos_y} dz${c.dz}`).join(' | '))
if (process.argv[2] !== 'go') process.exit(0)
if (Number(by['BC-14'].pos_y) !== 2832 || Number(by['BC-14'].dz) !== 18 || ['BC-16', 'BC-17', 'BC-18'].some(l => Number(by[l].dz) !== 432)) { console.log('not as expected - stop'); process.exit(1) }
chk('bc14', await sb.from('cabinet_instances').update({
  pos_y: FACE - T, material_overrides: { ...(by['BC-14'].material_overrides ?? {}), exposed: WB },
  notes: 'Island seating-side back panel, 16.5 Whiteboard (covered for tiling, tiled by others), 433.5 off the cabinet backs (face flush with the curved end), from the curved end to the 60 waterfall',
}).eq('id', by['BC-14'].id))
for (const l of ['BC-16', 'BC-17', 'BC-18']) chk('n ' + l, await sb.from('cabinet_instances').update({ notes: (by[l].notes ?? '').replace('x 432 deep', 'x 433.5 deep') }).eq('id', by[l].id))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  await open(); console.log('BC-14', typeof (await api('updateCabinet', by['BC-14'].id, { dz: T })) === 'string' ? 'ERR' : 'ok')
  for (const l of ['BC-16', 'BC-17', 'BC-18']) { await open(); console.log(l, typeof (await api('updateCabinet', by[l].id, { dz: FACE - T - ISLAND })) === 'string' ? 'ERR' : 'ok') }
  await open()
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
} finally { await browser.close() }
const mats = Object.fromEntries(chk('m', await sb.from('materials').select('id,name')).map(m => [m.id, m.name]))
for (const c of chk('a', await sb.from('cabinet_instances').select('id,label,pos_y,dx,dy,dz').eq('room_id', R).in('label', ['BC-14', 'BC-16', 'BC-17', 'BC-18']).order('label'))) {
  console.log(c.label, `y${c.pos_y} ${c.dx}x${c.dy}x${c.dz}`, 'face at', Number(c.pos_y) + Number(c.dz))
  for (const p of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,dz,material_id').eq('cabinet_instance_id', c.id))) if (c.label === 'BC-14' || /side/.test(p.part_key)) console.log('   ', p.part_key, `${p.dx}x${p.dy}x${p.dz}`, mats[p.material_id])
}
process.exit(0)
