// RHK6478 Kitchen (Mark 2026-12-02): "add push to opens where needed in hardware".
// WC-01 / 02 / 03 / 04 doors and the TC-07 pocket doors were handle 'none' (tagged PTO on the drawings only), so the
// pick list counted 5. Each of those doors gets the Push to open product on its Face Grid zone (handle_id) - 8 more.
// Pocket door note on the Wall 2 elevation gets the Nikpol set (POCKETCJ130158A, one set per door = 2).
// Run: node z_plan_automation/_tmp-6478-kit-pto.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', PTO = 'b199eb9d-a6e0-4b5f-95f6-c751f187db6c'
const LABELS = ['WC-01', 'WC-02', 'WC-03', 'WC-04', 'TC-07']
const cabs = chk('c', await sb.from('cabinet_instances').select('id,label,dy,face_grid').eq('room_id', R).in('label', LABELS))
const by = Object.fromEntries(cabs.map(c => [c.label, c]))
const dump = async tag => { for (const l of LABELS) { const z = chk('z', await sb.from('face_zones').select('col_index,dx,dy,x,y,handle').eq('cabinet_instance_id', by[l].id).order('col_index')); console.log(tag, l, z.map(f => `${f.dx}x${f.dy}@${f.x},${f.y} ${f.handle?.name ?? (f.handle?.none ? 'none' : '?')}`).join(' | ')) } }
await dump('before')
if (process.argv[2] !== 'go') process.exit(0)
fs.writeFileSync('z_plan_automation/_tmp-6478-kit-pto.backup.json', JSON.stringify(cabs, null, 2))
for (const l of LABELS) {
  const g = by[l].face_grid
  if (g.zones.some(z => z.face_type !== 'door' || (z.handle_id && z.handle_id !== 'none'))) { console.log(l, 'zones not as expected - stop'); process.exit(1) }
  chk('u ' + l, await sb.from('cabinet_instances').update({ face_grid: { ...g, zones: g.zones.map(z => ({ ...z, handle_id: PTO })) } }).eq('id', by[l].id))
}
const note = chk('n', await sb.from('room_annotations').select('id,text').eq('room_id', R).like('text', 'POCKET DOORS%')).find(Boolean)
if (note && !/POCKETCJ/.test(note.text)) chk('nu', await sb.from('room_annotations').update({ text: note.text + '\n2 x Nikpol POCKETCJ130158A sets' }).eq('id', note.id))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  for (const l of LABELS) { await open(); const r = await api('updateCabinet', by[l].id, { dy: Number(by[l].dy) }); console.log(l, 're-resolve', typeof r === 'string' ? r : 'ok') }
  await open()
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
} finally { await browser.close() }
await dump('after')
process.exit(0)
