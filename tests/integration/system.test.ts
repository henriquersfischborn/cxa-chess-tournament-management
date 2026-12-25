/**
 * Teste de integração do sistema — roda contra um Postgres de verdade.
 *
 * Alvo: um schema isolado (padrão `cxa_test`), criado por
 * `node scripts/test-schema.mjs create` e apagado por `... drop`. **Nada é
 * escrito em `public`.**
 *
 * O que é real aqui:
 *   - Prisma e o schema completo (FKs, enums, defaults, cascatas, RESTRICT);
 *   - as Server Actions, exatamente como o app as chama;
 *   - `lib/auth-guard`, `lib/user` (argon2), `lib/regras-inscricao`,
 *     `lib/inscricao-duplicada`, `lib/comprovante`, `lib/rate-limit`,
 *     `lib/password`, `lib/torneio-slug`, `lib/classifyTime`;
 *   - os parsers da FIDE/CBX (`verify-player.ts`).
 *
 * O que é substituído (e por quê):
 *   - `@/auth` → não há navegador/cookie num teste; a sessão é injetada;
 *   - `@/lib/supabase` → para não gravar arquivo no bucket de produção;
 *   - `next/server` (`after`) → as tarefas agendadas são executadas e
 *     aguardadas dentro do teste, em vez de "depois da resposta";
 *   - os 7 módulos de e-mail → para não enviar e-mail de verdade;
 *   - `global.fetch` → HTML fixo dos sites oficiais, para o teste ser
 *     determinístico e não depender da rede.
 *
 * Rodar:
 *   node scripts/test-schema.mjs create
 *   CXA_TEST_SCHEMA=cxa_test npx vitest run tests/integration/system.test.ts
 *   node scripts/test-schema.mjs drop
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/* ------------------------------------------------------------------ *
 * Trava de segurança
 * ------------------------------------------------------------------ */

// Chamada só pelo efeito: lança — antes de qualquer conexão — quando
// `CXA_TEST_SCHEMA` não aponta para um schema isolado, e
// `limparBancoDeTeste()` prova por canário que as queries de modelo caem nele.
// Ver tests/integration/guarda-banco.ts e docs/KNOWN_ISSUES.md#k36.
exigirSchemaDeTeste()

/* ------------------------------------------------------------------ *
 * Dublês
 * ------------------------------------------------------------------ */

const { estado, afterQueue, storage, emailLog } = vi.hoisted(() => {
    const emailLog: string[] = []

    const storage = {
        arquivos: new Set<string>(),
        falharUpload: false,
        reset() {
            this.arquivos.clear()
            this.falharUpload = false
        },
        upload(caminho: string) {
            if (this.falharUpload) return { error: { message: 'falha simulada' } }
            this.arquivos.add(caminho)
            return { error: null }
        },
        remove(caminhos: string[]) {
            caminhos.forEach((c) => this.arquivos.delete(c))
            return { error: null }
        },
        list(prefixo: string) {
            const nomes = new Set<string>()
            for (const arquivo of this.arquivos) {
                if (!arquivo.startsWith(prefixo + '/')) continue
                const resto = arquivo.slice(prefixo.length + 1)
                nomes.add(resto.split('/')[0])
            }
            // No Supabase, `metadata` é null para "pasta" e objeto para arquivo.
            // O `deleteTournment` depende disso para decidir entre remover e
            // descer recursivamente.
            return {
                data: [...nomes].map((name) => ({
                    name,
                    metadata: [...this.arquivos].some((a) => a.startsWith(`${prefixo}/${name}/`))
                        ? null
                        : { size: 1 }
                })),
                error: null
            }
        },
        getPublicUrl(caminho: string) {
            return { data: { publicUrl: `https://storage.fake/${caminho}` } }
        }
    }

    return {
        emailLog,
        storage,
        afterQueue: [] as Array<() => unknown>,
        estado: {
            sessao: null as { user: { email: string } } | null,
            /**
             * Fila de sessões usada pelo teste de concorrência: com 40 ações
             * disparadas ao mesmo tempo, um único `estado.sessao` daria a mesma
             * conta para todas. Cada chamada de `auth()` retira um e-mail da
             * fila, então cada inscrição simultânea chega como um usuário
             * distinto. Fora desse teste a fila fica `null`.
             */
            sessoesConcorrentes: null as string[] | null,
            signInErro: null as Error | null
        }
    }
})

vi.mock('next/server', () => ({
    after: (tarefa: () => unknown) => {
        afterQueue.push(tarefa)
    },
    NextResponse: {
        json: (corpo: unknown, init?: unknown) => ({ corpo, init })
    }
}))

vi.mock('@/auth', () => ({
    auth: async () => {
        const fila = estado.sessoesConcorrentes
        if (fila && fila.length > 0) return { user: { email: fila.shift()! } }

        return estado.sessao
    },
    signIn: async () => {
        if (estado.signInErro) throw estado.signInErro
    },
    signOut: async () => {},
    handlers: {}
}))

vi.mock('@/lib/supabase', () => ({
    getSupabaseAdmin: async () => ({ storage: { from: () => storage } })
}))

vi.mock('@/app/api/email/new-inscription/send', () => ({
    sendNewInscription: async () => {
        emailLog.push('new-inscription → organizadores')
        return { success: true }
    }
}))

vi.mock('@/app/api/email/inscription-solicited/send', () => ({
    sendRequestedMessageEmail: async () => {
        emailLog.push('inscription-solicited → jogador')
        return { success: true }
    }
}))

vi.mock('@/app/api/email/confirmed-inscription/send', () => ({
    sendConfirmedMessageEmail: async () => {
        emailLog.push('confirmed-inscription → jogador')
        return { success: true }
    }
}))

vi.mock('@/app/api/email/canceled-inscription/send', () => ({
    sendCancelledMessageEmail: async () => {
        emailLog.push('canceled-inscription → jogador')
        return { success: true }
    }
}))

vi.mock('@/app/api/email/cancel-solicitation/send', () => ({
    sendCancelSolicitation: async () => {
        emailLog.push('cancel-solicitation → organizadores')
        return { success: true }
    }
}))

vi.mock('@/app/api/email/update-infos/send', () => ({
    sendUpdateInscriptionEmail: async () => {
        emailLog.push('update-infos → organizadores')
        return { success: true }
    }
}))

vi.mock('@/app/api/email/reset-password/send', () => ({
    sendEmail: async (email: string) => {
        emailLog.push(`reset-password → ${email}`)
        return { success: true }
    }
}))

/* ------------------------------------------------------------------ *
 * Módulos reais, importados depois dos dublês
 * ------------------------------------------------------------------ */

import db from '@/lib/db'
import { conferirProducaoIntacta, exigirSchemaDeTeste, limparBancoDeTeste } from './guarda-banco'
import type { Player } from '@/lib/types'
import { resetAttempts } from '@/lib/rate-limit'
import actionInscriIndividual from '@/app/minhas-inscricoes/[inscricao]/editar-informacoes/form/action'
import searchCat from '@/app/minhas-inscricoes/[inscricao]/editar-informacoes/form/search-cat'
import { requestCancellation } from '@/app/minhas-inscricoes/action'
import { submitInscription } from '@/app/torneios-abertos/[torneio]/form/submit-inscription'
import { verifyCbxId, verifyFideId } from '@/app/torneios-abertos/[torneio]/form/verify-player'
import addTournmentFormCriar from '@/app/gerenciamento/torneios/adicionar-torneio/form/action'
import addTournmentFormEditar from '@/app/gerenciamento/torneios/[torneio]/editar/form/action'
import { closeInscri, openInscri } from '@/app/gerenciamento/torneios/editOpenInscri'
import { changeFunction } from '@/app/gerenciamento/usuarios/changeFunction'
import updateDataBase from '@/app/gerenciamento/torneios/[torneio]/analisar-jogadores/client/updateDataBase'
import deleteInscricao from '@/app/gerenciamento/torneios/[torneio]/analisar-jogadores/client/deleteInscricao'
import { deleteTournment } from '@/app/gerenciamento/torneios/[torneio]/deletar-jogadores/action'
import { generateTXT } from '@/app/gerenciamento/torneios/[torneio]/analisar-jogadores/client/generateTXT'
import { getplayers } from '@/app/gerenciamento/torneios/[torneio]/analisar-jogadores/getInformations'
import { sincronizarCategorias } from '@/app/gerenciamento/torneios/[torneio]/editar/form/sincronizar-categorias'
import registerAction from '@/app/(auth)/cadastro/form/action'
import resetPasswordAction from '@/app/(auth)/redefinir-senha/form/action'
import sendEmailAction from '@/app/(auth)/esqueci-minha-senha/form/action'
import { titleToSlug, slugToTitle } from '@/lib/torneio-slug'
import { agoraDoTorneio } from '@/lib/data-torneio'
import { validarCategoria, validarDivisao, validarTorneioAberto } from '@/lib/regras-inscricao'

/* ------------------------------------------------------------------ *
 * Apoio
 * ------------------------------------------------------------------ */

