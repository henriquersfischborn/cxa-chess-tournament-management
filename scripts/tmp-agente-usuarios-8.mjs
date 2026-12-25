import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 120)) })
page.on('response', r => { if (r.status() >= 400) console.log('[http]', r.status(), r.request().method(), r.url()) })

// baseline anônimo: a home também tem o aviso de key duplicada?
await page.goto('http://localhost:3100/', { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)
console.log('home anônima | url:', page.url())

// anônimo tentando /gerenciamento/usuarios
await page.goto('http://localhost:3100/gerenciamento/usuarios', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3000)
console.log('anônimo /gerenciamento/usuarios -> url:', page.url())

// login como usuário comum (teste@teste.local, rebaixado no teste anterior)
await page.goto('http://localhost:3100/entrar', { waitUntil: 'networkidle' })
await page.fill('#email', 'teste@teste.local')
await page.fill('#password', 'teste12345')
await page.click('button.button.red:has-text("Entrar")')
await page.waitForTimeout(3500)
console.log('login comum -> url:', page.url())
console.log('nav comum:', (await page.locator('header, nav').first().innerText()).replace(/\n+/g, ' | ').slice(0, 200))
await page.goto('http://localhost:3100/gerenciamento/usuarios', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3000)
console.log('comum /gerenciamento/usuarios -> url:', page.url())
console.log('comum body:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 200))
await page.screenshot({ path: 'screenshots/agente-usuarios/comum-bloqueado.png', fullPage: true })

await browser.close()
