import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
page.on('response', r => { if (r.request().method() === 'POST' || r.status() >= 400) console.log('[http]', r.status(), r.request().method(), r.url()) })

await page.goto('http://localhost:3100/cadastro', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
await page.fill('#email', 'a@b')
await page.fill('#password', 'teste12345')
await page.click('button.button.red')
await page.waitForTimeout(6000)
console.log('url:', page.url())
console.log('p.error:', JSON.stringify(await page.locator('p.error').allInnerTexts()))
await page.screenshot({ path: 'screenshots/agente-usuarios/cadastro-email-sem-ponto.png', fullPage: true })
await browser.close()
