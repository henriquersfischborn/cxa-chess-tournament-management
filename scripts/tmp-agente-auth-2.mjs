import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const browser = await chromium.launch({ channel: 'chrome' })

// ============ SEM SESSAO (contexto novo) ============
async function semSessao(caminho, nome) {
  const ctx = await browser.newContext({ locale: 'pt-BR' })
  const page = await ctx.newPage()
  const erros = []
  page.on('console', m => { if (m.type() === 'error') erros.push(m.text().slice(0, 200)) })
  page.on('pageerror', e => erros.push('pageerror: ' + e.message.slice(0, 200)))
  page.on('response', r => { if (r.status() >= 400) console.log('  [http]', r.status(), r.request().method(), r.url()) })
  await page.goto(BASE + caminho, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2500)
  const txt = (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 260)
  console.log(`  url final: ${page.url()}`)
  console.log(`  texto: ${txt}`)
  const tem404 = /Página não encontrada|não encontrada|404/i.test(txt)
  const temErroPadrao = /Application error|Internal Server Error|Unhandled Runtime Error|digest/i.test(txt)
  console.log(`  404? ${tem404} | erroPadrao? ${temErroPadrao}`)
  console.log('  console:', erros.length ? erros.join(' || ').slice(0, 400) : '(nenhum)')
  await page.screenshot({ path: `screenshots/agente-auth/${nome}.png` })
  await ctx.close()
}

console.log('=== 5. /gerenciamento/torneios SEM SESSAO ===')
await semSessao('/gerenciamento/torneios', '05-gerenciamento-sem-sessao')

console.log('\n=== 6. /minhas-inscricoes SEM SESSAO ===')
await semSessao('/minhas-inscricoes', '06-minhas-inscricoes-sem-sessao')

// ============ LOGIN VALIDO + MENU + LOGOUT ============
console.log('\n=== 4. LOGIN VALIDO ===')
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
const erros = []
page.on('console', m => { if (m.type() === 'error') erros.push(m.text().slice(0, 200)) })
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 200)))
page.on('response', r => { if (r.status() >= 400) console.log('  [http]', r.status(), r.request().method(), r.url()) })
await page.goto(BASE + '/entrar', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(800)
await page.fill('#email', 'admin@teste.local')
await page.fill('#password', 'teste12345')
await page.click('button.button.red:has-text("Entrar")')
await page.waitForTimeout(4000)
console.log('url pos-login:', page.url())
const txtLogado = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
console.log('texto:', txtLogado.slice(0, 350))
console.log('tem "Gerenciamento"?', txtLogado.includes('Gerenciamento'))
console.log('tem "Sair"?', txtLogado.includes('Sair'))
await page.screenshot({ path: 'screenshots/agente-auth/04-pos-login.png' })

console.log('\n--- 4b. acessa /gerenciamento/torneios COM sessao ---')
await page.goto(BASE + '/gerenciamento/torneios', { waitUntil: 'networkidle' })
await page.waitForTimeout(2000)
console.log('url:', page.url())
console.log('texto:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 300))
await page.screenshot({ path: 'screenshots/agente-auth/04b-gerenciamento-com-sessao.png' })

console.log('\n=== 9. LOGOUT ===')
// procura o botao/link Sair
const sairCandidatos = await page.locator('a, button').evaluateAll(els =>
  els.filter(e => /sair|logout/i.test(e.textContent || '')).map(e => ({ tag: e.tagName, txt: (e.textContent || '').trim().slice(0, 30), pe: getComputedStyle(e).pointerEvents, vis: e.offsetParent !== null })))
console.log('candidatos Sair:', JSON.stringify(sairCandidatos))
let clicou = false
const alvo = page.locator('a:has-text("Sair"), button:has-text("Sair")').first()
if (await alvo.count() > 0) {
  try {
    await alvo.click({ timeout: 5000 })
    clicou = true
  } catch (e) { console.log('  clique falhou:', e.message.split('\n')[0].slice(0, 200)) }
}
console.log('clicou:', clicou)
await page.waitForTimeout(4000)
console.log('url apos logout:', page.url())
const txtLogout = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
console.log('texto:', txtLogout.slice(0, 250))
const est = await page.evaluate(() => {
  const b = getComputedStyle(document.body)
  const nav = document.querySelector('nav, header')
  return { bodyFont: b.fontFamily.slice(0, 40), navBg: nav ? getComputedStyle(nav).backgroundColor : 'sem nav' }
})
console.log('estilo pos-logout:', JSON.stringify(est))
await page.screenshot({ path: 'screenshots/agente-auth/09-pos-logout.png' })

console.log('\nconsole.errors:', erros.length ? erros.join(' || ').slice(0, 500) : '(nenhum)')
await browser.close()
