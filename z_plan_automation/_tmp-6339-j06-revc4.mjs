// RHK6339 J06 rev C step 4: tidy after the check shots - trim cabinet BC-06 footprint = the trim itself (19 deep at 891
// off the wall, not a 910 box over the desk), plan notes moved off the desk labels, window panel note wrapped.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const R = '3bd26e44-cc9a-4c6f-bbae-a4fa0d59aeef'
const chk = (t, r) => { if (r.error) throw new Error(t + ': ' + r.error.message); return r.data }
const ann = chk('a', await sb.from('room_annotations').select('id,text,geom,style').eq('room_id', R).eq('kind', 'text'))
const mine = ann.filter(a => a.style?.src === 'rhk6339-j06-revc')
const slots = mine.filter(a => a.text === 'CABLE SLOT 250 x 80').sort((a, b) => a.geom.at.x - b.geom.at.x)
const gpo = mine.find(a => a.text.startsWith('LUX ECHO TRIO 3 x GPO\n'))
const up = async (id, row) => chk('u', await sb.from('room_annotations').update(row).eq('id', id))
await up(slots[0].id, { geom: { at: { x: 800, y: 230 }, leader: [{ x: 1045, y: 105 }, { x: 1045, y: 215 }] } })
await up(slots[1].id, { geom: { at: { x: 2900, y: 230 }, leader: [{ x: 3146, y: 105 }, { x: 3146, y: 215 }] } })
await up(gpo.id, { geom: { at: { x: 1820, y: 260 }, leader: [{ x: 2095, y: 65 }, { x: 2095, y: 240 }] } })
await up(ann.find(a => a.text === '150 VENEER PANEL TO THE WINDOW REVEAL').id, { text: '150 VENEER PANEL\nTO THE WINDOW REVEAL' })
const bc = chk('bc', await sb.from('cabinet_instances').select('id,label,notes').eq('room_id', R).ilike('notes', 'DESK EDGE TRIM%').single())
chk('row', await sb.from('cabinet_instances').update({ dz: 19, pos_y: 891 }).eq('id', bc.id))
chk('cp', await sb.from('cabinet_custom_parts').update({ z: 0 }).eq('cabinet_instance_id', bc.id))
const puppeteer = (await import('puppeteer-core')).default
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run'], defaultViewport: { width: 1600, height: 1000 }, protocolTimeout: 300000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  const open = async () => { await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'networkidle2', timeout: 180000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 180000 }); await sleep(4000) }
  await open()
  console.log(JSON.stringify(await page.evaluate(l => window.__canvasApi.updateCabinet(l, { dz: 19 }), bc.label))); await sleep(3000)
} finally { await browser.close() }
console.log(JSON.stringify(chk('after', await sb.from('cabinet_instances').select('label,pos_x,pos_y,pos_z,dx,dy,dz,rotation').eq('id', bc.id).single())))