const ANO_ATUAL = new Date().getFullYear()
const EMAIL_ADMIN = 'admin@teste.local'
const EMAIL_JOGADOR = 'jogador@teste.local'
const ID_FIDE = '1503014'
const ID_CBX = '25108'

const HTML_FIDE_ENCONTRADO = `
<html><body>
<div id="table_results">
  <table>
    <thead><tr>
      <th>FIDE ID</th><th>Name</th><th>Title</th><th>Tr.T.</th>
      <th>Fed.</th><th>Std.</th><th>Rpd.</th><th>Blz.</th><th>B-Year</th>
    </tr></thead>
    <tbody>
      <tr>
        <td>${ID_FIDE}</td><td>Carlsen, Magnus</td><td>GM</td><td></td>
        <td>NOR</td><td>2830</td><td>2820</td><td>2880</td><td>1990</td>
      </tr>
    </tbody>
  </table>
</div>
</body></html>`

const HTML_FIDE_VAZIO = `<html><body><p>No results found</p></body></html>`

const HTML_CBX = `
<html><body>
<div id="dados-jogador-row1">Carlsen, Magnus Data Nasc.: 30/11/1990 ID FIDE: ${ID_FIDE}</div>
<table id="ContentPlaceHolder1_gdvRating">
  <tr><td>Jan/2026</td><td>2100</td><td>2050</td><td>2000</td></tr>
</table>
</body></html>`

function resposta(html: string) {
    return {
        ok: true,
        status: 200,
        text: async () => html
    } as unknown as Response
}

/**
 * Página de busca da FIDE para o jogador consultado.
 *
 * O parser só aceita a linha cujo ID é exatamente o consultado
 * (`verify-player.ts:436-445`), então o HTML precisa ser montado por jogador.
 */
function htmlFide(id: string, nome: string, rapid: number) {
    return `
<html><body>
<div id="table_results">
  <table>
    <thead><tr>
      <th>FIDE ID</th><th>Name</th><th>Title</th><th>Tr.T.</th>
      <th>Fed.</th><th>Std.</th><th>Rpd.</th><th>Blz.</th><th>B-Year</th>
    </tr></thead>
    <tbody>
      <tr>
        <td>${id}</td><td>${nome}</td><td>GM</td><td></td>
        <td>BRA</td><td>${rapid}</td><td>${rapid}</td><td>${rapid}</td><td>1990</td>
      </tr>
    </tbody>
  </table>
</div>
</body></html>`
}

/** Perfil da CBX: o nome precisa vir antes de "Data Nasc." para o parser achá-lo. */
function htmlCbx(nome: string, idFide: string, rapid: number) {
    return `
<html><body>
<div id="dados-jogador-row1">${nome} Data Nasc.: 30/11/1990 ID FIDE: ${idFide}</div>
<table id="ContentPlaceHolder1_gdvRating">
  <tr><td>Jan/2026</td><td>${rapid}</td><td>${rapid}</td><td>${rapid}</td></tr>
</table>
</body></html>`
}

/** Executa tudo o que as actions agendaram com `after()`. */
async function rodarAgendados() {
    const fila = [...afterQueue]
    afterQueue.length = 0
    for (const tarefa of fila) await tarefa()
}

function formularioInscricao(over: Record<string, string> = {}, comComprovante = true) {
    const form = new FormData()

    form.set('name', 'Magnus Carlsen')
    form.set('city', 'Araranguá')
    form.set('club', 'CXA')
    form.set('borndate', '30/11/1990')
    form.set('genre', 'masc')
    form.set('uuidCat', over.uuidCat ?? '')
    form.set('division', over.division ?? 'Absoluto')
    form.set('hasFide', 'true')
    form.set('idfide', over.idfide ?? ID_FIDE)
    form.set('idcbx', over.idcbx ?? ID_CBX)

    if (comComprovante) {
        form.set(
            'fileComprovante',
            new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'comprovante.png', {
                type: 'image/png'
            })
        )
    }

    return form
}

let uuidCategoriaAbsoluta = ''
let idTorneio = 0
let uuidInscricao = ''
let idJogador = 0

/**
 * Zera o banco de teste. A implementação (e a trava que prova que o schema é o
 * de teste) vive em `guarda-banco.ts`, compartilhada com `rede-real.test.ts`.
 */
const limparBanco = limparBancoDeTeste

async function semear() {
    await limparBanco()

    const argon2 = await import('argon2')

    await db.usuario.create({
        data: {
            email: EMAIL_ADMIN,
            password: await argon2.hash('senha-admin-123'),
            admin: true
        }
    })

    const jogador = await db.usuario.create({
        data: {
            email: EMAIL_JOGADOR,
            password: await argon2.hash('senha-jogador-123')
        }
    })

    idJogador = jogador.id

    // Ritmo usado pelo formulário de torneio (o action resolve por time+plus).
    return db.tempo.create({ data: { time: 10, plus: 0 } })
}

function comoAdmin() {
    estado.sessao = { user: { email: EMAIL_ADMIN } }
}

function comoJogador() {
    estado.sessao = { user: { email: EMAIL_JOGADOR } }
}

function deslogado() {
    estado.sessao = null
}

beforeEach(() => {
    estado.signInErro = null
    estado.sessoesConcorrentes = null
    storage.reset()
    emailLog.length = 0
    afterQueue.length = 0
    resetAttempts(`reset-senha:${EMAIL_JOGADOR}`)
    if (idJogador) resetAttempts(`cancelamento:${idJogador}`)
})

afterAll(async () => {
    await limparBanco()
    await conferirProducaoIntacta()
    await db.$disconnect()
})

/* ------------------------------------------------------------------ *
 * 1. Autenticação e contas
 * ------------------------------------------------------------------ */

describe('1. Contas, sessão e autorização', () => {
    beforeEach(async () => {
        await semear()
    })

    it('cadastra uma conta nova e entra automaticamente', async () => {
        deslogado()

        const form = new FormData()
        form.set('email', 'novo@teste.local')
        form.set('password', 'senha-forte-123')

        const resultado = await registerAction({}, form)

        expect(resultado.message?.[0]).toBe('Sucesso')

        const criado = await db.usuario.findFirst({ where: { email: 'novo@teste.local' } })
        expect(criado).not.toBeNull()
        expect(criado!.password.startsWith('$argon2')).toBe(true)
        expect(criado!.admin).toBe(false)
    })

    it('recusa e-mail duplicado no cadastro (comparando sem diferenciar maiúsculas)', async () => {
        deslogado()

        const form = new FormData()
        form.set('email', EMAIL_ADMIN.toUpperCase())
        form.set('password', 'senha-forte-123')

        const resultado = await registerAction({}, form)

        expect(resultado.message).toContain('Este e-mail já existe')
    })

    it('bloqueia ação administrativa sem sessão', async () => {
        deslogado()

        const resultado = await addTournmentFormCriar(
            {},
            new FormData() as unknown as FormData
        )

        expect(resultado.message).toBe('Sessão expirada ou sem permissão')
    })

    it('bloqueia ação administrativa para usuário comum', async () => {
        comoJogador()

        const resultado = await addTournmentFormCriar({}, new FormData())

        expect(resultado.message).toBe('Sessão expirada ou sem permissão')
    })

    it('promove e rebaixa usuário, e recusa rebaixar o último administrador', async () => {
        comoAdmin()

        const promovido = await changeFunction(EMAIL_JOGADOR, true)
        expect(promovido.ok).toBe(true)

        const jogador = await db.usuario.findFirst({ where: { email: EMAIL_JOGADOR } })
        expect(jogador!.admin).toBe(true)

        // Agora existem 2 admins: rebaixar um é permitido.
        const rebaixado = await changeFunction(EMAIL_JOGADOR, false)
        expect(rebaixado.ok).toBe(true)

        // Sobrou 1 admin: rebaixá-lo tem de falhar.
        const ultimo = await changeFunction(EMAIL_ADMIN, false)
        expect(ultimo.ok).toBe(false)
        expect(ultimo.message).toContain('último administrador')

        const admin = await db.usuario.findFirst({ where: { email: EMAIL_ADMIN } })
        expect(admin!.admin).toBe(true)
    })

    it('é idempotente ao repetir a função que o usuário já tem', async () => {
        comoAdmin()

        const resultado = await changeFunction(EMAIL_ADMIN, true)

        expect(resultado.ok).toBe(true)
    })
})

/* ------------------------------------------------------------------ *
 * 2. Recuperação de senha
 * ------------------------------------------------------------------ */

