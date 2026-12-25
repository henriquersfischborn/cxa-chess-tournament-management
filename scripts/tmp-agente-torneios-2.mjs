import { chromium } from 'playwright'

const out = (...a) => console.log(...a)
const browser = await chromium.launch({ channel: 'chrome' })
const page = await (await browser.newContext({ locale: 'pt-BR' })).newPage()
page.on('console', m => { if (m.type() === 'error') out('[console.error]', m.text().slice(0, 300)) })
page.on('pageerror', e => out('[pageerror]', e.message.slice(0, 300)))
page.on('response', r => { if (r.status() >= 400) out('[http]', r.status(), r.request().method(), r.url()) })

await page.goto('http://localhost:3100/entrar', { waitUntil: 'domcontentloaded' })
await page.fill('#email', 'admin@teste.local')
await page.fill('#password', 'teste12345')
await page.click('button.button.red:has-text("Entrar")')
await page.waitForTimeout(3500)

const title = 'AGENTE-TORNEIOS ' + Date.now()
await page.goto('http://localhost:3100/gerenciamento/torneios/adicionar-torneio', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1200)
out('URL form:', page.url())
out('heading:', (await page.locator('h1').first().innerText().catch(()=>'' )).trim())

// Título
await page.fill("input[name='title']", title)
await page.locator("input[name='title']").blur()
await page.waitForTimeout(200)

// Tempos
const analogOpts = await page.locator('#timeAnalog option').all()
out('opções timeAnalog:', analogOpts.length)
// pick first real option (index 1)
await page.selectOption('#timeAnalog', { index: 1 })
await page.selectOption('#timeDigital', { index: 1 })
await page.waitForTimeout(200)

// Local
await page.fill("input[name='local']", 'Local Agente Teste - Rua X 123')
await page.locator("input[name='local']").blur()
await page.waitForTimeout(200)

// Datas: dois inputs name=borndate
const dates = page.locator("input[name='borndate']")
out('qtd inputs borndate:', await dates.count())
// evento: 01/06/2027 ; encerramento: 25/05/2027
const dateVals = ['01062027', '25052027']
for (let i = 0; i < 2; i++) {
  const el = dates.nth(i)
  await el.scrollIntoViewIfNeeded()
  await el.click()
  await el.type(dateVals[i], { delay: 40 })
  await el.blur()
  await page.waitForTimeout(300)
}
const dvals = []
for (let i = 0; i < await dates.count(); i++) dvals.push(await dates.nth(i).inputValue())
out('valores datas:', JSON.stringify(dvals))

// Divisão
await page.fill('#input-division', 'Divisão Agente')
await page.waitForTimeout(100)
await page.click("button.black:has-text('Adicionar divisão')")
await page.waitForTimeout(500)

// Categoria
await page.selectOption('#subCategorie', { index: 1 })
await page.waitForTimeout(200)
const valor = page.locator('#valueCategorie').first()
await valor.scrollIntoViewIfNeeded()
await valor.click()
await valor.type('5000', { delay: 60 })
await valor.blur()
await page.waitForTimeout(300)
out('valor categoria:', await valor.inputValue().catch(()=> 'n/a'))
await page.click("button.black:has-text('Adicionar categoria')")
await page.waitForTimeout(600)

await page.screenshot({ path: 'screenshots/agente-torneios/02-form-preenchido.png', fullPage: true })

// Estado do botão submit
const submit = page.locator("button[type='submit']")
const cls = await submit.getAttribute('class')
out('submit class:', JSON.stringify(cls))
out('submit disabled attr:', await submit.getAttribute('disabled'))

// Erros visíveis
const errs = await page.locator('p.error').allInnerTexts().catch(()=>[])
out('erros visíveis:', JSON.stringify(errs))

if (cls && !cls.includes('disableDiv')) {
  out('>>> clicando Adicionar torneio')
  await submit.scrollIntoViewIfNeeded()
  const [resp] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('3100'), { timeout: 30000 }).catch(() => null),
    submit.click(),
  ])
  if (resp) out('POST resp:', resp.status(), resp.url())
  await page.waitForTimeout(4000)
  out('URL após submit:', page.url())
  await page.screenshot({ path: 'screenshots/agente-torneios/03-apos-submit.png', fullPage: true })
  const bodyTxt = await page.locator('body').innerText().catch(()=> '')
  out('título presente na página?', bodyTxt.includes(title))
  out('contém "Algo deu errado"?', bodyTxt.includes('Algo deu errado') || bodyTxt.includes('erro'))
  out('[body trecho]', JSON.stringify(bodyTxt.slice(0, 200)))
} else {
  out('>>> submit desabilitado (disableDiv) - não cliquei')
}

await browser.close()
