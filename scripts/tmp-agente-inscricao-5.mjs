import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const OUT = 'screenshots/agente-inscricao'
const TS = Date.now()
const TITULO = `Copa 3ª Edição ${TS}`
const log = (...a) => console.log(...a)

const browser = await chromium.launch({ channel: 'chrome' })
const page = await (await browser.newContext({ locale: 'pt-BR' })).newPage()
const httpErrors = []
page.on('pageerror', e => log('[pageerror]', e.message.slice(0, 300)))
page.on('console', m => { if (m.type() === 'error' && !/key prop|same key|top-level render/.test(m.text())) log('[console.error]', m.text().slice(0, 200)) })
page.on('response', r => { if (r.status() >= 400) { httpErrors.push(`${r.status()} ${r.request().method()} ${r.url()}`); log('[http]', r.status(), r.url()) } })

await page.goto(BASE + '/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
await page.locator('input[type="email"], #email').first().fill('admin@teste.local')
await page.locator('input[type="password"], #senha').first().fill('teste12345')
await page.locator('.button.red:has-text("Entrar")').first().click()
await page.waitForTimeout(3500)

log('=== /gerenciamento/torneios/adicionar-torneio ===')
await page.goto(BASE + '/gerenciamento/torneios/adicionar-torneio', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
log('url:', page.url())
log('titulo do form presente:', await page.locator("input[name='title']").count())

await page.locator("input[name='title']").fill(TITULO)
log('titulo digitado:', TITULO)

const selA = page.locator('#timeAnalog')
const selD = page.locator('#timeDigital')
const countA = await selA.locator('option').count()
const optionValues = await selA.locator('option').evaluateAll(e => e.map(o => o.value).filter(v => v))
log('opcoes de tempo:', countA, JSON.stringify(optionValues.slice(0, 5)))
if (optionValues.length > 0) {
  await selA.selectOption(optionValues[0])
  await selD.selectOption(optionValues[optionValues.length - 1] > optionValues[0] ? optionValues[optionValues.length - 1] : optionValues[0])
}

await page.locator("input[name='local']").fill('Sede do Clube de Xadrez')

const dateInputs = page.locator('input.input-date')
log('campos de data:', await dateInputs.count())
await dateInputs.nth(0).pressSequentially('01062027', { delay: 30 })
await page.locator('#local').click()
await page.waitForTimeout(300)
await dateInputs.nth(1).pressSequentially('25052027', { delay: 30 })
await page.locator('#local').click()
await page.waitForTimeout(400)
log('data evento:', await dateInputs.nth(0).inputValue())
log('data inscricao:', await dateInputs.nth(1).inputValue())

const hours = page.locator("input[name='hour']")
log('campos de hora:', await hours.count(), JSON.stringify(await hours.evaluateAll(e => e.map(x => x.value))))

// divisao
await page.locator('#input-division').fill('Absoluto')
await page.locator("button:has-text('Adicionar divisão')").first().click()
await page.waitForTimeout(600)
log('divisao na tabela:', (await page.locator('#divisions').innerText()).replace(/\n+/g, ' | ').slice(0, 120))

// categoria
await page.waitForTimeout(500)
const hasSub = await page.locator('#subCategorie').isVisible().catch(() => false)
log('categoria automatica (select subCategorie):', hasSub)
if (hasSub) {
  await page.locator('#subCategorie').selectOption('19')
  await page.locator('#valueCategorie').fill('5000')
} else {
  await page.locator('#nameCategorie').fill('Absoluto')
  await page.locator('#valueCategorie').fill('5000')
  await page.locator('#fromCategorie').fill('1900')
  await page.locator('#toCategorie').fill('2020')
}
await page.locator("button:has-text('Adicionar categoria')").first().click()
await page.waitForTimeout(800)
log('tabela de categorias:', (await page.locator('#body-tables').innerText()).replace(/\n+/g, ' | ').slice(0, 200))
await page.screenshot({ path: `${OUT}/14-add-form-preenchido.png`, fullPage: true })

// submit
const submitBtn = page.locator("button[type='submit']:has-text('Adicionar torneio')").first()
log('classe do submit:', await submitBtn.getAttribute('class'))
log('submit disabled:', await submitBtn.isDisabled())
const beforeUrl = page.url()
await submitBtn.click({ timeout: 15000 }).catch(e => log('clique falhou:', e.message.slice(0, 120)))
log('--- aguardando resposta do servidor ---')
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(500)
  if (page.url() !== beforeUrl) { log('URL MUDOU apos', (i + 1) * 500, 'ms ->', page.url()); break }
}
await page.waitForTimeout(3000)
log('url final:', page.url())
log('body:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 500))
await page.screenshot({ path: `${OUT}/15-add-resultado.png`, fullPage: true })

log('\n=== lista de torneios apos submit ===')
await page.goto(BASE + '/gerenciamento/torneios', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3000)
const listaText = (await page.locator('#content').innerText()).replace(/\n+/g, ' | ')
log('contem titulo criado:', listaText.includes('Copa 3'))
const hrefs = await page.locator("#content a[href*='/editar']").evaluateAll(e => e.map(x => x.getAttribute('href')))
log('hrefs editar:', JSON.stringify(hrefs))

log('\n=== home e lista publica ===')
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
const homeLinks = await page.locator("#tournaments a.button").evaluateAll(e => e.map(x => ({ href: x.getAttribute('href'), txt: x.innerText })))
log('links dos cards na home:', JSON.stringify(homeLinks))

log('\n=== HTTP >=400 ===')
log(httpErrors.length ? httpErrors.join('\n') : 'nenhum')
await browser.close()
