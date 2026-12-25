import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const OUT = 'screenshots/agente-inscricao'
const log = (...a) => console.log(...a)

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
const httpErrors = []
page.on('console', m => { if (m.type() === 'error') log('[console.error]', m.text().slice(0, 200)) })
page.on('pageerror', e => log('[pageerror]', e.message.slice(0, 200)))
page.on('response', r => { if (r.status() >= 400) { httpErrors.push(`${r.status()} ${r.request().method()} ${r.url()}`); log('[http]', r.status(), r.url()) } })

// login
await page.goto(BASE + '/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
await page.locator('input[type="email"], #email').first().fill('admin@teste.local')
await page.locator('input[type="password"], #senha').first().fill('teste12345')
await page.locator('.button.red:has-text("Entrar")').first().click()
await page.waitForTimeout(3500)

// ---------- HOME recontagem ----------
log('\n=== HOME recontagem (2 cargas) ===')
for (let i = 0; i < 2; i++) {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2000)
  const n = await page.locator('#tournaments .tournament').count()
  const titles = await page.locator('#tournaments .tournament h3').evaluateAll(e => e.map(x => x.innerText))
  log(`carga ${i + 1}: cards=${n} titles=${JSON.stringify(titles)}`)
}

// ---------- GERENCIAMENTO / TORNEIOS ----------
log('\n=== /gerenciamento/torneios ===')
await page.goto(BASE + '/gerenciamento/torneios', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3500)
log('url:', page.url())
const gerenciamentoText = await page.locator('#content').innerText().catch(() => '(sem #content)')
const openBlock = gerenciamentoText.split('Torneios fechados')[0]
const closedBlock = gerenciamentoText.split('Torneios fechados')[1] ?? ''
const parseTitles = t => [...t.matchAll(/^(.+)$/gm)].map(m => m[1].trim()).filter(l => l && !/^Torneios|^Gerenciar|^Tempos|^Local|^Encerramento|^Data|^Hora|^Início|^Update|^Editar|^Deletar|^Analisar|^Não há/.test(l))
log('ABERTOS:', JSON.stringify([...new Set(openBlock.split('\n').filter(l => l.trim() && !/Tempos:|Local:|Encerramento|^Data|^Hora|^Início|Gerenciar|Torneios abertos|Editar informações|Analisar jogadores|Update|Deletar/i.test(l)))]))
log('FECHADOS:', JSON.stringify([...new Set(closedBlock.split('\n').filter(l => l.trim() && !/Tempos:|Local:|Encerramento|^Data|^Hora|^Início|Editar informações|Analisar jogadores|Update|Deletar|Não há/i.test(l)))]))
await page.screenshot({ path: `${OUT}/06-gerenciamento-torneios.png`, fullPage: true })

// links de edição (slug) e botões
const editHrefs = await page.locator("#content a[href*='/editar']").evaluateAll(e => e.map(x => x.getAttribute('href')))
log('hrefs editar:', JSON.stringify(editHrefs))

// ---------- PAGINA DE TORNEIO: formulario ----------
log('\n=== Pagina de torneio aberto (formulario) ===')
const slugs = await page.locator("#content a[href*='/editar']").evaluateAll(e => e.map(x => x.getAttribute('href').replace('/gerenciamento/torneios/', '').replace('/editar', '')))
log('slugs:', JSON.stringify(slugs))

for (const slug of slugs.slice(0, 3)) {
  log(`\n--- /torneios-abertos/${slug} ---`)
  httpErrors.length = 0
  await page.goto(`${BASE}/torneios-abertos/${slug}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
  log('url final:', page.url())
  log('voltou pra lista (redirect):', !page.url().includes('/torneios-abertos/'))
  const h1 = await page.locator('#torneio-title').innerText().catch(() => '(sem titulo)')
  log('titulo na tela:', h1)
  const hasForm = await page.locator('form').count()
  log('forms:', hasForm)
  const radios = await page.locator('.select-radios').innerText().catch(() => '(sem radios)')
  log('radios:', radios.replace(/\n+/g, ' | ').slice(0, 120))
  const selects = await page.locator('select').count()
  log('selects:', selects)
  if (selects > 0) {
    const opts = await page.locator('select').first().locator('option').evaluateAll(e => e.map(o => o.innerText))
    log('options do 1o select:', JSON.stringify(opts))
  }
  const priceText = await page.locator('#final-button h1').innerText().catch(() => '(sem preco)')
  log('preco:', JSON.stringify(priceText))
  const btnDisabled = await page.locator('#final-button button[type="submit"]').isDisabled().catch(() => null)
  log('botao submit disabled:', btnDisabled)
  await page.screenshot({ path: `${OUT}/07-torneio-${slug.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 40)}.png`, fullPage: true })
}

// detalhe: preco no select de categoria vs #final-button
const firstSlug = slugs[0]
log('\n=== select de categoria (detalhe do preco) ===')
await page.goto(`${BASE}/torneios-abertos/${firstSlug}`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2000)
const allSelText = await page.locator('body').innerText()
log('menciona R$:', (allSelText.match(/R\$ ?[\d.,]+/g) ?? ['nenhum']).join(' / '))
const catBlock = await page.locator('text=/Categoria|Valor/i').count().catch(() => 0)
log('ocorrencias Categoria/Valor:', catBlock)

log('\n=== HTTP >=400 (ultima navegacao) ===')
log(httpErrors.length ? httpErrors.join('\n') : 'nenhum')
await browser.close()