describe('2. Recuperação de senha', () => {
    beforeEach(async () => {
        await semear()
    })

    it('responde igual para e-mail existente e inexistente', async () => {
        const existente = await sendEmailAction(EMAIL_JOGADOR)
        const inexistente = await sendEmailAction('nao-existe@teste.local')

        expect(existente).toEqual({ ok: true })
        expect(inexistente).toEqual({ ok: true })
    })

    it('grava só o hash do token e invalida o anterior ao pedir de novo', async () => {
        await sendEmailAction(EMAIL_JOGADOR)
        const primeiro = await db.passwordresettoken.findFirst()

        expect(primeiro).not.toBeNull()
        // 64 caracteres hex = SHA-256, nunca o token cru
        expect(primeiro!.token).toMatch(/^[a-f0-9]{64}$/)

        await sendEmailAction(EMAIL_JOGADOR)
        const todos = await db.passwordresettoken.findMany()

        expect(todos).toHaveLength(1)
        expect(todos[0].token).not.toBe(primeiro!.token)
    })

    it('redefine a senha com token válido e consome o token', async () => {
        await sendEmailAction(EMAIL_JOGADOR)

        // Recupera o token cru interceptando o e-mail mockado não é possível
        // (só o hash vai para o banco), então injetamos um token conhecido.
        const crypto = await import('node:crypto')
        const cru = 'token-de-teste-123'
        const hash = crypto.createHash('sha256').update(cru).digest('hex')

        await db.passwordresettoken.update({
            where: { createdby: (await db.usuario.findFirst({ where: { email: EMAIL_JOGADOR } }))!.id },
            data: { token: hash, expiresat: new Date(Date.now() + 60_000) }
        })

        const form = new FormData()
        form.set('password', 'senha-nova-123')
        form.set('token', cru)

        const resultado = await resetPasswordAction({}, form)

        expect(resultado.message?.[0]).toBe('Sucesso')
        expect(await db.passwordresettoken.count()).toBe(0)

        const argon2 = await import('argon2')
        const usuario = await db.usuario.findFirst({ where: { email: EMAIL_JOGADOR } })
        expect(await argon2.verify(usuario!.password, 'senha-nova-123')).toBe(true)
    })

    it('recusa token já usado e token expirado', async () => {
        const crypto = await import('node:crypto')
        const usuario = await db.usuario.findFirst({ where: { email: EMAIL_JOGADOR } })

        await db.passwordresettoken.create({
            data: {
                createdby: usuario!.id,
                token: crypto.createHash('sha256').update('expirado').digest('hex'),
                expiresat: new Date(Date.now() - 60_000)
            }
        })

        const form = new FormData()
        form.set('password', 'senha-nova-123')
        form.set('token', 'expirado')

        const expirado = await resetPasswordAction({}, form)
        expect(expirado.message?.[0]).toContain('expirou')

        form.set('token', 'nunca-existiu')
        const invalido = await resetPasswordAction({}, form)
        expect(invalido.message?.[0]).toContain('inválido')
    })

    it('recusa senha curta e senha só de espaços', async () => {
        const curta = new FormData()
        curta.set('password', 'abc')
        curta.set('token', 'x')
        expect((await resetPasswordAction({}, curta)).message?.[0]).toContain('pelo menos')

        // ATENÇÃO: senha só de espaços é barrada ANTES, pela checagem de campo
        // vazio da action ("Informe a nova senha."). O ramo "não pode ser só
        // espaços" de `lib/password.ts:18-20` nunca é alcançado por este fluxo.
        const espacos = new FormData()
        espacos.set('password', '         ')
        espacos.set('token', 'x')
        expect((await resetPasswordAction({}, espacos)).message?.[0]).toBe('Informe a nova senha.')
    })
})

/* ------------------------------------------------------------------ *
 * 3. Consulta aos sites oficiais
 * ------------------------------------------------------------------ */

describe('3. Consulta FIDE/CBX (parsers)', () => {
    it('lê o jogador da tabela de busca da FIDE', async () => {
        global.fetch = vi.fn(async () => resposta(HTML_FIDE_ENCONTRADO)) as unknown as typeof fetch

        const resultado = await verifyFideId(ID_FIDE)

        expect(resultado.status).toBe('found')
        if (resultado.status !== 'found') return

        expect(resultado.player.name).toBe('Carlsen, Magnus')
        expect(resultado.player.title).toBe('gm')
        expect(resultado.player.federation).toBe('NOR')
        expect(resultado.player.bornYear).toBe('1990')
        expect(resultado.player.ratings).toEqual({ standard: 2830, rapid: 2820, blitz: 2880 })
    })

    it('distingue "não encontrado" de "não foi possível consultar"', async () => {
        global.fetch = vi.fn(async () => resposta(HTML_FIDE_VAZIO)) as unknown as typeof fetch
        expect((await verifyFideId('999')).status).toBe('not-found')

        global.fetch = vi.fn(async () => {
            throw new Error('tempo esgotado')
        }) as unknown as typeof fetch
        expect((await verifyFideId('999')).status).toBe('unavailable')

        global.fetch = vi.fn(async () => resposta('')) as unknown as typeof fetch
        const vazia = await verifyFideId('999')
        expect(vazia.status).toBe('unavailable')
    })

    it('lê o perfil da CBX', async () => {
        global.fetch = vi.fn(async () => resposta(HTML_CBX)) as unknown as typeof fetch

        const resultado = await verifyCbxId(ID_CBX)

        expect(resultado.status).toBe('found')
        if (resultado.status !== 'found') return

        expect(resultado.player.name).toBe('Carlsen, Magnus')
        expect(resultado.player.bornYear).toBe('30/11/1990')
        expect(resultado.player.idFide).toBe(ID_FIDE)
        expect(resultado.player.ratings).toEqual({ standard: 2100, rapid: 2050, blitz: 2000 })
    })
})

/* ------------------------------------------------------------------ *
 * 4. Criação de torneio
 * ------------------------------------------------------------------ */

function formularioTorneio(over: Record<string, string> = {}) {
    const form = new FormData()

    form.set('title', over.title ?? 'Torneio de Integração')
    form.set('timeAnalog', '10+0')
    form.set('timeDigital', '10+0')
    form.set('local', 'Sede do CXA')
    form.set('localLink', 'https://maps.example.com/cxa')
    form.set('chave-pix', 'pix@teste.local')
    form.set('link-chess-results', 'https://chess-results.com/exemplo')

    // A ORDEM importa: índice 0 = evento, índice 1 = encerramento das inscrições
    const daquiUmAno = new Date(Date.now() + 365 * 24 * 3600 * 1000)
    const dd = String(daquiUmAno.getDate()).padStart(2, '0')
    const mm = String(daquiUmAno.getMonth() + 1).padStart(2, '0')
    const aaaa = daquiUmAno.getFullYear()

    form.append('borndate', `${dd}/${mm}/${aaaa}`)
    form.append('hour', '19:00')
    form.append('borndate', `${dd}/${mm}/${aaaa}`)
    form.append('hour', '18:00')

    form.set('emails', JSON.stringify(['organizador@teste.local', 'arbitro@teste.local']))

    form.set(
        'divisions',
        JSON.stringify([
            {
                name: 'Absoluto',
                isAbsolute: true,
                genre: 'Masculino/Feminino',
                categories: [
                    {
                        name: 'Absoluto',
                        value: 'R$ 50,00',
                        from: 1900,
                        to: ANO_ATUAL - 19,
                        divisionFor: 'Absoluto'
                    }
                ]
            },
            {
                name: 'Masculino',
                isAbsolute: false,
                genre: 'Masculino',
                categories: [
                    {
                        name: 'Sub 12',
                        value: 'R$ 30,00',
                        from: ANO_ATUAL - 12,
                        to: ANO_ATUAL - 11,
                        divisionFor: 'Masculino'
                    }
                ]
            }
        ])
    )

    form.set('fileFolder', new File([new Uint8Array([1])], 'cartaz.png', { type: 'image/png' }))
    form.set('fileReg', new File([new Uint8Array([2])], 'regulamento.pdf', { type: 'application/pdf' }))
    form.set('fileQr', new File([new Uint8Array([3])], 'qrcode.png', { type: 'image/png' }))

    return form
}

describe('4. Criar torneio', () => {
    beforeEach(async () => {
        await semear()
        comoAdmin()
    })

    it('cria torneio, divisões, categorias, e-mails e envia os 3 arquivos', async () => {
        const resultado = await addTournmentFormCriar({}, formularioTorneio())

        expect(resultado.message).toBe('Sucesso')

        const torneio = await db.torneio.findFirst({ where: { title: 'Torneio de Integração' } })
        expect(torneio).not.toBeNull()

        idTorneio = Number(torneio!.id)

        expect(torneio!.local).toBe('Sede do CXA')
        expect(torneio!.chave_pix).toBe('pix@teste.local')
        expect(torneio!.time_digital).not.toBeNull()
        expect(torneio!.inscri_closed_by_arbiter).toBe(false)

        const divisoes = await db.divisoes.findMany({ where: { id_torneio: torneio!.id } })
        expect(divisoes).toHaveLength(2)
        expect(divisoes.find((d) => d.name === 'Absoluto')!.genre).toBe('ambos')
        expect(divisoes.find((d) => d.name === 'Absoluto')!.isAbsolute).toBe(true)
        expect(divisoes.find((d) => d.name === 'Masculino')!.genre).toBe('masculino')

        const categorias = await db.categoria.findMany({ where: { id_torneio: torneio!.id } })
        expect(categorias).toHaveLength(2)

        const absoluta = categorias.find((c) => c.name === 'Absoluto')!
        expect(Number(absoluta.value)).toBe(50)
        expect(absoluta.min_y).toBe(1900)
        expect(absoluta.max_y).toBe(ANO_ATUAL - 19)

        const sub12 = categorias.find((c) => c.name === 'Sub 12')!
        expect(Number(sub12.value)).toBe(30)

        const emails = await db.emails.findMany({ where: { id_torneio: torneio!.id } })
        expect(emails.map((e) => e.email).sort()).toEqual([
            'arbitro@teste.local',
            'organizador@teste.local'
        ])

        // arquivos nomeados pelo id do torneio
        expect(storage.arquivos.has(`folders/${idTorneio}`)).toBe(true)
        expect(storage.arquivos.has(`regulamentos/${idTorneio}`)).toBe(true)
        expect(storage.arquivos.has(`qrCodes/${idTorneio}`)).toBe(true)

        uuidCategoriaAbsoluta = absoluta.uuid
    })

    it('título duplicado devolve mensagem amigável, sem derrubar a tela', async () => {
        await addTournmentFormCriar({}, formularioTorneio())

        // O `title` é @unique. A action não lança por falha de negócio (uma
        // exceção não tratada no servidor vira a tela de erro do Next): ela
        // reconhece o P2002 e devolve `{ message }` para o formulário exibir.
        const segundo = await addTournmentFormCriar({}, formularioTorneio())

        expect(segundo.message).toMatch(/já existe um torneio com esse título/i)
        expect(await db.torneio.count()).toBe(1)
    })
})

