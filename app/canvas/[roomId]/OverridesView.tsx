'use client'

import { Fragment, useState, useEffect, useMemo, type Dispatch, type SetStateAction } from 'react'
import { supabase } from '@/src/lib/supabase'
import { extForAxes } from '@/src/components/three/PartViewer'
import type { CabinetInstance } from '@/src/lib/types'
import type { ResolvedCabinet, SeamJointAssign } from '@/src/lib/resolver/types'
import { isKickSidePart } from '@/src/lib/resolver/types'
import { seamAssignJoint, seamAssignRows } from '@/src/lib/resolver/types'
import { computeElevSeams, internalSeamPartLabel } from '@/src/lib/cabinetSeams'
import type { CabinetCustomPart, PartPosOverrides, ShapeMeta, ShapeOverride, ShapeOverrides } from './canvasDB'
import {
  dbSavePartPosOverride, dbDeletePartPosOverride, dbClearPartPosOverrides, dbUpdateCustomPart,
  dbLoadShapeOverrides, dbListShapeRevisions, dbRestoreShapeRevision, dbDeleteShapeOverride, dbClearShapeOverrides,
} from './canvasDB'
import CalcInput from '@/src/components/CalcInput'
import { confirmDelete } from '@/src/components/ConfirmDeleteModal'
import { isShapedPanelKey, zonePartId, dbPartId } from '@/src/lib/cabinetShape/partKeys'

// Resolved base size of every part that can carry an override, keyed by the
// same part id used in partOverrides, in RAW part axes (CV convention:
// DY = length/grain, DX = width, DZ = thickness). Lets the override row show
// what the size was before the override (as a placeholder) so it's clear what
// changed. Exported: CabinetEditModal feeds the same base dims into PartEditor
// so shape saves can record baseAtSave (the stale-flag reference).
export type BaseDims = { dy: number; dx: number; dz: number }
export function buildBaseDims(rp?: ResolvedCabinet): Map<string, BaseDims> {
  const m = new Map<string, BaseDims>()
  if (!rp) return m
  rp.case_parts.forEach(p    => m.set(`case_${p.part_key}`,                 { dy: p.DY, dx: p.DX, dz: p.DZ }))
  rp.toekick_parts.forEach(p => m.set(`tk_${p.part_key}_${p.sort_order}`,   { dy: p.DY, dx: p.DX, dz: p.DZ }))
  rp.internal_parts.forEach(p => m.set(`int_${p.part_type}_${p.sort_order}`, { dy: p.DY, dx: p.DX, dz: p.DZ }))
  rp.face_zones.forEach(z => { if (z.face_type !== 'open') m.set(zonePartId(z), { dy: z.DY, dx: z.DX, dz: z.DZ }) })
  ;(rp.drawer_stacks ?? []).forEach(s => s.box_parts.forEach(p =>
    m.set(dbPartId(s, p.part_type), { dy: p.DY, dx: p.DX, dz: p.DZ })))
  return m
}

// ── Part label helper ─────────────────────────────────────────────────────────

const CASE_LABELS: Record<string, string> = {
  left_side: 'Left Gable', right_side: 'Right Gable', bottom: 'Bottom Panel',
  back: 'Back Panel', full_top: 'Top Panel', front_rail: 'Front Top Rail', bottom_front_rail: 'Front Bottom Rail', bottom_back_rail: 'Back Bottom Rail', back_rail: 'Back Top Rail',
}
const TK_LABELS: Record<string, string> = {
  kick_front_face: 'Toe Kick Face', kick_sub_front: 'Toe Kick Sub-Front',
  kick_back: 'Toe Kick Back', spreader_vertical: 'Toe Kick Leg', spreader_horizontal: 'Toe Kick Spreader', kick_return: 'Toe Kick Return',
}
const INT_LABELS: Record<string, string> = {
  adj_shelf: 'Adj. Shelf', fixed_shelf: 'Fixed Shelf',
  inner_drawer_bottom: 'Inner Drawer Bottom', inner_drawer_back: 'Inner Drawer Back',
  inner_drawer_side:   'Inner Drawer Side',  inner_drawer_front: 'Inner Drawer Front',
  pull_out_bottom:     'Pull-out Bottom',    pull_out_side:      'Pull-out Side',
  pull_out_back:       'Pull-out Back',
  accessory:           'Accessory',
  rail_support:        'Rail support',
}

