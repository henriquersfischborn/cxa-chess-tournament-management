// Temporário: valida a correção do fluxo de adicionar torneio.
import { chromium } from 'playwright'

const BASE = 'http://localhost:3100'
const browser = await chromium.launch({ channel: 'chrome' })

async function novaSessao() {
    const context = await browser.newContext({ locale: 'pt-BR' })
    const page = await context.newPage()

    await page.goto(`${BASE}/entrar`, { waitUntil: 'domcontentloaded' })
    await page.fill('#email', 'admin@teste.local')
    await page.fill('#password', 'teste12345')
    await page.click('button.button.red:has-text("Entrar")')
    await page.waitForTimeout(3500)

    return { context, page }
}

async function preencher(page, titulo, opcoes = {}) {
    await page.goto(`${BASE}/gerenciamento/torneios/adicionar-torneio`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1200)

    await page.fill('input[name=title]', titulo)
    await page.selectOption('#timeAnalog', { index: 1 })
    await page.selectOption('#timeDigital', { index: 1 })
    await page.fill('input[name=local]', 'Sede do clube')

    const datas = page.locator('input[name=borndate]')
    await datas.nth(0).click()
    await datas.nth(0).type(opcoes.dataEvento || '01062027', { delay: 25 })
    await datas.nth(0).blur()
    await datas.nth(1).click()
    await datas.nth(1).type(opcoes.dataInscri || '25052027', { delay: 25 })
    await datas.nth(1).blur()

    if (opcoes.semDivisao) return

    await page.fill('#input-division', 'Absoluto')
    await page.click('button:has-text("Adicionar divisão")')
    await page.waitForTimeout(400)

    if (opcoes.semCategoria) return

    await page.fill('#valueCategorie', '5000')
    await page.selectOption('#subCategorie', '19')
    await page.click('button:has-text("Adicionar categoria")')
    await page.waitForTimeout(900)
}

async function textoDaTela(page) {
    const corpo = await page.locator('#content, #not-found').first().innerText().catch(() => '')
    return corpo.replace(/\n+/g, ' | ').slice(0, 300)
}

// ---------- 1. caminho feliz ----------
{
    const { context, page } = await novaSessao()
    await preencher(page, `Torneio OK ${Date.now()}`)
    await page.click('button:has-text("Adicionar torneio")')
    await page.waitForTimeout(12000)
    console.log('\n[1] caminho feliz')
    console.log('    url:', page.url())
    console.log('    h1 :', await page.locator('h1').first().innerText().catch(() => '-'))
    await context.close()
}

// ---------- 2. título repetido ----------
{
    const { context, page } = await novaSessao()
    await page.goto(`${BASE}/gerenciamento/torneios`, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1500)
    const existente = await page.locator('.tournment .title h2').first().innerText()

    await preencher(page, existente)
    await page.click('button:has-text("Adicionar torneio")')
    await page.waitForTimeout(8000)
    console.log('\n[2] título repetido:', JSON.stringify(existente))
    console.log('    url:', page.url())
    console.log('    h1 :', await page.locator('h1').first().innerText().catch(() => '-'))
    console.log('    tela:', await textoDaTela(page))
    await page.screenshot({ path: 'screenshots/tmp-verif-titulo-repetido.png', fullPage: false })
    await context.close()
}

// ---------- 3. POST da action falha (transporte) ----------
{
    const { context, page } = await novaSessao()
    await preencher(page, `Torneio transporte ${Date.now()}`)

    await page.route('**/gerenciamento/torneios/adicionar-torneio', async (route, request) => {
        if (request.method() === 'POST') {
            await route.fulfill({ status: 404, contentType: 'text/plain', body: 'Server Action "x" was not found on the server.' })
            return
        }
        await route.continue()
    })

    await page.click('button:has-text("Adicionar torneio")')
    await page.waitForTimeout(6000)
    console.log('\n[3] falha de transporte na action')
    console.log('    url:', page.url())
    console.log('    h1 :', await page.locator('h1').first().innerText().catch(() => '-'))
    console.log('    tela:', await textoDaTela(page))
    await page.screenshot({ path: 'screenshots/tmp-verif-transporte.png', fullPage: false })
    await context.close()
}

// ---------- 4. divisão sem categoria ----------
{
    const { context, page } = await novaSessao()
    await preencher(page, `Torneio sem categoria ${Date.now()}`, { semCategoria: true })
    await page.click('button:has-text("Adicionar torneio")').catch(() => console.log('    (botão bloqueado pelo formulário)'))
    await page.waitForTimeout(4000)
    console.log('\n[4] divisão sem categoria')
    console.log('    url:', page.url())
    console.log('    tela:', await textoDaTela(page))
    await context.close()
}

await browser.close()