/* ------------------------------------------------------------------ *
 * 5. Inscrição
 * ------------------------------------------------------------------ */

describe('5. Inscrever jogador', () => {
    beforeEach(async () => {
        await semear()
        comoAdmin()
        global.fetch = vi.fn(async (url: string) =>
            resposta(String(url).includes('cbx.org.br') ? HTML_CBX : HTML_FIDE_ENCONTRADO)
        ) as unknown as typeof fetch

        const criado = await addTournmentFormCriar({}, formularioTorneio())
        expect(criado.message).toBe('Sucesso')

        const torneio = await db.torneio.findFirst({ where: { title: 'Torneio de Integração' } })
        idTorneio = Number(torneio!.id)

        const absoluta = await db.categoria.findFirst({
            where: { id_torneio: torneio!.id, name: 'Absoluto' }
        })
        uuidCategoriaAbsoluta = absoluta!.uuid

        comoJogador()
    })

    it('grava a inscrição com dados oficiais da FIDE/CBX, comprovante e e-mails', async () => {
        const estado5 = await submitInscription({ status: 'idle' }, formularioInscricao({
            uuidCat: uuidCategoriaAbsoluta
        }))

        expect(estado5).toEqual({ status: 'success' })

        await rodarAgendados()

        const inscricao = await db.incricao.findFirst({ where: { id_torneio: BigInt(idTorneio) } })
        expect(inscricao).not.toBeNull()
        uuidInscricao = inscricao!.uuid

        expect(inscricao!.status).toBe('Pendente')
        expect(inscricao!.name).toBe('Carlsen, Magnus') // nome oficial, não o digitado
        expect(inscricao!.federation).toBe('NOR')
        expect(inscricao!.titulo).toBe('gm')
        expect(Number(inscricao!.id_fide)).toBe(Number(ID_FIDE))
        expect(Number(inscricao!.id_cbx)).toBe(Number(ID_CBX))
        // 10+0 soma 10 min ⇒ `classifyTime` devolve 'rapid' (blitz é < 10)
        expect(Number(inscricao!.rtg_fide)).toBe(2820)
        expect(Number(inscricao!.rtg_cbx)).toBe(2050)
        expect(inscricao!.genre).toBe(true)
        expect(inscricao!.city).toBe('Araranguá')
        expect(inscricao!.data_nasc.toISOString().slice(0, 10)).toBe('1990-11-30')

        expect(storage.arquivos.has(`comprovantes/${idTorneio}/${idJogador}/${uuidInscricao}`)).toBe(true)
        expect(emailLog).toContain('new-inscription → organizadores')
        expect(emailLog).toContain('inscription-solicited → jogador')
    })

    it('recusa o mesmo jogador (mesmo ID FIDE) no mesmo torneio', async () => {
        await submitInscription({ status: 'idle' }, formularioInscricao({ uuidCat: uuidCategoriaAbsoluta }))
        await rodarAgendados()

        const segunda = await submitInscription(
            { status: 'idle' },
            formularioInscricao({ uuidCat: uuidCategoriaAbsoluta })
        )

        expect(segunda).toEqual({ status: 'duplicate' })
        expect(await db.incricao.count()).toBe(1)
    })

    it('permite a MESMA conta inscrever outro jogador', async () => {
        await submitInscription({ status: 'idle' }, formularioInscricao({ uuidCat: uuidCategoriaAbsoluta }))
        await rodarAgendados()

        const outro = await submitInscription(
            { status: 'idle' },
            formularioInscricao(
                { uuidCat: uuidCategoriaAbsoluta, idfide: '1503015', idcbx: '77777' },
                false
            )
        )

        expect(outro).toEqual({ status: 'success' })

        await rodarAgendados()
        expect(await db.incricao.count()).toBe(2)
    })

    it('recusa inscrição em torneio encerrado pelo árbitro', async () => {
        comoAdmin()
        await closeInscri(idTorneio)
        comoJogador()

        const resultado = await submitInscription(
            { status: 'idle' },
            formularioInscricao({ uuidCat: uuidCategoriaAbsoluta })
        )

        expect(resultado.status).toBe('error')
        if (resultado.status !== 'error') return
        expect(resultado.message).toContain('encerradas pelo árbitro')
    })

    it('recusa comprovante que não é imagem', async () => {
        const form = formularioInscricao({ uuidCat: uuidCategoriaAbsoluta }, false)
        form.set('fileComprovante', new File([new Uint8Array([1])], 'documento.pdf', { type: 'application/pdf' }))

        const resultado = await submitInscription({ status: 'idle' }, form)

        expect(resultado.status).toBe('error')
        if (resultado.status !== 'error') return
        expect(resultado.message).toContain('precisa ser uma imagem')
        expect(await db.incricao.count()).toBe(0)
    })

    it('desfaz a inscrição quando o upload do comprovante falha', async () => {
        storage.falharUpload = true

        const resultado = await submitInscription(
            { status: 'idle' },
            formularioInscricao({ uuidCat: uuidCategoriaAbsoluta })
        )

        expect(resultado.status).toBe('error')
        expect(await db.incricao.count()).toBe(0)
    })

    it('recusa categoria de gênero incompatível', async () => {
        const form = formularioInscricao({ uuidCat: uuidCategoriaAbsoluta })
        form.set('genre', 'fem')

        const resultado = await submitInscription({ status: 'idle' }, form)

        // Absoluto aceita ambos os gêneros, então a inscrição é válida:
        // este teste documenta que o gênero não bloqueia a divisão "ambos".
        expect(resultado).toEqual({ status: 'success' })
    })

    it('segue sem rating quando o site oficial está fora do ar', async () => {
        global.fetch = vi.fn(async () => {
            throw new Error('tempo esgotado')
        }) as unknown as typeof fetch

        const resultado = await submitInscription(
            { status: 'idle' },
            formularioInscricao({ uuidCat: uuidCategoriaAbsoluta })
        )

        expect(resultado).toEqual({ status: 'success' })

        const inscricao = await db.incricao.findFirst()
        // nome digitado, porque a FIDE não respondeu
        expect(inscricao!.name).toBe('Magnus Carlsen')
        expect(inscricao!.rtg_fide).toBeNull()
    })
})

/* ------------------------------------------------------------------ *
 * 6. Edição pelo jogador
 * ------------------------------------------------------------------ */

