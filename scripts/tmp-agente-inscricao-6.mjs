import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const OUT = 'screenshots/agente-inscricao'
const log = (...a) => console.log(...a)

const browser = await chromium.launch({ channel: 'chrome' })
const page = await (await browser.newContext({ locale: 'pt-BR' })).newPage()
const httpErrors = []
page.on('pageerror', e => log('[pageerror]', e.message.slice(0, 250)))
page.on('console', m => { if (m.type() === 'error' && !/key prop|same key|top-level render|`value` prop/.test(m.text())) log('[console.error]', m.text().slice(0, 200)) })
page.on('response', r => { if (r.status() >= 400) { httpErrors.push(`${r.status()} ${r.request().method()} ${r.url()}`); log('[http]', r.status(), r.url()) } })

await page.goto(BASE + '/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
await page.locator('input[type="email"], #email').first().fill('admin@teste.local')
await page.locator('input[type="password"], #senha').first().fill('teste12345')
await page.locator('.button.red:has-text("Entrar")').first().click()
await page.waitForTimeout(3500)

log('=== 5. TITULO COM ACENTO: lista publica ===')
await page.goto(BASE + '/torneios-abertos', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
const accented = await page.locator("a[href*='Copa']").first()
const accHref = await accented.getAttribute('href')
const accText = await accented.innerText().catch(() => '')
log('link com acento:', accHref, '| texto:', accText.replace(/\n/g, ' '))

await accented.click()
await page.waitForTimeout(2500)
log('url apos clicar:', page.url())
log('voltou para a lista (defeito):', page.url().endsWith('/torneios-abertos'))
const h1 = await page.locator('#torneio-title').innerText().catch(() => '(sem #torneio-title)')
log('titulo exibido:', h1)
log('form renderizou:', await page.locator('form').count())
log('aviso categoria:', await page.locator('#l2').innerText().then(t => t.replace(/\n+/g, ' | ').slice(0, 160)).catch(() => '(sem)'))
await page.screenshot({ path: `${OUT}/16-torneio-acento.png`, fullPage: true })

log('\n=== 5b. navegacao direta pela URL codificada ===')
await page.goto(`${BASE}${accHref}`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2000)
log('url:', page.url())
log('titulo exibido:', await page.locator('#torneio-title').innerText().catch(() => '(sem)'))

log('\n=== 5c. URL com o titulo ja decodificado (sem encoding) ===')
const rawUrl = `${BASE}/torneios-abertos/Copa 3ª Edição ${accHref.split('~').pop()}`
const enc = encodeURI(rawUrl)
await page.goto(enc, { waitUntil: 'domcontentloaded' }).catch(e => log('goto falhou:', e.message.slice(0, 100)))
await page.waitForTimeout(2000)
log('url:', page.url())
log('titulo exibido:', await page.locator('#torneio-title').innerText().catch(() => '(sem)'))

log('\n=== 5d. pagina de edicao (rota admin com acento) ===')
const editarHref = accHref.replace('/torneios-abertos/', '/gerenciamento/torneios/') + '/editar'
await page.goto(`${BASE}${editarHref}`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3000)
log('url:', page.url())
log('voltou para home/lista (defeito):', page.url() === BASE + '/' || page.url().endsWith('/torneios'))
const editBody = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
log('body:', editBody.slice(0, 260))
await page.screenshot({ path: `${OUT}/17-editar-acento.png`, fullPage: true })

log('\n=== 5e. home: link do card com acento ===')
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
const homeAcc = page.locator("#tournaments a.button[href*='Copa']").first()
const homeHref = await homeAcc.getAttribute('href').catch(() => null)
log('href na home:', homeHref)
if (homeHref) {
  await homeAcc.click()
  await page.waitForTimeout(2500)
  log('url apos clique na home:', page.url())
  log('titulo:', await page.locator('#torneio-title').innerText().catch(() => '(sem)'))
}

log('\n=== HTTP >=400 ===')
log(httpErrors.length ? httpErrors.join('\n') : 'nenhum')
await browser.close()
