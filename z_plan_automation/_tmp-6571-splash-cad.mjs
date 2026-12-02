// RHK6571 Splashbacks: plan CAD - GPO cut-out rectangles, centre dims and piece notes (insert only; re-run replaces my own untouched rows).
import fs from 'node:fs'
import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (w, r) => { if (r.error) throw new Error(w + ': ' + r.error.message); return r.data }
const R = 'b53876eb-134e-4c57-abcc-d7322cb53eca', sleep = ms => new Promise(r => setTimeout(r, ms))
const GW = 95, GH = 55, S = 20
const PIECES = [
  { n: 1, x0: 100,  L: 2448, H: 596, gpo: [['left', 165], ['right', 220]] },
  { n: 2, x0: 2698, L: 1400, H: 596, gpo: [] },
  { n: 3, x0: 4248, L: 2445, H: 590, gpo: [['left', 480], ['right', 480]] },
]
const old = chk('old', await sb.from('room_annotations').select('id').eq('room_id', R))
if (old.length) throw new Error('room already has CAD - not re-inserting')
const rows = []
const dim = (p1, p2, axis, offset) => rows.push({ kind: 'dim', geom: { p1, p2, axis, offset }, style: { size: 2.5, weight: 0.18 } })
for (const p of PIECES) {
  const yF = p.H, cy = p.H - 153
  for (const [from, off] of p.gpo) {
    const cx = from === 'left' ? p.x0 + off : p.x0 + p.L - off, ex = from === 'left' ? p.x0 : p.x0 + p.L
    rows.push({ kind: 'rect', geom: { a: { x: cx - GW / 2, y: cy - GH / 2 }, b: { x: cx + GW / 2, y: cy + GH / 2 } }, style: { weight: 0.35 } })
    rows.push({ kind: 'line', geom: { pts: [{ x: cx - 70, y: cy }, { x: cx + 70, y: cy }] }, style: { weight: 0.13 } })
    rows.push({ kind: 'line', geom: { pts: [{ x: cx, y: cy - 50 }, { x: cx, y: cy + 50 }] }, style: { weight: 0.13 } })
    dim({ x: Math.min(ex, cx), y: yF }, { x: Math.max(ex, cx), y: yF }, 'x', 160)
    dim({ x: cx, y: cy }, { x: cx, y: yF }, 'y', from === 'left' ? 160 : -160)
  }
  rows.push({ kind: 'text', text: `SPLASHBACK ${p.n}\n${p.L} x ${p.H} x 3mm WHITE COMPOSITE\n${p.gpo.length ? `${p.gpo.length} x GPO CUT-OUT ${GW} x ${GH} (SIZE TBC)\nDIMS TO CENTRE OF CUT-OUT` : 'NO CUT-OUTS'}\nBOTTOM EDGE THIS SIDE`,
    style: { size: 2.5, align: 'center', lineSpacing: 1.4 }, geom: { at: { x: p.x0 + p.L / 2 - 700, y: p.H + 420 }, width: 1400 / S } })
}
chk('ins', await sb.from('room_annotations').insert(rows.map((x, i) => ({ text: null, ...x, room_id: R, view: 'plan', sort_order: i + 1 }))))
console.log('rows', rows.length)
if (process.argv[2]) {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 600000 })
  try { const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); await page.setViewport({ width: 1800, height: 1000, deviceScaleFactor: 2 })
    await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 300000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 300000 }); await sleep(7000)
    await page.screenshot({ path: process.argv[2], clip: { x: 450, y: 300, width: 1050, height: 450 } }) } finally { await browser.close() }
}
process.exit(0)
