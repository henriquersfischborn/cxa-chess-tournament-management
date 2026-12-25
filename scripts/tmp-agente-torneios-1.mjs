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

await page.goto('http://localhost:3100/gerenciamento/torneios', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
out('URL lista:', page.url())
out('Titulo pagina:', await page.title())

// report sections
for (const h of await page.locator('h1,h2,h3').all()) {
  const t = (await h.innerText().catch(() => '')).trim()
  if (t) out('[heading]', JSON.stringify(t.slice(0, 80)))
}

const bodyText = (await page.locator('body').innerText()).slice(0, 400)
out('[body início]', JSON.stringify(bodyText))

// count tournament links / cards
const links = await page.locator('a[href*="/gerenciamento/torneios/"]').all()
out('links a torneios:', links.length)
for (const l of links.slice(0, 30)) {
  const href = await l.getAttribute('href')
  const txt = (await l.innerText().catch(() => '')).trim().replace(/\s+/g, ' ').slice(0, 60)
  out('  link:', href, '=>', JSON.stringify(txt))
}

await page.screenshot({ path: 'screenshots/agente-torneios/01-lista.png', fullPage: true })
await browser.close()