function partIdLabel(id: string): string {
  if (id.startsWith('case_')) {
    const key = id.slice(5)
    return CASE_LABELS[key] ?? key.replace(/_/g, ' ')
  }
  if (id.startsWith('tk_')) {
    const rest = id.slice(3), cut = rest.lastIndexOf('_')
    return TK_LABELS[rest.slice(0, cut)] ?? rest.slice(0, cut).replace(/_/g, ' ')
  }
  if (id.startsWith('int_')) {
    const rest = id.slice(4), cut = rest.lastIndexOf('_')
    const idx = parseInt(rest.slice(cut + 1))
    return `${INT_LABELS[rest.slice(0, cut)] ?? rest.slice(0, cut).replace(/_/g, ' ')} ${idx + 1}`
  }
  if (id.startsWith('zone_')) {
    const [row, col] = id.slice(5).split('_').map(Number)
    return `Face R${row + 1}C${col + 1}`
  }
  if (id.startsWith('db_')) {
    const parts = id.slice(3).split('_')
    return `Drawer Box R${Number(parts[0]) + 1}C${Number(parts[1]) + 1}`
  }
  if (id.startsWith('slide_')) {
    const parts = id.slice(6).split('_')
    return `Slide (${parts[2]}) R${Number(parts[0]) + 1}C${Number(parts[1]) + 1}`
  }
  return id
}

// Display frame (panelKind + dxIsWidth) from a stable part id — feeds
// extForAxes so the size fields read DY/DX/DZ (CV convention) like the Part
// Editor sidebar. Mirrors the svg*Meta builders' panelKind assignments.
function idDisplayFrame(id: string): { kind: 'side' | 'face' | 'horizontal'; dxIsWidth?: boolean } {
  if (id.startsWith('case_')) {
    const key = id.slice(5)
    if (key === 'left_side' || key === 'right_side') return { kind: 'side' }
    if (key === 'back' || isShapedPanelKey(key)) return { kind: 'face' }
    return { kind: 'horizontal' }
  }
  if (id.startsWith('tk_')) {
    const key = id.slice(3, id.lastIndexOf('_'))
    if (isKickSidePart(key)) return { kind: 'side' }
    return { kind: key === 'spreader_horizontal' ? 'horizontal' : 'face' }
  }
  if (id.startsWith('int_')) {
    const t = id.slice(4, id.lastIndexOf('_'))
    if (t === 'inner_drawer_side' || t === 'pull_out_side' || t === 'divider') return { kind: 'side' }
    if (t === 'inner_drawer_front' || t === 'inner_drawer_back' || t === 'pull_out_back') return { kind: 'face' }
    return { kind: 'horizontal' }
  }
  if (id.startsWith('zone_')) return { kind: 'face', dxIsWidth: true }
  if (id.startsWith('db_')) {
    const t = id.slice(3).split('_').slice(2).join('_')
    if (t === 'db_left_side' || t === 'db_right_side') return { kind: 'side' }
    return { kind: t === 'db_bottom' ? 'horizontal' : 'face' }
  }
  return { kind: 'side' } // slides / unknown — hardware, labels are nominal
}

// ── Resolved override row ─────────────────────────────────────────────────────

