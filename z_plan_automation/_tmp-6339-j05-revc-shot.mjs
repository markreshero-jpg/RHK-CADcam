// RHK6339 J05 rev C: Wall 1 elevation + plan shots on a named layer set (argv[3], default Line Drawing Print).
import puppeteer from 'puppeteer-core'
const R = 'ab417075-b6e2-4189-93c5-c281e1f05f9b', OUT = process.argv[2], SET = process.argv[3] ?? 'Line Drawing Print'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run'], defaultViewport: { width: 1900, height: 1100 }, protocolTimeout: 300000 })
const click = (page, t) => page.evaluate(t => { const b = [...document.querySelectorAll('button')].filter(e => e.textContent.trim() === t && e.offsetParent); b[0]?.click(); return b.length }, t)
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' })
  page.on('dialog', d => d.dismiss())
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'networkidle2', timeout: 180000 })
  await page.waitForFunction(() => window.__canvasApi, { timeout: 90000 }); await sleep(4000)
  const pick = () => page.evaluate(name => { for (const s of document.querySelectorAll('select')) { const o = [...s.options].find(o => o.textContent.trim() === name); if (o) { const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })); return true } } return false }, SET)
  await click(page, 'Elevation'); await sleep(3000); console.log('set', await pick()); await sleep(3000)
  await page.screenshot({ path: OUT + 'Wall1.png' })
  await click(page, 'Plan'); await sleep(3000); await pick(); await sleep(3000); await page.screenshot({ path: OUT + 'plan.png' })
} finally { await browser.close() }
