// Shop drawings preview edits (z_shop_drawings E1–E3, 2026-12-02): drag a dimension
// figure, a cabinet number and a CAD note on the page preview; each moves and saves.
// Every drag is dragged back at the end. Use a test room.
//   node z_plan_automation/verify-shop-text-move.mjs <roomId>
import puppeteer from 'puppeteer-core'

const [ROOM] = process.argv.slice(2)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run'], defaultViewport: { width: 1720, height: 1100 } })
let pass = true
const check = (label, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label} ${extra}`); if (!ok) pass = false }
try {
  const page = await browser.newPage()
  await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  page.on('pageerror', e => console.log('PAGE ERROR:', e.message.slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error' && /print edits|annotation|label/i.test(m.text())) console.log('CONSOLE:', m.text().slice(0, 200)) })
  await page.goto(`http://localhost:3001/canvas/${ROOM}`, { waitUntil: 'networkidle2', timeout: 180000 })
  await page.waitForFunction(() => window.__canvasApi, { timeout: 90000 })
  await sleep(4000)
  const clickText = async t => {
    const ok = await page.evaluate(t => { const el = [...document.querySelectorAll('button, div, span, li, a')].reverse().find(e => e.textContent.trim() === t && e.offsetParent !== null); if (el) el.click(); return !!el }, t)
    if (!ok) throw new Error('not found: ' + t)
    await sleep(800)
  }
  await clickText('Reports'); await clickText('Room Reports…')
  await page.click('[data-tour="report-shop_drawings"]')
  await sleep(6000)

  // Tag one target of each kind on a visible elevation drawing.
  const found = await page.evaluate(() => {
    const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
    const draws = [...document.querySelectorAll('[data-role="drawing"]')].filter(d => vis(d) && d.dataset.view !== 'plan' && d.dataset.view !== 'specs')
    const out = {}
    for (const d of draws) {
      const texts = [...d.querySelectorAll('svg text')].filter(vis)
      const dim = texts.find(t => !t.closest('[data-annot-id]') && !t.hasAttribute('data-label-cab') && /^\d{3,4}$/.test(t.textContent.trim()) && !t.closest('g[transform]'))
      const lab = texts.find(t => t.hasAttribute('data-label-cab'))
      const note = texts.find(t => t.closest('[data-annot-id]'))
      if (dim && !out.dim) { dim.setAttribute('data-t', 'dim'); out.dim = dim.textContent.trim() }
      if (lab && !out.lab) { lab.setAttribute('data-t', 'lab'); out.lab = lab.textContent.trim() }
      if (note && !out.note) { note.closest('[data-annot-id]').setAttribute('data-t', 'note'); note.setAttribute('data-t', 'notetext'); out.note = note.textContent.trim().slice(0, 30) }
    }
    return out
  })
  console.log('targets:', JSON.stringify(found))

  const rectOf = (sel, scroll = true) => page.evaluate((s, scroll) => { const el = document.querySelector(s); if (!el) return null; if (scroll) el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }, sel, scroll)
  const dragBy = async (sel, dx, dy) => {
    const a = await rectOf(sel); await sleep(300)
    const p = await rectOf(sel)
    await page.mouse.move(p.x, p.y); await page.mouse.down()
    for (let i = 1; i <= 6; i++) { await page.mouse.move(p.x + dx * i / 6, p.y + dy * i / 6); await sleep(40); if (process.env.DBG) console.log('  step', i, await page.evaluate(s => document.querySelector(s)?.getAttribute('transform'), sel)) }
    await page.mouse.up(); await sleep(900)
    const q = await rectOf(sel, false)
    return { before: p, after: q, a }
  }
  const near = (v, want, tol = 4) => Math.abs(v - want) <= tol

  if (found.dim) {
    const r = await dragBy('[data-t="dim"]', 30, 18)
    const st = await page.evaluate(() => { const el = document.querySelector('[data-t="dim"]'); return { te: el.getAttribute('data-te'), tr: el.getAttribute('transform') } })
    check('dimension figure follows the drag', near(r.after.x - r.before.x, 30) && near(r.after.y - r.before.y, 18), JSON.stringify(st))
    check('dimension figure offset is on the element', !!st.te && st.te === st.tr)
    const viewBefore = await page.evaluate(() => { const d = document.querySelector('[data-t="dim"]').closest('[data-role="drawing"]').getBoundingClientRect(); return d.left })
    const back = await dragBy('[data-t="dim"]', -30, -18)
    const st2 = await page.evaluate(() => { const el = document.querySelector('[data-t="dim"]'); return { te: el.getAttribute('data-te'), tr: el.getAttribute('transform'), left: el.closest('[data-role="drawing"]').getBoundingClientRect().left } })
    check('dragged back: offset cleared', st2.te === null, JSON.stringify(st2))
    check('the drawing itself did not move', near(st2.left, viewBefore, 1))
    void back
  } else check('found a dimension figure', false)

  if (found.lab) {
    const xy0 = await page.evaluate(() => { const el = document.querySelector('[data-t="lab"]'); return [el.getAttribute('x'), el.getAttribute('y')] })
    const r = await dragBy('[data-t="lab"]', 24, 20)
    const xy1 = await page.evaluate(() => { const el = document.querySelector('[data-t="lab"]'); return [el.getAttribute('x'), el.getAttribute('y'), el.getAttribute('transform')] })
    check('cabinet number follows the drag', near(r.after.x - r.before.x, 24) && near(r.after.y - r.before.y, 20), `${xy0} -> ${xy1}`)
    check('cabinet number saved as its own position (no transform left)', xy1[2] === null && (xy1[0] !== xy0[0] || xy1[1] !== xy0[1]))
    await dragBy('[data-t="lab"]', -24, -20)
  } else console.log('SKIP  no cabinet number on an elevation')

  if (found.note) {
    const r = await dragBy('[data-t="notetext"]', 26, 14)
    const tr = await page.evaluate(() => document.querySelector('[data-t="note"]')?.getAttribute('transform') ?? null)
    console.log('  note rects', JSON.stringify(r))
    check('CAD note follows the drag', r.after.x - r.before.x >= 12 && near(r.after.y - r.before.y, 14, 8), `d=${(r.after.x - r.before.x).toFixed(1)},${(r.after.y - r.before.y).toFixed(1)}`)
    check('CAD note saved as its own geometry (no transform left)', tr === null)
    await dragBy('[data-t="notetext"]', -26, -14)
  } else console.log('SKIP  no CAD note on an elevation')

  // Right-click menu: scale list shows.
  const p = await rectOf('[data-role="drawing"][data-view]:not([data-view="specs"]) svg')
  await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(500)
  const menu = await page.evaluate(() => [...document.querySelectorAll('.fixed.z-50 button')].map(b => b.textContent.trim()).filter(t => /1:\d+|Re-centre/.test(t)))
  check('right-click menu lists scales + re-centre', menu.some(t => t.includes('package scale')) && menu.some(t => t.startsWith('Re-centre')), menu.join(' | '))
  await page.keyboard.press('Escape')
} catch (e) {
  console.log('FAILED', e.message); pass = false
} finally {
  await browser.close()
}
console.log(pass ? '\nALL PASS' : '\nSOME FAILED')
process.exit(pass ? 0 : 1)