function OverrideRow({ partId, ov, base, cabinetId, partOverrides, onOverridesChange }: {
  partId: string
  ov: PartPosOverrides[string]
  base?: BaseDims
  cabinetId: string
  partOverrides: PartPosOverrides
  onOverridesChange: (o: PartPosOverrides) => void
}) {
  type OvEntry = PartPosOverrides[string]
  function setEntry(next: OvEntry) {
    onOverridesChange({ ...partOverrides, [partId]: next })
    dbSavePartPosOverride(cabinetId, partId, next, partOverrides).catch(console.error)
  }
  const setF   = (k: keyof OvEntry, v: number) => setEntry({ ...ov, [k]: v })
  const clearF = (k: keyof OvEntry) => { const n = { ...ov }; delete n[k]; setEntry(n) }

  function remove() {
    const { [partId]: _removed, ...updated } = partOverrides
    onOverridesChange(updated)
    dbDeletePartPosOverride(cabinetId, partId, partOverrides).catch(console.error)
  }

  const inputCls = 'w-16 bg-gray-800 border border-gray-700 rounded px-1.5 py-1 text-xs font-mono text-right text-white focus:outline-none focus:border-blue-500'
  const hasSize = ov.sw != null || ov.sh != null || ov.sd != null

  // Absolute size override (W/H/D) — blank means "use the resolved size", shown as
  // the greyed placeholder. Entering a value overrides; clearing reverts.
  const sizeField = (label: string, k: 'sw' | 'sh' | 'sd', baseVal?: number) => (
    <div className="flex items-center gap-1">
      <span className="text-[10px] text-gray-600 w-5">{label}</span>
      <CalcInput value={ov[k] ?? null} decimals={1} className={inputCls}
        placeholder={baseVal != null ? String(Math.round(baseVal)) : '—'}
        onCommit={v => setF(k, v)} onClear={() => clearF(k)} />
      <span className="text-[10px] text-gray-600">mm</span>
    </div>
  )
  const offField = (label: string, k: keyof OvEntry, unit: string) => (
    <div className="flex items-center gap-1">
      <span className="text-[10px] text-gray-600 w-5">{label}</span>
      <CalcInput value={(ov[k] as number | undefined) ?? 0} decimals={1} className={inputCls}
        onCommit={v => setF(k, v)} />
      <span className="text-[10px] text-gray-600">{unit}</span>
    </div>
  )

  return (
    <tr className="border-t border-gray-800/60 hover:bg-gray-800/20 group">
      <td className="px-3 py-2 text-xs text-gray-300 font-medium align-top pt-3">
        {partIdLabel(partId)}
        {base && (
          <div className="text-[9px] text-gray-600 font-mono mt-0.5">
            base {Math.round(base.dy)}×{Math.round(base.dx)}×{Math.round(base.dz)}
          </div>
        )}
      </td>
      <td className="px-2 py-2" colSpan={3}>
        <div className="space-y-1">
          {/* CV convention: DY = length (grain), DX = width, DZ = thickness.
              The sw/sh/sd override slots stay box-space (shared with the
              optimiser + shape sync), so each axis maps to its slot per part. */}
          <div className={`text-[9px] uppercase tracking-wider ${hasSize ? 'text-orange-400' : 'text-gray-600'}`}>Size override (DY/DX/DZ)</div>
          {(['DY', 'DX', 'DZ'] as const).map(axis => {
            const f = idDisplayFrame(partId)
            const e = extForAxes(f.kind, f.dxIsWidth)[axis]
            return <Fragment key={axis}>{sizeField(axis, `s${e}` as 'sw' | 'sh' | 'sd', base?.[axis.toLowerCase() as 'dy' | 'dx' | 'dz'])}</Fragment>
          })}
          <div className="border-t border-gray-800/60 pt-1" />
          <div className="text-[9px] uppercase tracking-wider text-gray-600">Position offset</div>
          {offField('X', 'ox', 'mm')}
          {offField('Y', 'oy', 'mm')}
          {offField('Z', 'oz', 'mm')}
          <div className="border-t border-gray-800/60 pt-1" />
          <div className="text-[9px] uppercase tracking-wider text-gray-600">Rotation</div>
          {offField('AX', 'oax', '°')}
          {offField('AY', 'oay', '°')}
          {offField('AZ', 'oaz', '°')}
        </div>
      </td>
      <td className="px-2 py-2 text-right align-top pt-3">
        <button onClick={remove}
          className="text-gray-600 hover:text-red-400 text-sm leading-none transition-colors opacity-0 group-hover:opacity-100"
          title="Remove override">✕</button>
      </td>
    </tr>
  )
}

// ── Custom part position row ──────────────────────────────────────────────────

function EditableName({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [draft,   setDraft]   = useState(value)

  function commit() {
    setEditing(false)
    const v = draft.trim()
    if (v && v !== value) onSave(v)
    else setDraft(value)
  }

  if (editing) {
    return (
      <input
        autoFocus
        type="text"
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(value); setEditing(false) } }}
        className="bg-gray-800 border border-blue-500 rounded px-1.5 py-0.5 text-xs text-white focus:outline-none w-36"
      />
    )
  }

  return (
    <button
      onClick={() => { setDraft(value); setEditing(true) }}
      title="Click to rename"
      className="text-left font-medium hover:text-blue-300 transition-colors"
    >
      {value}
    </button>
  )
}

