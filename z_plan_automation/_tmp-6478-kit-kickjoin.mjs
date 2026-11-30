// RHK6478 Kitchen Wall 2 (Mark 2026-12-01): join the kicks still attached to their cabinets - TC-01 30 filler, BC-13 oven
// drawer, BC-01 pocket unit drawers - with KICK 1 (BC-02 / BC-03) into ONE kick 0-3630, up to the TC-03 floor panel.
// The 18 TEPK panels TC-10 / TC-12 stand between them, so they become run members (as the Laundry panels did 2026-11-05):
// their panel expressions go from r.TOEH to cab.kick (0 once a member sits on the joined kick), has_toekick on, then join.
// KICK 1 is separated first (run members aren't picked up by Join kicks) and the new assembly takes the KICK 1 name.
// Also follows Mark's TC-07 edits (1018 high at 922, centre gap 2 -> doors 497): right door cup / pilots from the new
// door width, hinge strips H - 244.
// Run: node z_plan_automation/_tmp-6478-kit-kickjoin.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', WALL2 = '59df77b8-5806-4626-8a0c-8ef2abc3f3ce', TC07 = '93cbba8e-5220-4899-98d7-6d55f473c58f'
const RUN = ['TC-01', 'TC-10', 'BC-13', 'TC-12', 'BC-01', 'BC-02', 'BC-03']
const cabs = async () => chk('cabs', await sb.from('cabinet_instances').select('id,label,dx,dy,pos_x,pos_z,has_toekick,is_kick_assembly,kick_run_id').eq('room_id', R).eq('wall_id', WALL2))
const show = l => l.filter(c => RUN.includes(c.label) || c.is_kick_assembly).sort((a, b) => a.pos_x - b.pos_x).forEach(c => console.log(' ', c.label.padEnd(7), 'x', c.pos_x, 'dx', c.dx, 'z', c.pos_z, 'dy', c.dy, 'kick', c.has_toekick, 'run', c.kick_run_id?.slice(0, 4) ?? '-'))
const before = await cabs(); console.log('before'); show(before)
const by = l => Object.fromEntries(l.map(c => [c.label, c]))
const b = by(before)
if (!b['BC-02'].kick_run_id || b['BC-01'].kick_run_id || b['TC-10'].has_toekick) { console.log('unexpected state - stop'); process.exit(1) }
if (process.argv[2] !== 'go') process.exit(0)

const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
page.on('dialog', d => { console.log('dialog', d.message()); d.dismiss() })
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(90000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  await open()
  console.log('separate', JSON.stringify(await api('separateKicks', 'BC-02')))
  const mid = by(await cabs())
  if (mid['BC-02'].kick_run_id || !mid['BC-02'].has_toekick) { console.log('separate did not take - stop'); process.exit(1) }
  // TEPK panels -> kick members
  for (const l of ['TC-10', 'TC-12']) {
    const parts = chk('p', await sb.from('cabinet_custom_parts').select('id,expressions').eq('cabinet_instance_id', mid[l].id))
    for (const p of parts) {
      if (p.expressions?.y !== 'r.TOEH') { console.log(l, 'panel expressions not as expected', JSON.stringify(p.expressions)); process.exit(1) }
      chk('expr', await sb.from('cabinet_custom_parts').update({ expressions: { ...p.expressions, y: 'cab.kick', dy: 'cab.h - cab.kick' } }).eq('id', p.id))
    }
    chk('tk', await sb.from('cabinet_instances').update({ has_toekick: true }).eq('id', mid[l].id))
  }
  await open()
  console.log('join', JSON.stringify(await api('joinKicks', 'BC-01')))
  const after = await cabs()
  const k = after.filter(c => c.is_kick_assembly && c.kick_run_id === by(after)['BC-01'].kick_run_id)[0]
  if (!k) { console.log('no joined kick found - stop'); show(after); process.exit(1) }
  if (k.label !== 'KICK 1') chk('name', await sb.from('cabinet_instances').update({ label: 'KICK 1' }).eq('id', k.id))

  // TC-07 follow-ups (Mark's own resize)
  const t = chk('t', await sb.from('cabinet_instances').select('dy').eq('id', TC07).single())
  const zones = chk('z', await sb.from('face_zones').select('col_index,dx').eq('cabinet_instance_id', TC07))
  const dwR = Number(zones.find(z => z.col_index === 1).dx)
  const ops = chk('ops', await sb.from('part_operations').select('id,diameter').eq('source_cabinet_id', TC07).eq('source_part_key', 'zone_0_1').eq('parameters->>tag', 'nikpol_pocket'))
  for (const o of ops) chk('opx', await sb.from('part_operations').update({ pos_x: dwR - (Number(o.diameter) === 35 ? 25 : 31) }).eq('id', o.id))
  chk('strip', await sb.from('cabinet_custom_parts').update({ dy: Number(t.dy) - 244 }).eq('cabinet_instance_id', TC07).like('name', 'Pocket door hinge strip%'))
  console.log('TC-07: right door', dwR, 'wide,', ops.length, 'ops moved; strips', Number(t.dy) - 244)

  await open()
  for (const l of ['TC-10', 'TC-12', 'TC-01', 'TC-07']) await api('updateCabinet', l, { dz: 630 })
  const iss = await api('getIssues')
  for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (RUN.includes(x.label) || /KICK/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }
} finally { await browser.close() }
const end = await cabs(); console.log('after'); show(end)
const e = by(end)
for (const l of ['TC-10', 'TC-12', 'TC-01']) for (const p of chk('cp', await sb.from('cabinet_custom_parts').select('name,dx,dy,y').eq('cabinet_instance_id', e[l].id))) console.log(' ', l, 'part', p.name, 'y', p.y, 'dy', p.dy, '-> AFF', Number(e[l].pos_z) + Number(p.y), 'to', Number(e[l].pos_z) + Number(p.y) + Number(p.dy))
process.exit(0)
