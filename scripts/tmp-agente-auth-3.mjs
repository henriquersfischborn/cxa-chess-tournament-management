import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ locale: 'pt-BR' })
const page = await ctx.newPage()
page.on('console', m => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 250)) })
page.on('pageerror', e => console.log('[pageerror]', e.message.slice(0, 250)))
page.on('response', r => { if (r.status() >= 400) console.log('[http]', r.status(), r.request().method(), r.url()) })

// ---------- 7. CADASTRO ----------
console.log('=== 7. /cadastro ===')
await page.goto(BASE + '/cadastro', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
console.log('url:', page.url())
const inputs = await page.locator('input, select').evaluateAll(els => els.map(e => ({ id: e.id || null, name: e.name || null, type: e.type, ph: e.placeholder || null })))
console.log('campos:', JSON.stringify(inputs))
const txtCad = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
console.log('texto tela:', txtCad.slice(0, 400))
await page.screenshot({ path: 'screenshots/agente-auth/07a-cadastro-tela.png' })

// 7a: tudo vazio
console.log('\n-- 7a. submit vazio --')
const btnCad = page.locator('button:has-text("Cadastrar"), button[type="submit"], button.button.red').first()
const btnTxt = await btnCad.innerText().catch(() => '')
console.log('botao:', btnTxt)
await btnCad.click({ timeout: 5000 }).catch(e => console.log('  clique falhou:', e.message.split('\n')[0].slice(0, 150)))
await page.waitForTimeout(2500)
console.log('avisos vazios:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400))
await page.screenshot({ path: 'screenshots/agente-auth/07a-cadastro-vazio.png' })

// 7b: senhas diferentes + email invalido
console.log('\n-- 7b. email invalido + senhas diferentes --')
await page.goto(BASE + '/cadastro', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
async function preenche(idGuess, valor) {
  const el = page.locator(`#${idGuess}`)
  if (await el.count()) { await el.fill(valor); return idGuess }
  return null
}
const preenchidos = []
for (const [k, v] of [['name', 'Teste Agente Auth'], ['email', 'email-invalido'], ['password', 'senha12345'], ['confirmPassword', 'outrasenha99'], ['cpf', '12345678901'], ['telefone', '48999999999']]) {
  const ok = await preenche(k, v)
  if (ok) preenchidos.push(k)
}
console.log('preenchidos:', preenchidos.join(','))
// fallback: preenche por tipo se ids nao baterem
const todosInputs = await page.locator('input').count()
for (let i = 0; i < todosInputs; i++) {
  const el = page.locator('input').nth(i)
  const info = await el.evaluate(e => ({ id: e.id, type: e.type, val: e.value }))
  if (!info.val && info.type !== 'submit' && info.type !== 'checkbox') {
    const v = info.type === 'email' ? 'email-invalido' : info.type === 'password' ? 'senha12345' : 'Teste Agente Auth'
    await el.fill(v).catch(() => {})
    console.log('  fallback preencheu', info.id || info.type, '=', v)
  }
}
await btnCad.click({ timeout: 5000 }).catch(e => console.log('  clique falhou:', e.message.split('\n')[0].slice(0, 150)))
await page.waitForTimeout(3000)
console.log('url apos:', page.url())
console.log('texto apos:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 600))
await page.screenshot({ path: 'screenshots/agente-auth/07b-cadastro-invalido.png' })

// ---------- 8. ESQUECI MINHA SENHA ----------
console.log('\n=== 8. /esqueci-minha-senha ===')
await page.goto(BASE + '/esqueci-minha-senha', { waitUntil: 'networkidle' })
await page.waitForTimeout(1500)
console.log('url:', page.url())
const txtEsq = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
console.log('texto tela:', txtEsq.slice(0, 300))
await page.screenshot({ path: 'screenshots/agente-auth/08a-esqueci-tela.png' })
const emailInput = page.locator('#email, input[type="email"]').first()
if (await emailInput.count()) {
  await emailInput.fill('email-invalido')
  const btn = page.locator('button[type="submit"], button.button.red').first()
  await btn.click({ timeout: 5000 }).catch(e => console.log('  clique falhou:', e.message.split('\n')[0].slice(0, 150)))
  await page.waitForTimeout(3000)
  console.log('url apos:', page.url())
  console.log('texto apos:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 400))
  await page.screenshot({ path: 'screenshots/agente-auth/08b-esqueci-invalido.png' })
}

// ---------- 10. 404 ----------
console.log('\n=== 10. /nao-existe ===')
await page.goto(BASE + '/nao-existe', { waitUntil: 'networkidle' })
await page.waitForTimeout(2000)
console.log('url:', page.url())
const txt404 = (await page.locator('body').innerText()).replace(/\n+/g, ' | ')
console.log('texto:', txt404.slice(0, 300))
console.log('tem "Página não encontrada"?', /Página não encontrada/i.test(txt404))
const est404 = await page.evaluate(() => {
  const b = getComputedStyle(document.body)
  const nav = document.querySelector('nav, header')
  return { bodyFont: b.fontFamily.slice(0, 40), navBg: nav ? getComputedStyle(nav).backgroundColor : 'sem nav' }
})
console.log('estilo:', JSON.stringify(est404))
await page.screenshot({ path: 'screenshots/agente-auth/10-404.png' })

// ---------- 10b. 404 em rota de gerenciamento ----------
console.log('\n=== 10b. /gerenciamento/nao-existe ===')
await page.goto(BASE + '/gerenciamento/nao-existe', { waitUntil: 'networkidle' })
await page.waitForTimeout(2000)
console.log('url:', page.url())
console.log('texto:', (await page.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 300))

await browser.close()