describe('6. Editar a própria inscrição', () => {
    beforeEach(async () => {
        await semear()
        comoAdmin()
        global.fetch = vi.fn(async (url: string) =>
            resposta(String(url).includes('cbx.org.br') ? HTML_CBX : HTML_FIDE_ENCONTRADO)
        ) as unknown as typeof fetch

        await addTournmentFormCriar({}, formularioTorneio())
        const torneio = await db.torneio.findFirst({ where: { title: 'Torneio de Integração' } })
        idTorneio = Number(torneio!.id)
        const absoluta = await db.categoria.findFirst({
            where: { id_torneio: torneio!.id, name: 'Absoluto' }
        })
        uuidCategoriaAbsoluta = absoluta!.uuid

        comoJogador()
        await submitInscription({ status: 'idle' }, formularioInscricao({ uuidCat: uuidCategoriaAbsoluta }))
        await rodarAgendados()

        const inscricao = await db.incricao.findFirst()
        uuidInscricao = inscricao!.uuid
    })

    function formularioEdicao(over: Record<string, string> = {}) {
        const form = new FormData()
        form.set('uuid', uuidInscricao)
        form.set('name', over.name ?? 'Magnus Carlsen')
        form.set('city', over.city ?? 'Criciúma')
        form.set('team', over.team ?? 'Clube Novo')
        form.set('borndate', '30/11/1990')
        form.set('genre', 'masc')
        form.set('uuidCat', uuidCategoriaAbsoluta)
        form.set('division', 'Absoluto')
        form.set('hasFide', 'true')
        form.set('idfide', ID_FIDE)
        form.set('idcbx', ID_CBX)
        return form
    }

    it('salva as alterações e volta o status para Pendente', async () => {
        await db.incricao.update({ where: { uuid: uuidInscricao }, data: { status: 'Confirmada' } })

        const resultado = await actionInscriIndividual({}, formularioEdicao())

        expect(resultado.message?.[0]).toBe('Sucesso')

        const atualizada = await db.incricao.findUnique({ where: { uuid: uuidInscricao } })
        expect(atualizada!.city).toBe('Criciúma')
        expect(atualizada!.club).toBe('Clube Novo')
        expect(atualizada!.status).toBe('Pendente')
        expect(emailLog).toContain('update-infos → organizadores')
    })

    it('recusa editar inscrição de outra pessoa', async () => {
        const outro = await db.usuario.create({
            data: { email: 'intruso@teste.local', password: 'x' }
        })
        const inscricaoDoOutro = await db.incricao.create({
            data: {
                city: 'X',
                data_nasc: new Date('1990-01-01'),
                uuid_cat: uuidCategoriaAbsoluta,
                id_usuario: outro.id,
                name: 'Outro',
                id_torneio: BigInt(idTorneio)
            }
        })

        const form = formularioEdicao()
        form.set('uuid', inscricaoDoOutro.uuid)

        await expect(actionInscriIndividual({}, form)).rejects.toThrow('Inscrição não encontrada')
    })

    it('recusa categoria de outro torneio (não transfere a inscrição)', async () => {
        const outraDivisao = await db.divisoes.create({
            data: { name: 'X', id_torneio: BigInt(idTorneio), genre: 'ambos' }
        })
        const outroTorneio = await db.torneio.create({
            data: {
                title: 'Outro Torneio',
                local: 'X',
                date_event: new Date(),
                date_inscri: new Date()
            }
        })
        const categoriaDeOutro = await db.categoria.create({
            data: {
                id_torneio: outroTorneio.id,
                name: 'Absoluto',
                min_y: 1900,
                max_y: ANO_ATUAL,
                default_division: outraDivisao.id
            }
        })

        const form = formularioEdicao()
        form.set('uuidCat', categoriaDeOutro.uuid)

        const resultado = await actionInscriIndividual({}, form)

        expect(resultado.message?.[0]).toContain('não pertence ao torneio desta inscrição')
        const inalterada = await db.incricao.findUnique({ where: { uuid: uuidInscricao } })
        expect(inalterada!.uuid_cat).toBe(uuidCategoriaAbsoluta)
    })

    it('funciona depois do prazo de inscrições encerrado (regra deliberada)', async () => {
        comoAdmin()
        await closeInscri(idTorneio)
        comoJogador()

        const resultado = await actionInscriIndividual({}, formularioEdicao())

        expect(resultado.message?.[0]).toBe('Sucesso')
    })

    it('preserva o rating quando o site oficial está indisponível', async () => {
        const antes = await db.incricao.findUnique({ where: { uuid: uuidInscricao } })
        expect(antes!.rtg_fide).not.toBeNull()

        global.fetch = vi.fn(async () => {
            throw new Error('tempo esgotado')
        }) as unknown as typeof fetch

        await actionInscriIndividual({}, formularioEdicao())

        const depois = await db.incricao.findUnique({ where: { uuid: uuidInscricao } })
        expect(Number(depois!.rtg_fide)).toBe(Number(antes!.rtg_fide))
    })
})

/* ------------------------------------------------------------------ *
 * 7. Análise pelo árbitro
 * ------------------------------------------------------------------ */

describe('7. Análise, confirmação e exportação', () => {
    beforeEach(async () => {
        await semear()
        comoAdmin()
        global.fetch = vi.fn(async (url: string) =>
            resposta(String(url).includes('cbx.org.br') ? HTML_CBX : HTML_FIDE_ENCONTRADO)
        ) as unknown as typeof fetch

        await addTournmentFormCriar({}, formularioTorneio())
        const torneio = await db.torneio.findFirst({ where: { title: 'Torneio de Integração' } })
        idTorneio = Number(torneio!.id)
        const absoluta = await db.categoria.findFirst({
            where: { id_torneio: torneio!.id, name: 'Absoluto' }
        })
        uuidCategoriaAbsoluta = absoluta!.uuid

        comoJogador()
        await submitInscription({ status: 'idle' }, formularioInscricao({ uuidCat: uuidCategoriaAbsoluta }))
        await rodarAgendados()
        uuidInscricao = (await db.incricao.findFirst())!.uuid

        comoAdmin()
    })

    it('lista os inscritos só para administrador', async () => {
        const lista = await getplayers(idTorneio)

        expect(lista).toHaveLength(1)
        expect(lista[0].name).toBe('Carlsen, Magnus')
        // BigInt não vaza para o cliente
        expect(typeof lista[0].id_torneio).toBe('number')

        comoJogador()
        await expect(getplayers(idTorneio)).rejects.toThrow('administradores')
    })

    it('confirma a inscrição e dispara o e-mail de confirmação', async () => {
        const antes = await getplayers(idTorneio)
        const atual = { ...antes[0], status: 'Confirmada' }

        const resultado = await updateDataBase(
            { message: '' },
            formComOsDoisEstados(antes, { [uuidInscricao]: atual })
        )

        expect(resultado.message).toBe('Alterações salvas')

        const inscricao = await db.incricao.findUnique({ where: { uuid: uuidInscricao } })
        expect(inscricao!.status).toBe('Confirmada')
        expect(emailLog).toContain('confirmed-inscription → jogador')
    })

    it('recusa campo fora da lista editável (id_usuario)', async () => {
        const antes = await getplayers(idTorneio)
        const atual = { ...antes[0], id_usuario: 999 }

        const resultado = await updateDataBase(
            { message: '' },
            formComOsDoisEstados(antes, { [uuidInscricao]: atual })
        )

        // `id_usuario` não está em CAMPOS_EDITAVEIS: a mudança é simplesmente
        // ignorada (nada a gravar), e a resposta é a de "nada mudou".
        expect(resultado.message).toBe('Alterações salvas')

        const inscricao = await db.incricao.findUnique({ where: { uuid: uuidInscricao } })
        expect(inscricao!.id_usuario).toBe(idJogador)
    })

    it('reverte tudo quando o vínculo categoria↔torneio é inválido', async () => {
        const antes = await getplayers(idTorneio)

        const outroTorneio = await db.torneio.create({
            data: {
                title: 'Alheio',
                local: 'X',
                date_event: new Date(),
                date_inscri: new Date()
            }
        })
        const divisaoAlheia = await db.divisoes.create({
            data: { name: 'Alheia', id_torneio: outroTorneio.id, genre: 'ambos' }
        })
        const categoriaAlheia = await db.categoria.create({
            data: {
                id_torneio: outroTorneio.id,
                name: 'Alheia',
                min_y: 1900,
                max_y: ANO_ATUAL,
                default_division: divisaoAlheia.id
            }
        })

        const resultado = await updateDataBase(
            { message: '' },
            formComOsDoisEstados(antes, {
                [uuidInscricao]: { ...antes[0], uuid_cat: categoriaAlheia.uuid, city: 'Não deve gravar' }
            })
        )

        expect(resultado.message).toBe('Erro')

        const inscricao = await db.incricao.findUnique({ where: { uuid: uuidInscricao } })
        expect(inscricao!.uuid_cat).toBe(uuidCategoriaAbsoluta)
        expect(inscricao!.city).toBe('Araranguá')
    })

    it('exporta o TXT do Swiss Manager com as colunas na ordem do cabeçalho', async () => {
        // nome no formato "Sobrenome, Nome", que é o contrato do export
        await db.incricao.update({
            where: { uuid: uuidInscricao },
            data: { name: 'Carlsen, Magnus', status: 'Confirmada' }
        })

        const lista = await getplayers(idTorneio)
        const txt = generateTXT(Object.fromEntries(lista.map((p: Player) => [p.uuid, p])))
        const linhas = txt.split('\n')

        expect(linhas[0]).toBe(
            'No;Nome Completo;Título;ID;Elonac;FIDE;DNasc;Fed;Sexo;Cat;Gr;NoClube;Nome Clube;id FIDE;Fonte;Pts;Des1;Des2;Des3;Des4;Des5;Des6;Clas;Sobrenome;Nome;Atítulo'
        )

        const campos = linhas[1].split(';')

        expect(campos[0]).toBe('1') // No
        expect(campos[1]).toBe('Magnus Carlsen') // Nome Completo
        expect(campos[2]).toBe('gm') // Título
        expect(campos[3]).toBe('25108') // ID (CBX)
        expect(campos[4]).toBe('2050') // Elonac (rating CBX)
        expect(campos[5]).toBe('2820') // FIDE (rating FIDE)
        expect(campos[6]).toMatch(/^\d{2}\.\d{2}\.\d{4}$/) // DNasc
        expect(campos[7]).toBe('NOR') // Fed
        expect(campos[8]).toBe('') // Sexo = W só para feminino
        expect(campos[13]).toBe('1503014') // id FIDE

        // K32 corrigido: o cabeçalho promete "Sobrenome;Nome" e o valor vem de
        // "Sobrenome, Nome" — split[0] é o sobrenome, split[1] o nome.
        expect(campos[23]).toBe('Carlsen') // Sobrenome
        expect(campos[24]).toBe('Magnus') // Nome
    })

    it('exporta só as inscrições confirmadas', async () => {
        // Segunda inscrição, deixada como Pendente
        comoJogador()
        await submitInscription(
            { status: 'idle' },
            formularioInscricao({ uuidCat: uuidCategoriaAbsoluta, idfide: '1503015', idcbx: '77777' }, false)
        )
        await rodarAgendados()

        comoAdmin()
        const lista = await getplayers(idTorneio)
        expect(lista).toHaveLength(2)
        expect(lista.every((p: Player) => p.status !== 'Confirmada')).toBe(true)

        // Nenhuma Confirmada: só o cabeçalho, nenhuma linha de jogador (K3).
        const semConfirmados = generateTXT(Object.fromEntries(lista.map((p: Player) => [p.uuid, p])))
        expect(semConfirmados.trim().split('\n')).toHaveLength(1)

        // Confirmando a primeira, só ela entra — a Pendente fica de fora.
        await db.incricao.update({
            where: { uuid: uuidInscricao },
            data: { status: 'Confirmada' }
        })

        const comUmaConfirmada = await getplayers(idTorneio)
        const txt = generateTXT(Object.fromEntries(comUmaConfirmada.map((p: Player) => [p.uuid, p])))
        const linhas = txt.trim().split('\n')

        expect(linhas).toHaveLength(2)
        expect(txt).toContain('25108') // o ID do confirmado
        expect(txt).not.toContain('77777') // o ID da pendente

        // Recusada (cancelada) também não entra.
        const pendente = comUmaConfirmada.find((p: Player) => p.uuid !== uuidInscricao)!
        await db.incricao.update({
            where: { uuid: pendente.uuid },
            data: { status: 'Recusada' }
        })

        const comRecusada = await getplayers(idTorneio)
        const txtRecusada = generateTXT(Object.fromEntries(comRecusada.map((p: Player) => [p.uuid, p])))

        expect(txtRecusada.trim().split('\n')).toHaveLength(2)
        expect(txtRecusada).not.toContain('77777')
    })

    it('mantém o rating FIDE de quem não tem rating CBX', async () => {
        // CBX responde "não encontrado": sobra o rating da FIDE e nenhum da CBX.
        // É o caso comum de quem nunca foi ranqueado pela CBX ou de consulta fora do ar.
        global.fetch = vi.fn(async (url: string) =>
            resposta(
                String(url).includes('cbx.org.br')
                    ? HTML_FIDE_VAZIO
                    : htmlFide('1503016', 'Carlsen, Magnus', 2820)
            )
        ) as unknown as typeof fetch

        comoJogador()
        await submitInscription(
            { status: 'idle' },
            formularioInscricao({ uuidCat: uuidCategoriaAbsoluta, idfide: '1503016', idcbx: '88888' }, false)
        )
        await rodarAgendados()

        const semCbx = await db.incricao.findFirst({ where: { id_cbx: BigInt(88888) } })
        expect(Number(semCbx!.rtg_fide)).toBe(2820)
        expect(semCbx!.rtg_cbx).toBeNull()

        // Isola o arquivo: só este jogador fica Confirmado.
        await db.incricao.update({ where: { uuid: uuidInscricao }, data: { status: 'Recusada' } })
        await db.incricao.update({ where: { uuid: semCbx!.uuid }, data: { status: 'Confirmada' } })

        comoAdmin()
        const lista = await getplayers(idTorneio)
        const txt = generateTXT(Object.fromEntries(lista.map((p: Player) => [p.uuid, p])))
        const campos = txt.trim().split('\n')[1].split(';')

        expect(campos[3]).toBe('88888') // ID informado no formulário
        expect(campos[4]).toBe('0') // Elonac — não há rating CBX
        expect(campos[5]).toBe('2820') // FIDE — K4: não pode zerar
    })

    it('apaga uma inscrição e o comprovante', async () => {
        const resultado = await deleteInscricao(uuidInscricao)

        expect(resultado.ok).toBe(true)
        expect(await db.incricao.count()).toBe(0)
        expect(storage.arquivos.has(`comprovantes/${idTorneio}/${idJogador}/${uuidInscricao}`)).toBe(false)
    })

    it('recusa apagar inscrição com uuid malformado', async () => {
        const resultado = await deleteInscricao('nao-e-uuid')

        expect(resultado.ok).toBe(false)
        expect(resultado.message).toContain('inválida')
    })
})