function CustomPosRow({ part, setCustomParts }: {
  part: CabinetCustomPart
  setCustomParts: Dispatch<SetStateAction<CabinetCustomPart[]>>
}) {
  const [x, setX] = useState(part.x)
  const [y, setY] = useState(part.y)
  const [z, setZ] = useState(part.z)
  const [ax, setAx] = useState(part.ax ?? 0)
  const [ay, setAy] = useState(part.ay ?? 0)
  const [az, setAz] = useState(part.az ?? 0)

  useEffect(() => { setX(part.x); setY(part.y); setZ(part.z) }, [part.x, part.y, part.z])
  useEffect(() => { setAx(part.ax ?? 0); setAy(part.ay ?? 0); setAz(part.az ?? 0) }, [part.ax, part.ay, part.az])

  function save(nx: number, ny: number, nz: number) {
    setCustomParts(prev => prev.map(p => p.id === part.id ? { ...p, x: nx, y: ny, z: nz } : p))
    dbUpdateCustomPart(part.id, { x: nx, y: ny, z: nz }).catch(console.error)
  }
  // Turn about the part's min corner, like a resolved part's rotation override.
  function saveRot(nax: number, nay: number, naz: number) {
    setCustomParts(prev => prev.map(p => p.id === part.id ? { ...p, ax: nax, ay: nay, az: naz } : p))
    dbUpdateCustomPart(part.id, { ax: nax, ay: nay, az: naz }).catch(console.error)
  }

  const inputCls = 'w-16 bg-gray-800 border border-gray-700 rounded px-1.5 py-1 text-xs font-mono text-right text-white focus:outline-none focus:border-blue-500'

  function Field({ label, value, onChange, onSave, unit }: {
    label: string; value: number
    onChange: (v: number) => void; onSave: (v: number) => void; unit: string
  }) {
    return (
      <div className="flex items-center gap-1">
        <span className="text-[10px] text-gray-600 w-5">{label}</span>
        {/* CalcInput keeps its own draft: this Field is re-made each render, so a
            controlled input here lost focus after the first key. */}
        <CalcInput value={value} decimals={1} className={inputCls}
          onCommit={v => { onChange(v); onSave(v) }} />
        <span className="text-[10px] text-gray-600">{unit}</span>
      </div>
    )
  }

  return (
    <tr className="border-t border-gray-800/60 hover:bg-gray-800/20">
      <td className="px-3 py-2 text-xs text-gray-300 align-top pt-3">
        <EditableName
          value={part.name ?? 'Custom Part'}
          onSave={name => {
            setCustomParts(prev => prev.map(p => p.id === part.id ? { ...p, name } : p))
            dbUpdateCustomPart(part.id, { name }).catch(console.error)
          }}
        />
      </td>
      <td className="px-2 py-2" colSpan={3}>
        <div className="space-y-1">
          <Field label="X" value={x} onChange={setX} onSave={v => save(v, y, z)} unit="mm" />
          <Field label="Y" value={y} onChange={setY} onSave={v => save(x, v, z)} unit="mm" />
          <Field label="Z" value={z} onChange={setZ} onSave={v => save(x, y, v)} unit="mm" />
          <div className="border-t border-gray-800/60 pt-1" />
          <div className="text-[9px] uppercase tracking-wider text-gray-600">Rotation</div>
          <Field label="AX" value={ax} onChange={setAx} onSave={v => saveRot(v, ay, az)} unit="°" />
          <Field label="AY" value={ay} onChange={setAy} onSave={v => saveRot(ax, v, az)} unit="°" />
          <Field label="AZ" value={az} onChange={setAz} onSave={v => saveRot(ax, ay, v)} unit="°" />
        </div>
      </td>
      <td />
    </tr>
  )
}

// ── Joint override rows ───────────────────────────────────────────────────────
// Per-cabinet carcase_joints entries — an explicit deviation from the construction
// method default: a joint-type override (green) or suppressed drilling (red).
// Removing a row reverts that seam to the method default.

function JointOverridesSection({ cabinet, rp, onUpdate }: {
  cabinet:  CabinetInstance
  rp:       ResolvedCabinet | undefined
  onUpdate: (id: string, u: Partial<CabinetInstance>) => void | Promise<void>
}) {
  const [jointNames, setJointNames] = useState<Record<string, string>>({})

  useEffect(() => {
    let cancelled = false
    supabase.from('joint_types').select('id, name').then(({ data }) => {
      if (!cancelled) setJointNames(Object.fromEntries((data ?? []).map(j => [j.id, j.name])))
    })
    return () => { cancelled = true }
  }, [])

  const carcaseJoints = (cabinet.carcase_joints ?? {}) as Record<string, SeamJointAssign>
  const entries = Object.entries(carcaseJoints)
  if (entries.length === 0) return null

  const labelByKey: Record<string, string> = {}
  if (rp) for (const s of computeElevSeams(rp)) labelByKey[s.key] = s.label

  function removeKey(key: string) {
    const { [key]: _removed, ...next } = carcaseJoints
    void onUpdate(cabinet.id, { carcase_joints: next })
  }

  return (
    <>
      <SectionHead color="#22c55e" title="Joint Overrides" count={entries.length} />
      {entries.map(([key, val]) => {
        const joint = seamAssignJoint(val)
        const rows  = seamAssignRows(val)
        return (
        <tr key={key} className="border-t border-gray-800/60 hover:bg-gray-800/20 group">
          <td className="px-3 py-2 text-xs text-gray-300 font-medium align-top pt-2.5">
            {labelByKey[key] ?? internalSeamPartLabel(key.slice(0, key.indexOf(':'))) + ' ' + key.slice(key.indexOf(':') + 1)}
          </td>
          <td className="px-2 py-2 text-xs align-top pt-2.5" colSpan={3}>
            {joint === null
              ? <span className="text-red-400">Suppressed — no drilling</span>
              : <span className="text-green-400">
                  {joint ? (jointNames[joint] ?? 'Assigned') : 'Method joint'}
                  {rows ? ` · ${rows} rows` : ''}
                </span>}
          </td>
          <td className="px-2 py-2 text-right align-top pt-2.5">
            <button onClick={() => removeKey(key)}
              className="text-gray-600 hover:text-red-400 text-sm leading-none transition-colors opacity-0 group-hover:opacity-100"
              title="Revert to method default">✕</button>
          </td>
        </tr>
        )
      })}
    </>
  )
}

