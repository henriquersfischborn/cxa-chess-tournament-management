import { chromium } from 'playwright'
const out = (...a) => console.log(...a)
const browser = await chromium.launch({ channel: 'chrome' })
const page = await (await browser.newContext({ locale: 'pt-BR' })).newPage()
const nf = []
page.on('response', r => { if (r.status() === 404) nf.push(r.url()) })
await page.goto('http://localhost:3100/entrar', { waitUntil: 'domcontentloaded' })
await page.fill('#email', 'admin@teste.local'); await page.fill('#password', 'teste12345')
await page.click('button.button.red:has-text("Entrar")'); await page.waitForTimeout(3000)
nf.length = 0
await page.goto('http://localhost:3100/gerenciamento', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1500)
out('404s em /gerenciamento:', JSON.stringify(nf))
await browser.close()
