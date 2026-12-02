// Builds the GLB for the Roca Diverta 550 in-countertop basin (Ref 327116..0 = Reece 9503109; RHK6563, Mark 2026-12-02)
// from the Roca 3DS model (export.roca.com product page > 3D files), plus the catalog plan / elevation outlines.
//   node z_fixtures/make-roca-diverta-glb.mjs "z_fixtures/models/Basins/Roca_Diverta_550_327116.3ds" public/fixture-models/Roca_Diverta_550_Inset_Basin.glb z_fixtures/Roca_Diverta_550.shapes.json
// 3DS is cm, Z up, X = depth (-X = wall side), Y = width. GLB out: metres, Y up, X across, +Z front (catalog model_scale 1000).
import fs from 'node:fs'
import * as THREE from 'three'
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js'
import { toCreasedNormals, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const [SRC, OUT, SHAPES] = process.argv.slice(2)
const buf = fs.readFileSync(SRC)
const root = new TDSLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '')
root.updateMatrixWorld(true)
const src = []
root.traverse(o => { if (o.isMesh) src.push(o) })
src.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)   // basin first, waste plug second
// (x, y, z) cm -> (y, z, x) m: a cyclic swap, so no mirroring.
const conv = new THREE.Matrix4().set(0, 0.01, 0, 0, 0, 0, 0.01, 0, 0.01, 0, 0, 0, 0, 0, 0, 1)
const geos = src.map(o => { const g = o.geometry.clone().applyMatrix4(o.matrixWorld).applyMatrix4(conv); g.deleteAttribute('normal'); g.deleteAttribute('uv'); return g })
const box = new THREE.Box3(); for (const g of geos) { g.computeBoundingBox(); box.union(g.boundingBox) }
const ctr = box.getCenter(new THREE.Vector3())
for (const g of geos) g.translate(-ctr.x, -box.min.y, -ctr.z)
const size = box.getSize(new THREE.Vector3())
console.log('size mm', [size.x, size.y, size.z].map(v => +(v * 1000).toFixed(1)))
const STYLE = [
  { name: 'Basin', color: [0.95, 0.95, 0.94, 1], metallic: 0, rough: 0.22 },
  { name: 'Waste', color: [0.8, 0.8, 0.82, 1], metallic: 0.6, rough: 0.25 },   // low metalness: no env map in the canvas 3D
]
const meshes = geos.map((g, i) => {
  const c = mergeVertices(toCreasedNormals(g, Math.PI / 5))
  return { ...STYLE[Math.min(i, 1)], pos: c.attributes.position.array, nrm: c.attributes.normal.array, idx: c.index.array }
})

// Rim underside: the lowest vertices on the outer 12 mm of the basin (the rim plate overhangs the body there).
const P = geos[0].attributes.position, H = size.y
let rimUnder = 0
{ const hist = new Map()
  for (let i = 0; i < P.count; i++) { if (Math.abs(P.getX(i)) > size.x / 2 - 0.012 || Math.abs(P.getZ(i)) > size.z / 2 - 0.012) { const k = Math.round(P.getY(i) * 2000) / 2; hist.set(k, (hist.get(k) ?? 0) + 1) } }
  const lo = [...hist.keys()].sort((a, b) => a - b)
  console.log('rim edge y levels mm (lowest 6)', lo.slice(0, 6), 'top', +(H * 1000).toFixed(1)); rimUnder = lo[0] }
console.log('rim underside', rimUnder, '-> rim stands', +(H * 1000 - rimUnder).toFixed(1), 'above the top')

