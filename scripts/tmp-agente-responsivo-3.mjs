import { chromium } from 'playwright'
const BASE = 'http://localhost:3100'
const browser = await chromium.launch({ channel: 'chrome' })
let storageState = null
{
  const ctx = await browser.newContext({ locale: 'pt-BR' })
  const p = await ctx.newPage()
  await p.goto(`${BASE}/entrar`, { waitUntil: 'domcontentloaded' })
  await p.fill('#email', 'admin@teste.local'); await p.fill('#password', 'teste12345')
  await p.click('button.button.red:has-text("Entrar")'); await p.waitForTimeout(4000)
  storageState = await ctx.storageState(); await ctx.close()
}
const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 390, height: 844 }, storageState })
const page = await ctx.newPage()
await page.goto(BASE + '/gerenciamento/torneios/adicionar-torneio', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
const r = await page.evaluate(() => {
  const out = []
  for (const el of document.querySelectorAll('#content input, #content select, #content label, #content textarea')) {
    const b = el.getBoundingClientRect()
    if (b.right > window.innerWidth + 1 || b.width < 60) {
      out.push({
        tag: el.tagName.toLowerCase(), name: el.getAttribute('name') || '', id: el.id || '',
        label: (el.closest('div')?.querySelector('label')?.innerText || '').slice(0, 40),
        right: Math.round(b.right), width: Math.round(b.width),
        inline: (el.getAttribute('style') || '').slice(0, 60),
        parentInline: (el.parentElement?.getAttribute('style') || '').slice(0, 60),
      })
    }
  }
  return { win: window.innerWidth, items: out }
})
console.log(JSON.stringify(r, null, 1))
// horizontal squeeze: the two-column row holding localLink
const row = await page.evaluate(() => {
  const inp = document.querySelector('input[name=localLink]')
  if (!inp) return null
  const chain = []; let n = inp
  while (n && n.tagName !== 'BODY') { const b = n.getBoundingClientRect(); chain.push({ tag: n.tagName.toLowerCase(), cls: (n.className||'').slice(0,30), inline: (n.getAttribute('style')||'').slice(0,70), w: Math.round(b.width), left: Math.round(b.left), right: Math.round(b.right) }); n = n.parentElement }
  return chain
})
console.log('localLink chain:', JSON.stringify(row, null, 1))
await browser.close()
