import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome' })
for (const w of [{ n: 390, h: 844 }, { n: 768, h: 1024 }]) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: w.n, height: w.h } })
  const page = await ctx.newPage()
  await page.goto('http://localhost:3100/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2000)
  const r = await page.evaluate(() => {
    const h = [...document.querySelectorAll('h1,h2')].map(e => ({ t: e.innerText.replace(/\n/g,' ').slice(0,45), cls: e.className, top: Math.round(e.getBoundingClientRect().top + window.scrollY), bottom: Math.round(e.getBoundingClientRect().bottom + window.scrollY), l: Math.round(e.getBoundingClientRect().left), r: Math.round(e.getBoundingClientRect().right) }))
    // detect overlaps between consecutive headings and their next sibling
    const overlaps = []
    for (let i = 0; i < h.length - 1; i++) if (h[i].bottom > h[i+1].top + 2 && h[i].top < h[i+1].top) overlaps.push([h[i].t, h[i+1].t, h[i].bottom - h[i+1].top])
    const wide = [...document.querySelectorAll('h1,h2,h3,p,a,span')].filter(e => e.getBoundingClientRect().right > window.innerWidth).map(e => ({ t: e.innerText.slice(0,40), right: Math.round(e.getBoundingClientRect().right) }))
    const welcome = document.querySelector('h1')?.getBoundingClientRect()
    return { headings: h, overlaps, wide: wide.slice(0,5), h1right: welcome ? Math.round(welcome.right) : null, win: window.innerWidth }
  })
  console.log(`\n=== home @${w.n} ===`)
  console.log('h1 right:', r.h1right, 'win:', r.win)
  console.log('headings overlap:', JSON.stringify(r.overlaps))
  console.log('elementos passando da borda:', JSON.stringify(r.wide))
  console.log('headings:', JSON.stringify(r.headings.filter(x => /Momentos|Registros|Bem-vindo/.test(x.t))))
  await ctx.close()
}
await browser.close()
