// Added part turn (AX / AY / AZ): opens a cabinet with an added part, types a turn
// into the Overrides tab, and screenshots Overrides / Elevation / Top / 3D + the
// room plan. Puts the turn back to 0 at the end.
//   node z_plan_automation/verify-custom-part-turn.mjs <outDir>
// ROOM_ID / CAB_ID default to the Test Kitchen "Void Corner Demo" filler BC-09.
import puppeteer from 'puppeteer-core'
const OUT = process.argv[2] ?? '.'
const ROOM = process.env.ROOM_ID ?? 'edb6c46b-4049-4c1b-8d9d-a01b6a05fcf9'
const CAB = process.env.CAB_ID ?? '0bf5f600-0aaa-4a47-b8ec-faa2a9fec381'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], defaultViewport: { width: 1500, height: 950 } })
try {
  const page = await browser.newPage()
  await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  page.on('pageerror', e => console.log('PAGE ERROR:', e.message))
  page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE:', m.text().slice(0, 200)) })
  await page.goto(`http://localhost:3001/canvas/${ROOM}`, { waitUntil: 'networkidle2', timeout: 180000 })
  await page.waitForFunction(() => window.__canvasApi, { timeout: 60000 })
  await sleep(4000)
  await page.evaluate(id => window.__canvasApi.openCabinet(id), CAB); await sleep(2500)
  // Modal tabs: the canvas has same-named buttons behind — take the LAST match.
  const tab = async t => {
    const h = await page.evaluateHandle(x => [...document.querySelectorAll('button')].filter(e => e.textContent.trim().replace(/\s*\(\d+\)$/, '') === x && e.offsetParent !== null).pop(), t)
    const b = await h.asElement()?.boundingBox(); if (!b) throw new Error('no tab ' + t)
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sleep(1500)
  }
  // Type into the Overrides-tab rotation field with this label (AX / AY / AZ).
  const setTurn = async (label, value) => {
    const h = await page.evaluateHandle(l => {
      const span = [...document.querySelectorAll('tr span')].filter(s => s.textContent.trim() === l && s.parentElement?.querySelector('input')).pop()
      return span?.parentElement.querySelector('input') ?? null
    }, label)
    const el = h.asElement(); if (!el) throw new Error('no field ' + label)
    await el.click({ clickCount: 3 }); await page.keyboard.type(String(value)); await page.keyboard.press('Enter'); await sleep(1200)
  }
  await tab('Overrides')
  console.log('rotation labels on Overrides:', await page.evaluate(() => [...document.querySelectorAll('tr span')].map(s => s.textContent.trim()).filter(t => /^A[XYZ]$/.test(t))))
  await setTurn('AZ', 20)
  await page.screenshot({ path: `${OUT}/turn-0-overrides.png` })
  await tab('Elevation'); await page.screenshot({ path: `${OUT}/turn-1-elevation.png` })
  await tab('3D'); await sleep(5000); await page.screenshot({ path: `${OUT}/turn-2-3d.png` })
  await tab('Overrides'); await setTurn('AZ', 0); await setTurn('AY', 30)
  await tab('Top'); await page.screenshot({ path: `${OUT}/turn-3-top.png` })
  await page.keyboard.press('Escape'); await sleep(1500)
  await page.screenshot({ path: `${OUT}/turn-4-room-plan.png` })
  // Put it back square.
  await page.evaluate(id => window.__canvasApi.openCabinet(id), CAB); await sleep(2500)
  await tab('Overrides'); await setTurn('AY', 0); await sleep(1000)
  console.log('done')
} finally { await browser.close() }
