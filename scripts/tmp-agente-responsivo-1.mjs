import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = 'http://localhost:3100'
const DIR = 'screenshots/agente-responsivo'
fs.mkdirSync(DIR, { recursive: true })

const WIDTHS = [
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1440', width: 1440, height: 900 },
]

const PAGES = [
  { name: 'home', path: '/', auth: false },
  { name: 'torneios-abertos', path: '/torneios-abertos', auth: true },
  { name: 'ger-torneios', path: '/gerenciamento/torneios', auth: true },
  { name: 'ger-adicionar-torneio', path: '/gerenciamento/torneios/adicionar-torneio', auth: true },
  { name: 'ger-usuarios', path: '/gerenciamento/usuarios', auth: true },
]

const browser = await chromium.launch({ channel: 'chrome' })

// ---- login once, save storage state ----
let storageState = null
{
  const ctx = await browser.newContext({ locale: 'pt-BR' })
  const p = await ctx.newPage()
  await p.goto(`${BASE}/entrar`, { waitUntil: 'domcontentloaded' })
  await p.fill('#email', 'admin@teste.local')
  await p.fill('#password', 'teste12345')
  await p.click('button.button.red:has-text("Entrar")')
  await p.waitForTimeout(4000)
  console.log('[login] url final:', p.url())
  storageState = await ctx.storageState()
  await ctx.close()
}

const resultados = []
const consoleLog = [] // { page, width, kind, text }

for (const w of WIDTHS) {
  for (const pg of PAGES) {
    const ctx = await browser.newContext({
      locale: 'pt-BR',
      viewport: { width: w.width, height: w.height },
      ...(pg.auth ? { storageState } : {}),
    })
    const page = await ctx.newPage()
    const tag = `${pg.name}@${w.name}`

    page.on('console', m => {
      if (m.type() === 'error' || m.type() === 'warning') {
        consoleLog.push({ page: tag, type: m.type(), text: m.text().slice(0, 300) })
      }
    })
    page.on('pageerror', e => consoleLog.push({ page: tag, type: 'pageerror', text: e.message.slice(0, 300) }))
    page.on('response', r => {
      if (r.status() >= 400) consoleLog.push({ page: tag, type: `http${r.status()}`, text: `${r.request().method()} ${r.url().slice(0, 200)}` })
    })

    let status = 0
    try {
      const resp = await page.goto(BASE + pg.path, { waitUntil: 'domcontentloaded', timeout: 30000 })
      status = resp ? resp.status() : 0
      await page.waitForTimeout(2500)
    } catch (e) {
      consoleLog.push({ page: tag, type: 'nav-error', text: e.message.slice(0, 200) })
    }

    const info = await page.evaluate(() => {
      const win = window.innerWidth
      const scroll = document.documentElement.scrollWidth
      const over = []
      const all = document.querySelectorAll('body *')
      for (const el of all) {
        const r = el.getBoundingClientRect()
        if (r.width === 0 && r.height === 0) continue
        if (r.right > win + 1) {
          // ignore descendants if parent already wider? no, collect all, sort later
          const cls = typeof el.className === 'string' ? el.className : ''
          over.push({
            tag: el.tagName.toLowerCase(),
            cls: cls.slice(0, 80),
            id: el.id || '',
            right: Math.round(r.right),
            width: Math.round(r.width),
            depth: (() => { let d = 0, n = el; while (n.parentElement) { d++; n = n.parentElement } return d })(),
          })
        }
      }
      over.sort((a, b) => b.right - a.right)
      // shallowest of the widest offenders
      const top = over.slice(0, 40).sort((a, b) => a.depth - b.depth).slice(0, 5)
      return {
        win, scroll,
        hscroll: scroll > win + 1,
        bodyScroll: document.body.scrollWidth,
        url: location.pathname,
        title: document.title,
        offenders: top,
      }
    })

    resultados.push({ tag, status, ...info })

    const file = `${DIR}/${pg.name}-${w.name}.png`
    try { await page.screenshot({ path: file, fullPage: true }) } catch (e) { consoleLog.push({ page: tag, type: 'shot-error', text: e.message.slice(0, 120) }) }

    console.log(`${tag} status=${status} scroll=${info.scroll} win=${info.win} hscroll=${info.hscroll}`)
    if (info.offenders.length) console.log('   offenders:', JSON.stringify(info.offenders))
    await ctx.close()
  }
}

await browser.close()

fs.writeFileSync('screenshots/agente-responsivo/_console.json', JSON.stringify(consoleLog, null, 1))
fs.writeFileSync('screenshots/agente-responsivo/_resultados.json', JSON.stringify(resultados, null, 1))

console.log('\n===== CONSOLE =====')
for (const c of consoleLog) console.log(`[${c.page}][${c.type}] ${c.text}`)
