import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const OUT = 'screenshots/agente-inscricao'
const log = (...a) => console.log(...a)
const SLUG = 'Torneio~Repro~1798221669389'

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
const httpErrors = []
page.on('pageerror', e => log('[pageerror]', e.message.slice(0, 200)))
page.on('response', r => { if (r.status() >= 400) { httpErrors.push(`${r.status()} ${r.request().method()} ${r.url()}`); log('[http]', r.status(), r.url()) } })

// login
await page.goto(BASE + '/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1000)
await page.locator('input[type="email"], #email').first().fill('admin@teste.local')
await page.locator('input[type="password"], #senha').first().fill('teste12345')
await page.locator('.button.red:has-text("Entrar")').first().click()
await page.waitForTimeout(3500)

// ---------- 4a. ENVIO VAZIO ----------
log('\n=== 4a. Envio com formulario vazio ===')
await page.goto(`${BASE}/torneios-abertos/${SLUG}`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
log('url:', page.url())
log('aviso fixo na tela:', await page.locator('#l2 p.error').first().innerText().catch(() => '(nenhum)'))
const finalBtn = page.locator('#final-button button[type="submit"]')
log('wrapper disableDiv:', await page.locator('#final-button').getAttribute('class'))
log('pointer-events do wrapper:', await page.locator('#final-button').evaluate(el => getComputedStyle(el).pointerEvents))
log('submit disabled attr:', await finalBtn.isDisabled())
// tenta clicar
await finalBtn.click({ force: true, timeout: 5000 }).catch(e => log('clique forcado falhou:', e.message.slice(0, 80)))
await page.waitForTimeout(1500)
log('mensagens .error apos clique:', JSON.stringify(await page.locator('form p.error').evaluateAll(e => e.map(x => x.innerText))))
log('url apos clique:', page.url())
await page.screenshot({ path: `${OUT}/08-envio-vazio.png`, fullPage: true })

// ---------- 4b. ID FIDE INVALIDO ----------
log('\n=== 4b. ID FIDE invalido (1) ===')
const fide = page.locator('#form-fide')
await fide.fill('1')
await page.locator('#form-cbx').click() // blur
await page.waitForTimeout(1200)
log('erro FIDE:', JSON.stringify(await page.locator('#form-fide').evaluate(el => el.parentElement?.querySelector('p.error')?.innerText ?? '(nenhum)')))
log('obs FIDE:', JSON.stringify(await page.locator('#form-fide').evaluate(el => el.parentElement?.querySelector('p.obs')?.innerText ?? '(nenhum)')))
log('bloqueio:', await page.locator('form p.error').evaluateAll(e => e.map(x => x.innerText)))
await page.screenshot({ path: `${OUT}/09-fide-invalido.png`, fullPage: true })

// ---------- 4c. ID CBX invalido / inexistente ----------
log('\n=== 4c. ID CBX inexistente (999999) ===')
await page.locator('#form-fide').fill('')
await page.locator('#form-cbx').fill('999999')
await page.locator('#form-fide').click()
await page.waitForTimeout(15000)
log('erro CBX:', JSON.stringify(await page.locator('#form-cbx').evaluate(el => el.parentElement?.querySelector('p.error')?.innerText ?? '(nenhum)')))
log('aviso CBX:', JSON.stringify(await page.locator('#form-cbx').evaluate(el => el.parentElement?.querySelector('p.obs')?.innerText ?? '(nenhum)')))
log('Carregando visivel:', await page.locator('text=Carregando...').isVisible().catch(() => false))
await page.screenshot({ path: `${OUT}/10-cbx-inexistente.png`, fullPage: true })

// ---------- 4d. SEM IDs: categoria e preco ----------
log('\n=== 4d. Sem IDs: categoria + preco ===')
await page.goto(`${BASE}/torneios-abertos/${SLUG}`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2000)
await page.locator('#nao-possui-ids').check()
await page.waitForTimeout(500)
log('campos FIDE/CBX somem:', (await page.locator('#form-fide').count()) === 0)
await page.locator('#nome').fill('Teste Agente')
await page.locator('#cidade').fill('Araranguá')
const dateInput = page.locator('#borndate-container input, input[name="borndate"], input[placeholder*="dd"], #borndate').first()
log('input data encontrado:', await dateInput.count())
const dateSel = await page.locator('input').evaluateAll(els => els.map(e => ({ id: e.id, name: e.name, ph: e.placeholder, maxl: e.maxLength })).filter(x => /date|born|nasc|data/i.test(x.id + x.name + x.ph)))
log('candidatos de data:', JSON.stringify(dateSel))
await page.screenshot({ path: `${OUT}/11-sem-ids-preenchido.png`, fullPage: true })

log('\n=== minhas-inscricoes (logado) ===')
await page.goto(BASE + '/minhas-inscricoes', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)
log('url:', page.url())
log('body:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400))
await page.screenshot({ path: `${OUT}/12-minhas-inscricoes-logado.png`, fullPage: true })

log('\n=== HTTP >=400 ===')
log(httpErrors.length ? httpErrors.join('\n') : 'nenhum')
await browser.close()
