// RHK6478 Kitchen oven tower (Mark 2026-12-02): the gap between BC-13 and WC-06 = 1200 (was 1216.5).
// The 2 x 60 ovens fit in 1200 and the shelf between them sits inside that, so no 16.5 allowed for it.
//   BC-13 drawer 100-500 -> 100-516.5 (dy 416.5)
//   TC-11 oven core 500-1716.5 -> 516.5-1716.5 (dy 1200); shelf in the middle: niches 591.75 each (Neff spec 585-595)
//   WC-06 not touched (1716.5-2672)
// Run: node z_plan_automation/_tmp-6478-kit-oven-1200.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const GAP = 1200, T = 16.5
const all = chk('cabs', await sb.from('cabinet_instances').select('id,label,dx,dy,dz,pos_x,pos_y,pos_z,notes').eq('room_id', R).in('label', ['BC-13', 'TC-11', 'WC-06']))
const c = Object.fromEntries(all.map(x => [x.label, x]))
const show = rows => rows.map(x => `${x.label} ${Number(x.pos_z)}-${Number(x.pos_z) + Number(x.dy)}`).join(' | ')
console.log('before', show(all))
const wcBot = Number(c['WC-06'].pos_z)                       // 1716.5
const bcTop = wcBot - GAP                                    // 516.5
const bcDy = bcTop - Number(c['BC-13'].pos_z)                // 416.5
const niche = (GAP - T) / 2                                  // 591.75
console.log('gap now', wcBot - (Number(c['BC-13'].pos_z) + Number(c['BC-13'].dy)), '-> BC-13 dy', bcDy, 'TC-11', bcTop, '-', wcBot, 'niches', niche)
if (process.argv[2] !== 'go') process.exit(0)
if (Number(c['BC-13'].dy) !== 400 || Number(c['TC-11'].pos_z) !== 500 || Number(c['TC-11'].dy) !== 1216.5) { console.log('not as expected - stop'); process.exit(1) }

const parts = chk('cu', await sb.from('cabinet_custom_parts').select('*').eq('cabinet_instance_id', c['TC-11'].id))
const fx = chk('fx', await sb.from('room_fixtures').select('id,name,z,height').eq('room_id', R).eq('kind', 'Oven').order('z'))
if (parts.length !== 5 || fx.length !== 2) { console.log('TC-11 parts / ovens not as expected', parts.length, fx.length); process.exit(1) }
fs.writeFileSync('z_plan_automation/_tmp-6478-kit-oven-1200.backup.json', JSON.stringify({ cabs: all, parts, fx }, null, 2))

// TC-11 parts follow the opening: cleats one niche high, shelf between the niches
const H = '(cab.h - t.gable) / 2'
for (const p of parts) {
  let u
  if (p.name === 'Oven Cleat L' || p.name === 'Oven Cleat R') u = { dy: niche, expressions: { ...p.expressions, dy: H } }
  else if (p.name === 'Oven 2 Shelf') u = { y: niche, expressions: { ...p.expressions, y: H } }
  else if (p.name.startsWith('Oven 2 Cleat')) u = { y: niche + T, dy: niche, expressions: { ...p.expressions, y: '(cab.h + t.gable) / 2', dy: H } }
  else { console.log('unknown part', p.name); process.exit(1) }
  chk('part ' + p.name, await sb.from('cabinet_custom_parts').update(u).eq('id', p.id))
}
chk('tc11', await sb.from('cabinet_instances').update({
  pos_z: bcTop,
  notes: `# 3 oven core: Neff B69FS5CY0A + B69VS73Y0A 60 x 60 ovens stacked (Z912BDY0 120 FlexDesign kit), ${bcTop}-${wcBot} = 1200 opening, shelf inside it: niches ${niche} (spec 585-595 x 560-568)`,
}).eq('id', c['TC-11'].id))
chk('bc13', await sb.from('cabinet_instances').update({ notes: `# 3 one drawer under the ovens, 100-${bcTop}` }).eq('id', c['BC-13'].id))

const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  await open()
  console.log('BC-13', typeof (await api('updateCabinet', c['BC-13'].id, { dy: bcDy })) === 'string' ? 'ERR' : 'ok')
  await open()
  console.log('TC-11', typeof (await api('updateCabinet', c['TC-11'].id, { dy: GAP })) === 'string' ? 'ERR' : 'ok')
  await open()
  // oven faces (595) spread in the 1200: 2 at the bottom, 2 under WC-06
  const zs = [bcTop + 2, wcBot - 2 - Number(fx[1].height)]
  for (let i = 0; i < 2; i++) { const r = await api('updateFixture', fx[i].id, { z: zs[i] }); console.log('oven', i + 1, 'z', zs[i], typeof r === 'string' ? r : 'ok') }
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/BC-13|TC-11|WC-06/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
  await sleep(3000)
} finally { await browser.close() }

// elevation note
const an = chk('an', await sb.from('room_annotations').select('id,text').eq('room_id', R).like('text', '2 x NEFF 60 OVENS%'))
for (const a of an) chk('an up', await sb.from('room_annotations').update({ text: a.text.replace('500-1716.5', `${bcTop}-${wcBot} (1200 opening)`) }).eq('id', a.id))
console.log('notes updated', an.length)

const after = chk('after', await sb.from('cabinet_instances').select('label,dy,pos_z').eq('room_id', R).in('label', ['BC-13', 'TC-11', 'WC-06']))
console.log('after', show(after))
for (const p of chk('p', await sb.from('cabinet_custom_parts').select('name,dx,dy,dz,x,y,z').eq('cabinet_instance_id', c['TC-11'].id))) console.log(' TC-11', p.name, `${p.dx}x${p.dy}x${p.dz}`, 'y', p.y)
for (const z of chk('z', await sb.from('face_zones').select('dx,dy,y').eq('cabinet_instance_id', c['BC-13'].id))) console.log(' BC-13 front', z.dx, 'x', z.dy, 'y', z.y)
for (const q of chk('cp', await sb.from('case_parts').select('part_key,dx,dy,y').eq('cabinet_instance_id', c['BC-13'].id))) console.log(' BC-13', q.part_key, `${q.dx}x${q.dy}`, 'y', q.y)
for (const f of chk('f', await sb.from('room_fixtures').select('name,z,height,cabinet_id').eq('room_id', R).eq('kind', 'Oven').order('z'))) console.log(' oven', f.name, f.z, '-', Number(f.z) + Number(f.height), f.cabinet_id === c['TC-11'].id ? 'linked TC-11' : 'link ' + f.cabinet_id)
process.exit(0)
