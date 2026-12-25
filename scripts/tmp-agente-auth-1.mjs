import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()

const errors = []
page.on('console', m => { if (m.type() === 'error') { errors.push(m.text().slice(0, 300)); console.log('[console.error]', m.text().slice(0, 300)) } })
page.on('pageerror', e => { console.log('[pageerror]', e.message.slice(0, 300)) })
page.on('response', r => { if (r.status() >= 400) console.log('[http]', r.status(), r.request().method(), r.url()) })

// --- 1. HOME com CSS ---
console.log('\n=== 1. HOME ===')
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const homeText = (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400)
console.log('status: ok, url:', page.url())
console.log('texto:', homeText)
const bg = await page.evaluate(() => {
  const b = getComputedStyle(document.body)
  const nav = document.querySelector('nav, header')
  return { bodyBg: b.backgroundColor, bodyFont: b.fontFamily.slice(0, 60), navExists: !!nav, navBg: nav ? getComputedStyle(nav).backgroundColor : null }
})
console.log('estilo:', JSON.stringify(bg))
await page.screenshot({ path: 'screenshots/agente-auth/01-home.png', fullPage: false })

// --- 2. LOGIN senha errada ---
console.log('\n=== 2. LOGIN SENHA ERRADA ===')
await page.goto(BASE + '/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(800)
await page.fill('#email', 'admin@teste.local')
await page.fill('#password', 'senhaerrada999')
await page.click('button.button.red:has-text("Entrar")')
await page.waitForTimeout(4000)
console.log('url apos:', page.url())
console.log('texto:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400))
await page.screenshot({ path: 'screenshots/agente-auth/02-login-senha-errada.png' })

// --- 3. LOGIN campos vazios ---
console.log('\n=== 3. LOGIN CAMPOS VAZIOS ===')
await page.goto(BASE + '/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(800)
await page.click('button.button.red:has-text("Entrar")')
await page.waitForTimeout(3000)
console.log('url apos:', page.url())
console.log('texto:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400))
// checa validacao HTML5 nativa
const validity = await page.evaluate(() => {
  const e = document.querySelector('#email')
  const p = document.querySelector('#password')
  return { emailValid: e ? e.validity.valid : null, emailMsg: e ? e.validationMessage : null, passValid: p ? p.validity.valid : null, passMsg: p ? p.validationMessage : null }
})
console.log('validity nativa:', JSON.stringify(validity))
await page.screenshot({ path: 'screenshots/agente-auth/03-login-vazio.png' })

console.log('\n=== ERROS DE CONSOLE ACUMULADOS ===')
console.log(errors.length ? errors.join(' || ') : '(nenhum)')

await browser.close()
