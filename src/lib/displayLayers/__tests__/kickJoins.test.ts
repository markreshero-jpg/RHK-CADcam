import { describe, it, expect } from 'vitest'
import { mergeKickJoins } from '../kickJoins'

const r = (key: string, ex: number, ew: number, ey = 100, eh = 100) => ({ key, ex, ey, ew, eh })

describe('mergeKickJoins', () => {
  it('joins butting boards of one kind into one', () => {
    const out = mergeKickJoins([r('kick_front_face', 1067.5, 1067.5), r('kick_front_face', 0, 1067.5)])
    expect(out).toEqual([r('kick_front_face', 0, 2135)])
  })
  it('keeps face and sub front runs apart', () => {
    const out = mergeKickJoins([r('kick_front_face', 0, 1000), r('kick_sub_front', 0, 1200), r('kick_front_face', 1000, 1000), r('kick_sub_front', 1200, 800)])
    expect(out).toHaveLength(2)
    expect(out.every(o => o.ew === 2000)).toBe(true)
  })
  it('leaves a gap, a height change and spreaders alone', () => {
    expect(mergeKickJoins([r('kick_front_face', 0, 500), r('kick_front_face', 520, 500)])).toHaveLength(2)
    expect(mergeKickJoins([r('kick_front_face', 0, 500), r('kick_front_face', 500, 500, 150, 150)])).toHaveLength(2)
    expect(mergeKickJoins([r('spreader_vertical', 0, 16.5), r('spreader_vertical', 16.5, 16.5)])).toHaveLength(2)
  })
  it('does not change its input', () => {
    const a = r('kick_front_face', 0, 500), b = r('kick_front_face', 500, 500)
    mergeKickJoins([a, b])
    expect(a.ew).toBe(500)
  })
})
