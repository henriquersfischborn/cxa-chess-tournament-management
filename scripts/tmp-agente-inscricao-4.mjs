import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const OUT = 'screenshots/agente-inscricao'
const log = (...a) => console.log(...a)
const SLUG = 'Torneio~Repro~1798221669389'

const browser = await chromium.launch({ channel: 'chrome' })
const page = await (await browser.newContext({ locale: 'pt-BR' })).newPage()
page.on('pageerror', e => log('[pageerror]', e.message.slice(0, 200)))

await page.goto(BASE + '/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
await page.locator('input[type="email"], #email').first().fill('admin@teste.local')
await page.locator('input[type="password"], #senha').first().fill('teste12345')
await page.locator('.button.red:has-text("Entrar")').first().click()
await page.waitForTimeout(3500)

await page.goto(`${BASE}/torneios-abertos/${SLUG}`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2000)
await page.locator('#nao-possui-ids').check()
await page.waitForTimeout(400)
await page.locator('#nome').fill('Teste Agente')
await page.locator('#cidade').fill('Araranguá')

for (const born of ['01/01/2010', '01/01/1950', '01/01/2015']) {
  await page.locator('#input-date').fill('')
  await page.locator('#input-date').pressSequentially(born, { delay: 30 })
  await page.locator('#cidade').click() // blur
  await page.waitForTimeout(900)
  const cat = await page.locator('.div-categorie h3').innerText().catch(() => '(sem categoria)')
  const warn = await page.locator('#warning-box, p.error:has-text("categoria")').first().innerText().catch(() => '')
  const preco = await page.locator('#final-button h1').innerText().catch(() => '(sem)')
  const wrapClass = await page.locator('#final-button').getAttribute('class')
  log(`\nborn=${born} | categoria="${cat}" | preco="${preco}" | wrapper=${wrapClass}`)
  if (warn) log('  aviso:', warn.replace(/\n/g, ' '))
}

// divisao aparece?
log('\ndivisao visivel (radio name=division):', await page.locator('input[name="division"]').count())
const divLabels = await page.locator('.division h3').evaluateAll(e => e.map(x => x.innerText)).catch(() => [])
log('opcoes de divisao:', JSON.stringify(divLabels))
await page.screenshot({ path: `${OUT}/13-categoria-preco.png`, fullPage: true })

// dados de inscricao da tela (preco formatado)?
const body = await page.locator('body').innerText()
log('valores R$ na tela:', (body.match(/R\$ ?[\d.,]+/g) ?? ['nenhum']).join(' / '))

await browser.close()
