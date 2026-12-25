import { chromium } from 'playwright'
const out = (...a) => console.log(...a)
const browser = await chromium.launch({ channel: 'chrome' })
const page = await (await browser.newContext({ locale: 'pt-BR' })).newPage()
const errs = []
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)) })
page.on('pageerror', e => errs.push('PAGEERR ' + e.message.slice(0, 120)))

await page.goto('http://localhost:3100/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
out('erros em /entrar:', errs.length, JSON.stringify(errs.slice(0,3)))
errs.length = 0
await page.fill('#email', 'admin@teste.local')
await page.fill('#password', 'teste12345')
await page.click('button.button.red:has-text("Entrar")')
await page.waitForTimeout(3000)
for (const url of ['/gerenciamento', '/gerenciamento/usuarios']) {
  errs.length = 0
  await page.goto('http://localhost:3100' + url, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  out(`erros em ${url}:`, errs.length, JSON.stringify([...new Set(errs)].slice(0,3)))
}
await browser.close()
