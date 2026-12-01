// RHK6478 Kitchen (Mark 2026-12-02), dev server wedged so DB only:
//  - TC-11 oven core shortened 1216.5 -> 1200 (516.5-1716.5). It has no carcass / fronts, only the 5 custom parts,
//    whose sizes were already written for cab.h 1200 by _tmp-6478-kit-oven-1200.mjs - so nothing needs re-resolving.
//  - Oven fixtures: faces (595) spread in the 1200, z 518.5 + 1119.5. Elevation note text.
//  - WC-03 rangehood: Under panel skin 0.3 (onion skin in the WC-07 under panel hole); the stored cut-out on the
//    WC-07 Under Panel gets the same skin so the cut list matches before the next resolve.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (t, r) => { if (r.error) { console.log('ERR', t, r.error.message); process.exit(1) } return r.data }
const R = 'dd6c9440-6664-4e87-8ea9-4d88b7a9b1b6'
const TC11 = 'a2162dfe-0989-41e4-97f3-8dafb5a07de1', WC03 = 'e8388bb8-ffca-4f44-a76f-4bb7e2b58b4a', UP = '8f987099-99d2-49d6-9210-1ff721942d5b'
const SKIN = 0.3
const tc = chk('tc', await sb.from('cabinet_instances').select('dy,pos_z').eq('id', TC11).single())
const parts = chk('p', await sb.from('cabinet_custom_parts').select('name,dy,y').eq('cabinet_instance_id', TC11))
const okParts = parts.length === 5 && parts.every(p => p.name === 'Oven 2 Shelf' ? Number(p.y) === 591.75 : Number(p.dy) === 591.75)
if (Number(tc.pos_z) !== 516.5 || !okParts) { console.log('TC-11 not as expected', JSON.stringify(tc), JSON.stringify(parts)); process.exit(1) }
chk('tc up', await sb.from('cabinet_instances').update({ dy: 1200 }).eq('id', TC11))
const fx = chk('fx', await sb.from('room_fixtures').select('id,z,height').eq('room_id', R).eq('kind', 'Oven').order('z'))
if (fx.length !== 2) { console.log('ovens', fx.length); process.exit(1) }
chk('f1', await sb.from('room_fixtures').update({ z: 518.5 }).eq('id', fx[0].id))
chk('f2', await sb.from('room_fixtures').update({ z: 1716.5 - 2 - Number(fx[1].height) }).eq('id', fx[1].id))
const an = chk('an', await sb.from('room_annotations').select('id,text').eq('room_id', R).like('text', '2 x NEFF 60 OVENS%'))
for (const a of an) if (a.text.includes('500-1716.5') && !a.text.includes('516.5-1716.5')) chk('an up', await sb.from('room_annotations').update({ text: a.text.replace('500-1716.5', '516.5-1716.5 (1200 opening)') }).eq('id', a.id))

const wc = chk('wc', await sb.from('cabinet_instances').select('rangehood').eq('id', WC03).single())
chk('rh', await sb.from('cabinet_instances').update({ rangehood: { ...wc.rangehood, panel_skin: SKIN } }).eq('id', WC03))
const up = chk('up', await sb.from('cabinet_custom_parts').select('cutouts,dz').eq('id', UP).single())
if ((up.cutouts ?? []).length !== 1) { console.log('under panel cut-outs', JSON.stringify(up.cutouts)); process.exit(1) }
chk('up up', await sb.from('cabinet_custom_parts').update({ cutouts: up.cutouts.map(k => ({ ...k, skin: SKIN })) }).eq('id', UP))

for (const x of chk('a', await sb.from('cabinet_instances').select('label,dy,pos_z,rangehood').eq('room_id', R).in('label', ['BC-13', 'TC-11', 'WC-06', 'WC-03']).order('pos_z'))) console.log(x.label, Number(x.pos_z), '-', Number(x.pos_z) + Number(x.dy), x.rangehood ? 'panel_skin ' + x.rangehood.panel_skin : '')
for (const f of chk('f', await sb.from('room_fixtures').select('name,z,height').eq('room_id', R).eq('kind', 'Oven').order('z'))) console.log(' oven', f.name, f.z, '-', Number(f.z) + Number(f.height))
for (const a of chk('n', await sb.from('room_annotations').select('text').eq('room_id', R).like('text', '2 x NEFF 60 OVENS%'))) console.log(' note:', a.text)
console.log(' under panel cut-out skin', JSON.stringify(chk('u', await sb.from('cabinet_custom_parts').select('cutouts').eq('id', UP).single()).cutouts.map(k => k.skin)))
process.exit(0)