// ── Part shape rows ───────────────────────────────────────────────────────────
// One row per shaped part (part_shape_overrides head revision). Restore replays
// the previous revision as a new head AND re-syncs the part size to its bbox
// (via meta.sizeSlots, written by the Part Editor at save time). Remove deletes
// every revision and clears the size slots the shape wrote. Stale = the part's
// base resolved size no longer matches meta.baseAtSave (cabinet was resized
// after the shape was drawn) — compared as an unordered pair so it's frame-proof.

// ── Shared shape-override actions ─────────────────────────────────────────────
// Used by the Part Shapes section below AND the Part Editor's per-part
// Overrides view, so restore/remove behave identically everywhere.

export type ShapeSyncCtx = {
  partOverrides?: PartPosOverrides
  onOverridesChange?: (o: PartPosOverrides) => void
  customParts?: CabinetCustomPart[]
  setCustomParts?: Dispatch<SetStateAction<CabinetCustomPart[]>>
}

// Re-apply a shape's bbox to the part size via the slots recorded at save time
// (meta.sizeSlots) — after a restore, so the part matches the head shape.
// Pre-M4 revisions (no sizeSlots) are a no-op: size stays, user can re-edit.
export function applyShapeSizeSync(cabinetId: string, partId: string, ov: ShapeOverride, ctx: ShapeSyncCtx): void {
  const slots = ov.meta?.sizeSlots
  const b = ov.meta?.bounds
  if (!slots || !b) return
  const w = b.maxX, h = b.maxY   // stored shapes are datum-normalised → size = max corner
  if (slots.custom) {
    const cpId = partId.slice('custom_'.length)
    const cp = ctx.customParts?.find(p => p.id === cpId)
    if (!cp) return
    const expressions = { ...(cp.expressions ?? {}) }
    const patch: Partial<CabinetCustomPart> = { expressions }
    for (const [slot, val] of [[slots.across, w], [slots.up, h]] as ['dx' | 'dy' | 'dz', number][]) {
      patch[slot] = val
      delete expressions[slot]
    }
    ctx.setCustomParts?.(prev => prev.map(p => (p.id === cpId ? { ...p, ...patch } : p)))
    dbUpdateCustomPart(cpId, patch).catch(console.error)
  } else {
    if (!ctx.partOverrides || !ctx.onOverridesChange) return
    const cur = ctx.partOverrides[partId] ?? { ox: 0, oy: 0, oz: 0 }
    const next = { ...cur, [slots.across]: w, [slots.up]: h }
    ctx.onOverridesChange({ ...ctx.partOverrides, [partId]: next })
    dbSavePartPosOverride(cabinetId, partId, next, ctx.partOverrides).catch(console.error)
  }
}

// Clear the size slots a (just-deleted) shape wrote. Resolved parts only —
// custom dims are authoritative on the row and stay at their last value. Drops
// the whole override entry when nothing else remains in it.
export function clearShapeWrittenSlots(cabinetId: string, partId: string, ov: ShapeOverride, ctx: ShapeSyncCtx): void {
  const slots = ov.meta?.sizeSlots
  if (!slots || slots.custom) return
  if (!ctx.partOverrides || !ctx.onOverridesChange) return
  const cur = ctx.partOverrides[partId]
  if (!cur) return
  const next = { ...cur }
  delete next[slots.across as 'sw' | 'sh' | 'sd']
  delete next[slots.up as 'sw' | 'sh' | 'sd']
  const meaningful = next.ox || next.oy || next.oz || next.oax || next.oay || next.oaz
    || next.sw != null || next.sh != null || next.sd != null
  if (meaningful) {
    ctx.onOverridesChange({ ...ctx.partOverrides, [partId]: next })
    dbSavePartPosOverride(cabinetId, partId, next, ctx.partOverrides).catch(console.error)
  } else {
    const { [partId]: _removed, ...updated } = ctx.partOverrides
    ctx.onOverridesChange(updated)
    dbDeletePartPosOverride(cabinetId, partId, ctx.partOverrides).catch(console.error)
  }
}

