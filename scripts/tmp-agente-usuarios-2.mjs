import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 200)) })
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)))
page.on('response', r => { if (r.status() >= 400) console.log('[http]', r.status(), r.request().method(), r.url()) })
page.on('dialog', async d => { console.log('[dialog]', d.type(), d.message().slice(0, 300)); await d.dismiss() })

const errs = async (label) => {
  const n = await page.locator('p.error').count()
  const list = []
  for (let i = 0; i < n; i++) list.push((await page.locator('p.error').nth(i).innerText()).trim())
  console.log(label, '| p.error:', JSON.stringify(list))
}

// 1) cadastro vazio
await page.goto('http://localhost:3100/cadastro', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1200)
console.log('-- cadastro URL:', page.url())
await page.click('button.button.red')
await page.waitForTimeout(2500)
console.log('-- após submit vazio, url:', page.url())
await errs('vazio')
const valEmail = await page.locator('#email').inputValue().catch(() => '<sem campo>')
console.log('-- #email value preservado:', JSON.stringify(valEmail))
await page.screenshot({ path: 'screenshots/agente-usuarios/cadastro-vazio.png', fullPage: true })

// 2) e-mail inválido
await page.goto('http://localhost:3100/cadastro', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
// type=email bloqueia submit no cliente para formatos inválidos; usa formato válido-porém-rejeitado
await page.fill('#email', 'teste-email-invalido')
await page.fill('#password', 'teste12345')
await page.click('button.button.red')
await page.waitForTimeout(2000)
console.log('-- após email inválido, url:', page.url())
await errs('email-invalido')

// 3) e-mail válido mas já existente (admin)
await page.goto('http://localhost:3100/cadastro', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
await page.fill('#email', 'admin@teste.local')
await page.fill('#password', 'teste12345')
await page.click('button.button.red')
await page.waitForTimeout(3000)
console.log('-- após email duplicado, url:', page.url())
await errs('duplicado')

// 4) criar usuário de teste
await page.goto('http://localhost:3100/cadastro', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
await page.fill('#email', 'teste@teste.local')
await page.fill('#password', 'teste12345')
await page.click('button.button.red')
await page.waitForTimeout(4000)
console.log('-- após cadastro OK, url:', page.url())
const body = (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 300)
console.log('-- body:', body)
await page.screenshot({ path: 'screenshots/agente-usuarios/cadastro-ok.png', fullPage: true })

await browser.close()
