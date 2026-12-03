import puppeteer from 'puppeteer-core'
const R = '3bd26e44-cc9a-4c6f-bbae-a4fa0d59aeef', OUT = process.argv[2]
const sleep = ms => new Promise(r => setTimeout(r, ms))
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-first-run'], defaultViewport: { width: 1800, height: 1100 }, protocolTimeout: 300000 })
try {
  const page = await browser.newPage(); await page.setExtraHTTPHeaders({ 'x-dev-automation': '1' }); page.on('dialog', d => d.dismiss())
  await page.goto(`http://localhost:3001/canvas/${R}`, { waitUntil: 'networkidle2', timeout: 180000 }); await page.waitForFunction('!!window.__canvasApi', { timeout: 180000 }); await sleep(5000)
  const click = (t) => page.evaluate(t => { const b = [...document.querySelectorAll('button')].filter(e => e.textContent.trim() === t && e.offsetParent); b[0]?.click(); return b.length }, t)
  await click('3D'); await sleep(9000); await click('Reset view'); await sleep(3000)
  await page.mouse.move(900, 600); await page.mouse.down(); await page.mouse.move(1500, 640, { steps: 30 }); await page.mouse.up(); await sleep(2000)
  await page.mouse.move(1000, 500); for (let i = 0; i < 3; i++) { await page.mouse.wheel({ deltaY: -300 }); await sleep(400) }
  await sleep(3000); await page.screenshot({ path: OUT })
} finally { await browser.close() }
