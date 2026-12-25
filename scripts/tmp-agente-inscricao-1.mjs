import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const OUT = 'screenshots/agente-inscricao'

const log = (...a) => console.log(...a)

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()

const httpErrors = []
page.on('console', m => { if (m.type() === 'error') log('[console.error]', m.text().slice(0, 250)) })
page.on('pageerror', e => log('[pageerror]', e.message.slice(0, 250)))
page.on('response', r => { if (r.status() >= 400) { httpErrors.push(`${r.status()} ${r.request().method()} ${r.url()}`); log('[http]', r.status(), r.request().method(), r.url()) } })

// ---------- 1. HOME ----------
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2000)
log('\n=== 1. HOME ===')
log('url:', page.url())
const homeSection = page.locator('#tournaments')
log('secao #tournaments visivel:', await homeSection.isVisible().catch(() => false))
const homeH1 = await homeSection.locator('h1').first().innerText().catch(() => '(sem h1)')
log('titulo secao:', homeH1)
const homeCards = await page.locator('#tournaments .tournament').count()
log('cards na home:', homeCards)
if (homeCards > 0) {
  const cards = await page.locator('#tournaments .tournament').evaluateAll(els => els.map(e => ({
    title: e.querySelector('h3')?.innerText ?? '',
    inscri: e.querySelector('.informations p')?.innerText ?? '',
    button: e.querySelector('a.button')?.getAttribute('href') ?? '',
    btnText: e.querySelector('a.button')?.innerText ?? ''
  })))
  cards.forEach((c, i) => log(`  card[${i}] title="${c.title}" | ${c.inscri.slice(0, 60)} | href=${c.button} | btn="${c.btnText}"`))
}
const homeObs = await page.locator('#tournaments .obs').innerText().catch(() => '(sem .obs)')
log('texto vazio (se houver):', homeObs)
await page.screenshot({ path: `${OUT}/01-home.png`, fullPage: true })

// preco na home?
const homeHasPrice = (await page.locator('#tournaments').innerText()).match(/R\$|Valor/gi)
log('home menciona preco/valor:', homeHasPrice ? homeHasPrice.join(',') : 'NAO')
// tempo divergente: home classifica tempo localmente, /torneios-abertos usa lib/classifyTime
const homeTimes = await page.locator('#tournaments .informations p').evaluateAll(els => els.map(e => e.innerText).filter(t => /Tempo|Digital/i.test(t)))
log('home tempos:', JSON.stringify(homeTimes).slice(0, 300))

// ---------- 2a. /torneios-abertos SEM SESSAO ----------
log('\n=== 2a. /torneios-abertos SEM SESSAO ===')
await page.goto(BASE + '/torneios-abertos', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
log('url final:', page.url())
log('redirecionou para /entrar:', page.url().includes('/entrar'))
log('urlBack presente:', page.url().includes('urlBack'))
log('body:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 200))
await page.screenshot({ path: `${OUT}/02-torneios-abertos-anon.png`, fullPage: true })

// ---------- 2b. /minhas-inscricoes SEM SESSAO ----------
log('\n=== 2b. /minhas-inscricoes SEM SESSAO ===')
await page.goto(BASE + '/minhas-inscricoes', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
log('url final:', page.url())
await page.screenshot({ path: `${OUT}/03-minhas-inscricoes-anon.png`, fullPage: true })

// ---------- 2c. pagina de torneio aberto SEM SESSAO ----------
log('\n=== 2c. pagina de torneio aberto SEM SESSAO ===')
if (homeCards > 0) {
  const href = await page.evaluate(() => document.querySelector('#tournaments .tournament a.button')?.getAttribute('href'))
  log('href do card (do step 1):', href)
} else {
  const firstHref = await page.goto(BASE + '/torneios-abertos').then(() => page.evaluate(() => document.querySelector('a[href^="/torneios-abertos/"]')?.getAttribute('href'))).catch(() => null)
  log('href achado:', firstHref)
}

// ---------- login (admin) ----------
log('\n=== LOGIN admin ===')
await page.goto(BASE + '/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1200)
const emailInput = page.locator('input[type="email"], input[name="email"], #email').first()
await emailInput.fill('admin@teste.local')
const passInput = page.locator('input[type="password"], input[name="senha"], #senha').first()
await passInput.fill('teste12345')
await page.locator('.button.red:has-text("Entrar")').first().click()
await page.waitForTimeout(4000)
log('url apos login:', page.url())
const loggedText = (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 150)
log('body apos login:', loggedText)
await page.screenshot({ path: `${OUT}/04-pos-login-admin.png`, fullPage: false })

// ---------- 2d. /torneios-abertos COM SESSAO ----------
log('\n=== 2d. /torneios-abertos COM SESSAO ===')
await page.goto(BASE + '/torneios-abertos', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
log('url:', page.url())
const listCards = await page.locator('a[href^="/torneios-abertos/"]').count()
log('links de torneio na lista:', listCards)
const listText = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
log('body:', listText.slice(0, 500))
await page.screenshot({ path: `${OUT}/05-torneios-abertos-logado.png`, fullPage: true })
const listHrefs = await page.locator('a[href^="/torneios-abertos/"]').evaluateAll(els => els.map(e => e.getAttribute('href')))
log('hrefs:', JSON.stringify([...new Set(listHrefs)]))

log('\n=== HTTP >=400 ===')
log(httpErrors.length ? httpErrors.join('\n') : 'nenhum')

await browser.close()