// ── GLB writer (as make-basin-glb.mjs) ──
const chunks = [], views = [], accessors = [], gltfMeshes = [], materials = [], nodes = []
let offset = 0
const addView = (b, target) => { const pad = (4 - (b.length % 4)) % 4; chunks.push(b, Buffer.alloc(pad)); views.push({ buffer: 0, byteOffset: offset, byteLength: b.length, target }); offset += b.length + pad; return views.length - 1 }
const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
for (const m of meshes) {
  const Pp = new Float32Array(m.pos), N = new Float32Array(m.nrm), I = new Uint32Array(m.idx)
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < Pp.length; i++) { min[i % 3] = Math.min(min[i % 3], Pp[i]); max[i % 3] = Math.max(max[i % 3], Pp[i]) }
  const pa = accessors.push({ bufferView: addView(bytes(Pp), 34962), componentType: 5126, count: Pp.length / 3, type: 'VEC3', min, max }) - 1
  const na = accessors.push({ bufferView: addView(bytes(N), 34962), componentType: 5126, count: N.length / 3, type: 'VEC3' }) - 1
  const ia = accessors.push({ bufferView: addView(bytes(I), 34963), componentType: 5125, count: I.length, type: 'SCALAR' }) - 1
  const mat = materials.push({ name: m.name, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: m.color, metallicFactor: m.metallic, roughnessFactor: m.rough } }) - 1
  nodes.push({ name: m.name, mesh: gltfMeshes.push({ name: m.name, primitives: [{ attributes: { POSITION: pa, NORMAL: na }, indices: ia, material: mat }] }) - 1 })
}
const bin = Buffer.concat(chunks)
const json = { asset: { version: '2.0', generator: 'RHK-CADcam make-roca-diverta-glb' }, scene: 0,
  scenes: [{ nodes: nodes.map((_, i) => i), extras: { maker: 'Roca', model: 'Diverta 550 in-countertop basin 327116..0 (Reece 9503109)', source: 'Roca 3DS, export.roca.com', origin: 'centre in X/Z, underside of the outlet at Y = 0' } }],
  nodes, meshes: gltfMeshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }] }
let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)])
const header = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8)
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + js.length + bin.length, 8)
jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4)
const glb = Buffer.concat([header, jh, js, bh, bin])
fs.writeFileSync(OUT, glb); console.log('wrote', OUT, glb.length, 'bytes')

// ── 2D outlines (normalised 0..1). Plan: u across, v 0 = back. Elevation: u across, v down from the rim top. ──
// Plan sizes from the Roca 2D DXF top view: rim R7; bowl opening 486.6 x 300.6, back edge 98 off the back (R12 back, R40 front);
// tap hole dia 35 at 45 off the back; waste dia 69 at 190 off the back.
const W = 550, D = 425, r4 = v => Math.round(v * 10000) / 10000
const rrect = (x0, y0, x1, y1, rb, rf) => {   // rb = back corner radius (y0 side), rf = front
  const pts = [], arc = (cx, cy, r, a0) => { for (let i = 0; i <= 8; i++) { const a = a0 + (i / 8) * Math.PI / 2; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]) } }
  arc(x1 - rb, y0 + rb, rb, -Math.PI / 2); arc(x1 - rf, y1 - rf, rf, 0); arc(x0 + rf, y1 - rf, rf, Math.PI / 2); arc(x0 + rb, y0 + rb, rb, Math.PI)
  pts.push(pts[0]); return pts.map(([x, y]) => [r4(x / W), r4(y / D)])
}
const circ = (cx, cy, r, n = 32) => Array.from({ length: n + 1 }, (_, i) => [r4((cx + r * Math.cos(i / n * 2 * Math.PI)) / W), r4((cy + r * Math.sin(i / n * 2 * Math.PI)) / D)])
const bx = (W - 486.6) / 2
const plan = { v: 1, lines: [rrect(0, 0, W, D, 7, 7), rrect(bx, 98, W - bx, 398.6, 12, 40), circ(W / 2, 190, 34.5), circ(W / 2, 45, 17.5, 24)] }
// Elevation: rim plate, then the lowest point of the model in each 5 mm column (the slung bowl + outlet boss), from the mesh.
const cols = 110, low = new Array(cols + 1).fill(Infinity)
for (const g of geos) { const p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const c = Math.round((p.getX(i) / size.x + 0.5) * cols); if (c >= 0 && c <= cols) low[c] = Math.min(low[c], p.getY(i)) } }
for (let c = 1; c < cols; c++) if (!isFinite(low[c])) low[c] = (low[c - 1] + low[c + 1]) / 2
const vy = y => r4((H - y) / H), rimV = vy(rimUnder / 1000)
const under = []
for (let c = 0; c <= cols; c++) { const v = Math.max(vy(low[c]), rimV); if (v > rimV + 0.004) { if (!under.length) under.push([r4((c - 1) / cols), rimV]); under.push([r4(c / cols), v]) } else if (under.length && under.at(-1)[1] > rimV) under.push([r4(c / cols), rimV]) }
const elev = { v: 1, lines: [[[0, 0], [1, 0], [1, rimV], [0, rimV], [0, 0]], under] }
fs.writeFileSync(SHAPES, JSON.stringify({ plan_shape: plan, elev_shape: elev }))
console.log('shapes', SHAPES, 'elev pts', under.length, 'first', under[0], 'mid', under[Math.floor(under.length / 2)], 'last', under.at(-1))
