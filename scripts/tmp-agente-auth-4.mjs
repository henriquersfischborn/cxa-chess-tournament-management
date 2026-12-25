import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 250)))
page.on('response', r => { if (r.status() >= 400) console.log('[http]', r.status(), r.request().method(), r.url().slice(0, 120)) })

// ---------- 7. CADASTRO (botao certo) ----------
console.log('=== 7. /cadastro ===')
await page.goto(BASE + '/cadastro', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const botoes = await page.locator('button').evaluateAll(els => els.map(e => ({ txt: (e.textContent || '').trim().slice(0, 30), type: e.type, cls: e.className.slice(0, 40), vis: e.offsetParent !== null })))
console.log('botoes:', JSON.stringify(botoes))

const btnReal = page.locator('button[type="submit"]:not(:has-text("Google"))')

console.log('\n-- 7a. submit vazio --')
await page.locator('#email').fill('')
await page.locator('#password').fill('')
await btnReal.first().click({ timeout: 5000 }).catch(e => console.log('  clique falhou:', e.message.split('\n')[0].slice(0, 150)))
await page.waitForTimeout(2500)
console.log('url:', page.url())
console.log('texto:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400))
const valVazio = await page.evaluate(() => {
  const e = document.querySelector('#email'), p = document.querySelector('#password')
  return { emailValid: e?.validity.valid, emailMsg: e?.validationMessage, passValid: p?.validity.valid, passMsg: p?.validationMessage }
})
console.log('validity:', JSON.stringify(valVazio))
await page.screenshot({ path: 'screenshots/agente-auth/07a-cadastro-vazio.png' })

console.log('\n-- 7b. email invalido --')
await page.goto(BASE + '/cadastro', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
await page.locator('#email').fill('email-invalido')
await page.locator('#password').fill('senha12345')
await btnReal.first().click({ timeout: 5000 }).catch(e => console.log('  clique falhou:', e.message.split('\n')[0].slice(0, 150)))
await page.waitForTimeout(2500)
console.log('url:', page.url())
const t7b = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
console.log('texto:', t7b.slice(0, 400))
const valInv = await page.evaluate(() => {
  const e = document.querySelector('#email')
  return { valid: e?.validity.valid, msg: e?.validationMessage }
})
console.log('validity email:', JSON.stringify(valInv))
await page.screenshot({ path: 'screenshots/agente-auth/07b-cadastro-email-invalido.png' })

console.log('\n-- 7c. senha curta/fraco --')
await page.goto(BASE + '/cadastro', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
await page.locator('#email').fill('teste@teste.local')
await page.locator('#password').fill('123')
await btnReal.first().click({ timeout: 5000 }).catch(e => console.log('  clique falhou:', e.message.split('\n')[0].slice(0, 150)))
await page.waitForTimeout(3000)
console.log('url:', page.url())
console.log('texto:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400))
await page.screenshot({ path: 'screenshots/agente-auth/07c-cadastro-senha-curta.png' })

// ---------- 8. ESQUECI MINHA SENHA (mais detalhe) ----------
console.log('\n=== 8. /esqueci-minha-senha ===')
await page.goto(BASE + '/esqueci-minha-senha', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const camposEsq = await page.locator('input, button').evaluateAll(els => els.map(e => ({ tag: e.tagName, id: e.id || null, type: e.type, txt: (e.textContent || '').trim().slice(0, 30) })))
console.log('campos:', JSON.stringify(camposEsq))
const emEl = page.locator('#email, input[type="email"], input[name="email"]').first()
await emEl.fill('email-invalido')
const btnEsq = page.locator('button[type="submit"]').first()
await btnEsq.click({ timeout: 5000 }).catch(e => console.log('  clique falhou:', e.message.split('\n')[0].slice(0, 150)))
await page.waitForTimeout(3000)
console.log('url:', page.url())
const t8 = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
console.log('texto:', t8.slice(0, 500))
const val8 = await emEl.evaluate(e => ({ valid: e.validity.valid, msg: e.validationMessage, type: e.type }))
console.log('validity:', JSON.stringify(val8))
await page.screenshot({ path: 'screenshots/agente-auth/08b-esqueci-invalido.png' })

await browser.close()
