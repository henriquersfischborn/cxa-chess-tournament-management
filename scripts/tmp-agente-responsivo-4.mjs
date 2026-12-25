import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 390, height: 844 } })
const page = await ctx.newPage()
await page.goto('http://localhost:3100/', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
// scroll to bottom to trigger anything lazy, then back
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
await page.waitForTimeout(2000)
await page.evaluate(() => window.scrollTo(0, 0))
await page.waitForTimeout(1000)
const r = await page.evaluate(() => {
  const res = []
  for (const sel of ['.track.rigth', '.track.left']) {
    const t = document.querySelector(sel)
    if (!t) { res.push({ sel, missing: true }); continue }
    const set = t.querySelector('.set')
    const imgs = [...t.querySelectorAll('img')]
    res.push({ sel, trackW: t.scrollWidth, clientW: t.clientWidth,
      imgCount: imgs.length,
      loaded: imgs.filter(i => i.complete && i.naturalWidth > 0).length,
      firstRect: imgs[0] ? { l: Math.round(imgs[0].getBoundingClientRect().left), w: Math.round(imgs[0].getBoundingClientRect().width) } : null,
      animation: getComputedStyle(set || t).animationName })
  }
  return res
})
console.log(JSON.stringify(r, null, 1))
await page.screenshot({ path: 'screenshots/agente-responsivo/home-390-momentos.png', clip: undefined, fullPage: true })
await browser.close()
