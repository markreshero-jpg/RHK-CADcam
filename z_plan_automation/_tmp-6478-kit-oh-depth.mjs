// RHK6478 Kitchen cooktop overheads (Mark 2026-12-01): deeper for a 20 stone splashback + LED route + the hood cut-out.
// Option 1: carcass 400 -> 440 (WC-02 / WC-03 / WC-04), under panel WC-07 FLUSH with the carcass (380 -> 440, no 20 set-back),
// 460 over the doors, shadowline WC-09 440. From the wall out on the under panel:
//   0-20 stone | 30-48.5 LED route (full width, wall side of the hood) | 58.5-418.5 hood frame (360) | cut-out 73.5-403.5 (330)
//   | 21.5 land to the panel front (440)
// Rangehood block on WC-03: hole setback 36 -> 36.5 (cut-out front 403.5), flue notch 250 -> 290 deep (the hood moved 39.5
// forward: 200 outlet now centred ~176.5 off the wall, to 276.5).
// LED: 18.5 x 9 pocket in the under panel UNDERSIDE, T110 8mm, 6 past both ends.
// Doors: no set-back to grab now -> PTO (as WC-05 / WC-06 on this wall), PTO tags on the elevation.
// Run: node z_plan_automation/_tmp-6478-kit-oh-depth.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', WALL2 = '59df77b8-5806-4626-8a0c-8ef2abc3f3ce'
const T110 = '12163452-ea8f-407e-85a9-340204dc0e5f', CADLAYER = '2931a12f-666e-4f16-9840-8a8b4e09da50'
const D = 440, LED0 = 30, LEDW = 18.5, HOLE_FRONT = 403.5
const all = chk('cabs', await sb.from('cabinet_instances').select('id,label,dx,dy,dz,pos_x,pos_y,pos_z,rangehood,bulkhead,notes').eq('room_id', R).in('label', ['WC-02', 'WC-03', 'WC-04', 'WC-07', 'WC-09']))
const c = Object.fromEntries(all.map(x => [x.label, x]))
console.log('before', all.map(x => `${x.label} ${x.dx}x${x.dy}x${x.dz}`).join(' | '))
if (process.argv[2] !== 'go') process.exit(0)
if (['WC-02', 'WC-03', 'WC-04'].some(l => Number(c[l].dz) !== 400) || Number(c['WC-07'].dz) !== 380) { console.log('depths not as expected - stop'); process.exit(1) }
const up = chk('up', await sb.from('cabinet_custom_parts').select('id,name').eq('cabinet_instance_id', c['WC-07'].id))
if (up.length !== 1) { console.log('WC-07 parts', JSON.stringify(up)); process.exit(1) }

// what the bridge doesn't carry
const rh = c['WC-03'].rangehood
chk('rh', await sb.from('cabinet_instances').update({
  rangehood: { ...rh, hole: { ...rh.hole, setback: D - HOLE_FRONT }, flue: { ...rh.flue, d: 290 } },
  notes: '# 18 RANGEHOOD cupboard: Falmec FP3MLD90S2 90 deep undermount (cut-out 824 x 330, 73.5-403.5 off the wall), duct up through it, no shelves. 440 deep, PTO',
}).eq('id', c['WC-03'].id))
const bh = c['WC-09'].bulkhead
chk('bh', await sb.from('cabinet_instances').update({ bulkhead: { ...bh, left: { ...bh.left, depth: D }, right: { ...bh.right, depth: D }, bottom: { ...bh.bottom, depth: D } } }).eq('id', c['WC-09'].id))
chk('n2', await sb.from('cabinet_instances').update({ notes: '# 17 overhead 1530-2672, single door hinged left (off the TEPF), 2 adj, 440 deep, PTO, LED strip under' }).eq('id', c['WC-02'].id))
chk('n4', await sb.from('cabinet_instances').update({ notes: '# 19 overhead 1530-2672, single door hinged right (off the TEPF), 2 adj, 440 deep, PTO, LED strip under' }).eq('id', c['WC-04'].id))
chk('n7', await sb.from('cabinet_instances').update({ notes: '18 under panel under the cooktop overheads, FLUSH with the 440 carcasses (doors PTO). 20 stone splashback behind; LED route 18.5 x 9 in the underside 30-48.5 off the wall, full width; rangehood cut-out 824 x 330 at 73.5-403.5 off the wall' }).eq('id', c['WC-07'].id))

