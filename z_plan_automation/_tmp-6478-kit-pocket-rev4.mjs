// RHK6478 Kitchen TC-07 pocket doors rev 4 (Mark 2026-12-01): Mark lowered TC-07 to 991 high (was 1018; bottom stays 922,
// top now 1913). Nikpol hardware follows the carcass height H = 991:
//   hinge strips H - 244 = 747 (was 774), still 122 up from the carcass bottom
//   hinges 81 in from the strip ends + one in the middle: strip 81 / 374 / 666 = carcass Y 203 / 496 / 788
//   = 200 / 493 / 785 from the door bottom (REVB 3). Doors resolve to 497 x 986.
//   top notches on the end panels follow the carcass top (1913 AFF): TC-02 y 982 (was 1009), TC-12 y 1802 (was 1829).
//   Bottom notches stay (carcass bottom unchanged).
// Updates my own tagged ops IN PLACE. Run: node z_plan_automation/_tmp-6478-kit-pocket-rev4.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const GO = process.argv[2] === 'go'
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', TC07 = '93cbba8e-5220-4899-98d7-6d55f473c58f', TC12 = '96a77767-fb6d-46dc-88ef-65a2c8c85055', TC02 = '1e535dc0-a006-4358-99e8-bc2da34ed072'
const TAG = 'nikpol_pocket'
const cabs = chk('cabs', await sb.from('cabinet_instances').select('id,label,dy,pos_z,rule_overrides,notes').in('id', [TC07, TC12, TC02]))
const c = Object.fromEntries(cabs.map(x => [x.id, x]))
const H = Number(c[TC07].dy), REVB = Number(c[TC07].rule_overrides.REVB), TOP = Number(c[TC07].pos_z) + H
const STRIP = H - 244, stripY = [81, Math.round(STRIP / 2), STRIP - 81], cabY = stripY.map(y => y + 122), doorY = cabY.map(y => y - REVB)
const zones = chk('z', await sb.from('face_zones').select('col_index,dx,dy').eq('cabinet_instance_id', TC07).order('col_index'))
const ops = chk('ops', await sb.from('part_operations').select('id,source_table,source_cabinet_id,source_part_key,operation_key,operation_type,pos_x,pos_y,diameter,parameters').in('source_cabinet_id', [TC07, TC12, TC02]).eq('parameters->>tag', TAG))
const strips = chk('strips', await sb.from('cabinet_custom_parts').select('id,name,dy,y').eq('cabinet_instance_id', TC07).like('name', 'Pocket door hinge strip%'))
const upd = []
for (const o of ops) {
  let y = null
  if (o.source_table === 'face_zones') {            // cups + pilots, keyed hinge_pocket_0_<col>_<n>; pilots keep their +-24
    const n = Number(o.operation_key.split('_').pop()), old = [200, 507, 814][n]
    y = doorY[n] + (Number(o.pos_y) - old)
    if (Math.abs(Number(o.pos_y) - old) > 24.5) { console.log('unexpected door op', o.id, o.pos_y); process.exit(1) }
  } else if (o.source_cabinet_id === TC07) {          // strip pilots, +-16 about 81 / 388 / 695
    const n = [81, 388, 695].findIndex(v => Math.abs(Number(o.pos_y) - v) < 17)
    if (n < 0) { console.log('unexpected strip op', o.id, o.pos_y); process.exit(1) }
    y = stripY[n] + (Number(o.pos_y) - [81, 388, 695][n])
  } else if (/top of TC-07/.test(o.parameters?.note ?? '')) y = TOP - Number(c[o.source_cabinet_id].pos_z) - 11   // notch 22 high, its top edge at the carcass top
  if (y != null && Math.abs(y - Number(o.pos_y)) > 0.01) upd.push({ id: o.id, from: Number(o.pos_y), to: y, what: `${c[o.source_cabinet_id].label} ${o.source_part_key.slice(0, 14)} ${o.operation_type} ${o.diameter ?? ''}` })
}
console.log({ H, TOP, STRIP, stripY, cabY, doorY, doors: zones.map(z => `${z.dx}x${z.dy}`), strips: strips.map(s => `${s.name} ${s.dy} at y ${s.y}`) })
for (const u of upd) console.log(' ', u.what, u.from, '->', u.to)
console.log(upd.length, 'ops to move of', ops.length)
if (!GO) process.exit(0)
if (strips.length !== 2 || ops.length !== 34) { console.log('not as expected - stop'); process.exit(1) }

for (const u of upd) chk('op', await sb.from('part_operations').update({ pos_y: u.to }).eq('id', u.id))
chk('strips', await sb.from('cabinet_custom_parts').update({ dy: STRIP }).in('id', strips.map(s => s.id)))
const d = zones[0]
chk('notes', await sb.from('cabinet_instances').update({ notes: c[TC07].notes.replace(/\(920-\d+\)/, `(920-${TOP})`).replace(/Doors \d+ x \d+/, `Doors ${d.dx} x ${d.dy}`).replace(/80 x \d+ Teak/, `80 x ${STRIP} Teak`) }).eq('id', TC07))

// re-resolve through the app if the dev server is up (custom part + op rows are the source either way)
const up = await fetch('http://localhost:3001/', { headers: { 'x-dev-automation': '1' } }).then(r => r.ok, () => false)
if (up) {
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
  try {
    const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', x => x.dismiss())
    await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000)
    await page.evaluate(([i]) => window.__canvasApi.updateCabinet(i, { dz: 630 }), [TC07]); await sleep(2500)
    const iss = await page.evaluate(() => window.__canvasApi.getIssues())
    for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/TC-07|TC-12|TC-02/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }
    console.log('re-resolved, issues checked:', iss.length, 'cabinets')
  } finally { await browser.close() }
} else console.log('dev server not running - DB rows updated, no re-resolve')
for (const p of chk('cu', await sb.from('cabinet_custom_parts').select('name,dx,dy,x,y,z').eq('cabinet_instance_id', TC07))) console.log('custom', JSON.stringify(p))
console.log(chk('n', await sb.from('cabinet_instances').select('dy,pos_z,notes').eq('id', TC07).single()))
process.exit(0)
