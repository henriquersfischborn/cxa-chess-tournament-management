import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome' })
const ctx0 = await browser.newContext({ locale: 'pt-BR' })
const p0 = await ctx0.newPage()
await p0.goto('http://localhost:3100/entrar', { waitUntil: 'domcontentloaded' })
await p0.fill('#email', 'admin@teste.local'); await p0.fill('#password', 'teste12345')
await p0.click('button.button.red:has-text("Entrar")'); await p0.waitForTimeout(4000)
const storageState = await ctx0.storageState(); await ctx0.close()

const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 390, height: 844 }, storageState })
const page = await ctx.newPage()
await page.goto('http://localhost:3100/gerenciamento/torneios', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
const r = await page.evaluate(() => {
  const card = document.querySelector('.tournment')
  if (!card) return null
  const bi = card.querySelector('.body-informations')
  const cols = bi ? [...bi.children].map(c => { const b = c.getBoundingClientRect(); return { cls: (c.className||'').slice(0,25), w: Math.round(b.width), right: Math.round(b.right), scrollW: c.scrollWidth, clientW: c.clientWidth, txt: c.innerText.slice(0, 30).replace(/\n/g,'|') } }) : []
  const btns = card.querySelector('.buttons')
  const bb = btns?.getBoundingClientRect()
  const btnInfo = btns ? { w: Math.round(bb.width), scrollW: btns.scrollWidth, clientW: btns.clientWidth, ovx: getComputedStyle(btns).overflowX, flexWrap: getComputedStyle(btns).flexWrap, filhos: [...btns.children].map(e => ({ tag: e.tagName.toLowerCase(), w: Math.round(e.getBoundingClientRect().width), right: Math.round(e.getBoundingClientRect().right), txt: e.innerText.slice(0,20) })) } : null
  return { cols, btnInfo }
})
console.log(JSON.stringify(r, null, 1))
await browser.close()
