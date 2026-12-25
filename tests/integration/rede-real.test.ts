/**
 * Carga de inscrições com as consultas oficiais REAIS.
 *
 * Diferente de `system.test.ts`, aqui `global.fetch` **não** é substituído: as
 * 40 inscrições simultâneas fazem de verdade as consultas à FIDE
 * (`ratings.fide.com`) e à CBX (`cbx.org.br`) — duas por jogador, uma em cada
 * site, fora as repetições que `verify-player.ts` faz quando a resposta falha.
 *
 * Por tocar a internet, este arquivo fica **desligado por padrão**:
 *
 *   CXA_TESTE_REDE=1 node scripts/test-schema.mjs test tests/integration/rede-real.test.ts
 *
 * O que ele mede: tempo de parede das 40 inscrições em paralelo, cada
 * requisição (host, status HTTP, latência, tamanho), quantas inscrições foram
 * gravadas e quantas ficaram com rating oficial. O que ele NÃO garante é o
 * resultado das consultas — depende do que os sites oficiais responderem hoje,
 * e a inscrição é desenhada para não falhar quando eles não respondem.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { conferirProducaoIntacta, exigirSchemaDeTeste, limparBancoDeTeste } from './guarda-banco'

exigirSchemaDeTeste()

/* ------------------------------------------------------------------ *
 * Dublês (tudo menos a rede)
 * ------------------------------------------------------------------ */

const { estado, afterQueue, storage } = vi.hoisted(() => {
    const storage = {
        arquivos: new Set<string>(),
        upload(caminho: string) {
            this.arquivos.add(caminho)
            return { error: null }
        }
    }

    return {
        storage,
        afterQueue: [] as Array<() => unknown>,
        estado: { sessoes: [] as string[] }
    }
})

vi.mock('next/server', () => ({
    after: (tarefa: () => unknown) => {
        afterQueue.push(tarefa)
    },
    NextResponse: { json: (corpo: unknown, init?: unknown) => ({ corpo, init }) }
}))

vi.mock('@/auth', () => ({
    auth: async () => {
        const email = estado.sessoes.shift()
        return email ? { user: { email } } : null
    },
    signIn: async () => {},
    signOut: async () => {},
    handlers: {}
}))

vi.mock('@/lib/supabase', () => ({
    getSupabaseAdmin: async () => ({ storage: { from: () => storage } })
}))

vi.mock('@/app/api/email/new-inscription/send', () => ({
    sendNewInscription: async () => ({ success: true })
}))

vi.mock('@/app/api/email/inscription-solicited/send', () => ({
    sendRequestedMessageEmail: async () => ({ success: true })
}))

import db from '@/lib/db'
import { submitInscription } from '@/app/torneios-abertos/[torneio]/form/submit-inscription'

/* ------------------------------------------------------------------ *
 * Carga
 * ------------------------------------------------------------------ */

const QUANTOS = 40
const ANO_ATUAL = new Date().getFullYear()

type Requisicao = {
    host: string
    url: string
    status: number
    ms: number
    bytes: number
    erro?: string
}

/** Toda requisição HTTP que sair do processo passa por aqui. */
const requisicoes: Requisicao[] = []

/**
 * Envolve o `fetch` real (sem trocá-lo por dublê): a rede continua sendo a
 * rede, mas cada chamada fica registrada com status e latência.
 */
function instrumentarFetch() {
    const fetchReal = globalThis.fetch

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        const inicio = Date.now()

        try {
            const resposta = await fetchReal(input as RequestInfo, init)
            let bytes = 0

            try {
                bytes = (await resposta.clone().text()).length
            } catch {
                // corpo já consumido / ilegível: o tamanho é só informativo
            }

            requisicoes.push({
                host: new URL(url).hostname,
                url,
                status: resposta.status,
                ms: Date.now() - inicio,
                bytes
            })

            return resposta
        } catch (erro) {
            requisicoes.push({
                host: new URL(url).hostname,
                url,
                status: 0,
                ms: Date.now() - inicio,
                bytes: 0,
                erro: erro instanceof Error ? erro.message : String(erro)
            })
            throw erro
        }
    }) as typeof fetch
}

function formulario(uuidCat: string, idfide: string, idcbx: string) {
    const form = new FormData()

    form.set('name', 'Teste de Carga')
    form.set('city', 'Araranguá')
    form.set('borndate', '30/11/1990')
    form.set('genre', 'masc')
    form.set('uuidCat', uuidCat)
    form.set('division', 'Absoluto')
    form.set('hasFide', 'true')
    form.set('idfide', idfide)
    form.set('idcbx', idcbx)

    return form
}

/**
 * IDs usados na carga.
 *
 * Dois são reais e conhecidos (um da FIDE e um da CBX) para haver pelo menos
 * uma consulta com jogador encontrado; o resto é sintético, o que exercita o
 * caminho "não encontrado" — e o HTTP é o mesmo.
 */
const IDS = Array.from({ length: QUANTOS }, (_, i) => ({
    fide: String(1_503_014 + i * 7),
    cbx: String(25_108 + i)
}))

