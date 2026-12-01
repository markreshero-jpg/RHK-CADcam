'use client'

import PanelDeleteButton, { PanelCloseButton } from './PanelDeleteButton'
import { useEffect, useState } from 'react'
import { supabase } from '@/src/lib/supabase'
import { Room, Wall, CabinetInstance, NeighbourType, TopType, BottomType, ToeType } from '@/src/lib/types'
import { cabT, findFreeSlot, cabsBlock, cabBottomZ, wallZOf, slideAlongWall, cabWallGap, cabWallSide, wallAnchorPoint, type RoomRef } from '@/src/lib/geometry'
import { getCachedInput } from '@/src/lib/resolver/resolveCabinetFromDB'
import { resolveReveal, insetReveals } from '@/src/lib/resolver/mergeRules'
import { DEFAULT_RULES, type ConstructionRules } from '@/src/lib/resolver/types'
import type { NeighbourPair } from '@/src/lib/neighbours'
import { useTutorial } from '@/src/lib/tutorial/store'
import CalcInput from '@/src/components/CalcInput'
import VjLayoutFields from '@/src/components/VjLayoutFields'
import type { VjLayout } from '@/src/lib/resolver/types'
import CabinetShapeSection from './CabinetShapeSection'
import BulkheadSection from './BulkheadSection'
import CurvedEndSection from './CurvedEndSection'
import FloatShelfSection from './FloatShelfSection'
import RangehoodSection from './RangehoodSection'
import BackPanelSection from './BackPanelSection'
import CabinetSplitSection from './CabinetSplitSection'
import { canFloat, isFloating, floatingPatch, FLOAT_Z } from '@/src/lib/floating'