// Display label for a shaped part row (custom parts carry their own name).
// Exported for the cabinet errors panel.
export function shapePartLabel(partId: string, customParts: CabinetCustomPart[]): string {
  if (partId.startsWith('custom_')) {
    const cp = customParts.find(p => `custom_${p.id}` === partId)
    return cp?.name ?? 'Custom Part'
  }
  return partIdLabel(partId)
}

// Stale = the part's base resolved in-plane size no longer matches what it was
// when the shape was saved (meta.baseAtSave) — i.e. the cabinet was resized
// after drawing. Compared as an unordered pair (frame-proof), 0.5mm tolerance.
// Pre-M4 saves have no reference recorded → never stale. Exported for the
// cabinet errors panel (M6).
export function shapeIsStale(
  partId: string,
  ov: ShapeOverride,
  baseDims: Map<string, BaseDims>,
  customParts: CabinetCustomPart[],
): boolean {
  const saved = ov.meta?.baseAtSave
  if (!saved) return false
  let cur: [number, number] | undefined   // in-plane pair (dy, dx), order-free
  if (partId.startsWith('custom_')) {
    const cp = customParts.find(p => `custom_${p.id}` === partId)
    if (cp) cur = [Number(cp.dy), Number(cp.dx)]
  } else {
    const b = baseDims.get(partId)
    if (b) cur = [b.dy, b.dx]
  }
  if (!cur) return false
  const a = [...cur].sort((x, y) => x - y)
  const b = [saved.w, saved.h].sort((x, y) => x - y)
  return Math.abs(a[0] - b[0]) > 0.5 || Math.abs(a[1] - b[1]) > 0.5
}

