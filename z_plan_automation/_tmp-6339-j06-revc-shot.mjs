// RHK6339 J06/J07 rev C: check shots (plan, Wall 2, Wall 3, 3D from the room side). Usage: node ... <outPrefix>
import puppeteer from 'puppeteer-core'
const R = '3bd26e44-cc9a-4c6f-bbae-a4fa0d59aeef', OUT = process.argv[2]
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run'], defaultViewport: { width: 1800, height: 1100 }, protocolTimeout: 300000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'networkidle2', timeout: 180000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 180000 }); await sleep(5000)
  const click = (t) => page.evaluate(t => { const b = [...document.querySelectorAll('button')].filter(e => e.textContent.trim() === t && e.offsetParent); b[0]?.click(); return b.length }, t)
  const leaf = (t) => page.evaluate(t => { const b = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && e.textContent.trim() === t && e.offsetParent); b[0]?.click(); return b.length }, t)
  await click('Plan'); await sleep(4000); await page.screenshot({ path: OUT + 'plan.png' })
  await click('Elevation'); await sleep(4000)
  for (const w of ['Wall 2', 'Wall 3']) { await leaf(w); await sleep(4000); await page.screenshot({ path: OUT + w.replace(' ', '') + '.png' }) }
  await click('3D'); await sleep(9000); await click('Reset view'); await sleep(3000)
  await page.mouse.move(1000, 600); await page.mouse.down(); await page.mouse.move(400, 560, { steps: 30 }); await page.mouse.up(); await sleep(3000)
  await page.screenshot({ path: OUT + '3d.png' })
  await page.mouse.move(1000, 600); await page.mouse.down(); await page.mouse.move(700, 600, { steps: 20 }); await page.mouse.up(); await sleep(3000)
  await page.screenshot({ path: OUT + '3d2.png' })
} finally { await browser.close() }
