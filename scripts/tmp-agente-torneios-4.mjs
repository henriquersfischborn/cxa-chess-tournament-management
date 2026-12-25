import { chromium } from 'playwright'

const out = (...a) => console.log(...a)
const browser = await chromium.launch({ channel: 'chrome' })
const page = await (await browser.newContext({ locale: 'pt-BR' })).newPage()
page.on('console', m => { if (m.type() === 'error') out('[console.error]', m.text().slice(0, 250)) })
page.on('pageerror', e => out('[pageerror]', e.message.slice(0, 250)))
page.on('response', r => { if (r.status() >= 400) out('[http]', r.status(), r.request().method(), r.url()) })
let dialogs = []
page.on('dialog', async d => { dialogs.push(d.type() + ': ' + d.message().slice(0, 70)); await d.accept() })

await page.goto('http://localhost:3100/entrar', { waitUntil: 'domcontentloaded' })
await page.fill('#email', 'admin@teste.local')
await page.fill('#password', 'teste12345')
await page.click('button.button.red:has-text("Entrar")')
await page.waitForTimeout(3500)
await page.goto('http://localhost:3100/gerenciamento/torneios', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)

const card = page.locator('.tournment', { has: page.locator('h2', { hasText: 'AGENTE-TORNEIOS' }) }).first()
const myTitle = (await card.locator('h2').innerText()).trim()
out('alvo:', JSON.stringify(myTitle))

// ==== Item 4: Editar ====
const editLink = card.locator("a:has-text('Editar informações')")
const editHref = await editLink.getAttribute('href')
out('[4] href editar:', editHref)
const respEdit = await page.goto('http://localhost:3100' + editHref, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)
out('[4] status editar:', respEdit?.status(), 'url:', page.url())
const btEdit = await page.locator('body').innerText().catch(()=> '')
const isErro = btEdit.includes('Algo deu errado') || btEdit.includes('404') || btEdit.includes('não encontrad')
out('[4] página de erro?', isErro)
out('[4] headings:', JSON.stringify((await page.locator('h1,h2').allInnerTexts()).slice(0,5)))
out('[4] body trecho:', JSON.stringify(btEdit.slice(0, 250)))
await page.screenshot({ path: 'screenshots/agente-torneios/04-editar.png', fullPage: true })

// Campos preenchidos?
const titleVal = await page.locator("input[name='title']").inputValue().catch(()=> 'N/A')
out('[4] campo title:', JSON.stringify(titleVal))
const localVal = await page.locator("input[name='local']").inputValue().catch(()=> 'N/A')
out('[4] campo local:', JSON.stringify(localVal))

// Tentar salvar alteração de local
const novoLocal = 'Local ALTERADO ' + Date.now()
if (!isErro && localVal !== 'N/A') {
  const localInput = page.locator("input[name='local']").first()
  await localInput.scrollIntoViewIfNeeded()
  await localInput.fill(novoLocal)
  await localInput.blur()
  await page.waitForTimeout(500)
  // botão salvar
  const saveBtns = await page.locator("button[type='submit']").allInnerTexts().catch(()=>[])
  out('[4] botões submit:', JSON.stringify(saveBtns))
  const save = page.locator("button[type='submit']").first()
  const saveCls = await save.getAttribute('class').catch(()=> null)
  out('[4] save class:', JSON.stringify(saveCls), 'disabled:', await save.getAttribute('disabled').catch(()=> null))
  if (saveCls && !saveCls.includes('disableDiv')) {
    const [r] = await Promise.all([
      page.waitForResponse(rr => rr.request().method() === 'POST' && rr.url().includes('3100'), { timeout: 30000 }).catch(() => null),
      save.click(),
    ])
    out('[4] POST salvar:', r?.status(), r?.url())
    await page.waitForTimeout(4000)
    out('[4] url após salvar:', page.url())
    const btSave = await page.locator('body').innerText().catch(()=> '')
    out('[4] erro após salvar?', btSave.includes('Algo deu errado'))
    out('[4] local novo presente?', btSave.includes(novoLocal))
    await page.screenshot({ path: 'screenshots/agente-torneios/04-apos-salvar.png', fullPage: true })
  } else {
    out('[4] botão salvar desabilitado - não cliquei')
  }
}

// ==== Item 5: Analisar jogadores ====
await page.goto('http://localhost:3100/gerenciamento/torneios', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
const card2 = page.locator('.tournment', { has: page.locator('h2', { hasText: 'AGENTE-TORNEIOS' }) }).first()
const analHref = await card2.locator("a:has-text('Analisar jogadores inscritos')").getAttribute('href')
out('[5] href analisar:', analHref)
const respA = await page.goto('http://localhost:3100' + analHref, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1800)
out('[5] status analisar:', respA?.status(), 'url:', page.url())
const btA = await page.locator('body').innerText().catch(()=> '')
out('[5] página erro?', btA.includes('Algo deu errado'))
out('[5] headings:', JSON.stringify((await page.locator('h1,h2,h3').allInnerTexts()).slice(0,6)))
out('[5] body trecho:', JSON.stringify(btA.slice(0, 200)))
await page.screenshot({ path: 'screenshots/agente-torneios/05-analisar.png', fullPage: true })

// ==== Item 7: Voltar após ADICIONAR TORNEIO ====
await page.goto('http://localhost:3100/gerenciamento/torneios', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1200)
await page.click("a:has-text('ADICIONAR TORNEIO')")
await page.waitForTimeout(1500)
out('[7] url form:', page.url())
await page.goBack({ waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
out('[7] url após voltar:', page.url())
const btBack = await page.locator('body').innerText().catch(()=> '')
out('[7] página erro após voltar?', btBack.includes('Algo deu errado'))
out('[7] está na lista?', btBack.includes('Gerenciar torneios'))

await browser.close()
