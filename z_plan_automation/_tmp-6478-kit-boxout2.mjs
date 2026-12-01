// RHK6478 Kitchen (Mark 2026-12-02): island box-outs behind BC-14 -> 3 wider ones (787 / 787 / 786, was 4 x 590;
// BC-19 removed) and Bottom up 16.5 (new cabinet rule BOTUP): bottom + back sit 16.5 up, gables to the floor for scribing.
// Run: node z_plan_automation/_tmp-6478-kit-boxout2.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const PLAN = [['BC-16', 780, 787], ['BC-17', 1567, 787], ['BC-18', 2354, 786]], UP = 16.5
const cabs = chk('c', await sb.from('cabinet_instances').select('id,label,dx,dy,dz,pos_x,notes,rule_overrides').eq('room_id', R).in('label', ['BC-16', 'BC-17', 'BC-18', 'BC-19']))
const by = Object.fromEntries(cabs.map(c => [c.label, c]))
console.log(cabs.map(c => `${c.label} x${c.pos_x} ${c.dx}`).join(' | '))
if (process.argv[2] !== 'go') process.exit(0)
if (cabs.some(c => !(c.notes ?? '').startsWith('BC-14 box-out'))) { console.log('not the box-outs - stop'); process.exit(1) }
if (by['BC-19']) { chk('del', await sb.from('cabinet_instances').delete().eq('id', by['BC-19'].id)); console.log('BC-19 removed') }
for (const [l, , w] of PLAN) chk('u ' + l, await sb.from('cabinet_instances').update({
  rule_overrides: { ...(by[l].rule_overrides ?? {}), BOTUP: UP },
  notes: `BC-14 box-out ${PLAN.findIndex(p => p[0] === l) + 1} of 3: carcass only (no fronts / kick / shelves) in 16.5 HMR packer, ${w} wide x 432 deep from the island cabinet backs to the back face of BC-14, floor to 900. Bottom set up 16.5 (Bottom up) so the gables can be scribed to the floor. Supports the tiled back panel`,
}).eq('id', by[l].id))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  // right to left so they never overlap on the way
  for (const [l, off, w] of [...PLAN].reverse()) { await open(); const r = await api('updateCabinet', by[l].id, { offset: off, dx: w, dy: 900, dz: 432 }); console.log(l, typeof r === 'string' ? r : 'ok') }
  await open()
  const st = await api('getState')
  for (const c of (st?.cabinets ?? []).filter(c => /^BC-1[4-9]$/.test(c.label))) console.log('state', c.label, 'offset', c.offset, c.dx, c.dy, c.dz)
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
  await api('openCabinet', by['BC-17'].id); await sleep(6000)
  await page.setViewport({ width: 1600, height: 1000 }); await sleep(1500)
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
} finally { await browser.close() }
for (const [l] of PLAN) {
  console.log(l)
  for (const p of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,dz,x,y,z').eq('cabinet_instance_id', by[l].id))) console.log('   ', p.part_key, `${p.dx}x${p.dy}x${p.dz}`, 'y', p.y)
  const ops = chk('ops', await sb.from('part_operations').select('source_part_key,operation_key,pos_x,pos_y').eq('source_cabinet_id', by[l].id).eq('source_part_key', 'case_left_side').order('operation_key'))
  if (l === 'BC-16') for (const o of ops) console.log('    left gable hole', o.operation_key, o.pos_x, o.pos_y)
}
process.exit(0)
