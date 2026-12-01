// RHK6478 Kitchen (Mark 2026-12-02): BC-06 oil & spice pull-out - drawer box back 100 taller (166 -> 266) with its
// two side edges taped as well as the top; gallery rails go on by hand. Cabinet drawerbox_overrides:
// DB_BACK_HEIGHT_ADJUST 12 -> -88, DB_EDGING.db_back top + left + right. Later: a saved library cabinet that
// drills + draws the gallery rails.
// Run: node z_plan_automation/_tmp-6478-kit-bc06-back.mjs go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', UP = 100
const c = chk('c', await sb.from('cabinet_instances').select('id,dy,drawerbox_overrides,resolved_drawer_hw,notes').eq('room_id', R).eq('label', 'BC-06').single())
const show = hw => (hw?.drawer_stacks ?? []).map(s => `box ${s.box_height} at ${s.box_Y} | ` + s.box_parts.map(p => `${p.part_type} ${p.DX}x${p.DY} Y${p.Y} edges ${['top', 'left', 'right', 'bottom'].filter(k => p.edge_band?.[k]).join('+') || 'none'}`).join(' | ')).join(' || ')
console.log('before', show(c.resolved_drawer_hw), JSON.stringify(c.drawerbox_overrides))
if (process.argv[2] !== 'go') process.exit(0)
const st = c.resolved_drawer_hw?.drawer_stacks?.[0], back = st?.box_parts.find(p => p.part_type === 'db_back')
if (!back || c.drawerbox_overrides?.DB_BACK_HEIGHT_ADJUST != null) { console.log('not as expected - stop'); process.exit(1) }
const adjNow = st.box_height - back.DX            // 178 - 166 = 12
chk('u', await sb.from('cabinet_instances').update({
  drawerbox_overrides: { ...(c.drawerbox_overrides ?? {}), DB_BACK_HEIGHT_ADJUST: adjNow - UP, DB_EDGING: { db_bottom: [], db_back: ['top', 'left', 'right'] } },
  notes: 'Oil & spice pull-out 250, one full-height front (pull-out hardware TBC). Drawer box back 100 taller (266) with top + both side edges taped; gallery rails fitted by hand (Mark 2026-12-02)',
}).eq('id', c.id))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 400000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 400000 }); await sleep(4000) }
const api = async (fn, ...a) => { const r = await Promise.race([page.evaluate(([f, a]) => window.__canvasApi[f](...a), [fn, a]).catch(e => 'ERR ' + e.message), sleep(60000).then(() => 'TIMEOUT')]); await sleep(2500); return r }
try {
  await open(); console.log('re-resolve', typeof (await api('updateCabinet', c.id, { dy: Number(c.dy) })) === 'string' ? 'ERR' : 'ok')
  await open()
  const iss = await api('getIssues')
  if (Array.isArray(iss)) { for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) console.log('WARN', x.label, w.code, w.message) }; console.log('issues checked:', iss.length, 'cabinets') } else console.log('getIssues:', iss)
} finally { await browser.close() }
const a = chk('a', await sb.from('cabinet_instances').select('resolved_drawer_hw').eq('id', c.id).single())
console.log('after', show(a.resolved_drawer_hw), 'warn', JSON.stringify(a.resolved_drawer_hw?.warnings ?? []))
process.exit(0)