function ShapeOverridesSection({ cabinetId, shapes, setShapes, baseDims, partOverrides, onOverridesChange, customParts, setCustomParts, onEditShape }: {
  cabinetId: string
  shapes: ShapeOverrides
  setShapes: Dispatch<SetStateAction<ShapeOverrides>>
  baseDims: Map<string, BaseDims>
  partOverrides: PartPosOverrides
  onOverridesChange: (o: PartPosOverrides) => void
  customParts: CabinetCustomPart[]
  setCustomParts: Dispatch<SetStateAction<CabinetCustomPart[]>>
  // Open the Part Editor with the shape overlay on top for this part (M6).
  onEditShape?: (partId: string) => void
}) {
  const entries = Object.entries(shapes)
  const labelFor = (partId: string) => shapePartLabel(partId, customParts)
  const isStale = (partId: string, ov: ShapeOverride) => shapeIsStale(partId, ov, baseDims, customParts)

  const syncCtx: ShapeSyncCtx = { partOverrides, onOverridesChange, customParts, setCustomParts }

  // Revision picker — every save/restore is an append-only revision, so this
  // lists the FULL history (newest first) and restores any entry as a new head.
  // The restore itself becomes a revision, so it's always un-doable.
  const [picker, setPicker] = useState<{
    partId: string
    revs: { revision: number; created_at: string; meta: ShapeMeta | null }[]
  } | null>(null)

  async function openPicker(partId: string) {
    if (picker?.partId === partId) { setPicker(null); return }
    const revs = await dbListShapeRevisions(cabinetId, partId)
    setPicker({ partId, revs })
  }

  async function restoreRevision(partId: string, revision: number, ov: ShapeOverride) {
    setPicker(null)
    const restored = await dbRestoreShapeRevision(cabinetId, partId, revision)
    if (!restored) return
    setShapes(s => ({ ...s, [partId]: { ...restored, revisions: (ov.revisions ?? 1) + 1 } }))
    applyShapeSizeSync(cabinetId, partId, restored, syncCtx)
  }

  async function removeShape(partId: string, ov: ShapeOverride) {
    if (!(await confirmDelete({ title: 'Remove Shape', confirmLabel: 'Remove', message: `Remove the drawn shape for ${labelFor(partId)}? All ${ov.revisions ?? 1} revision${(ov.revisions ?? 1) !== 1 ? 's' : ''} are deleted and the part reverts to a plain rectangle.` }))) return
    await dbDeleteShapeOverride(cabinetId, partId)
    setShapes(s => { const n = { ...s }; delete n[partId]; return n })
    clearShapeWrittenSlots(cabinetId, partId, ov, syncCtx)
  }

  return (
    <>
      <SectionHead color="#38bdf8" title="Part Shapes" count={entries.length} />
      {entries.map(([partId, ov]) => {
        const b = ov.meta?.bounds
        const stale = isStale(partId, ov)
        return (
          <tr key={partId} className="border-t border-gray-800/60 hover:bg-gray-800/20 group">
            <td className="px-3 py-2 text-xs text-gray-300 font-medium align-top pt-2.5">
              {labelFor(partId)}
            </td>
            <td className="px-2 py-2 text-xs align-top pt-2.5" colSpan={3}>
              <span className="text-sky-300 font-mono text-[11px]">
                {ov.segments.length} segment{ov.segments.length !== 1 ? 's' : ''}
                {b ? ` · ${Math.round(b.maxX)} × ${Math.round(b.maxY)} mm` : ''}
                {` · r${ov.revision}`}
                {(ov.revisions ?? 1) > 1 ? ` of ${ov.revisions}` : ''}
                {` · ${new Date(ov.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`}
              </span>
              {stale && (
                <div className="mt-1 text-[10px] text-amber-400">
                  ⚠ part size changed since this shape was drawn — re-edit the shape
                </div>
              )}
            </td>
            <td className="px-2 py-2 text-right align-top pt-2.5 whitespace-nowrap relative">
              {onEditShape && (
                <button onClick={() => onEditShape(partId)}
                  className="text-gray-600 hover:text-emerald-300 text-sm leading-none transition-colors opacity-0 group-hover:opacity-100 mr-2"
                  title="Edit shape (opens the Part Editor with the shape overlay)">✎</button>
              )}
              {(ov.revisions ?? 1) > 1 && (
                <button onClick={() => void openPicker(partId)}
                  className={`text-sm leading-none transition-colors mr-2 ${
                    picker?.partId === partId
                      ? 'text-sky-300'
                      : 'text-gray-600 hover:text-sky-300 opacity-0 group-hover:opacity-100'
                  }`}
                  title="Revision history — restore any earlier shape (restores append, nothing is lost)">↺</button>
              )}
              <button onClick={() => void removeShape(partId, ov)}
                className="text-gray-600 hover:text-red-400 text-sm leading-none transition-colors opacity-0 group-hover:opacity-100"
                title="Remove shape — part reverts to a plain rectangle">✕</button>

              {/* Revision history dropdown (newest first; head disabled). The
                  fixed backdrop closes it on any outside click, editMenu-style. */}
              {picker?.partId === partId && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setPicker(null)} />
                  <div className="absolute right-0 top-7 z-50 bg-gray-800 border border-gray-700 rounded shadow-xl py-1 text-left max-h-56 overflow-y-auto min-w-[180px]">
                    {picker.revs.map(r => {
                      const isHead = r.revision === ov.revision
                      const b = r.meta?.bounds
                      return (
                        <button key={r.revision} disabled={isHead}
                          onClick={() => void restoreRevision(partId, r.revision, ov)}
                          className={`w-full text-left px-3 py-1.5 text-[11px] whitespace-nowrap transition-colors ${
                            isHead ? 'text-sky-300 cursor-default' : 'text-gray-200 hover:bg-gray-700'
                          }`}>
                          <span className="font-mono">r{r.revision}</span>
                          {b ? <span className="text-gray-400"> · {Math.round(b.maxX)}×{Math.round(b.maxY)}</span> : ''}
                          <span className="text-gray-500"> · {new Date(r.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                          {isHead ? <span className="text-[9px] uppercase tracking-wider ml-1.5">current</span> : ''}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </td>
          </tr>
        )
      })}
    </>
  )
}

// ── Section header ────────────────────────────────────────────────────────────

function SectionHead({ color, title, count }: { color: string; title: string; count: number }) {
  return (
    <tr>
      <td colSpan={5} className="pt-5 pb-1 px-3">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full flex-none" style={{ background: color }} />
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">{title}</span>
          <span className="text-[10px] text-gray-600 ml-1">{count}</span>
        </div>
      </td>
    </tr>
  )
}

// ── Main view ─────────────────────────────────────────────────────────────────

export default function OverridesView({ cabinetId, partOverrides, onOverridesChange, customParts, setCustomParts, cabinet, rp, onUpdate, shapes: shapesProp, onShapesChange, onEditShape }: {
  cabinetId: string
  partOverrides: PartPosOverrides
  onOverridesChange: (o: PartPosOverrides) => void
  customParts: CabinetCustomPart[]
  setCustomParts: Dispatch<SetStateAction<CabinetCustomPart[]>>
  cabinet?: CabinetInstance
  rp?: ResolvedCabinet
  onUpdate?: (id: string, u: Partial<CabinetInstance>) => void | Promise<void>
  // Lifted shape state (CabinetEditModal) — when provided, restore/remove here
  // update the shared map (3D view refreshes live); otherwise self-loads.
  shapes?: ShapeOverrides
  onShapesChange?: (o: ShapeOverrides) => void
  // Open the Part Editor with the shape overlay for a shaped part's row (M6).
  onEditShape?: (partId: string) => void
}) {
  const baseDims        = useMemo(() => buildBaseDims(rp), [rp])
  const overrideEntries = Object.entries(partOverrides)
  const hasOverrides    = overrideEntries.length > 0
  const hasCustom       = customParts.length > 0
  const jointCount      = Object.keys(cabinet?.carcase_joints ?? {}).length
  const hasJoints       = jointCount > 0

  // Part shapes (head revision per shaped part). Controlled when the modal
  // passes its lifted map (keeps the 3D view in sync live); self-loads when
  // mounted standalone.
  const shapesControlled = shapesProp !== undefined
  const [ownShapes, setOwnShapes] = useState<ShapeOverrides>({})
  useEffect(() => {
    if (shapesControlled) return
    let live = true
    dbLoadShapeOverrides(cabinetId).then(m => { if (live) setOwnShapes(m) })
    return () => { live = false }
  }, [cabinetId, shapesControlled])
  const shapes = shapesControlled ? (shapesProp as ShapeOverrides) : ownShapes
  const setShapes: Dispatch<SetStateAction<ShapeOverrides>> = next => {
    const resolved = typeof next === 'function' ? next(shapes) : next
    if (shapesControlled) onShapesChange?.(resolved)
    else setOwnShapes(resolved)
  }
  const shapeCount = Object.keys(shapes).length
  const hasShapes  = shapeCount > 0

  function clearAll() {
    onOverridesChange({})
    dbClearPartPosOverrides(cabinetId).catch(console.error)
    if (hasJoints && cabinet && onUpdate) void onUpdate(cabinet.id, { carcase_joints: {} })
    if (hasShapes) {
      setShapes({})
      dbClearShapeOverrides(cabinetId).catch(console.error)
    }
  }

  return (
    <div className="w-full h-full overflow-auto p-4">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] text-gray-500">
          {overrideEntries.length} position override{overrideEntries.length !== 1 ? 's' : ''}
          {hasJoints ? ` · ${jointCount} joint override${jointCount !== 1 ? 's' : ''}` : ''}
          {hasShapes ? ` · ${shapeCount} part shape${shapeCount !== 1 ? 's' : ''}` : ''}
          {hasCustom ? ` · ${customParts.length} custom part${customParts.length !== 1 ? 's' : ''}` : ''}
        </span>
        {(hasOverrides || hasJoints || hasShapes) && (
          <button onClick={clearAll}
            className="text-xs text-red-500 hover:text-red-300 transition-colors">
            Clear all overrides
          </button>
        )}
      </div>

      {!hasOverrides && !hasCustom && !hasJoints && !hasShapes ? (
        <p className="text-xs text-gray-600 text-center pt-12">
          No overrides yet. Select a part to offset its position or set its edge joints.
        </p>
      ) : (
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-gray-700">
              <th className="px-3 pb-1.5 text-[10px] font-medium text-gray-500 uppercase tracking-wider">Part</th>
              <th className="px-2 pb-1.5 text-[10px] font-medium text-gray-500 uppercase tracking-wider" colSpan={3}>X / Y / Z · AX / AY / AZ</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {hasOverrides && (
              <>
                <SectionHead color="#f97316" title="Position Offsets" count={overrideEntries.length} />
                {overrideEntries.map(([partId, ov]) => (
                  <OverrideRow
                    key={partId}
                    partId={partId}
                    ov={ov}
                    base={baseDims.get(partId)}
                    cabinetId={cabinetId}
                    partOverrides={partOverrides}
                    onOverridesChange={onOverridesChange}
                  />
                ))}
              </>
            )}
            {hasJoints && cabinet && onUpdate && (
              <JointOverridesSection cabinet={cabinet} rp={rp} onUpdate={onUpdate} />
            )}
            {hasShapes && (
              <ShapeOverridesSection
                cabinetId={cabinetId}
                shapes={shapes}
                setShapes={setShapes}
                baseDims={baseDims}
                partOverrides={partOverrides}
                onOverridesChange={onOverridesChange}
                customParts={customParts}
                setCustomParts={setCustomParts}
                onEditShape={onEditShape}
              />
            )}
            {hasCustom && (
              <>
                <SectionHead color="#a78bfa" title="Custom Parts" count={customParts.length} />
                {customParts.map(p => (
                  <CustomPosRow key={p.id} part={p} setCustomParts={setCustomParts} />
                ))}
              </>
            )}
          </tbody>
        </table>
      )}
      <p className="mt-4 text-[10px] text-gray-600">
        All values in mm · X = left–right · Y = up–down · Z = front–back
      </p>
    </div>
  )
}
