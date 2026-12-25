import { chromium } from 'playwright'
const BASE = 'http://localhost:3100'
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
page.on('framenavigated', f => { if (f === page.mainFrame()) console.log('  [nav]', f.url()) })
page.on('request', r => { if (r.method() === 'POST') console.log('  [POST]', r.url().slice(0, 100)) })
page.on('response', r => { if (r.status() >= 400) console.log('  [http]', r.status(), r.url().slice(0, 100)) })

console.log('=== LOGIN + LOGOUT detalhado ===')
await page.goto(BASE + '/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
await page.fill('#email', 'admin@teste.local')
await page.fill('#password', 'teste12345')
await page.click('button.button.red:has-text("Entrar")')
await page.waitForTimeout(4000)
console.log('pos-login url:', page.url())

await page.goto(BASE + '/gerenciamento/torneios', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
console.log('url gerenciamento:', page.url())

// botao Sair visivel
const sais = page.locator('button:has-text("Sair"), a:has-text("Sair")')
const n = await sais.count()
for (let i = 0; i < n; i++) {
  const info = await sais.nth(i).evaluate(e => ({ vis: e.offsetParent !== null, pe: getComputedStyle(e).pointerEvents, rect: e.getBoundingClientRect().width }))
  console.log(`  sair[${i}]:`, JSON.stringify(info))
}
// clica o primeiro visivel
console.log('-- clicando Sair --')
await sais.nth(0).click({ timeout: 5000 }).catch(e => console.log('  falhou:', e.message.split('\n')[0].slice(0, 150)))
await page.waitForTimeout(5000)
console.log('url imediatamente apos:', page.url())
const t = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
console.log('texto:', t.slice(0, 200))
console.log('tem "Entrar"?', t.includes('Entrar'), '| tem "Sair"?', t.includes('Sair'), '| tem "Bem-vindo"?', t.includes('Bem-vindo'))
await page.screenshot({ path: 'screenshots/agente-auth/09-pos-logout-detalhe.png' })

// confirma sessao encerrada: tenta voltar em gerenciamento
console.log('-- tenta /gerenciamento/torneios apos logout --')
await page.goto(BASE + '/gerenciamento/torneios', { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)
console.log('url final:', page.url())
const t2 = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
console.log('texto:', t2.slice(0, 200))
console.log('sessao encerrada?', page.url() === BASE + '/' || !t2.includes('Gerenciar torneios'))

// home com CSS
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
const css = await page.evaluate(() => {
  const nav = document.querySelector('nav, header')
  const sheets = [...document.styleSheets].map(s => (s.href || 'inline').split('/').pop().slice(0, 40))
  return { navBg: nav ? getComputedStyle(nav).backgroundColor : null, sheets: sheets.slice(0, 8), h1: document.querySelector('h1,h2') ? getComputedStyle(document.querySelector('h1,h2')).fontFamily.slice(0, 30) : null }
})
console.log('css home pos-logout:', JSON.stringify(css))
await page.screenshot({ path: 'screenshots/agente-auth/09b-home-pos-logout.png' })
await browser.close()
