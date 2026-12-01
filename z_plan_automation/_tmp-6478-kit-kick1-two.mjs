// RHK6478 Kitchen (Mark 2026-12-01): KICK 1 (one run, 0-3648, seam at 1666) -> TWO separate kick assemblies, split on the
// right side of BC-01: KICK 1 keeps the members left of the seam, a new run + assembly takes the members right of it.
// No joins left in either. Same steps as dbJoinKickRun for the new run (run row, members' kick_run_id, assembly row).
// Run: node z_plan_automation/_tmp-6478-kit-kick1-two.mjs        (dry)   |   ... go
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import puppeteer from 'puppeteer-core'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const GO = process.argv[2] === 'go'
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6', RUN = '005e17e0-c81d-4dcd-980a-9fffadcb836d'
const run = chk('run', await sb.from('kick_runs').select('*').eq('id', RUN).single())
const linked = chk('linked', await sb.from('cabinet_instances').select('*').eq('kick_run_id', RUN))
const asm = linked.find(c => c.is_kick_assembly), members = linked.filter(c => !c.is_kick_assembly).sort((a, b) => a.pos_x - b.pos_x)
const kicks = chk('kicks', await sb.from('cabinet_instances').select('label,pos_x,dx,wall_id').eq('room_id', R).eq('is_kick_assembly', true))
console.log('run', JSON.stringify(run))
console.log('asm', asm.label, 'x', asm.pos_x, 'y', asm.pos_y, 'dx', asm.dx, 'dy', asm.dy, 'dz', asm.dz, 'rot', asm.rotation, 'rules', JSON.stringify(asm.rule_overrides), 'kick_ends', JSON.stringify(asm.kick_ends ?? null))
for (const m of members) console.log('  member', m.label, m.pos_x, '->', Number(m.pos_x) + Number(m.dx), 'dz', m.dz, 'pos_z', m.pos_z)
console.log('kick labels', kicks.map(k => `${k.label} ${k.pos_x}+${k.dx}`).join(' | '))
const tk = async id => (chk('tk', await sb.from('toekick_parts').select('part_key,sort_order,dx,dy,dz,x,z').eq('cabinet_instance_id', id).order('part_key').order('sort_order'))).map(p => `${p.part_key}#${p.sort_order} x${p.x} z${p.z} ${p.dx}x${p.dy}x${p.dz}`).join('\n    ')
console.log('  parts\n   ', await tk(asm.id))
const SEAM = Number(asm.pos_x) + Number((run.face_splits ?? [])[0])
const left = members.filter(m => Number(m.pos_x) + Number(m.dx) <= SEAM + 1), right = members.filter(m => Number(m.pos_x) >= SEAM - 1)
if (left.length + right.length !== members.length || !left.length || !right.length) { console.log('members straddle the seam - stop'); process.exit(1) }
const asmEnd = Number(asm.pos_x) + Number(asm.dx)
let n = kicks.length + 1; while (kicks.some(k => k.label === `KICK ${n}`)) n++
const label = `KICK ${n}`
console.log(`seam ${SEAM}: ${asm.label} ${asm.pos_x}-${SEAM} [${left.map(m => m.label).join(', ')}]  |  ${label} ${SEAM}-${asmEnd} [${right.map(m => m.label).join(', ')}]`)
if (!GO) process.exit(0)
if (Number(asm.rotation) !== 0 || Number(asm.pos_y) !== 0) { console.log('assembly not on a straight x wall - stop'); process.exit(1) }

// eslint-disable-next-line no-unused-vars
const { id: _i, created_at: _c, updated_at: _u, ...runRest } = run
const newRun = chk('newrun', await sb.from('kick_runs').insert({ ...runRest, kick_cabinet_id: null, split_mode: 'equal', face_splits: null, sub_splits: null }).select('id').single())
chk('move', await sb.from('cabinet_instances').update({ kick_run_id: newRun.id }).in('id', right.map(m => m.id)))
// eslint-disable-next-line no-unused-vars
const { id: _a, created_at: _ac, updated_at: _au, ...asmRest } = asm
const newAsm = chk('asm', await sb.from('cabinet_instances').insert({ ...asmRest, label, pos_x: SEAM, dx: asmEnd - SEAM, kick_run_id: newRun.id, part_cutouts: asm.part_cutouts ?? undefined, grain_match_group_id: null }).select('id').single())
chk('link', await sb.from('kick_runs').update({ kick_cabinet_id: newAsm.id }).eq('id', newRun.id))
chk('old', await sb.from('cabinet_instances').update({ dx: SEAM - Number(asm.pos_x) }).eq('id', asm.id))
chk('oldrun', await sb.from('kick_runs').update({ split_mode: 'equal', face_splits: null, sub_splits: null }).eq('id', RUN))

const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--disable-gpu'], protocolTimeout: 900000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'domcontentloaded', timeout: 240000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 240000 }); await sleep(4000)
  for (const id of [asm.id, newAsm.id]) { const r = await Promise.race([page.evaluate(([i, d]) => window.__canvasApi.updateCabinet(i, { dz: d }), [id, Number(asm.dz)]).then(() => 'ok', e => 'ERR ' + e.message), sleep(90000).then(() => 'TIMEOUT')]); console.log('resolve', id.slice(0, 8), r); await sleep(3000) }
  const iss = await page.evaluate(() => window.__canvasApi.getIssues())
  for (const x of iss) { for (const e of x.errors ?? []) console.log('ERROR', x.label, e.code, e.message); for (const w of x.warnings ?? []) if (/KICK/.test(x.label)) console.log('WARN', x.label, w.code, w.message) }
  console.log('issues checked:', iss.length, 'cabinets')
} finally { await browser.close() }
for (const id of [asm.id, newAsm.id]) {
  const k = chk('k', await sb.from('cabinet_instances').select('label,pos_x,dx,dy,dz,kick_run_id').eq('id', id).single())
  console.log(JSON.stringify(k)); console.log('   ', await tk(id))
}
for (const m of chk('m', await sb.from('cabinet_instances').select('label,pos_x,pos_z,dy,kick_run_id,has_toekick').in('id', members.map(m => m.id)).order('pos_x'))) console.log('  ', m.label, 'x', m.pos_x, 'z', m.pos_z, 'dy', m.dy, m.kick_run_id.slice(0, 8), 'own kick', m.has_toekick)
process.exit(0)