const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  for (const l of ['WC-02', 'WC-03', 'WC-04', 'WC-07', 'WC-09']) {
    await open()
    const r = await api('updateCabinet', c[l].id, { dz: D })
    console.log(l, typeof r === 'string' ? r : 'ok')
  }
  // LED route in the under panel underside (flat custom part: pos_x = depth from the back, pos_y = across from the left end)
  const W = Number(c['WC-07'].dx)
  chk('led', await sb.from('part_operations').insert({
    source_table: 'custom_parts', source_cabinet_id: c['WC-07'].id, source_part_key: `custom_${up[0].id}`, operation_type: 'route', operation_action: 'pocket', operation_role: 'local',
    plane_kind: 'face_back', pos_x: LED0 + LEDW / 2, pos_y: W / 2, size_dx: LEDW, size_dy: W + 12, size_dz: 9, depth: 9,
    router_tool_id: T110, auto_tool: false, fill_strategy: 'raster', raster_angle_deg: 90, raster_stepover_pct: 40,
    output_to_cnc: true, angle_ax: 0, angle_ay: 0, angle_az: 0, repeat_count: 1, is_master: false, sort_order: 0,
    parameters: { note: 'Recessed LED strip route 18.5 x 9 in the underside, 30 off the wall (10 clear of the 20 stone splashback), full width, 6 past both ends, behind the rangehood cut-out' },
  }))
  await open()
  for (const l of ['WC-03', 'WC-07']) await api('updateCabinet', c[l].id, { dz: D })
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/WC-0[23479]/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
} finally { await browser.close() }

// PTO tags: bottom corner at the non-hinged edge, 60 above the door bottom (1548)
const y = -(1548 + 60)
const xs = [Number(c['WC-02'].pos_x) + Number(c['WC-02'].dx) - 110, Number(c['WC-03'].pos_x) + Number(c['WC-03'].dx) / 2 - 110, Number(c['WC-03'].pos_x) + Number(c['WC-03'].dx) / 2 + 30, Number(c['WC-04'].pos_x) + 30]
chk('pto', await sb.from('room_annotations').insert(xs.map((x, i) => ({ room_id: R, wall_id: WALL2, wall_side: 'face', view: 'elevation', kind: 'text', text: 'PTO', style: { size: 2.5 }, geom: { at: { x, y } }, cad_layer_id: CADLAYER, sort_order: 70 + i }))))

const after = chk('after', await sb.from('cabinet_instances').select('label,dx,dy,dz,pos_y').eq('room_id', R).in('label', ['WC-02', 'WC-03', 'WC-04', 'WC-07', 'WC-09']))
console.log('after', after.map(x => `${x.label} ${x.dx}x${x.dy}x${x.dz}`).join(' | '))
const p = chk('p', await sb.from('cabinet_custom_parts').select('dx,dy,outline,cutouts').eq('id', up[0].id).single())
console.log('under panel', p.dx, 'x', p.dy, 'cutouts', JSON.stringify((p.cutouts ?? []).map(k => k.pts.map(q => [q.x, q.y]))), 'outline', JSON.stringify((p.outline ?? []).map(q => [q.x, q.y])))
for (const q of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,x,y,z').eq('cabinet_instance_id', c['WC-03'].id))) console.log('WC-03', q.part_key, `${q.dx}x${q.dy}`, 'at', q.x, q.y, q.z)
for (const z of chk('z', await sb.from('face_zones').select('cabinet_instance_id,col_index,z,dz').in('cabinet_instance_id', [c['WC-02'].id, c['WC-03'].id, c['WC-04'].id]))) console.log('door face at', Number(z.z) + Number(z.dz))
process.exit(0)
