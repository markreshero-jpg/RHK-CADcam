// RHK6478 Kitchen (Mark 2026-12-02): 30 bulkhead on top of the Wall 6 side unit (under the stair stringer).
// Unit tops 1300, raw stringer 1320 AFF. Wall 6 gets its real "ceiling": height 1320, soffit 20 -> wall-cab top 1300.
// BH (auto height, +10 past the stringer for scribing) = 30 high, 1300-1330, full run 1110 over the fillers,
// fascia flush with the door faces, 2pac like the cupboards, L cleat, no returns (wall both ends).
// Run: node z_plan_automation/_tmp-6478-kit-side-bh.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', W6 = '5e7a8bef-471d-46b1-8bc2-1aed128ccdb8', SATIN18 = 'b07a7e40-facd-4cdf-8856-60712e940b44'
const STRINGER = 1320, TOP = 1300, LEN = 1110, D = 630, TAG = 'BH bulkhead over the side unit'
const wall = chk('w', await sb.from('walls').select('*').eq('id', W6).single())
console.log('Wall 6', wall.height, wall.soffit_height, wall.length)
if (process.argv[2] !== 'go') process.exit(0)
if (Number(wall.length) !== LEN) { console.log('wall length changed - stop'); process.exit(1) }
chk('wall', await sb.from('walls').update({ height: STRINGER, soffit_height: STRINGER - TOP }).eq('id', W6))

const cabsNow = async () => chk('cabs', await sb.from('cabinet_instances').select('id,label,notes,bulkhead').eq('room_id', R))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
let bh
try {
  bh = (await cabsNow()).find(c => (c.notes ?? '').startsWith(TAG))
  if (!bh) {
    await open()
    const before = new Set((await cabsNow()).map(c => c.id))
    const r = await api('placeCabinet', { def: 'BH', wall: W6, offset: 0, dx: LEN })
    if (typeof r === 'string') { console.log('place', r); process.exit(1) }
    await sleep(1500)
    bh = (await cabsNow()).find(c => !before.has(c.id))
    if (!bh) { console.log('BH not found after placing'); process.exit(1) }
    const old = bh.bulkhead ?? {}
    chk('bh', await sb.from('cabinet_instances').update({
      bulkhead: { ...old, kind: 'bulkhead', front: 'doors', auto_h: true, h_adjust: 10, cleat: true, grain: 'vertical',
        left: { ...(old.left ?? { depth: 0, joint: 'mitre' }), on: false }, right: { ...(old.right ?? { depth: 0, joint: 'mitre' }), on: false }, bottom: { ...(old.bottom ?? { depth: 0, joint: 'mitre' }), on: false } },
      material_overrides: { exposed: SATIN18 },
      notes: `${TAG} (Wall 6, under the stair stringer): 30 high, ${TOP}-${TOP + 30} = 20 to the raw stringer at ${STRINGER} + 10 past it to scribe; 2pac, fascia flush with the door faces, no returns (Mark 2026-12-02)`,
    }).eq('id', bh.id))
  }
  console.log('bulkhead', bh.label)
  await open()
  console.log('size', typeof (await api('updateCabinet', bh.id, { dx: LEN, dy: 30, dz: D })) === 'string' ? 'ERR' : 'ok')
  await open()
  const st = await api('getState')
  for (const c of (st?.cabinets ?? []).filter(c => c.wall === 'Wall 6')) console.log('state', c.label, 'offset', c.offset, c.dx, c.dy, c.dz, 'z', c.z ?? c.pos_z ?? '')
  const rp = await api('getResolved', bh.id)
  console.log('parts', (rp?.case_parts ?? []).map(p => `${p.part_key} ${p.DX}x${p.DY}x${p.DZ} @ ${p.X},${p.Y},${p.Z}`).join(' | '), JSON.stringify(rp?.errors ?? []), JSON.stringify(rp?.warnings ?? []))
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
  await api('openCabinet', bh.id); await sleep(6000)
  await page.setViewport({ width: 1600, height: 1000 }); await sleep(1500)
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
} finally { await browser.close() }
const c = chk('a', await sb.from('cabinet_instances').select('label,pos_x,pos_y,pos_z,rotation,dx,dy,dz,bulkhead,assembly_class').eq('id', bh.id).single())
console.log(JSON.stringify(c))
for (const p of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,dz,x,y,z,material_id').eq('cabinet_instance_id', bh.id))) console.log('   ', p.part_key, `${p.dx}x${p.dy}x${p.dz}`, 'at', p.x, p.y, p.z, p.material_id === SATIN18 ? '2pac' : p.material_id.slice(0, 8))
process.exit(0)