describe.skipIf(process.env.CXA_TESTE_REDE !== '1')(
    'Rede real: 40 inscrições simultâneas com FIDE e CBX',
    () => {
        let uuidCat = ''

        beforeAll(async () => {
            await limparBancoDeTeste()

            const ritmo = await db.tempo.create({ data: { time: 10, plus: 0 } })

            const torneio = await db.torneio.create({
                data: {
                    title: 'Carga de Rede',
                    local: 'Sede do CXA',
                    date_event: new Date(Date.now() + 30 * 86_400_000),
                    date_inscri: new Date(Date.now() + 20 * 86_400_000),
                    time_digital: ritmo.id,
                    time_analog: ritmo.id
                }
            })

            const absoluta = await db.divisoes.create({
                data: { name: 'Absoluto', id_torneio: torneio.id, isAbsolute: true, genre: 'ambos' }
            })

            await db.divisoes.create({
                data: { name: 'Masculino', id_torneio: torneio.id, genre: 'masculino' }
            })

            const categoria = await db.categoria.create({
                data: {
                    name: 'Absoluto',
                    id_torneio: torneio.id,
                    value: 50,
                    min_y: 1900,
                    max_y: ANO_ATUAL - 19,
                    default_division: absoluta.id
                }
            })

            uuidCat = categoria.uuid

            for (let i = 0; i < QUANTOS; i++) {
                await db.usuario.create({
                    data: { email: `carga${i + 1}@teste.invalid`, password: 'x' }
                })
            }

            estado.sessoes = Array.from({ length: QUANTOS }, (_, i) => `carga${i + 1}@teste.invalid`)

            instrumentarFetch()
        }, 120_000)

        afterAll(async () => {
            await conferirProducaoIntacta()
            await db.$disconnect()
        })

        it(
            'dispara as 40 inscrições em paralelo e mede as consultas oficiais',
            async () => {
                const inicio = Date.now()

                const resultados = await Promise.all(
                    IDS.map((ids) =>
                        submitInscription({ status: 'idle' }, formulario(uuidCat, ids.fide, ids.cbx))
                    )
                )

                const duracaoEnvioMs = Date.now() - inicio

                // O que as actions agendaram com `after()` roda depois da
                // resposta — em produção também roda, então entra na conta.
                const fila = [...afterQueue]
                afterQueue.length = 0

                const inicioPos = Date.now()

                for (const tarefa of fila) await tarefa()

                const duracaoPosMs = Date.now() - inicioPos

                /* ---------------- números ---------------- */

                const porStatus = new Map<number, number>()

                for (const r of requisicoes) {
                    porStatus.set(r.status, (porStatus.get(r.status) ?? 0) + 1)
                }

                const latencias = requisicoes.map((r) => r.ms).sort((a, b) => a - b)
                const percentil = (p: number) =>
                    latencias.length === 0
                        ? 0
                        : latencias[Math.min(latencias.length - 1, Math.floor(p * latencias.length))]

                const inscricoes = await db.incricao.findMany()

                const relatorio = {
                    inscricoesGravadas: inscricoes.length,
                    respostasSucesso: resultados.filter((r) => r.status === 'success').length,
                    respostasErro: resultados.filter((r) => r.status === 'error').length,
                    comRatingFide: inscricoes.filter((i) => i.rtg_fide !== null).length,
                    comRatingCbx: inscricoes.filter((i) => i.rtg_cbx !== null).length,
                    duracaoEnvioMs,
                    duracaoPosRespostaMs: duracaoPosMs,
                    requisicoesHttp: requisicoes.length,
                    porHost: {
                        fide: requisicoes.filter((r) => r.host.includes('fide')).length,
                        cbx: requisicoes.filter((r) => r.host.includes('cbx')).length,
                        outros: requisicoes.filter(
                            (r) => !r.host.includes('fide') && !r.host.includes('cbx')
                        ).length
                    },
                    /* status 0 = a requisição nem chegou a ter resposta (timeout/erro de rede) */
                    porStatus: Object.fromEntries([...porStatus.entries()].sort((a, b) => a[0] - b[0])),
                    latenciaMs: {
                        min: latencias[0] ?? 0,
                        p50: percentil(0.5),
                        p95: percentil(0.95),
                        max: latencias[latencias.length - 1] ?? 0
                    }
                }

                console.log('[rede-real]', JSON.stringify(relatorio, null, 2))

                /* ---------------- o que o sistema promete ---------------- */

                // O desenho da action garante a inscrição mesmo com os sites
                // fora do ar; a carga não pode transformar isso em erro.
                expect(resultados.every((r) => r.status === 'success')).toBe(true)
                expect(inscricoes).toHaveLength(QUANTOS)
                expect(new Set(inscricoes.map((i) => i.id_usuario)).size).toBe(QUANTOS)
                expect(requisicoes.length).toBeGreaterThanOrEqual(QUANTOS)
            },
            180_000
        )
    }
)
