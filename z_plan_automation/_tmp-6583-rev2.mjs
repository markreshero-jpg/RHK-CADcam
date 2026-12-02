// RHK6583 rev (2026-12-02): cupboard now 2300 high. Mirror opening kept 1900 high (100 up, top at 2000):
// profile top offset 420 -> 300. Clouds + handle note removed (Mark named them), notes + top dim updated in place.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
await sb.auth.signInWithPassword({ email: env.AUTOMATION_EMAIL, password: env.AUTOMATION_PASSWORD })
const chk = (w, r) => { if (r.error) throw new Error(w + ': ' + r.error.message); return r.data }
const PR = '23055a2d-e149-4e38-8d11-c8ee80c4bd1f'
chk('prof', await sb.from('door_profiles').update({ name: 'Mirror inset — 60 sides, 100 bottom, 300 top', description: 'RHK6583 Piggott bathroom cupboard: 2300 doors, mirror 60 in at the sides, 100 up, top at 2000 (300 down). Mirror Door tool set.' }).eq('id', PR).select('id'))
chk('op', await sb.from('door_profile_operations').update({ offset_top_mm: 300, description: 'Mirror opening - 60 sides, 100 bottom, 300 top (Mirror Door tool set, all from the back)' }).eq('profile_id', PR).select('id'))
const SPEC = '8e8bb255-5b79-481a-8ff3-7743189ca1c0', SITE = '05e47b67-90a0-4c29-abf4-7c1c1daf3895', DIM = '882fe347-fc23-4be5-9fe1-88c2d883b05e'
const spec = chk('s', await sb.from('room_annotations').select('text').eq('id', SPEC).single()).text
const site = chk('s', await sb.from('room_annotations').select('text').eq('id', SITE).single()).text
const dim = chk('d', await sb.from('room_annotations').select('geom').eq('id', DIM).single()).geom
const spec2 = spec.replace('HANDLES\nTBC', 'HANDLES\nPush to open')
const site2 = site.replace('670 W x 2420 H', '670 W x 2300 H').replace("5 clear to the ceiling (client's drawing 24.11.26)", '125 clear to the 2430 ceiling')
if (spec2 === spec || site2 === site || dim.p2.y !== -2420) throw new Error('text / dim not as expected: ' + JSON.stringify({ spec, site, dim }))
chk('u1', await sb.from('room_annotations').update({ text: spec2 }).eq('id', SPEC).select('id'))
chk('u2', await sb.from('room_annotations').update({ text: site2 }).eq('id', SITE).select('id'))
chk('u3', await sb.from('room_annotations').update({ geom: { ...dim, p2: { ...dim.p2, y: -2300 } } }).eq('id', DIM).select('id'))
const del = ['8ab973a5-b23c-487c-930c-e25f5d441ee1', 'f5390429-9487-4e37-be8e-fa3c725c5db5', '5e873e61-4a39-4d31-a1a1-37d6410686ca']
const d = chk('del', await sb.from('room_annotations').delete().in('id', del).select('id'))
console.log('deleted', d.length, '\n' + spec2 + '\n\n' + site2)
