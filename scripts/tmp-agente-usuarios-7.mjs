import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 160)) })
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)))
page.on('response', r => { if (r.status() >= 400) console.log('[http]', r.status(), r.request().method(), r.url()) })

const errs = async (tag) => console.log(tag, '| p.error:', JSON.stringify(await page.locator('p.error').allInnerTexts()))

// ---------- /redefinir-senha SEM token ----------
await page.goto('http://localhost:3100/redefinir-senha', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
console.log('A) url:', page.url(), '| titulo:', await page.locator('h1').first().innerText().catch(() => 'n/a'))
await page.screenshot({ path: 'screenshots/agente-usuarios/redefinir-sem-token.png', fullPage: true })
await page.fill('#password', 'novasenha123')
await page.click('button[type=submit]')
await page.waitForTimeout(5000)
await errs('A sem token')
await page.screenshot({ path: 'screenshots/agente-usuarios/redefinir-sem-token-resultado.png', fullPage: true })

// ---------- /redefinir-senha com token inválido ----------
await page.goto('http://localhost:3100/redefinir-senha?email=teste%40teste.local&token=abc123invalido', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
await page.fill('#password', 'novasenha123')
await page.click('button[type=submit]')
await page.waitForTimeout(5000)
await errs('B token inválido')
await page.screenshot({ path: 'screenshots/agente-usuarios/redefinir-token-invalido.png', fullPage: true })

// ---------- /redefinir-senha sem senha ----------
await page.goto('http://localhost:3100/redefinir-senha?email=teste%40teste.local&token=abc', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
await page.click('button[type=submit]')
await page.waitForTimeout(4000)
await errs('C senha vazia')

// ---------- /redefinir-senha senha curta (validação nativa) ----------
await page.goto('http://localhost:3100/redefinir-senha?email=teste%40teste.local&token=abc', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
await page.fill('#password', 'abc')
await page.click('button[type=submit]')
await page.waitForTimeout(3000)
const vmsg = await page.evaluate(() => document.querySelector('#password')?.validationMessage ?? '')
console.log('D senha curta | validationMessage nativo:', JSON.stringify(vmsg), '| p.error:', JSON.stringify(await page.locator('p.error').allInnerTexts()))

// ---------- /esqueci-minha-senha: e-mail inexistente (NÃO envia e-mail) ----------
await page.goto('http://localhost:3100/esqueci-minha-senha', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
console.log('E) url:', page.url(), '| h1:', await page.locator('h1').first().innerText().catch(() => 'n/a'))
await page.screenshot({ path: 'screenshots/agente-usuarios/esqueci.png', fullPage: true })
await page.click('button[type=submit]')
await page.waitForTimeout(2500)
console.log('E vazio | validationMessage:', JSON.stringify(await page.evaluate(() => document.querySelector('#email')?.validationMessage ?? '')), '| body:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 300))

await page.fill('#email', 'ninguem-cadastrado@teste.local')
await page.click('button[type=submit]')
await page.waitForTimeout(5000)
console.log('E inexistente | body:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400))
await page.screenshot({ path: 'screenshots/agente-usuarios/esqueci-enviado.png', fullPage: true })

await browser.close()
