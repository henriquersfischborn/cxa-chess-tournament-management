import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 160)) })
page.on('response', r => { if (r.status() >= 400) console.log('[http]', r.status(), r.request().method(), r.url()) })

const dump = async (tag) => {
  const t = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
  const m = t.match(/[^|]*(obrigat|inv[áa]lid|existe|erro|Erro)[^|]*/g)
  console.log(tag, '| trechos erro:', JSON.stringify(m), '| p.error count:', await page.locator('p.error').count())
}

// A) submit totalmente vazio
await page.goto('http://localhost:3100/cadastro', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
await page.click('button.button.red')
await page.waitForTimeout(6000)
await dump('A vazio')
await page.screenshot({ path: 'screenshots/agente-usuarios/cadastro-vazio2.png', fullPage: true })

// B) só senha preenchida (email vazio) -> email vazio forçado via JS
await page.goto('http://localhost:3100/cadastro', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
await page.fill('#password', 'teste12345')
await page.evaluate(() => { const e = document.querySelector('#email'); e.removeAttribute('type'); e.value = '' })
await page.click('button.button.red')
await page.waitForTimeout(6000)
await dump('B senha-sem-email')

// C) e-mail em formato inválido forçado (type trocado para text, para o servidor receber)
await page.goto('http://localhost:3100/cadastro', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
await page.evaluate(() => { document.querySelector('#email').type = 'text' })
await page.fill('#email', 'nao-e-email')
await page.fill('#password', 'teste12345')
await page.click('button.button.red')
await page.waitForTimeout(6000)
await dump('C email-invalido')

await browser.close()
