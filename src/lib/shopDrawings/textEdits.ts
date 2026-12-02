// Moved print text (z_shop_drawings E2, Mark 2026-12-02): dimension figures and other
// generated text on the printed plan / elevations can be dragged in the shop drawings
// preview. They have no row of their own, so each is keyed by what it says and where the
// drawing puts it; the offset is kept on the room (`rooms.print_edits`) per view + scale
// (row spacing is paper mm, so positions differ by scale). When the drawing changes there
// the key no longer matches and the text is back at its default spot.
//
// CAD notes and cabinet numbers are NOT handled here: they move their own data
// (room_annotations.geom, cabinet_instances.label_offsets) so the canvas follows.

export interface TextOff { x: number; y: number }
/** text key → offset in the text's own parent space (model mm). */
export type TextEdits = Record<string, TextOff>
export interface PrintEdits {
  /** `${view key}@${scale}` → moved texts. */
  text?: Record<string, TextEdits>
}

export const editsKey = (viewKey: string, scale: number) => `${viewKey}@${scale}`

const ANNOT_LAYER = '[data-layer="annotations"]'

/** Generated text only: not a CAD note, not a cabinet number (data-label-cab). */
export function isGeneratedText(el: Element): boolean {
  return !el.closest(ANNOT_LAYER) && !el.hasAttribute('data-label-cab')
}

export function textKey(el: Element): string {
  const n = (a: string) => Math.round(Number(el.getAttribute(a)) || 0)
  return `${(el.textContent ?? '').trim()}|${n('x')}|${n('y')}`
}

/**
 * Put the offsets on a rendered drawing. Runs after every render: React only rewrites
 * `transform` when its own value changes, so `data-te` remembers what we last wrote and
 * anything else found there is the drawing's own (fresh) transform.
 */
export function applyTextEdits(svg: SVGSVGElement | null | undefined, edits: TextEdits | undefined): void {
  if (!svg) return
  const has = !!edits && Object.keys(edits).length > 0
  for (const el of svg.querySelectorAll('text')) {
    const mine = el.getAttribute('data-te')
    if (!has && mine == null) continue
    if (!isGeneratedText(el)) continue
    const cur = el.getAttribute('transform') ?? ''
    const base = mine != null && cur === mine ? (el.getAttribute('data-te-base') ?? '') : cur
    const off = edits?.[textKey(el)]
    if (off) {
      const t = `translate(${off.x} ${off.y}) ${base}`.trim()
      if (t !== cur) el.setAttribute('transform', t)
      el.setAttribute('data-te', t)
      el.setAttribute('data-te-base', base)
    } else if (mine != null) {
      if (base) el.setAttribute('transform', base); else el.removeAttribute('transform')
      el.removeAttribute('data-te')
      el.removeAttribute('data-te-base')
    }
  }
}

export type TextHit =
  | { type: 'annot'; el: SVGGraphicsElement; id: string }
  | { type: 'label'; el: SVGGraphicsElement; id: string }
  | { type: 'text';  el: SVGGraphicsElement; key: string }

/** The text under a screen point (smallest box wins), and what moving it means. */
export function textHitAt(root: Element, clientX: number, clientY: number, pad = 2): TextHit | null {
  let best: SVGTextElement | null = null, bestArea = Infinity
  for (const el of root.querySelectorAll<SVGTextElement>('svg text')) {
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) continue
    if (clientX < r.left - pad || clientX > r.right + pad || clientY < r.top - pad || clientY > r.bottom + pad) continue
    const area = r.width * r.height
    if (area < bestArea) { best = el; bestArea = area }
  }
  if (!best) return null
  const annot = best.closest<SVGGraphicsElement>('[data-annot-id]')
  if (annot) return { type: 'annot', el: annot, id: annot.getAttribute('data-annot-id')! }
  const cab = best.getAttribute('data-label-cab')
  if (cab) return { type: 'label', el: best, id: cab }
  return { type: 'text', el: best, key: textKey(best) }
}

/** A screen-pixel move as a move in the element's parent space (handles rotated groups). */
export function parentDelta(el: SVGGraphicsElement, x0: number, y0: number, x1: number, y1: number): TextOff {
  const parent = el.parentNode as SVGGraphicsElement | null
  const m = parent?.getScreenCTM?.()?.inverse()
  const svg = el.ownerSVGElement
  if (!m || !svg) return { x: 0, y: 0 }
  const pt = (x: number, y: number) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m) }
  const a = pt(x0, y0), b = pt(x1, y1)
  return { x: Math.round(b.x - a.x), y: Math.round(b.y - a.y) }
}
