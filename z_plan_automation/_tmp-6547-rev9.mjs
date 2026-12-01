// RHK6547 Laundry rev 9 (Mark 2026-12-02): delete the W/D MODELS TBC note (Mark asked), untape the back edge of the
// TC-01 / TC-02 applied panels (prenest FIX: panels back onto the wall), Notes for Ai layer no print.
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (w, r) => { if (r.error) throw new Error(w + ': ' + r.error.message); return r.data }
const R = '20601f2b-4fa7-49c1-bfff-36d1d53ed308', P = '0e903bed-7a27-4278-a2b1-71e051e14290'
const sleep = ms => new Promise(r => setTimeout(r, ms))

// 1. TBC note: the W/D MODELS TBC text + the cloud round it
const ann = chk('a', await sb.from('room_annotations').select('id,kind,geom,text').eq('room_id', R))
const tbc = ann.filter(a => a.text === 'W/D MODELS TBC' || (a.kind === 'cloud' && a.geom?.pts?.[0]?.x === 60 && a.geom.pts[0].y === -400))
console.log('TBC rows', tbc.map(a => a.kind + ' ' + (a.text ?? '')).join(' | '))
if (tbc.length) {
  const d = await sb.from('room_annotations').delete().in('id', tbc.map(a => a.id))
  if (d.error) { console.log('plain delete refused:', d.error.message); chk('force', await sb.rpc('force_delete_annotations', { ids: tbc.map(a => a.id) })) }
}
console.log('left with TBC:', chk('a2', await sb.from('room_annotations').select('id,kind,text').eq('room_id', R)).filter(a => a.kind === 'cloud' || /TBC/.test(a.text ?? '')).map(a => a.kind + ':' + (a.text ?? '').split('\n')[0]).join(' | ') || 'none')

// 2. applied panels: back edge untaped
const cabs = chk('c', await sb.from('cabinet_instances').select('id,label').eq('room_id', R).in('label', ['TC-01', 'TC-02']))
for (const c of cabs) {
  const cps = chk('cp', await sb.from('cabinet_custom_parts').select('*').eq('cabinet_instance_id', c.id))
  for (const p of cps) {
    console.log(c.label, p.name, 'edges', p.edge_top, p.edge_bottom, p.edge_left, p.edge_right)
    chk('cpu', await sb.from('cabinet_custom_parts').update({ edge_left: false }).eq('id', p.id))
  }
}
// 3. Notes for Ai never prints
const lay = chk('l', await sb.from('job_cad_layers').select('id,name,print').eq('project_id', P))
console.log('layers', lay.map(l => `${l.name}:${l.print}`).join(', '))
for (const l of lay.filter(l => l.name === 'Notes for Ai' && l.print)) chk('lp', await sb.from('job_cad_layers').update({ print: false }).eq('id', l.id))

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 300000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
page.on('dialog', d => { console.log('dialog', d.message()); d.dismiss() })
page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 200)))
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(1500); return r }
try {
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 120000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 120000 }); await sleep(4000)
  for (const l of ['TC-01', 'TC-02']) console.log('re', l, JSON.stringify(await api('updateCabinet', l, { dz: 580 })))
  const issues = await api('getIssues'); let m = 0
  for (const ci of issues) for (const e of [...ci.errors, ...ci.warnings]) { m++; console.log(`  ${ci.label} ${e.code}: ${e.message}`) }
  console.log('issues', m)
} finally { await browser.close() }
process.exit(0)
