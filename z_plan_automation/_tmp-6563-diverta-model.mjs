// RHK6563 Bathroom Vanity (Mark 2026-12-02): real Roca Diverta 550 model (GLB from Roca's 3DS, z_fixtures/make-roca-diverta-glb.mjs)
// on the library row + the placed BASIN (was the semi-recessed stand-in). Rim underside is 151.5 above the outlet, so
// bench_drop 155 -> 151.5 (rim 17.1 above the top) and the placed z rises 3.5. Position / cut-out untouched.
//   node z_plan_automation/_tmp-6563-diverta-model.mjs <shot-prefix> [shot]
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const V = 'ae51e7ec-799e-499c-b712-1082db716fc1', CAT = '1c2b245d-37b6-4684-a2d9-bb836587a44c', FIX = 'e54141ff-7bed-40e0-b48d-72067160d9b8'
const OUT = process.argv[2], SHOT_ONLY = process.argv[3] === 'shot'
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const URL = '/fixture-models/Roca_Diverta_550_Inset_Basin.glb', DROP = 151.5, H = 168.6
if (!SHOT_ONLY) {
  const shapes = JSON.parse(fs.readFileSync('z_fixtures/Roca_Diverta_550.shapes.json', 'utf8'))
  const cat = chk('cat', await sb.from('fixture_catalog').select('*').eq('id', CAT).single())
  const fx = chk('fx', await sb.from('room_fixtures').select('*').eq('id', FIX).single())
  if (fx.model_url !== URL) fs.writeFileSync('z_plan_automation/_tmp-6563-diverta-before.json', JSON.stringify({ cat, fx }))
  const body = { model_url: URL, model_format: 'glb', model_scale: 1000, model_rot_x: 0, model_rot_y: 0, model_off_x: 0, model_off_y: 0, model_off_z: 0, height: H, bench_drop: DROP, ...shapes }
  const notes = 'Reece 9503109 = Roca Ref 327116..0. Inset (drop-in) vanity basin 550 x 425, 170 high nominal (model 168.6), rim 17 above the top, 1 taphole on the basin (45 off the back), overflow, waste 190 off the back. Bowl opening about 487 x 300. Cutout 520 x 390 per the Roca tech sheet, 50 min wall to cut-out; corner radius not given (R20 drawn). Model = Roca 3DS (export.roca.com), converted by z_fixtures/make-roca-diverta-glb.mjs. Spec: RHK6563 Reece quote 24/11/2026.'
  chk('cat upd', await sb.from('fixture_catalog').update({ ...body, notes }).eq('id', CAT))
  const top = fx.z + fx.bench_drop            // top surface the basin hangs from
  chk('fx upd', await sb.from('room_fixtures').update({ ...body, z: top - DROP }).eq('id', FIX))
  console.log('catalog + fixture updated; z', fx.z, '->', top - DROP)
}
if (OUT) {
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], defaultViewport: { width: 2000, height: 1300 }, protocolTimeout: 900000 })
  try {
    const page = await browser.newPage(); page.on('dialog', d => d.dismiss()); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
    await page.goto(`http://localhost:3001/canvas/${V}`, { waitUntil: 'networkidle2', timeout: 180000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(5000)
    const click = async t => { await page.evaluate(t => { [...document.querySelectorAll('button')].filter(e => e.textContent.trim() === t && e.offsetParent)[0]?.click() }, t) }
    await click('Plan'); await sleep(4000); await page.screenshot({ path: `${OUT}-plan.png` })
    const st = await page.evaluate(() => window.__canvasApi.getState()); const f = (st.fixtures ?? []).find(f => f.label === 'BASIN')
    console.log('app fixture', JSON.stringify(f && { name: f.name, x: f.x, y: f.y, z: f.z, h: f.height, drop: f.bench_drop, url: f.model_url, cab: f.cabinet ?? f.cabinet_id, clash: f.clash }))
    await click('3D'); await sleep(20000); await page.screenshot({ path: `${OUT}-3d.png` })
    const issues = await page.evaluate(() => window.__canvasApi.getIssues()); let n = 0
    for (const ci of issues) for (const e of [...ci.errors, ...ci.warnings]) { n++; console.log(`  ${ci.label} ${e.code}: ${e.message}`) }
    console.log('issues', n)
  } finally { await browser.close().catch(() => {}) }
}
process.exit(0)
