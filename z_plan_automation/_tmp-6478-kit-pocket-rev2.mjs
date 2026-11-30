// RHK6478 Kitchen TC-07 pocket doors rev 2 (Mark 2026-12-01): carcass 630 deep on the wall (was 600, 30 off), no bottom +
// reveals 3 bottom / 2 top (Mark set these in the app) -> doors 496 x 1015, 3 hinges a door (was 4).
// Hinge heights are fixed by the Nikpol hinge strip, not the door: the strip is H - 244 = 776 (the carriages take 122 at the
// top + bottom of the carcass) and its end hinges sit 81 in, so the outer hinges are 203 off the carcass top / bottom.
// Hinges at carcass Y 203 / 510 / 817 -> 200 / 507 / 814 from the door bottom, 81 / 388 / 695 from the strip bottom.
// Run: node z_plan_automation/_tmp-6478-kit-pocket-rev2.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const GO = process.argv[2] === 'go'
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', TC07 = '93cbba8e-5220-4899-98d7-6d55f473c58f'
const TAG = 'nikpol_pocket', C = 630, DW = 496, STRIP_W = 80
const cab = chk('cab', await sb.from('cabinet_instances').select('*').eq('id', TC07).single())
const REVB = cab.rule_overrides.REVB
const CAB_Y = [203, 510, 817], hingeY = CAB_Y.map(y => y - REVB), stripY = CAB_Y.map(y => y - 122)
const strips = chk('strips', await sb.from('cabinet_custom_parts').select('id,name').eq('cabinet_instance_id', TC07).like('name', 'Pocket door hinge strip%'))
const opBase = { operation_role: 'local', output_to_cnc: true, angle_ax: 0, angle_ay: 0, angle_az: 0, repeat_count: 1, is_master: false }
const ops = []
for (const [col, left] of [[0, true], [1, false]]) {
  const cx = left ? 25 : DW - 25, px = left ? 31 : DW - 31
  hingeY.forEach((y, n) => {
    const b = { ...opBase, source_table: 'face_zones', source_cabinet_id: TC07, source_part_key: `zone_0_${col}`, operation_type: 'drill', operation_key: `hinge_pocket_0_${col}_${n}`,
      plane_kind: 'face_back', output_face: 'front', auto_tool: true }
    ops.push({ ...b, pos_x: cx, pos_y: y, diameter: 35, depth: 12, sort_order: n * 3, parameters: { tag: TAG, note: 'Nikpol pocket door hinge cup 35 x 12, 25 in from the hinge edge' } })
    for (const dy of [-24, 24]) ops.push({ ...b, pos_x: px, pos_y: y + dy, diameter: 3, depth: 5, sort_order: n * 3 + 1, parameters: { tag: TAG, note: 'Nikpol hinge pilot 3 x 5' } })
  })
}
for (const s of strips) for (const [n, y] of stripY.entries()) for (const d of [-16, 16]) ops.push({
  ...opBase, source_table: 'custom_parts', source_cabinet_id: TC07, source_part_key: `custom_${s.id}`, operation_type: 'drill',
  plane_kind: / L$/.test(s.name) ? 'face_back' : 'face_front', pos_x: STRIP_W - 22, pos_y: y + d, diameter: 3, depth: 5, auto_tool: true, sort_order: n,
  parameters: { tag: TAG, note: 'Nikpol hinge plate pilot 3 x 5, pair 32 apart, 22 in from the front edge' },
})
console.log({ REVB, hingeY, stripY, ops: ops.length, strips: strips.map(s => s.name) })
if (!GO) process.exit(0)
if (strips.length !== 2) { console.log('expected 2 hinge strips'); process.exit(1) }

const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const open = async () => {
  const page = await browser.newPage(); page.on('dialog', d => d.dismiss())
  await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 })
  await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000)
  return page
}
try {
  chk('posy', await sb.from('cabinet_instances').update({ pos_y: 0, notes: cab.notes.replace('884 carcass 600 deep, 30 off the wall', '884 carcass 630 deep, no bottom').replace('Doors 496 x 1002, 4 hinges each', 'Doors 496 x 1015, 3 hinges each') }).eq('id', TC07))
  chk('strip z', await sb.from('cabinet_custom_parts').update({ z: C - 15 - STRIP_W }).in('id', strips.map(s => s.id)))
  // only my own tagged door + strip ops on TC-07 (the end panel notches sit on TC-12 / TC-02 and stay)
  chk('del', await sb.from('part_operations').delete().eq('source_cabinet_id', TC07).eq('parameters->>tag', TAG))
  let page = await open()
  await page.evaluate(([i, d]) => window.__canvasApi.updateCabinet(i, { dz: d }), [TC07, C]); await sleep(2500)
  chk('ops', await sb.from('part_operations').insert(ops))
  await page.close()
  page = await open()
  await page.evaluate(([i, d]) => window.__canvasApi.updateCabinet(i, { dz: d }), [TC07, C]); await sleep(2500)
  const iss = await page.evaluate(() => window.__canvasApi.getIssues())
  for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/TC-07/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }
} finally { await browser.close() }
const c2 = chk('c2', await sb.from('cabinet_instances').select('dx,dy,dz,pos_x,pos_y,pos_z,bottom_type,rule_overrides').eq('id', TC07).single())
console.log('TC-07', JSON.stringify(c2))
for (const z of chk('z', await sb.from('face_zones').select('col_index,dx,dy,x,y,z').eq('cabinet_instance_id', TC07).order('col_index'))) console.log('door', JSON.stringify(z))
for (const p of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,dz,x,y,z').eq('cabinet_instance_id', TC07))) console.log('case', JSON.stringify(p))
for (const p of chk('ip', await sb.from('internal_parts').select('part_type,dx,dy,dz,x,y,z').eq('cabinet_instance_id', TC07))) console.log('int', JSON.stringify(p))
for (const p of chk('cu', await sb.from('cabinet_custom_parts').select('name,dx,dy,x,y,z').eq('cabinet_instance_id', TC07))) console.log('custom', JSON.stringify(p))
const left = chk('left', await sb.from('part_operations').select('id').eq('source_cabinet_id', TC07).eq('parameters->>tag', TAG))
console.log('tagged ops on TC-07:', left.length, '(expect', ops.length, ')')
process.exit(0)
