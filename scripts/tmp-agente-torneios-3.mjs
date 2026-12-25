import { chromium } from 'playwright'

const out = (...a) => console.log(...a)
const browser = await chromium.launch({ channel: 'chrome' })
const page = await (await browser.newContext({ locale: 'pt-BR' })).newPage()
page.on('console', m => { if (m.type() === 'error') out('[console.error]', m.text().slice(0, 250)) })
page.on('pageerror', e => out('[pageerror]', e.message.slice(0, 250)))
page.on('response', r => { if (r.status() >= 400) out('[http]', r.status(), r.request().method(), r.url()) })

let dialogMsgs = []
page.on('dialog', async d => { dialogMsgs.push(d.type() + ': ' + d.message().slice(0, 80)); await d.accept() })

const login = async () => {
  await page.goto('http://localhost:3100/entrar', { waitUntil: 'domcontentloaded' })
  await page.fill('#email', 'admin@teste.local')
  await page.fill('#password', 'teste12345')
  await page.click('button.button.red:has-text("Entrar")')
  await page.waitForTimeout(3500)
}
const goList = async () => {
  await page.goto('http://localhost:3100/gerenciamento/torneios', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
}
await login()
await goList()

const myCards = page.locator('.tournment', { has: page.locator('h2', { hasText: 'AGENTE-TORNEIOS' }) })
const count = await myCards.count()
out('cards AGENTE-TORNEIOS:', count)
if (count === 0) { out('SEM TORNEIO AGENTE, abortando'); await browser.close(); process.exit(0) }
const card = myCards.first()
const myTitle = (await card.locator('h2').first().innerText()).trim()
out('título alvo:', JSON.stringify(myTitle))

// Qual seção
const secOpen = await page.locator('.tournment').evaluateAll((els, t) => {
  return els.map(e => ({ title: e.querySelector('h2')?.innerText, section: e.parentElement?.tagName }))
}, myTitle)
out('seções cards:', JSON.stringify(secOpen))

// Qual botão de fechar/abrir o card tem
const btnTexts = await card.locator('button').allInnerTexts()
out('[3] botões do card:', JSON.stringify(btnTexts))

// ==== Item 3: fechar/abrir inscrições ====
const closeBtn = card.locator("button:has-text('Encerrar inscrições')")
const openBtn = card.locator("button:has-text('Abrir inscrições')")
dialogMsgs = []
if (await closeBtn.count() > 0) {
  out('[3] clicando Encerrar inscrições')
  await closeBtn.click()
  await page.waitForTimeout(3500)
  out('[3] dialogs:', JSON.stringify(dialogMsgs))
  out('[3] url pós reload:', page.url())
  await page.screenshot({ path: 'screenshots/agente-torneios/03-apos-fechar.png', fullPage: true })
  await goList()
  const inClosed = await page.locator('.tournment', { has: page.locator('h2', { hasText: myTitle }) }).count()
  out('[3] após fechar, card ainda existe:', inClosed > 0)
  // verificar em qual seção comparando posição relativa do heading "Torneios fechados"
  const structure = await page.evaluate((t) => {
    const headings = [...document.querySelectorAll('h1,h2')]
    const closedH = headings.find(h => h.innerText.includes('Torneios fechados'))
    const openH = headings.find(h => h.innerText.includes('Torneios abertos'))
    const card = [...document.querySelectorAll('.tournment')].find(c => c.querySelector('h2')?.innerText === t)
    if (!card) return 'card sumiu'
    const pos = (el) => el ? [...document.querySelectorAll('*')].indexOf(el) : -1
    return { cardIdx: pos(card), openIdx: pos(openH), closedIdx: pos(closedH), section: pos(card) > pos(closedH) ? 'FECHADOS' : 'ABERTOS' }
  }, myTitle)
  out('[3] posição após fechar:', JSON.stringify(structure))

  // Reabrir
  const card2 = page.locator('.tournment', { has: page.locator('h2', { hasText: myTitle }) }).first()
  const openBtn2 = card2.locator("button:has-text('Abrir inscrições')")
  if (await openBtn2.count() > 0) {
    dialogMsgs = []
    out('[3] clicando Abrir inscrições')
    await openBtn2.click()
    await page.waitForTimeout(3500)
    out('[3] dialogs reopen:', JSON.stringify(dialogMsgs))
    await goList()
    const structure2 = await page.evaluate((t) => {
      const headings = [...document.querySelectorAll('h1')]
      const closedH = headings.find(h => h.innerText.includes('Torneios fechados'))
      const card = [...document.querySelectorAll('.tournment')].find(c => c.querySelector('h2')?.innerText === t)
      if (!card) return 'card sumiu'
      const pos = (el) => el ? [...document.querySelectorAll('*')].indexOf(el) : -1
      return { section: pos(card) > pos(closedH) ? 'FECHADOS' : 'ABERTOS' }
    }, myTitle)
    out('[3] posição após reabrir:', JSON.stringify(structure2))
  } else {
    out('[3] sem botão Abrir (talvez data expirada)')
  }
} else if (await openBtn.count() > 0) {
  out('[3] card já está fechado; clicando Abrir')
  await openBtn.click()
  await page.waitForTimeout(3500)
  out('[3] dialogs:', JSON.stringify(dialogMsgs))
  await goList()
} else {
  out('[3] nenhum botão fechar/abrir encontrado')
}

if (myCards) {}
await browser.close()