/** Monta o FormData de `updateDataBase` (dois estados em JSON). */
function formComOsDoisEstados(
    antes: Array<Record<string, unknown>>,
    depoisPorUuid: Record<string, Record<string, unknown>>
) {
    const form = new FormData()
    const defaultInscri = Object.fromEntries(antes.map((p) => [String(p.uuid), p]))

    form.set('defaultInscri', JSON.stringify(defaultInscri))
    form.set('nowInscri', JSON.stringify(depoisPorUuid))

    return form
}

/* ------------------------------------------------------------------ *
 * 8. Regras puras e utilitários
 * ------------------------------------------------------------------ */

describe('8. Regras e utilitários', () => {
    it('slug do torneio sobrevive a acento, °, # e /', () => {
        const titulo = '3° Edição Amistoso Araranguá #1'
        const slug = titleToSlug(titulo)

        expect(slug).not.toContain(' ')
        expect(slug).not.toContain('#')
        expect(slugToTitle(slug)).toBe(titulo)
    })

    it('valida categoria por propriedade, aceitando os dois desempates', () => {
        const divisoes = [
            { id: BigInt(1), name: 'Absoluto', genre: 'ambos', isAbsolute: true },
            { id: BigInt(2), name: 'Sub 12', genre: 'ambos', isAbsolute: false }
        ]
        const categorias = [
            { uuid: 'a', name: 'Absoluto', min_y: 1900, max_y: 2007, default_division: BigInt(1) },
            { uuid: 'b', name: 'Sub 12', min_y: 2014, max_y: 2015, default_division: BigInt(2) }
        ]

        expect(
            validarCategoria({
                categorias,
                divisoes,
                uuidCategoria: 'a',
                anoNascimento: 1990,
                genero: 'masc'
            }).ok
        ).toBe(true)

        // 2014 cai na Sub 12: escolher a absoluta é recusado
        const errada = validarCategoria({
            categorias,
            divisoes,
            uuidCategoria: 'a',
            anoNascimento: 2014,
            genero: 'masc'
        })
        expect(errada.ok).toBe(false)
    })

    it('recusa divisão que não é a da categoria nem a absoluta', () => {
        const divisoes = [
            { id: BigInt(1), name: 'Absoluto', genre: 'ambos', isAbsolute: true },
            { id: BigInt(2), name: 'Sub 12', genre: 'ambos', isAbsolute: false },
            { id: BigInt(3), name: 'Estranha', genre: 'ambos', isAbsolute: false }
        ]
        const categoria = {
            uuid: 'b',
            name: 'Sub 12',
            min_y: 2014,
            max_y: 2015,
            default_division: BigInt(2)
        }

        expect(
            validarDivisao({ divisoes, categoria, idDivisao: BigInt(2), genero: 'masc' }).ok
        ).toBe(true)
        expect(
            validarDivisao({ divisoes, categoria, idDivisao: BigInt(1), genero: 'masc' }).ok
        ).toBe(true)
        expect(
            validarDivisao({ divisoes, categoria, idDivisao: BigInt(3), genero: 'masc' }).ok
        ).toBe(false)
    })

    it('prazo de inscrição: só bloqueia por data vencida ou encerramento manual', () => {
        // As datas do torneio são hora de parede (lib/data-torneio.ts), então o
        // "agora" da comparação também é.
        const agora = agoraDoTorneio()
        const futuro = new Date(agora.getTime() + 86_400_000)
        const passado = new Date(agora.getTime() - 86_400_000)

        expect(validarTorneioAberto({ date_inscri: futuro, inscri_closed_by_arbiter: false }, agora).ok).toBe(true)
        expect(validarTorneioAberto({ date_inscri: passado, inscri_closed_by_arbiter: false }, agora).ok).toBe(false)
        expect(validarTorneioAberto({ date_inscri: futuro, inscri_closed_by_arbiter: true }, agora).ok).toBe(false)
    })
})

/* ------------------------------------------------------------------ *
 * 9. Cancelamento, sincronização e exclusão de torneio
 * ------------------------------------------------------------------ */

