// RHK6478 Kitchen (Mark 2026-12-01): ventilation for the integrated Liebherr fridge / freezer housings TC-04 / TC-05.
//  1. KICK 2 under them: vent 400 wide under each housing (centres 300 / 900 along the 1200 kick), cut as a 400 x 60 notch
//     down from the TOP edge of the kick face and of the sub front behind it (kick parts take a drawn shape only - no
//     holes - so Edit Part Shape; 40 of face left at the floor).
//  2. TC-04 / TC-05 bottom + top: 400 x 60 notch off the back edge, centred (native part cut-outs).
//  3. WC-05 overhead: 630 -> 530 deep, brought forward 100 (pos_y 100) so the air runs up behind it. Fronts stay flush.
// Run: node z_plan_automation/_tmp-6478-kit-fridge-vents.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const TC04 = '037bce3d-0e60-41fe-b466-681718daf538', TC05 = '50458ace-b2b2-4945-8503-458aff25dbef', WC05 = '56887a46-9b9a-436b-9a6a-c6eee9bfc55a', KICK2 = 'c57c05d3-a134-4afa-9b79-91d03d06beb3'
const VW = 400, VD = 60
const cabs = chk('cabs', await sb.from('cabinet_instances').select('id,label,dx,dy,dz,pos_x,pos_y,part_cutouts').in('id', [TC04, TC05, WC05, KICK2]))
const by = Object.fromEntries(cabs.map(c => [c.id, c]))
const k = by[KICK2]
const tk = chk('tk', await sb.from('toekick_parts').select('part_key,sort_order,dx,dy').eq('cabinet_instance_id', KICK2).in('part_key', ['kick_front_face', 'kick_sub_front']))
if (tk.length !== 2) { console.log('KICK 2 face / sub front not single pieces:', JSON.stringify(tk)); process.exit(1) }
// vent centres along the kick = the centre of each housing
const centres = [TC04, TC05].map(id => Number(by[id].pos_x) + Number(by[id].dx) / 2 - Number(k.pos_x))
// Shape frame (Part Editor display frame, y DOWN): x along the board, y from its top edge.
const shapeFor = (L, Hh) => {
  const pts = [[0, 0]]
  for (const c of centres) pts.push([c - VW / 2, 0], [c - VW / 2, VD], [c + VW / 2, VD], [c + VW / 2, 0])
  pts.push([L, 0], [L, Hh], [0, Hh])
  const segments = pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return { type: 'line', p0: { x: p[0], y: p[1] }, p1: { x: q[0], y: q[1] }, edge: { band: false, profile: 'square' } } })
  return { segments, meta: { closed: true, segmentCount: segments.length, bounds: { minX: 0, minY: 0, maxX: L, maxY: Hh }, originShift: { dx: 0, dy: 0 }, bandedEdges: 0, tapeLengthMM: 0, sizeSlots: { across: 'sw', up: 'sh' }, baseAtSave: { w: L, h: Hh } } }
}
const shapes = tk.map(p => ({ part_key: `tk_${p.part_key}_${p.sort_order}`, ...shapeFor(Number(p.dy), Number(p.dx)) }))
const vent = { id: 'vent', kind: 'notch', shape: 'rect', w: VW, d: VD, radius: 0, x: { from: 'centre', off: 0 }, y: { from: 'back', off: 0 }, edge: 'back', depth: null, source: 'user' }
console.log('vent centres on KICK 2:', centres)
console.log('shapes:', shapes.map(s => `${s.part_key} ${s.meta.baseAtSave.w}x${s.meta.baseAtSave.h} ${s.segments.length} segs`).join(' | '))
console.log('WC-05 now', by[WC05].dz, 'deep at pos_y', by[WC05].pos_y)
if (process.argv[2] !== 'go') { console.log(JSON.stringify(shapes[0].segments.map(s => [s.p0.x, s.p0.y]))); process.exit(0) }
if (Number(by[WC05].dz) !== 630 || Number(by[WC05].pos_y) !== 0) { console.log('WC-05 not as expected - stop'); process.exit(1) }

// 1. kick shapes (append-only revisions)
for (const s of shapes) {
  const head = chk('head', await sb.from('part_shape_overrides').select('revision').eq('cabinet_id', KICK2).eq('part_key', s.part_key).order('revision', { ascending: false }).limit(1))
  chk('shape', await sb.from('part_shape_overrides').insert({ cabinet_id: KICK2, part_key: s.part_key, revision: (head[0]?.revision ?? 0) + 1, segments: s.segments, meta: s.meta }))
}
// 2. housing cut-outs (keep anything already there)
for (const id of [TC04, TC05]) {
  const pc = { ...(by[id].part_cutouts ?? {}) }
  for (const key of ['case_bottom', 'case_full_top']) pc[key] = [...(pc[key] ?? []).filter(c => c.id !== 'vent'), vent]
  chk('pc', await sb.from('cabinet_instances').update({ part_cutouts: pc }).eq('id', id))
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(90000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  await open()
  // 3. WC-05 shallower, then forward
  console.log('WC-05', JSON.stringify(await api('updateCabinet', WC05, { dz: 530 })))
  chk('wc05', await sb.from('cabinet_instances').update({ pos_y: 100, notes: '# 20 / 21 PTO pair over the fridge + freezer 1913-2672, 1 adj (middle). 530 deep, 100 off the wall: fridge vent air runs up behind it' }).eq('id', WC05))
  await open()
  for (const id of [WC05, TC04, TC05, KICK2]) await api('updateCabinet', id, { dz: id === WC05 ? 530 : 630 })
  const iss = await api('getIssues')
  for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/TC-04|TC-05|WC-05|KICK 2/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }
} finally { await browser.close() }
for (const id of [TC04, TC05]) for (const p of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,outline').eq('cabinet_instance_id', id).in('part_key', ['bottom', 'full_top'])))
  console.log(by[id].label, p.part_key, `${p.dy}x${p.dx}`, 'outline', JSON.stringify((p.outline ?? []).map(q => [q.x, q.y])))
const w = chk('w', await sb.from('cabinet_instances').select('dx,dy,dz,pos_x,pos_y').eq('id', WC05).single()); console.log('WC-05', JSON.stringify(w))
for (const z of chk('z', await sb.from('face_zones').select('col_index,dx,dy,z').eq('cabinet_instance_id', WC05))) console.log('WC-05 door', JSON.stringify(z), 'front face off the wall', Number(w.pos_y) + Number(z.z) + 18)
for (const p of chk('wp', await sb.from('case_parts').select('part_key,dx,dy').eq('cabinet_instance_id', WC05))) console.log('WC-05', p.part_key, `${p.dx}x${p.dy}`)
process.exit(0)
