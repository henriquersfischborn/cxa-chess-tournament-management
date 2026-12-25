import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = 'http://localhost:3100'
const DIR = 'screenshots/agente-responsivo'
const browser = await chromium.launch({ channel: 'chrome' })

let storageState = null
{
  const ctx = await browser.newContext({ locale: 'pt-BR' })
  const p = await ctx.newPage()
  await p.goto(`${BASE}/entrar`, { waitUntil: 'domcontentloaded' })
  await p.fill('#email', 'admin@teste.local')
  await p.fill('#password', 'teste12345')
  await p.click('button.button.red:has-text("Entrar")')
  await p.waitForTimeout(4000)
  storageState = await ctx.storageState()
  await ctx.close()
}

for (const w of [{ name: '390', width: 390, height: 844 }, { name: '768', width: 768, height: 1024 }]) {
  for (const path of ['/gerenciamento/torneios', '/', '/gerenciamento/torneios/adicionar-torneio']) {
    const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: w.width, height: w.height }, storageState })
    const page = await ctx.newPage()
    await page.goto(BASE + path, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(2500)

    const info = await page.evaluate(() => {
      const res = []
      // find scroll containers that overflow horizontally
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el)
        const ox = cs.overflowX
        if ((ox === 'auto' || ox === 'scroll' || ox === 'hidden') && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
          const cls = typeof el.className === 'string' ? el.className : ''
          res.push({ tag: el.tagName.toLowerCase(), cls: cls.slice(0, 70), id: el.id, ox, scrollW: el.scrollWidth, clientW: el.clientWidth, delta: el.scrollWidth - el.clientWidth })
        }
      }
      res.sort((a, b) => b.delta - a.delta)
      // ancestor trace for the widest child in first overflowing container
      const firstEl = document.querySelector('body')
      return { containers: res.slice(0, 8), bodyW: document.body.scrollWidth, win: window.innerWidth }
    })
    console.log(`\n=== ${path} @${w.name} ===`)
    console.log('container overflows:', JSON.stringify(info.containers))

    // trace path of the overflowing button on ger-torneios
    if (path === '/gerenciamento/torneios') {
      const trace = await page.evaluate(() => {
        const b = [...document.querySelectorAll('button.button.black, a.button.gray')].find(e => e.getBoundingClientRect().right > window.innerWidth)
        if (!b) return null
        const chain = []
        let n = b
        while (n && n !== document.documentElement) {
          const cs = getComputedStyle(n)
          chain.push({
            tag: n.tagName.toLowerCase(),
            cls: (typeof n.className === 'string' ? n.className : '').slice(0, 60),
            ovx: cs.overflowX, disp: cs.display, flexWrap: cs.flexWrap, w: Math.round(n.getBoundingClientRect().width),
          })
          n = n.parentElement
        }
        return chain
      })
      console.log('ancestors do botão que estoura:', JSON.stringify(trace, null, 1))
    }
    await ctx.close()
  }
}

await browser.close()
console.log('\n=== screenshots existentes ===')
console.log(fs.readdirSync(DIR).join('\n'))