export default function CabinetPanel({ cabinet, wall, wallCabinets, room, roomRef, onUpdate, onDelete, onClose, onDetectRoomNeighbours, detectedNeighbours, onApplyNeighbours, hideWallPosition, hideDelete, autoFocusWidth }: {
  cabinet: CabinetInstance
  wall: Wall | null
  /** centroid(walls) — which way is into the room. Omitted → no "Off wall" field. */
  roomRef?: RoomRef
  wallCabinets: CabinetInstance[]
  room: Room | null
  onUpdate: (id: string, u: Partial<CabinetInstance>) => Promise<void>
  onDelete: (id: string) => void | Promise<void>
  /** Header ✕ — closes (deselects). Omitted → no ✕. */
  onClose?: () => void
  /** Re-detect face neighbours on every cabinet in the room. Omitted → no button. */
  onDetectRoomNeighbours?: () => void
  /** What's touching each side in plan now (may differ from the stored neighbours on cabinets drawn earlier). */
  detectedNeighbours?: NeighbourPair
  /** Write the detected neighbours onto this cabinet. */
  onApplyNeighbours?: (n: NeighbourPair) => void
  hideWallPosition?: boolean
  hideDelete?: boolean
  /** Focus the width field when the panel opens, so Tab flows width → height → depth. */
  autoFocusWidth?: boolean
}) {
  const [local, setLocal] = useState<Partial<CabinetInstance>>({})
  const [saving, setSaving] = useState(false)
  const [posOpen, setPosOpen] = useState(false)
  // Handle schedules for the per-cabinet override (z_handles D7) — stored in
  // hardware_overrides.handle_schedule_id, read by loadCabinetInput.
  const [handleSchedules, setHandleSchedules] = useState<{ id: string; name: string }[]>([])
  useEffect(() => {
    let cancelled = false
    void supabase.from('handle_schedules').select('id, name').eq('active', true).order('name')
      .then(({ data }) => { if (!cancelled) setHandleSchedules((data ?? []) as { id: string; name: string }[]) })
    return () => { cancelled = true }
  }, [])
  function f<K extends keyof CabinetInstance>(k: K) { return (k in local ? local[k] : cabinet[k]) as CabinetInstance[K] }
  function set<K extends keyof CabinetInstance>(k: K, v: CabinetInstance[K]) { setLocal(l => ({ ...l, [k]: v })) }
  async function save() {
    if (!Object.keys(local).length) return
    setSaving(true); await onUpdate(cabinet.id, local); setLocal({}); setSaving(false)
  }
  const inp = 'w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-500'
  const lbl = 'text-[10px] text-gray-500 uppercase tracking-wider mb-0.5 block'

  // Cabinets that can block this one: same side of the wall and overlapping in
  // height — a wall unit ignores the base units under it, and a cabinet on the
  // wall's other face ignores this side. Typed moves and the readouts both use it
  // (before, a typed move counted every cabinet on the wall and jumped clear of them).
  const blockers = wall ? wallCabinets
    .filter(c => c.id !== cabinet.id && cabWallSide(c, wall) === cabWallSide(cabinet, wall) && (room ? cabsBlock(cabinet, c, wall, room) : true))
    .map(c => ({ t: cabT(c, wall), dx: c.dx })) : []
  // A back-side cabinet faces the other way: its own left (looking at its front)
  // is the wall's far end, so "From left end" / "Clear left" read from there.
  const flip = !!wall && cabWallSide(cabinet, wall) === 'back'

  const meas = wall ? (() => {
    const t = cabT(cabinet, wall)
    const lo = blockers.filter(o => o.t + o.dx <= t + 1).sort((a, b) => b.t - a.t)[0]
    const hi = blockers.filter(o => o.t >= t + cabinet.dx - 1).sort((a, b) => a.t - b.t)[0]
    const toStart = t, toEnd = wall.length - (t + cabinet.dx)
    const gapStart = lo ? t - (lo.t + lo.dx) : t
    const gapEnd   = hi ? hi.t - (t + cabinet.dx) : toEnd
    return {
      posLeft:    Math.round(flip ? toEnd : toStart),
      posRight:   Math.round(flip ? toStart : toEnd),
      clearLeft:  Math.round(flip ? gapEnd : gapStart),
      clearRight: Math.round(flip ? gapStart : gapEnd),
    }
  })() : null

  // Move to wall-start distance `t` (nearest free slot among the blockers).
  const moveToT = (t: number) => {
    if (!wall) return
    const p = slideAlongWall(cabinet, wall, findFreeSlot(t, cabinet.dx, wall.length, blockers))
    void onUpdate(cabinet.id, { pos_x: p.x, pos_y: p.y })
  }
  // The cabinet's own left side (looking at its front) to its wall end = v.
  const setFromLeft  = (v: number) => wall && moveToT(flip ? wall.length - v - cabinet.dx : v)
  const setFromRight = (v: number) => wall && moveToT(flip ? v : wall.length - v - cabinet.dx)

  const elevFromFloor = room ? Math.round(cabBottomZ(cabinet, room, wall)) : cabinet.pos_z

  return (
    <div className="w-72 bg-gray-900 border-l border-gray-800 flex flex-col overflow-y-auto">
      <div className="px-4 py-3 border-b border-gray-800 flex items-center justify-between">
        <div>
          <p className="text-xs font-mono font-medium text-gray-300">{cabinet.label ?? '—'}</p>
          <p className="text-[10px] text-gray-500 capitalize">{cabinet.assembly_class.replace('_', ' ')}</p>
        </div>
        {onClose && <PanelCloseButton onClose={onClose} />}
      </div>
      <div className="p-4 space-y-3">
        <div>
          <label className={lbl}>Label</label>
          <input value={(f('label') as string) ?? ''} onChange={e => set('label', e.target.value || null)}
            onBlur={save} className={inp} />
        </div>

        <div>
          <label className={lbl}>Elevation from floor (mm)</label>
          {(cabinet.assembly_class === 'wall' || cabinet.assembly_class === 'wall_corner') && !cabinet.bulkhead ? (() => {
            // Wall units hang from the wall-cabinet-top line; typing a height sets the
            // cabinet's own (rule WALLZ), e.g. a cupboard standing on the bench.
            const own = wallZOf(cabinet)
            const setZ = (v: number | null) => {
              const next = { ...(cabinet.rule_overrides ?? {}) } as Record<string, unknown>
              if (v == null) delete next.WALLZ
              else next.WALLZ = v
              void onUpdate(cabinet.id, { rule_overrides: next as typeof cabinet.rule_overrides })
            }
            return (
              <div className="flex items-center gap-1">
                <CalcInput value={elevFromFloor} decimals={1} onCommit={v => setZ(v)}
                  className={inp + ' text-right' + (own != null ? ' border-amber-600' : '')} />
                {own != null && <button onClick={() => setZ(null)} title="Hang from the wall-cabinet top line again"
                  className="px-1.5 text-xs text-amber-400 hover:text-amber-200">↺</button>}
              </div>
            )
          })() : (
            <CalcInput
              value={elevFromFloor}
              decimals={1}
              onCommit={v => onUpdate(cabinet.id, { pos_z: v })}
              className={inp + ' text-right'} />
          )}
        </div>

        {meas && wall && !hideWallPosition && (
          <div>
            <p className={lbl}>Wall position</p>
            {/* Left / centre / right X, all from the wall's start — type one to move the cabinet there.
                From / Clear left + right are the cabinet's own sides, looking at its front. */}
            <div className="grid grid-cols-3 gap-1 mb-1">
              {([['Left X', 0], ['Centre X', 0.5], ['Right X', 1]] as const).map(([name, k]) => (
                <div key={name}>
                  <p className="text-[9px] text-gray-500 mb-0.5">{name}</p>
                  <CalcInput
                    value={Math.round((meas.posLeft + cabinet.dx * k) * 10) / 10}
                    decimals={1}
                    onCommit={v => moveToT(v - cabinet.dx * k)}
                    className={inp + ' text-right'} />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1">
              <div>
                <p className="text-[9px] text-gray-500 mb-0.5">From left end</p>
                <CalcInput
                  value={meas.posLeft}
                  decimals={1}
                  onCommit={setFromLeft}
                  className={inp + ' text-right'} />
              </div>
              <div>
                <p className="text-[9px] text-gray-500 mb-0.5">From right end</p>
                <CalcInput
                  value={meas.posRight}
                  decimals={1}
                  onCommit={setFromRight}
                  className={inp + ' text-right'} />
              </div>
              <div>
                <p className="text-[9px] text-gray-500 mb-0.5">Clear left</p>
                <CalcInput
                  value={meas.clearLeft}
                  decimals={1}
                  onCommit={v => moveToT(cabT(cabinet, wall) + (flip ? -1 : 1) * (v - meas.clearLeft))}
                  className={`${inp} text-right ${meas.clearLeft < 0 ? 'text-red-400' : ''}`} />
              </div>
              <div>
                <p className="text-[9px] text-gray-500 mb-0.5">Clear right</p>
                <CalcInput
                  value={meas.clearRight}
                  decimals={1}
                  onCommit={v => moveToT(cabT(cabinet, wall) - (flip ? -1 : 1) * (v - meas.clearRight))}
                  className={`${inp} text-right ${meas.clearRight < 0 ? 'text-red-400' : ''}`} />
              </div>
              {roomRef && (
                <div>
                  <p className="text-[9px] text-gray-500 mb-0.5" title="Back of the cabinet to the wall face. A minus value sets it into the wall (a recess or niche).">Off wall</p>
                  <CalcInput
                    value={cabWallGap(cabinet, wall, roomRef)}
                    decimals={1}
                    onCommit={v => {
                      // Minus = set INTO the wall (Mark 2026-12-01: cupboards / panels recessed into a wall).
                      const p = wallAnchorPoint(wall, cabT(cabinet, wall), cabWallSide(cabinet, wall) === 'back', roomRef, v)
                      onUpdate(cabinet.id, { pos_x: p.x, pos_y: p.y })
                    }}
                    className={inp + ' text-right'} />
                </div>
              )}
            </div>
          </div>
        )}

        <div>
          <p className={lbl}>Dimensions (mm)</p>
          <div className="grid grid-cols-3 gap-1.5">
            {(['dx', 'dy', 'dz'] as const).map(dim => (
              <div key={dim}>
                <p className="text-[10px] text-gray-600 text-center mb-0.5 uppercase">{dim}</p>
                <CalcInput value={f(dim) as number} decimals={1}
                  autoFocus={autoFocusWidth && dim === 'dx'}
                  onCommit={v => onUpdate(cabinet.id, {
                    [dim]: v,
                    // A typed bulkhead height is the user's — stop following the ceiling.
                    ...(dim === 'dy' && cabinet.bulkhead?.auto_h ? { bulkhead: { ...cabinet.bulkhead, auto_h: false } } : {}),
                  })}
                  className={inp + ' text-right'} />
              </div>
            ))}
          </div>
        </div>
        {cabinet.has_carcass && !cabinet.is_kick_assembly && (
          <CabinetShapeSection cabinet={cabinet} wall={wall} onUpdate={onUpdate} inp={inp} lbl={lbl} />
        )}
        {cabinet.bulkhead && (
          <BulkheadSection cabinet={cabinet} wall={wall} room={room} onUpdate={onUpdate} inp={inp} lbl={lbl} />
        )}
        {cabinet.float_shelf && (
          <FloatShelfSection cabinet={cabinet} onUpdate={onUpdate} inp={inp} lbl={lbl} />
        )}
        {cabinet.rangehood && (
          <RangehoodSection cabinet={cabinet} onUpdate={onUpdate} inp={inp} lbl={lbl} />
        )}
        {cabinet.back_panel && (
          <BackPanelSection cabinet={cabinet} onUpdate={onUpdate} inp={inp} lbl={lbl} />
        )}
        {cabinet.curved_end && (
          <CurvedEndSection cabinet={cabinet} onUpdate={onUpdate} inp={inp} lbl={lbl} />
        )}
        {cabinet.split && (
          <CabinetSplitSection cabinet={cabinet} wall={wall} room={room} onUpdate={onUpdate} inp={inp} lbl={lbl} />
        )}
        <div>
          <label className={lbl}>Top Type</label>
          <select value={(f('top_type') as string) ?? 'front_rail'}
            onChange={async e => onUpdate(cabinet.id, { top_type: e.target.value as TopType })} className={inp}>
            <option value="front_rail">Front Rail</option>
            <option value="full_top">Full Top</option>
            <option value="double_rail">Double Rail</option>
            <option value="none">None</option>
          </select>
          {/* Rail orientation (z_cabinet_shape L1): front rail = rule_overrides.RAIL_ORIENT,
              back rail of a double rail = BACK_RAIL_ORIENT (its own, Mark 2026-10-29). */}
          {((f('top_type') as string) ?? 'front_rail') !== 'full_top' && (f('top_type') as string) !== 'none' && (() => {
            const name = (v: string) => v === 'vertical' ? 'on edge (vertical)' : 'flat (horizontal)'
            const orientSelect = (key: 'RAIL_ORIENT' | 'BACK_RAIL_ORIENT', what: string) => {
              const cur = (cabinet.rule_overrides ?? {})[key]
              const inherited = getCachedInput(cabinet.id)?.rules_base?.[key] ?? 'horizontal'
              return (
                <select
                  key={key}
                  value={cur === 'horizontal' || cur === 'vertical' ? cur : ''}
                  onChange={e => {
                    const next = { ...(cabinet.rule_overrides ?? {}) }
                    if (e.target.value === '') delete next[key]
                    else next[key] = e.target.value
                    void onUpdate(cabinet.id, { rule_overrides: next })
                  }}
                  className={inp + ' mt-1'}
                >
                  <option value="">{what}: inherit ({name(inherited)})</option>
                  <option value="horizontal">{what}: flat (horizontal)</option>
                  <option value="vertical">{what}: on edge (vertical)</option>
                </select>
              )
            }
            // A BACK_TYPE 'rail' back rail always stands on edge — no choice to offer.
            const backRail = f('top_type') === 'double_rail'
              && ((cabinet.rule_overrides ?? {}).BACK_TYPE ?? getCachedInput(cabinet.id)?.rules_base?.BACK_TYPE) !== 'rail'
            return (
              <>
                {orientSelect('RAIL_ORIENT', backRail ? 'Front rail' : 'Rail')}
                {backRail && orientSelect('BACK_RAIL_ORIENT', 'Back rail')}
              </>
            )
          })()}
        </div>
        {/* Bottom type — cabinet column bottom_type; blank = the method's BOTTOM_TYPE. */}
        {cabinet.has_carcass && !cabinet.is_kick_assembly && (() => {
          const cur = cabinet.bottom_type
          const inherited = getCachedInput(cabinet.id)?.rules_base?.BOTTOM_TYPE ?? 'full'
          const name = (v: string) => v === 'rails' ? 'rails' : v === 'none' ? 'no bottom' : 'full bottom'
          return (
            <div>
              <label className={lbl}>Bottom Type</label>
              <select
                value={cur === 'full' || cur === 'rails' || cur === 'none' ? cur : ''}
                onChange={e => void onUpdate(cabinet.id, { bottom_type: (e.target.value || null) as BottomType | null })}
                className={inp}
              >
                <option value="">Inherit ({name(inherited)})</option>
                <option value="full">Full bottom</option>
                <option value="rails">Rails</option>
                <option value="none">No bottom</option>
              </select>
            </div>
          )
        })()}
        {/* Bottom up — rule_overrides.BOTUP: the bottom (back + interior with it) set up off the gables' bottom edge. */}
        {cabinet.has_carcass && !cabinet.is_kick_assembly && cabinet.bottom_type !== 'none' && (() => {
          const cur = typeof (cabinet.rule_overrides ?? {}).BOTUP === 'number' ? (cabinet.rule_overrides as Record<string, number>).BOTUP : null
          const put = (v: number | null) => {
            const next = { ...(cabinet.rule_overrides ?? {}) } as Record<string, unknown>
            if (v != null && v > 0) next.BOTUP = v
            else delete next.BOTUP
            void onUpdate(cabinet.id, { rule_overrides: next as typeof cabinet.rule_overrides })
          }
          return (
            <div data-tour="bottom-up">
              <label className={lbl}>Bottom up (mm)</label>
              <CalcInput
                value={cur}
                decimals={1}
                placeholder="0"
                title="Sets the bottom up off the gables' bottom edge (the back and the inside go up with it), so the gables can be scribed to the floor. Clear for flush"
                onCommit={v => put(v)}
                onClear={() => put(null)}
                className={inp + ' text-right'}
              />
            </div>
          )
        })()}
        {/* Back (z_ubo U1) — rule_overrides.BACK_TYPE */}
        {cabinet.has_carcass && !cabinet.is_kick_assembly && (() => {
          const cur = (cabinet.rule_overrides ?? {}).BACK_TYPE
          const inherited = getCachedInput(cabinet.id)?.rules_base?.BACK_TYPE ?? 'panel'
          const name = (v: string) => v === 'none' ? 'no back' : v === 'rail' ? 'back rail' : 'back panel'
          return (
            <div>
              <label className={lbl}>Back</label>
              <select
                value={cur === 'panel' || cur === 'none' || cur === 'rail' ? cur : ''}
                onChange={e => {
                  const next = { ...(cabinet.rule_overrides ?? {}) }
                  if (e.target.value === '') delete next.BACK_TYPE
                  else next.BACK_TYPE = e.target.value
                  void onUpdate(cabinet.id, { rule_overrides: next })
                }}
                className={inp}
              >
                <option value="">Inherit ({name(inherited)})</option>
                <option value="panel">Back panel</option>
                <option value="none">No back</option>
                <option value="rail">Back rail (top, on edge)</option>
              </select>
            </div>
          )
        })()}
        {(cabinet.assembly_class === 'base' || cabinet.assembly_class === 'tall' ||
          cabinet.assembly_class === 'base_corner' || cabinet.assembly_class === 'tall_corner') && (
          <div>
            <label className={lbl}>Toe Kick</label>
            <select value={(f('toe_type') as string) ?? 'ladder'}
              onChange={async e => onUpdate(cabinet.id, { toe_type: e.target.value as ToeType })} className={inp}>
              <option value="ladder">Ladder Frame</option>
              <option value="leg">Leg</option>
              <option value="none">None</option>
            </select>
          </div>
        )}
        {cabinet.has_face && (() => {
          // Face reveals (z_doorFace_module §Neighbours). Blank = the cascaded value
          // (builder class row → job → room), shown greyed; typing overrides it on
          // this cabinet. Left / right follow the neighbour on that side — auto-
          // detected, or locked here (rule_overrides.NBRL / NBRR) — unless set
          // outright (REVSL / REVSR).
          const ov = (cabinet.rule_overrides ?? {}) as Record<string, unknown>
          const base = { ...(getCachedInput(cabinet.id)?.rules_base ?? DEFAULT_RULES), ...ov } as ConstructionRules
          const nbName: Record<NeighbourType, string> = { cabinet: 'Cabinet', end_panel: 'End panel', wall: 'Wall', freestanding: 'Freestanding' }
          const patch = (key: string, v: unknown) => {
            const next = { ...(cabinet.rule_overrides ?? {}) }
            if (v === undefined) delete next[key]; else next[key] = v
            void onUpdate(cabinet.id, { rule_overrides: next })
          }
          // Inset fronts (D-INS): FACINS > 0 sits the fronts inside the opening and
          // the reveals default to the panel at each edge + INSGAP (shown greyed).
          // 0.01 = flush with the carcass front; more = set back that far.
          const inset = (base.FACINS ?? 0) > 0
          const insetOwn = typeof ov.FACINS === 'number'
          const cached = getCachedInput(cabinet.id)
          const insAuto = cached ? insetReveals(cached, base) : null
          const fields: { key: string; label: string; inherited: number }[] = [
            { key: 'REVT',  label: 'Top',    inherited: inset && insAuto ? insAuto.top : base.REVT },
            { key: 'REVB',  label: 'Bottom', inherited: inset && insAuto ? insAuto.bottom : base.REVB },
            { key: 'GAPC',  label: 'Door gap',   inherited: base.GAPC },
            { key: 'REVSL', label: 'Left',   inherited: inset && insAuto ? insAuto.left : resolveReveal('left',  cabinet.left_neighbour_type  ?? 'wall', { ...base, REVSL: undefined }) },
            { key: 'REVSR', label: 'Right',  inherited: inset && insAuto ? insAuto.right : resolveReveal('right', cabinet.right_neighbour_type ?? 'wall', { ...base, REVSR: undefined }) },
            { key: 'GAPR',  label: 'Row gap',    inherited: base.GAPR },
          ]
          const inheritedIns = (cached?.rules_base?.FACINS ?? 0) > 0
          return (
            <div>
              <p className={lbl}>Fronts</p>
              <div className="grid grid-cols-2 gap-1.5 mb-2" data-tour="cabinet-face-inset">
                <select
                  value={!insetOwn ? '' : (ov.FACINS as number) > 0 ? 'inset' : 'overlay'}
                  onChange={e => {
                    const v = e.target.value
                    patch('FACINS', v === '' ? undefined : v === 'overlay' ? 0 : (inset && base.FACINS > 0 ? base.FACINS : 0.01))
                    if (v === 'inset') useTutorial.getState().emit('face_inset_set')   // tutorial inset_fronts
                  }}
                  title="Inset = fronts sit inside the opening, reveals = panel + clearance. Overlay = over the carcass."
                  className={inp}>
                  <option value="">Inherit ({inheritedIns ? 'Inset' : 'Overlay'})</option>
                  <option value="overlay">Overlay</option>
                  <option value="inset">Inset</option>
                </select>
                {inset && (
                  <CalcInput
                    value={insetOwn && (ov.FACINS as number) >= 0.1 ? ov.FACINS as number : null}
                    decimals={1}
                    placeholder={base.FACINS < 0.1 ? 'Flush' : `Set back ${base.FACINS}`}
                    title="How far the front face sits back from the carcass front. Blank / 0 = flush."
                    onCommit={v => patch('FACINS', v && v >= 0.1 ? v : 0.01)}
                    onClear={() => patch('FACINS', 0.01)}
                    className={inp + ' text-right'}
                  />
                )}
              </div>
              <p className={lbl}>Reveals (mm){inset ? ' — inset: panel + ' + (base.INSGAP ?? 2) : ''}</p>
              <div className="grid grid-cols-3 gap-1">
                {fields.map(({ key, label, inherited }) => {
                  const cur = typeof ov[key] === 'number' ? ov[key] as number : null
                  return (
                    <div key={key}>
                      <p className="text-[10px] text-gray-600 mb-0.5">{label}</p>
                      <CalcInput
                        value={cur}
                        decimals={1}
                        placeholder={String(inherited)}
                        title={cur == null ? `Inherited: ${inherited} mm — type a value to override, clear to inherit` : 'Clear to inherit'}
                        onCommit={v => patch(key, v)}
                        onClear={() => patch(key, undefined)}
                        className={inp + ' text-right'}
                      />
                    </div>
                  )
                })}
              </div>
              <p className="text-[10px] text-gray-600 mt-2 mb-0.5">Neighbours</p>
              <div className="grid grid-cols-2 gap-1.5">
                {([['NBRL', 'left_neighbour_type', 'Left'], ['NBRR', 'right_neighbour_type', 'Right']] as const).map(([key, col, label]) => {
                  const locked = typeof ov[key] === 'string' ? ov[key] as NeighbourType : ''
                  return (
                    <div key={key}>
                      <p className="text-[9px] text-gray-500 mb-0.5">{label}</p>
                      <select value={locked} onChange={e => patch(key, e.target.value || undefined)}
                        title="Auto = what's touching that side in plan. Pick one to lock it." className={inp}>
                        <option value="">Auto ({nbName[(col === 'left_neighbour_type' ? detectedNeighbours?.left : detectedNeighbours?.right) ?? cabinet[col] ?? 'wall']})</option>
                        {(Object.keys(nbName) as NeighbourType[]).map(n => <option key={n} value={n}>{nbName[n]}</option>)}
                      </select>
                    </div>
                  )
                })}
              </div>
              {/* Drawn before auto-detection (or detected since): the stored neighbours
                  the reveals use still differ from what's touching now. */}
              {detectedNeighbours && onApplyNeighbours
                && (detectedNeighbours.left !== (cabinet.left_neighbour_type ?? 'wall') || detectedNeighbours.right !== (cabinet.right_neighbour_type ?? 'wall')) && (
                <div className="mt-1.5 rounded border border-amber-700/60 bg-amber-950/40 px-2 py-1 text-[10px] text-amber-300">
                  Reveals still use {nbName[cabinet.left_neighbour_type ?? 'wall']} / {nbName[cabinet.right_neighbour_type ?? 'wall']} (drawn before auto-detect).{' '}
                  <button type="button" onClick={() => onApplyNeighbours(detectedNeighbours)} className="underline text-amber-200 hover:text-white">
                    Apply {nbName[detectedNeighbours.left]} / {nbName[detectedNeighbours.right]}
                  </button>
                </div>
              )}
              {onDetectRoomNeighbours && (
                <button type="button" onClick={onDetectRoomNeighbours}
                  title="Re-detect left / right neighbours on every cabinet in this room (cabinets drawn before auto-detection keep their old ones until edited)"
                  className="mt-1.5 text-[10px] text-blue-400 hover:text-blue-300">
                  Detect neighbours for the whole room
                </button>
              )}
            </div>
          )
        })()}
        {f('has_face') && (
          <div>
            <p className={lbl}>Handle schedule</p>
            <select
              value={((cabinet.hardware_overrides ?? {}).handle_schedule_id as string | undefined) ?? ''}
              onChange={e => {
                const next = { ...(cabinet.hardware_overrides ?? {}) }
                if (e.target.value) next.handle_schedule_id = e.target.value; else delete next.handle_schedule_id
                void onUpdate(cabinet.id, { hardware_overrides: next })
              }}
              className={inp}
            >
              <option value="">Inherit (room / job)</option>
              {handleSchedules.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {/* Cabinet-wide handle position (z_handles D18) — hardware_overrides
                handle_offset / handle_inset; a front's own override still wins. */}
            {(() => {
              const ho = cabinet.hardware_overrides ?? {}
              const set = (key: 'handle_offset' | 'handle_inset') => typeof ho[key] === 'number'
              const sched = getCachedInput(cabinet.id)?.handle_schedule
              const door = sched?.door_base ?? sched?.door_wall ?? sched?.door_tall
              const hint = {
                handle_offset: String(door?.offset_from_edge_mm ?? sched?.drawer?.offset_from_edge_mm ?? 50),
                handle_inset:  door?.inset_from_side_mm != null ? String(door.inset_from_side_mm) : 'centred',
              }
              const open = posOpen || set('handle_offset') || set('handle_inset')
              const save = (key: 'handle_offset' | 'handle_inset', v: number | null) => {
                const next = { ...ho }
                if (v == null) delete next[key]; else next[key] = v
                void onUpdate(cabinet.id, { hardware_overrides: next })
                if (v != null) useTutorial.getState().emit('cab_handle_pos_set')   // tutorial cabinet_handle_position
              }
              const row = (key: 'handle_offset' | 'handle_inset', label: string, title: string) => (
                <div className="flex items-center gap-1" title={title}>
                  <span className="text-[10px] text-gray-500 w-24 shrink-0">{label}</span>
                  <input
                    key={`${cabinet.id}-${key}-${ho[key] ?? ''}`}
                    type="number" step={1} defaultValue={set(key) ? String(ho[key]) : ''} placeholder={hint[key]}
                    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                    onBlur={e => {
                      const v = parseFloat(e.target.value)
                      const next = isNaN(v) ? null : v
                      if (next !== (set(key) ? ho[key] : null)) save(key, next)
                    }}
                    className={inp + (set(key) ? ' !border-amber-500 !text-amber-300' : '')}
                  />
                  <span className="text-[9px] text-gray-600 shrink-0">mm</span>
                  {set(key) && (
                    <button type="button" title="Clear — back to the schedule" onClick={() => save(key, null)}
                      className="text-amber-400 hover:text-amber-200 text-[10px] shrink-0">↺</button>
                  )}
                </div>
              )
              return (
                <div className="mt-1">
                  <button type="button" onClick={() => setPosOpen(v => !v)}
                    className="text-[10px] text-blue-400 hover:text-blue-300">
                    {open ? '▾' : '▸'} Edit position
                  </button>
                  {open && (
                    <div className="mt-1 flex flex-col gap-1">
                      {row('handle_offset', 'From grip edge', 'Grip edge (top on base / tall, bottom on wall) to the nearest hole — every door and drawer on this cabinet')}
                      {row('handle_inset', 'From side (doors)', 'Non-hinged edge of each door to the hole line. Drawers stay centred')}
                      <p className="text-[9px] text-gray-600">Blank = schedule. A door&apos;s own setting (Face view) still wins.</p>
                    </div>
                  )}
                </div>
              )
            })()}
            {/* Handle holes (z_handles D13) — rule_overrides.HANDLE_DRILL */}
            {(() => {
              const cur = (cabinet.rule_overrides ?? {}).HANDLE_DRILL
              const inherited = getCachedInput(cabinet.id)?.rules_base?.HANDLE_DRILL ?? true
              return (
                <select
                  value={cur === true ? 'on' : cur === false ? 'off' : ''}
                  onChange={e => {
                    const next = { ...(cabinet.rule_overrides ?? {}) }
                    if (e.target.value === '') delete next.HANDLE_DRILL
                    else next.HANDLE_DRILL = e.target.value === 'on'
                    void onUpdate(cabinet.id, { rule_overrides: next })
                  }}
                  className={inp + ' mt-1'}
                >
                  <option value="">Holes: inherit ({inherited ? 'drill' : 'off'})</option>
                  <option value="on">Holes: drill</option>
                  <option value="off">Holes: don&apos;t drill</option>
                </select>
              )
            })()}
            {/* Finger-pull backing rails (z_handles H6) — rule_overrides.FPRAIL */}
            {(() => {
              const cur = (cabinet.rule_overrides ?? {}).FPRAIL
              const inherited = getCachedInput(cabinet.id)?.rules_base?.FPRAIL ?? true
              return (
                <select
                  value={cur === true ? 'on' : cur === false ? 'off' : ''}
                  onChange={e => {
                    const next = { ...(cabinet.rule_overrides ?? {}) }
                    if (e.target.value === '') delete next.FPRAIL
                    else next.FPRAIL = e.target.value === 'on'
                    void onUpdate(cabinet.id, { rule_overrides: next })
                  }}
                  className={inp + ' mt-1'}
                >
                  <option value="">Finger rails: inherit ({inherited ? 'on' : 'off'})</option>
                  <option value="on">Finger rails: on</option>
                  <option value="off">Finger rails: off</option>
                </select>
              )
            })()}
            {/* Rail grain (z_handles H6) — rule_overrides.RAILGRAIN */}
            {(() => {
              const cur = (cabinet.rule_overrides ?? {}).RAILGRAIN
              const inherited = getCachedInput(cabinet.id)?.rules_base?.RAILGRAIN ?? 'horizontal'
              return (
                <select
                  value={cur === 'horizontal' || cur === 'vertical' ? cur : ''}
                  onChange={e => {
                    const next = { ...(cabinet.rule_overrides ?? {}) }
                    if (e.target.value === '') delete next.RAILGRAIN
                    else next.RAILGRAIN = e.target.value
                    void onUpdate(cabinet.id, { rule_overrides: next })
                  }}
                  className={inp + ' mt-1'}
                >
                  <option value="">Rail grain: inherit ({inherited})</option>
                  <option value="horizontal">Rail grain: horizontal</option>
                  <option value="vertical">Rail grain: vertical</option>
                </select>
              )
            })()}
            {/* Finger gap (z_handles D4) — rule_overrides.FPGAP; only applies
                where a front's grip needs one (sharknose, rail). */}
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[10px] text-gray-500 shrink-0">Finger gap</span>
              <CalcInput
                value={typeof (cabinet.rule_overrides ?? {}).FPGAP === 'number' ? (cabinet.rule_overrides.FPGAP as number) : null}
                decimals={1}
                min={0}
                placeholder={String(getCachedInput(cabinet.id)?.rules_base?.FPGAP ?? 20)}
                onCommit={v => {
                  const next = { ...(cabinet.rule_overrides ?? {}) }
                  next.FPGAP = v
                  void onUpdate(cabinet.id, { rule_overrides: next })
                }}
                onClear={() => {
                  const next = { ...(cabinet.rule_overrides ?? {}) }
                  delete next.FPGAP
                  void onUpdate(cabinet.id, { rule_overrides: next })
                }}
                className={inp + ' text-right'}
              />
            </div>
          </div>
        )}
        {/* VJ lines (z_doorFace_module VJ cascade) — cabinet level; only on cabinets with a VJ front. */}
        {(() => {
          const ci = getCachedInput(cabinet.id)
          const hasVj = Object.values(ci?.resolved_doors ?? {}).some(d => d?.profile_type === 'vj_lines')
          if (!hasVj) return null
          // The cached input's vj_layout is job → room → this cabinet; for every key this
          // cabinet leaves blank it equals what's inherited, so it works as the placeholder.
          return (
            <div data-tour="vj-layout-cabinet">
              <p className={lbl}>VJ lines</p>
              <VjLayoutFields compact value={cabinet.vj_layout as VjLayout | null | undefined}
                inherited={ci?.vj_layout ?? (room?.vj_layout as VjLayout | null | undefined) ?? null}
                onChange={next => { void onUpdate(cabinet.id, { vj_layout: next }) }} />
            </div>
          )
        })()}
        <div>
          <p className={lbl}>Scribes (mm)</p>
          <div className="grid grid-cols-3 gap-1">
            {(['SCRL', 'SCRR', 'SCRT', 'SCRBT', 'SCRBK'] as const).map((key, i) => {
              const label = ['Left', 'Right', 'Top', 'Bottom', 'Back'][i]
              const cur = typeof (cabinet.rule_overrides ?? {})[key] === 'number'
                ? cabinet.rule_overrides[key] as number : null
              // Unset = the cascaded value (schedule class row → method → job → room), shown greyed.
              const inherited = getCachedInput(cabinet.id)?.rules_base?.[key] ?? 0
              return (
                <div key={key}>
                  <p className="text-[10px] text-gray-600 mb-0.5">{label}</p>
                  <CalcInput
                    value={cur}
                    decimals={1}
                    placeholder={String(inherited)}
                    title={cur == null ? `Inherited: ${inherited} mm — type a value to override, clear to inherit` : 'Clear to inherit'}
                    onCommit={v => {
                      const next = { ...(cabinet.rule_overrides ?? {}) }
                      next[key] = v
                      void onUpdate(cabinet.id, { rule_overrides: next })
                    }}
                    onClear={() => {
                      const next = { ...(cabinet.rule_overrides ?? {}) }
                      delete next[key]
                      void onUpdate(cabinet.id, { rule_overrides: next })
                    }}
                    className={inp + ' text-right'}
                  />
                </div>
              )
            })}
          </div>
        </div>
        {cabinet.has_toekick && (() => {
          const rules = getCachedInput(cabinet.id)?.rules
          const ov = (cabinet.rule_overrides ?? {}) as Record<string, number>
          return (
            <div>
              <p className={lbl}>Kick Scribes (mm)</p>
              <div className="grid grid-cols-4 gap-1">
                {(['TOESCF', 'TOESCB', 'TOESCL', 'TOESCR'] as const).map((key, i) => {
                  const label = ['Front', 'Back', 'Left', 'Right'][i]
                  return (
                    <div key={key}>
                      <p className="text-[10px] text-gray-600 mb-0.5">{label}</p>
                      <CalcInput
                        value={ov[key] ?? null}
                        decimals={1}
                        placeholder={rules ? String(Math.round(rules[key] * 10) / 10) : ''}
                        onCommit={v => {
                          const next = { ...(cabinet.rule_overrides ?? {}) }
                          next[key] = v
                          void onUpdate(cabinet.id, { rule_overrides: next })
                        }}
                        onClear={() => {
                          const next = { ...(cabinet.rule_overrides ?? {}) }
                          delete next[key]
                          void onUpdate(cabinet.id, { rule_overrides: next })
                        }}
                        className={inp + ' text-right'}
                      />
                    </div>
                  )
                })}
              </div>
              <p className="text-[10px] text-gray-600 mt-1">Blank = inherited from the construction method. Negative pushes the kick out past the cabinet.</p>
              <p className={lbl + ' mt-2'}>Kick Returns</p>
              <div className="flex gap-4">
                {(['TOERETL', 'TOERETR'] as const).map((key, i) => (
                  <label key={key} className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={!!(cabinet.rule_overrides as Record<string, unknown> | null)?.[key]}
                      onChange={e => {
                        const next = { ...(cabinet.rule_overrides ?? {}) } as Record<string, unknown>
                        if (e.target.checked) next[key] = true
                        else delete next[key]
                        void onUpdate(cabinet.id, { rule_overrides: next as typeof cabinet.rule_overrides })
                      }}
                      className="accent-blue-500" />
                    <span className="text-xs text-gray-400">{i ? 'Right' : 'Left'}</span>
                  </label>
                ))}
              </div>
              <p className="text-[10px] text-gray-600 mt-1">A face board mitred to the kick face, turning back to the wall at an open kick end (e.g. a dishwasher opening).</p>
              <p className={lbl + ' mt-2'}>Kick Grain</p>
              <select className={inp}
                value={String((cabinet.rule_overrides as Record<string, unknown> | null)?.TOEGRAIN ?? 'vertical')}
                onChange={e => {
                  const next = { ...(cabinet.rule_overrides ?? {}) } as Record<string, unknown>
                  if (e.target.value === 'vertical') delete next.TOEGRAIN
                  else next.TOEGRAIN = e.target.value
                  void onUpdate(cabinet.id, { rule_overrides: next as typeof cabinet.rule_overrides })
                }}>
                <option value="vertical">Vertical (default)</option>
                <option value="horizontal">Horizontal</option>
              </select>
            </div>
          )
        })()}

        {/* Panel door profile (DOOR_SYSTEM_SPEC §Panel profiles) — rule_overrides.PANEL_PROFILE:
            end panels / island back panels cut with the door style's profile (Shaker route). */}
        {!cabinet.has_face && !cabinet.has_carcass && (() => {
          const ov = (cabinet.rule_overrides ?? {}) as Record<string, unknown>
          return (
            <div>
              <p className={lbl}>Panel Profile</p>
              <select className={inp} value={String(ov.PANEL_PROFILE ?? '')}
                onChange={e => {
                  const next = { ...ov }
                  if (e.target.value) next.PANEL_PROFILE = e.target.value
                  else delete next.PANEL_PROFILE
                  void onUpdate(cabinet.id, { rule_overrides: next as typeof cabinet.rule_overrides })
                }}>
                <option value="">None — plain board</option>
                <option value="left">Door profile, seen face left</option>
                <option value="right">Door profile, seen face right</option>
                <option value="front">Door profile, seen face front</option>
                <option value="back">Door profile, seen face back</option>
              </select>
              <p className="text-[10px] text-gray-600 mt-1">Cuts the room / job door style's profile (e.g. the Shaker route) on the panel's seen face, one per piece, like the doors. End panels: left / right; island back panels: front.</p>
            </div>
          )
        })()}

        {/* Floating (z_floating) — rule_overrides.FLOAT */}
        {canFloat(cabinet) && (() => {
          const floating = isFloating(cabinet)
          const inKickRun = !!cabinet.kick_run_id
          const kickH = Number(getCachedInput(cabinet.id)?.rules?.TOEH ?? 150)
          return (
            <div>
              <p className={lbl}>Floating</p>
              <label className={`flex items-center gap-2 ${inKickRun ? 'opacity-50' : 'cursor-pointer'}`}>
                <input type="checkbox" checked={floating} disabled={inKickRun}
                  onChange={e => void onUpdate(cabinet.id, floatingPatch(cabinet, e.target.checked, kickH))}
                  className="accent-blue-500" />
                <span className="text-xs text-gray-400">Wall-hung, no kick</span>
              </label>
              <p className="text-[10px] text-gray-600 mt-1">
                {inKickRun ? 'Detach it from the kick run first.'
                  : floating ? 'Gable tops and bottoms are taped. For an exposed panel under the run, right-click the cabinets → Add under panel.'
                  : `Drops the kick and hangs it ${FLOAT_Z} off the floor.`}
              </p>
            </div>
          )
        })()}

        {/* Sliding bi-fold, Finista BF-05 (z_bifold_slide): options on the bi-fold
            cabinets (library W2D/BF, T2D/BF) — rule_overrides.BIFOLD* */}
        {cabinet.has_face && ((cabinet.rule_overrides ?? {}) as Record<string, unknown>).BIFOLD != null && (() => {
          const ov = (cabinet.rule_overrides ?? {}) as Record<string, unknown>
          const hand = ov.BIFOLD === 'R' ? 'R' : 'L'
          const setRule = (key: string, value: string | null) => {
            const next = { ...ov }
            if (value == null) delete next[key]
            else next[key] = value
            void onUpdate(cabinet.id, { rule_overrides: next as typeof cabinet.rule_overrides })
          }
          return (
            <div>
              <p className={lbl}>Sliding Bi-fold</p>
              <div className="grid grid-cols-3 gap-1">
                <div>
                  <p className="text-[10px] text-gray-600 mb-0.5">Hung on</p>
                  <select className={inp} value={hand} onChange={e => setRule('BIFOLD', e.target.value)}>
                    <option value="L">Left</option>
                    <option value="R">Right</option>
                  </select>
                </div>
                <div>
                  <p className="text-[10px] text-gray-600 mb-0.5">Bottom guide</p>
                  <select className={inp} value={String(ov.BIFOLD_BOTTOM ?? 'above')}
                    onChange={e => setRule('BIFOLD_BOTTOM', e.target.value === 'above' ? null : e.target.value)}>
                    <option value="above">Above bottom</option>
                    <option value="below">Below bottom</option>
                    <option value="none">None</option>
                  </select>
                </div>
                <div>
                  <p className="text-[10px] text-gray-600 mb-0.5">Centre hinge</p>
                  <select className={inp} value={String(ov.BIFOLD_CENTRE ?? 'standard')}
                    onChange={e => setRule('BIFOLD_CENTRE', e.target.value === 'standard' ? null : e.target.value)}>
                    <option value="standard">Standard (kit)</option>
                    <option value="cup">35 cup</option>
                  </select>
                </div>
              </div>
              <p className="text-[10px] text-gray-600 mt-1">
                Finista BF-05. Outer door on Blum 110 hinges; the leading door rides the top track. Below bottom: the doors must hang 55 under the cabinet bottom.
              </p>
            </div>
          )
        })()}

        {/* Häfele Slider SC sliding robe doors (z_slider_sc): options on the slider
            items (library T2D/SLD, T3D/SLD, T3D/SLD3) — rule_overrides.SLIDER*. The
            door set comes with the item (its door count). */}
        {cabinet.has_face && ((cabinet.rule_overrides ?? {}) as Record<string, unknown>).SLIDER != null && (() => {
          const ov = (cabinet.rule_overrides ?? {}) as Record<string, unknown>
          const layout = String(ov.SLIDER)
          const setRule = (key: string, value: string | null) => {
            const next = { ...ov }
            if (value == null) delete next[key]
            else next[key] = value
            void onUpdate(cabinet.id, { rule_overrides: next as typeof cabinet.rule_overrides })
          }
          return (
            <div>
              <p className={lbl}>Sliding Doors — Häfele Slider SC</p>
              <p className="text-[10px] text-gray-600 mb-1">
                {layout === '2' ? '2 doors, double track' : layout === '3T' ? '3 doors, triple track' : '3 doors, double track'}
              </p>
              <div className="grid grid-cols-3 gap-1">
                <div>
                  <p className="text-[10px] text-gray-600 mb-0.5">Profile</p>
                  <select className={inp} value={String(ov.SLIDER_STILE ?? 'handle')}
                    onChange={e => setRule('SLIDER_STILE', e.target.value === 'handle' ? null : e.target.value)}>
                    <option value="handle">Handle (18)</option>
                    <option value="slimline">Slimline (18)</option>
                    <option value="handle16">16mm handle</option>
                  </select>
                </div>
                <div>
                  <p className="text-[10px] text-gray-600 mb-0.5">Finish</p>
                  <select className={inp} value={String(ov.SLIDER_FINISH ?? 'silver')}
                    onChange={e => setRule('SLIDER_FINISH', e.target.value === 'silver' ? null : e.target.value)}>
                    <option value="silver">Silver</option>
                    <option value="white">White</option>
                    <option value="black">Black</option>
                  </select>
                </div>
                <div>
                  <p className="text-[10px] text-gray-600 mb-0.5">Bottom rail</p>
                  <select className={inp} value={layout === '3T' ? 'lip' : String(ov.SLIDER_RAIL ?? 'lip')} disabled={layout === '3T'}
                    onChange={e => setRule('SLIDER_RAIL', e.target.value === 'lip' ? null : e.target.value)}>
                    <option value="lip">With lip</option>
                    <option value="plain">Plain</option>
                  </select>
                </div>
              </div>
              <p className="text-[10px] text-gray-600 mt-1">
                Width = inside width wall to wall, height = inside height. Panels follow the door colour; door height = height − 55, 60 overlap.
              </p>
            </div>
          )
        })()}

        <div>
          <p className={lbl}>Modules</p>
          <div className="space-y-1">
            {([['has_carcass', 'Carcass'], ['has_internal', 'Internal'], ['has_face', 'Face / Doors'], ['has_toekick', 'Toe Kick']] as [keyof CabinetInstance, string][]).map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={f(k) as boolean}
                  onChange={async e => onUpdate(cabinet.id, { [k]: e.target.checked })} className="accent-blue-500" />
                <span className="text-xs text-gray-400">{label}</span>
              </label>
            ))}
          </div>
        </div>
        <div>
          <label className={lbl}>Notes</label>
          <textarea value={(f('notes') as string) ?? ''} onChange={e => set('notes', e.target.value || null)}
            onBlur={save} rows={2} className={inp + ' resize-none'} />
        </div>
      </div>
      {!hideDelete && <PanelDeleteButton label="Delete cabinet" onDelete={() => void onDelete(cabinet.id)} />}
      {saving && <div className="px-4 py-2 border-t border-gray-800 text-[10px] text-gray-500">Saving…</div>}
    </div>
  )
}
