import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 160)) })
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 300)))
page.on('response', r => { if (r.status() >= 400) console.log('[http]', r.status(), r.request().method(), r.url()) })
const dialogs = []
page.on('dialog', async d => { dialogs.push(d.type() + ': ' + d.message()); console.log('[dialog]', d.type(), d.message().slice(0, 200)); await d.accept() })

await page.goto('http://localhost:3100/entrar', { waitUntil: 'networkidle' })
await page.fill('#email', 'admin@teste.local')
await page.fill('#password', 'teste12345')
await page.click('button.button.red:has-text("Entrar")')
await page.waitForTimeout(3500)

async function abrir() {
  await page.goto('http://localhost:3100/gerenciamento/usuarios', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
}
const linhas = async (tag) => {
  const n = await page.locator('tbody tr').count()
  const out = []
  for (let i = 0; i < n; i++) {
    const tr = page.locator('tbody tr').nth(i)
    out.push((await tr.locator('td').first().innerText()).trim() + '=' + await tr.locator('select').inputValue())
  }
  console.log(tag, '| linhas(' + n + '):', JSON.stringify(out))
  return out
}

await abrir()
console.log('url:', page.url())
await linhas('inicial')

// busca
await page.fill('#div-search-bar input', 'teste@')
await page.waitForTimeout(600)
await linhas('busca teste@')
await page.fill('#div-search-bar input', 'zzz-inexistente')
await page.waitForTimeout(600)
await linhas('busca vazia')
await page.fill('#div-search-bar input', '')
await page.waitForTimeout(600)

// promover teste@teste.local para admin
await page.locator('tbody tr').first().locator('select').selectOption('true')
await page.waitForTimeout(5000)
console.log('url após promover:', page.url())
await abrir()
const l1 = await linhas('após promover (recarregado)')
await page.screenshot({ path: 'screenshots/agente-usuarios/promovido.png', fullPage: true })

// rebaixar de volta para usuario
await page.locator('tbody tr').first().locator('select').selectOption('false')
await page.waitForTimeout(5000)
console.log('url após rebaixar:', page.url())
await abrir()
await linhas('após rebaixar (recarregado)')

// tentar rebaixar o próprio admin? admin@teste.local não aparece na lista (próprio e-mail).
console.log('admin@teste.local está na tabela?', (await page.locator('tbody').innerText()).includes('admin@teste.local'))
console.log('dialogs:', JSON.stringify(dialogs))
await browser.close()
