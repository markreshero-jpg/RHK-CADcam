import { describe, it, expect } from 'vitest'
import { customRotOv, customTurnedOutline } from '../customPartBox'

// A flat added part: 600 long (X) x 300 wide (Z) x 18 thick (Y), min corner at (100, 500, 50).
const flat = { orientation: 'flat' as const, dx: 300, dy: 600, dz: 18, x: 100, y: 500, z: 50 }
const box = (pts: [number, number][]) => ({
  a0: Math.round(Math.min(...pts.map(p => p[0]))), a1: Math.round(Math.max(...pts.map(p => p[0]))),
  b0: Math.round(Math.min(...pts.map(p => p[1]))), b1: Math.round(Math.max(...pts.map(p => p[1]))),
})

describe('added part turn (ax / ay / az)', () => {
  it('no turn: no override, no outline (the plain rect draws)', () => {
    expect(customRotOv(flat)).toBeUndefined()
    expect(customRotOv({ ax: 0, ay: null, az: undefined })).toBeUndefined()
    expect(customTurnedOutline(flat, 'xy')).toBeNull()
  })

  it('turn reads as a rotation-only override', () => {
    expect(customRotOv({ ax: 15 })).toEqual({ ox: 0, oy: 0, oz: 0, oax: 15, oay: 0, oaz: 0 })
  })

  it('AY 90 swings a flat part round in plan about its min corner', () => {
    // +X length swings to -Z, +Z width swings to +X (three.js Y rotation).
    const plan = customTurnedOutline({ ...flat, ay: 90 }, 'xz')!
    expect(box(plan)).toEqual({ a0: 100, a1: 400, b0: -550, b1: 50 })
  })

  it('AX 90 stands a flat part up: its width shows as height in elevation', () => {
    const elev = customTurnedOutline({ ...flat, ax: 90 }, 'xy')!
    expect(box(elev)).toEqual({ a0: 100, a1: 700, b0: 200, b1: 500 })
  })

  it('AZ 90 leans it over: side view keeps the width, height becomes the length', () => {
    const side = customTurnedOutline({ ...flat, az: 90 }, 'zy')!
    expect(box(side)).toEqual({ a0: 50, a1: 350, b0: 500, b1: 1100 })
  })
})