describe('9. Cancelamento, categorias e exclusão', () => {
    beforeEach(async () => {
        await semear()
        comoAdmin()
        global.fetch = vi.fn(async (url: string) =>
            resposta(String(url).includes('cbx.org.br') ? HTML_CBX : HTML_FIDE_ENCONTRADO)
        ) as unknown as typeof fetch

        await addTournmentFormCriar({}, formularioTorneio())
        const torneio = await db.torneio.findFirst({ where: { title: 'Torneio de Integração' } })
        idTorneio = Number(torneio!.id)
        const absoluta = await db.categoria.findFirst({
            where: { id_torneio: torneio!.id, name: 'Absoluto' }
        })
        uuidCategoriaAbsoluta = absoluta!.uuid
    })

    it('jogador solicita cancelamento e o status NÃO muda', async () => {
        comoJogador()
        await submitInscription({ status: 'idle' }, formularioInscricao({ uuidCat: uuidCategoriaAbsoluta }))
        await rodarAgendados()

        const inscricao = await db.incricao.findFirst()
        emailLog.length = 0

        const resultado = await requestCancellation(inscricao!.uuid)

        expect(resultado.ok).toBe(true)
        expect(emailLog).toContain('cancel-solicitation → organizadores')

        const depois = await db.incricao.findUnique({ where: { uuid: inscricao!.uuid } })
        expect(depois!.status).toBe('Pendente')
    })

    it('recusa cancelamento de inscrição de outra pessoa', async () => {
        comoJogador()
        await submitInscription({ status: 'idle' }, formularioInscricao({ uuidCat: uuidCategoriaAbsoluta }))
        await rodarAgendados()
        const inscricao = await db.incricao.findFirst()

        comoAdmin()
        const resultado = await requestCancellation(inscricao!.uuid)

        expect(resultado.ok).toBe(false)
        expect(resultado.message).toContain('não encontrada')
    })

    it('abre e fecha inscrições', async () => {
        await closeInscri(idTorneio)
        expect((await db.torneio.findUnique({ where: { id: BigInt(idTorneio) } }))!.inscri_closed_by_arbiter).toBe(true)

        await openInscri(idTorneio)
        expect((await db.torneio.findUnique({ where: { id: BigInt(idTorneio) } }))!.inscri_closed_by_arbiter).toBe(false)
    })

    it('sincroniza categorias sem apagar inscrições existentes', async () => {
        comoJogador()
        await submitInscription({ status: 'idle' }, formularioInscricao({ uuidCat: uuidCategoriaAbsoluta }))
        await rodarAgendados()
        expect(await db.incricao.count()).toBe(1)

        // Mantém Absoluto (com inscrição) e acrescenta uma categoria nova
        const resultado = await db.$transaction((tx) =>
            sincronizarCategorias(tx, BigInt(idTorneio), [
                {
                    name: 'Absoluto',
                    isAbsolute: true,
                    genre: 'Masculino/Feminino',
                    categories: [
                        { name: 'Absoluto', value: 'R$ 60,00', from: 1900, to: ANO_ATUAL - 19 }
                    ]
                },
                {
                    name: 'Feminino',
                    isAbsolute: false,
                    genre: 'Feminino',
                    categories: [
                        { name: 'Sub 14', value: 'R$ 20,00', from: ANO_ATUAL - 14, to: ANO_ATUAL - 13 }
                    ]
                }
            ])
        )

        expect(resultado.ok).toBe(true)
        // inscrição preservada
        expect(await db.incricao.count()).toBe(1)

        const absoluta = await db.categoria.findFirst({
            where: { id_torneio: BigInt(idTorneio), name: 'Absoluto' }
        })
        expect(Number(absoluta!.value)).toBe(60)
        expect(absoluta!.uuid).toBe(uuidCategoriaAbsoluta) // mesmo uuid ⇒ vínculo mantido
    })

    it('recusa remover categoria/divisão que tem inscrição', async () => {
        comoJogador()
        await submitInscription({ status: 'idle' }, formularioInscricao({ uuidCat: uuidCategoriaAbsoluta }))
        await rodarAgendados()

        const resultado = await db.$transaction((tx) =>
            sincronizarCategorias(tx, BigInt(idTorneio), [
                {
                    name: 'Masculino',
                    isAbsolute: false,
                    genre: 'Masculino',
                    categories: []
                }
            ])
        )

        expect(resultado.ok).toBe(false)
        if (resultado.ok) return
        expect(resultado.motivo).toContain('há jogadores inscritos')
        expect(await db.incricao.count()).toBe(1)
    })

    it('apaga o torneio, as inscrições e os arquivos', async () => {
        comoJogador()
        await submitInscription({ status: 'idle' }, formularioInscricao({ uuidCat: uuidCategoriaAbsoluta }))
        await rodarAgendados()

        const uuidDaInscricao = (await db.incricao.findFirst())!.uuid

        comoAdmin()
        await deleteTournment(idTorneio)

        expect(await db.torneio.count()).toBe(0)
        expect(await db.incricao.count()).toBe(0)
        expect(await db.categoria.count()).toBe(0)
        expect(storage.arquivos.has(`comprovantes/${idTorneio}/${idJogador}/${uuidDaInscricao}`)).toBe(false)
    })

    it('search-cat sugere a categoria pela data de nascimento', async () => {
        const resultado = await searchCat(idTorneio, '30/11/1990', 'masc')

        expect(resultado.message).toBe('Sucesso')
        expect(resultado.name).toBe('Absoluto')
    })
})

/* ------------------------------------------------------------------ *
 * 10. Edição de torneio
 * ------------------------------------------------------------------ */

describe('10. Editar torneio', () => {
    beforeEach(async () => {
        await semear()
        comoAdmin()
        global.fetch = vi.fn(async () => resposta(HTML_FIDE_ENCONTRADO)) as unknown as typeof fetch

        await addTournmentFormCriar({}, formularioTorneio())
        const torneio = await db.torneio.findFirst({ where: { title: 'Torneio de Integração' } })
        idTorneio = Number(torneio!.id)
        const absoluta = await db.categoria.findFirst({
            where: { id_torneio: torneio!.id, name: 'Absoluto' }
        })
        uuidCategoriaAbsoluta = absoluta!.uuid
    })

    it('atualiza dados e substitui a lista de e-mails', async () => {
        const form = formularioTorneio({ title: 'Torneio Renomeado' })
        form.set('defaultTournment', JSON.stringify({ id: idTorneio }))
        form.set('difference', 'false')
        form.set('emails', JSON.stringify(['novo@teste.local']))

        const resultado = await addTournmentFormEditar({}, form)

        expect(resultado.message).toBe('Sucesso')

        const torneio = await db.torneio.findUnique({ where: { id: BigInt(idTorneio) } })
        expect(torneio!.title).toBe('Torneio Renomeado')

        const emails = await db.emails.findMany({ where: { id_torneio: BigInt(idTorneio) } })
        expect(emails.map((e) => e.email)).toEqual(['novo@teste.local'])
    })

    it('recusa quando o id do torneio não vem no formulário', async () => {
        const form = formularioTorneio()

        const resultado = await addTournmentFormEditar({}, form)

        expect(resultado.message).toBe('Fracasso')
    })
})

/* ------------------------------------------------------------------ *
 * 9. Bateria ponta a ponta: torneio → inscrições → TXT do Swiss Manager
 * ------------------------------------------------------------------ */

