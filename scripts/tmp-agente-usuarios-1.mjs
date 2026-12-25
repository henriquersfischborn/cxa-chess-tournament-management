import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 300)) })
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)))
page.on('response', r => { if (r.status() >= 400) console.log('[http]', r.status(), r.request().method(), r.url()) })
page.on('dialog', async d => { console.log('[dialog]', d.type(), d.message().slice(0, 300)); await d.dismiss() })

await page.goto('http://localhost:3100/entrar', { waitUntil: 'domcontentloaded' })
await page.fill('#email', 'admin@teste.local')
await page.fill('#password', 'teste12345')
await page.click('button.button.red:has-text("Entrar")')
await page.waitForTimeout(3500)
console.log('url login ->', page.url())

await page.goto('http://localhost:3100/gerenciamento/usuarios', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
console.log('url:', page.url())
console.log('texto:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 800))
console.log('linhas tabela:', await page.locator('tbody tr').count())
const selects = page.locator('tbody select')
const n = await selects.count()
for (let i = 0; i < n; i++) {
  console.log('  linha', i, '| email:', (await page.locator('tbody tr').nth(i).locator('td').first().innerText()).trim(), '| valor:', await selects.nth(i).inputValue())
}
await page.screenshot({ path: 'screenshots/agente-usuarios/lista.png', fullPage: true })
await browser.close()
