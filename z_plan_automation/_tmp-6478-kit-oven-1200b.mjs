// RHK6478 Kitchen (Mark 2026-12-02): finish _tmp-6478-kit-oven-1200.mjs (page load timed out after BC-13) +
// TC-07 pocket door hinge strips: hinge plate pilots to the OTHER face of each strip (L face_back -> face_front, R face_front -> face_back).
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const TC11 = 'a2162dfe-0989-41e4-97f3-8dafb5a07de1', BC13 = '0c8564c1-92be-4a3c-8004-699870829dc9', TC07 = '93cbba8e-5220-4899-98d7-6d55f473c58f'
const STRIP_L = 'custom_09ca17e6-41aa-4c80-b04f-1fbeee097421', STRIP_R = 'custom_86d9289f-7d36-46fd-bdfe-33e4a1216bf1'
const what = process.argv[2]

if (what === 'strips') {
  const ops = chk('ops', await sb.from('part_operations').select('id,source_part_key,plane_kind').eq('source_cabinet_id', TC07).in('source_part_key', [STRIP_L, STRIP_R]).eq('operation_type', 'drill'))
  const l = ops.filter(o => o.source_part_key === STRIP_L), r = ops.filter(o => o.source_part_key === STRIP_R)
  if (l.length !== 6 || r.length !== 6 || l.some(o => o.plane_kind !== 'face_back') || r.some(o => o.plane_kind !== 'face_front')) { console.log('strip ops not as expected', JSON.stringify(ops)); process.exit(1) }
  chk('l', await sb.from('part_operations').update({ plane_kind: 'face_front' }).in('id', l.map(o => o.id)))
  chk('r', await sb.from('part_operations').update({ plane_kind: 'face_back' }).in('id', r.map(o => o.id)))
  console.log('strip pilots flipped: L -> face_front (right face), R -> face_back (left face)')
}

const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const logs = []; page.on('console', m => { const t = m.text(); if (/handOpMarkers|hand ops not drawn/.test(t)) logs.push(t) })
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  await open()
  if (what === 'oven') {
    const r = await api('updateCabinet', TC11, { dy: 1200 }); console.log('TC-11', typeof r === 'string' ? r : 'ok')
    await open()
    const fx = chk('fx', await sb.from('room_fixtures').select('id,z,height').eq('room_id', R).eq('kind', 'Oven').order('z'))
    const zs = [516.5 + 2, 1716.5 - 2 - Number(fx[1].height)]
    for (let i = 0; i < 2; i++) { const q = await api('updateFixture', fx[i].id, { z: zs[i] }); console.log('oven', i + 1, 'z', zs[i], typeof q === 'string' ? q : 'ok') }
  } else if (what === 'strips') {
    const r = await api('updateCabinet', TC07, { dz: 630 }); console.log('TC-07 re-resolve', typeof r === 'string' ? r : 'ok')
    await open()
  }
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/BC-13|TC-11|WC-06|TC-07/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
  await sleep(3000)
  for (const l of logs) console.log('console:', l)
} finally { await browser.close() }

if (what === 'oven') {
  const an = chk('an', await sb.from('room_annotations').select('id,text').eq('room_id', R).like('text', '2 x NEFF 60 OVENS%'))
  for (const a of an) chk('an up', await sb.from('room_annotations').update({ text: a.text.replace('500-1716.5', '516.5-1716.5 (1200 opening)') }).eq('id', a.id))
  console.log('elevation note updated', an.length)
  for (const x of chk('after', await sb.from('cabinet_instances').select('label,dy,pos_z').eq('room_id', R).in('label', ['BC-13', 'TC-11', 'WC-06']))) console.log(x.label, Number(x.pos_z), '-', Number(x.pos_z) + Number(x.dy))
  for (const p of chk('p', await sb.from('cabinet_custom_parts').select('name,dx,dy,dz,y').eq('cabinet_instance_id', TC11))) console.log(' TC-11', p.name, `${p.dx}x${p.dy}x${p.dz}`, 'y', p.y)
  for (const z of chk('z', await sb.from('face_zones').select('dx,dy,y').eq('cabinet_instance_id', BC13))) console.log(' BC-13 front', z.dx, 'x', z.dy, 'y', z.y)
  for (const q of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,y').eq('cabinet_instance_id', BC13))) console.log(' BC-13', q.part_key, `${q.dx}x${q.dy}`, 'y', q.y)
  for (const f of chk('f', await sb.from('room_fixtures').select('name,z,height,cabinet_id').eq('room_id', R).eq('kind', 'Oven').order('z'))) console.log(' oven', f.name, f.z, '-', Number(f.z) + Number(f.height), f.cabinet_id === TC11 ? 'linked TC-11' : 'link ' + f.cabinet_id)
} else if (what === 'strips') {
  for (const o of chk('o', await sb.from('part_operations').select('source_part_key,plane_kind,pos_x,pos_y').eq('source_cabinet_id', TC07).in('source_part_key', [STRIP_L, STRIP_R]).order('source_part_key').order('pos_y'))) console.log(o.source_part_key === STRIP_L ? 'L' : 'R', o.plane_kind, o.pos_x, o.pos_y)
}
process.exit(0)