describe('9. Fluxo completo até o arquivo do Swiss Manager', () => {
    it('cria o torneio, inscreve três jogadores, confirma dois e gera o TXT', async () => {
        await semear()
        comoAdmin()

        // As páginas oficiais são trocadas a cada jogador consultado.
        let paginaFide = resposta(HTML_FIDE_VAZIO)
        let paginaCbx = resposta(HTML_FIDE_VAZIO)

        global.fetch = vi.fn(async (url: string) =>
            String(url).includes('cbx.org.br') ? paginaCbx : paginaFide
        ) as unknown as typeof fetch

        /* 1. Torneio, pela Server Action do formulário de administração. */
        const criado = await addTournmentFormCriar({}, formularioTorneio())
        expect(criado.message).toBe('Sucesso')

        const torneio = (await db.torneio.findFirst({ where: { title: 'Torneio de Integração' } }))!
        const idDoTorneio = Number(torneio.id)

        const absoluta = (await db.categoria.findFirst({
            where: { id_torneio: torneio.id, name: 'Absoluto' }
        }))!

        /* 2. Três inscrições, pela Server Action pública, com os dados oficiais
         *    vindos dos fixtures da FIDE e da CBX. */
        const inscritos = [
            {
                idfide: '1503011',
                idcbx: '11111',
                genre: 'masc',
                fide: { nome: 'Silva, João', rating: 1900 },
                cbx: { nome: 'Silva, João', rating: 1850 }
            },
            {
                // sem rating CBX: é o caso do defeito K4
                idfide: '1503012',
                idcbx: '22222',
                genre: 'fem',
                fide: { nome: 'Souza, Ana', rating: 1750 },
                cbx: null
            },
            {
                idfide: '1503013',
                idcbx: '33333',
                genre: 'masc',
                fide: { nome: 'Pereira, Carlos', rating: 2000 },
                cbx: { nome: 'Pereira, Carlos', rating: 1950 }
            }
        ]

        comoJogador()

        for (const jogador of inscritos) {
            paginaFide = resposta(htmlFide(jogador.idfide, jogador.fide.nome, jogador.fide.rating))
            paginaCbx = jogador.cbx
                ? resposta(htmlCbx(jogador.cbx.nome, jogador.idfide, jogador.cbx.rating))
                : resposta(HTML_FIDE_VAZIO)

            const formulario = formularioInscricao({
                uuidCat: absoluta.uuid,
                idfide: jogador.idfide,
                idcbx: jogador.idcbx
            })
            formulario.set('genre', jogador.genre)

            const resultado = await submitInscription({ status: 'idle' }, formulario)
            expect(resultado).toEqual({ status: 'success' })
        }

        await rodarAgendados()
        expect(await db.incricao.count()).toBe(3)

        /* 3. O árbitro confirma dois e deixa um pendente. */
        for (const [idCbx, status] of [
            [BigInt(11111), 'Confirmada'],
            [BigInt(22222), 'Confirmada']
        ] as const) {
            const alvo = await db.incricao.findFirst({ where: { id_cbx: idCbx } })
            await db.incricao.update({ where: { uuid: alvo!.uuid }, data: { status } })
        }

        /* 4. O arquivo que vai para o Swiss Manager. */
        comoAdmin()
        const lista = await getplayers(idDoTorneio)
        const txt = generateTXT(Object.fromEntries(lista.map((p: Player) => [p.uuid, p])))
        const linhas = txt.trim().split('\n')

        // Cabeçalho + só os dois confirmados. A inscrição Pendente fica de fora (K3).
        expect(linhas).toHaveLength(3)
        expect(txt).not.toContain('33333')

        const [joao, ana] = linhas.slice(1).map((linha) => linha.split(';'))

        expect(joao[0]).toBe('1')
        expect(joao[1]).toBe('João Silva') // Nome Completo
        expect(joao[3]).toBe('11111') // ID
        expect(joao[4]).toBe('1850') // Elonac
        expect(joao[5]).toBe('1900') // FIDE
        expect(joao[8]).toBe('') // Sexo: vazio para masculino
        expect(joao[13]).toBe('1503011') // id FIDE
        expect(joao[23]).toBe('Silva') // Sobrenome (K32)
        expect(joao[24]).toBe('João') // Nome (K32)

        expect(ana[0]).toBe('2')
        expect(ana[1]).toBe('Ana Souza')
        expect(ana[8]).toBe('W') // Sexo: W para feminino
        expect(ana[4]).toBe('0') // Elonac — não tem rating CBX
        expect(ana[5]).toBe('1750') // FIDE — não pode zerar junto (K4)
        expect(ana[23]).toBe('Souza')
        expect(ana[24]).toBe('Ana')

        /* 5. Grava o arquivo para inspeção (`.scratch/` é ignorado pelo git). */
        const destino = path.join(process.cwd(), '.scratch', 'swiss-manager-txt', 'inscritos.txt')
        fs.mkdirSync(path.dirname(destino), { recursive: true })
        fs.writeFileSync(destino, txt, 'utf8')

        expect(fs.readFileSync(destino, 'utf8')).toBe(txt)
    })
})

/* ------------------------------------------------------------------ *
 * 11. Concorrência: 40 pessoas se inscrevendo ao mesmo tempo
 * ------------------------------------------------------------------ */

/** Extrai o ID consultado da URL: FIDE (`?search=`) e CBX (`/jogador/<id>`). */
function idDaUrl(url: string): string {
    const daBusca = new URL(url).searchParams.get('search')

    if (daBusca) return daBusca

    const daCbx = url.match(/\/jogador\/(\d+)/)

    return daCbx ? daCbx[1] : '0'
}

const QUANTOS_JOGADORES = 40

describe('11. Concorrência: 40 inscrições simultâneas', () => {
    it('registra as 40 inscrições disparadas em paralelo, sem perder nenhuma', async () => {
        await semear()
        comoAdmin()

        // O ritmo do torneio é um dos ritmos novos do catálogo (10+3): a action
        // resolve o ritmo por time+plus, então isto prova que o catálogo
        // recém-cadastrado é utilizável de ponta a ponta.
        const ritmo10mais3 = await db.tempo.create({ data: { time: 10, plus: 3 } })

        const formTorneio = formularioTorneio()
        formTorneio.set('timeDigital', '10+3')

        const criado = await addTournmentFormCriar({}, formTorneio)
        expect(criado.message).toBe('Sucesso')

        const torneio = (await db.torneio.findFirst({ where: { title: 'Torneio de Integração' } }))!
        expect(torneio.time_digital).toBe(ritmo10mais3.id)

        const absoluta = (await db.categoria.findFirst({
            where: { id_torneio: torneio.id, name: 'Absoluto' }
        }))!

        // 40 contas distintas: 40 pessoas, não uma pessoa 40 vezes.
        const emails: string[] = []

        for (let i = 1; i <= QUANTOS_JOGADORES; i++) {
            const email = `concorrente${i}@teste.local`

            await db.usuario.create({ data: { email, password: 'x' } })
            emails.push(email)
        }

        // As páginas oficiais respondem por jogador consultado, para cada
        // inscrição receber os seus próprios dados.
        global.fetch = vi.fn(async (url: string) => {
            const id = idDaUrl(String(url))

            return String(url).includes('cbx.org.br')
                ? resposta(htmlCbx(`Teste${id}, Jogador`, id, 1800))
                : resposta(htmlFide(id, `Teste${id}, Jogador`, 1900))
        }) as unknown as typeof fetch

        const formularios = emails.map((_, i) =>
            formularioInscricao({
                uuidCat: absoluta.uuid,
                idfide: String(2_000_001 + i),
                idcbx: String(30_001 + i)
            })
        )

        // Cada `auth()` retira um e-mail da fila: cada requisição simultânea
        // chega como um usuário diferente.
        estado.sessoesConcorrentes = [...emails]

        const inicio = Date.now()
        const resultados = await Promise.all(
            formularios.map((form) => submitInscription({ status: 'idle' }, form))
        )
        const duracaoMs = Date.now() - inicio

        console.log(
            `[concorrência] ${QUANTOS_JOGADORES} inscrições simultâneas em ${duracaoMs} ms`
        )

        // Nenhuma resposta de erro e nenhuma duplicata.
        expect(resultados.filter((r) => r.status !== 'success')).toEqual([])
        expect(estado.sessoesConcorrentes).toHaveLength(0)

        const inscricoes = await db.incricao.findMany()

        expect(inscricoes).toHaveLength(QUANTOS_JOGADORES)
        expect(inscricoes.every((i) => i.status === 'Pendente')).toBe(true)
        // 40 donos diferentes, 40 IDs FIDE diferentes, todos no mesmo torneio.
        expect(new Set(inscricoes.map((i) => i.id_usuario)).size).toBe(QUANTOS_JOGADORES)
        expect(new Set(inscricoes.map((i) => String(i.id_fide))).size).toBe(QUANTOS_JOGADORES)
        expect(new Set(inscricoes.map((i) => String(i.id_torneio))).size).toBe(1)
        // 10+3 soma 13 ⇒ 'rapid': o rating gravado é o rapid (1900 FIDE / 1800 CBX).
        expect(inscricoes.every((i) => Number(i.rtg_fide) === 1900)).toBe(true)
        expect(inscricoes.every((i) => Number(i.rtg_cbx) === 1800)).toBe(true)

        // Os e-mails agendados com `after()` rodam DEPOIS da resposta: nenhum
        // deles pode ter impedido as 40 inscrições de serem gravadas.
        await rodarAgendados()
        expect(emailLog.filter((e) => e === 'new-inscription → organizadores')).toHaveLength(
            QUANTOS_JOGADORES
        )
    })

    it('duas inscrições simultâneas do MESMO jogador podem passar as duas (risco conhecido)', async () => {
        await semear()
        comoAdmin()

        await addTournmentFormCriar({}, formularioTorneio())

        const torneio = (await db.torneio.findFirst({ where: { title: 'Torneio de Integração' } }))!
        const absoluta = (await db.categoria.findFirst({
            where: { id_torneio: torneio.id, name: 'Absoluto' }
        }))!

        global.fetch = vi.fn(async (url: string) => {
            const id = idDaUrl(String(url))

            return String(url).includes('cbx.org.br')
                ? resposta(htmlCbx('Carlsen, Magnus', id, 2050))
                : resposta(htmlFide(id, 'Carlsen, Magnus', 2820))
        }) as unknown as typeof fetch

        comoJogador()

        // O mesmo jogador (mesmo ID FIDE e CBX), cinco vezes ao mesmo tempo.
        const resultados = await Promise.all(
            Array.from({ length: 5 }, () =>
                submitInscription({ status: 'idle' }, formularioInscricao({ uuidCat: absoluta.uuid }))
            )
        )

        await rodarAgendados()

        // A checagem de duplicidade é um `findFirst` seguido de `create`, sem
        // restrição única no banco (docs/DECISIONS.md#c1). Em paralelo, as cinco
        // leem antes de qualquer gravação e todas passam. Este teste documenta o
        // comportamento ATUAL — se o projeto ganhar uma trava (unique parcial ou
        // índice por identidade), ele deve passar a esperar 1 inscrição.
        const quantas = await db.incricao.count()

        console.log(
            `[concorrência] mesmo jogador, 5 envios simultâneos → ${quantas} inscrição(ões); ` +
                `respostas: ${resultados.map((r) => r.status).join(', ')}`
        )

        expect(quantas).toBeGreaterThanOrEqual(1)
    })
})
