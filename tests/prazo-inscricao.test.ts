import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Regressão do prazo de inscrição.
 *
 * `date_inscri` é hora de parede de Araranguá (ver `lib/data-torneio.ts`), e a
 * action comparava com `new Date()` — o instante em UTC, três horas à frente.
 * Resultado: quem tentava se inscrever às 15:55 num torneio que fecha às 18:00
 * ouvia "o prazo de inscrições deste torneio terminou".
 *
 * O teste prende o relógio num instante conhecido (18:55 UTC = 15:55 em
 * Araranguá) para valer em qualquer máquina.
 */

const { categoriaFindFirst, authMock } = vi.hoisted(() => ({
    categoriaFindFirst: vi.fn(),
    authMock: vi.fn()
}))

vi.mock('@/lib/db', () => ({
    default: {
        categoria: { findFirst: categoriaFindFirst },
        incricao: { findFirst: vi.fn().mockResolvedValue(null) }
    }
}))

vi.mock('@/auth', () => ({ auth: authMock }))
vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ getSupabaseAdmin: vi.fn() }))
vi.mock('@/app/api/email/new-inscription/send', () => ({ sendNewInscription: vi.fn() }))
vi.mock('@/app/api/email/inscription-solicited/send', () => ({ sendRequestedMessageEmail: vi.fn() }))

import { submitInscription } from '@/app/torneios-abertos/[torneio]/form/submit-inscription'

/** Instante em que o problema aparecia: 15:55 em Araranguá, 18:55 em UTC. */
const AGORA_UTC = '2026-12-25T18:55:00.000Z'

/** 18:00 e 15:00 do dia 25/12/2026, como o formulário gravaria (hora de parede). */
const FECHA_AS_18 = new Date(Date.UTC(2026, 11, 25, 18, 0))
const FECHOU_AS_15 = new Date(Date.UTC(2026, 11, 25, 15, 0))

function formulario() {
    const form = new FormData()

    form.set('name', 'Jogador de Teste')
    form.set('city', 'Araranguá')
    form.set('borndate', '01/01/2000')
    form.set('genre', 'masc')
    form.set('uuidCat', 'categoria-de-teste')
    // Aceite dos termos: obrigatório desde que a caixa entrou na inscrição.
    form.set('acceptTerms', 'true')

    return form
}

function categoriaComPrazo(dateInscri: Date) {
    return {
        uuid: 'categoria-de-teste',
        id_torneio: BigInt(1),
        name: 'Absoluto',
        value: 50,
        min_y: 1900,
        max_y: 2026,
        default_division: BigInt(1),
        divisoes: { id: BigInt(1), name: 'Absoluto', genre: 'ambos', isAbsolute: true },
        torneio: {
            title: 'Torneio de Teste',
            date_inscri: dateInscri,
            inscri_closed_by_arbiter: false,
            tempo_torneio_time_digitalTotempo: { time: 10, plus: 0 }
        }
    }
}

beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(AGORA_UTC))

    // Sem sessão: a action segue até a checagem de sessão, que é o "passou do
    // prazo" do teste — ou seja, o prazo **não** bloqueou.
    authMock.mockReset().mockResolvedValue(null)
})

afterEach(() => {
    vi.useRealTimers()
})

describe('prazo de inscrição na hora de parede do torneio', () => {
    it('aceita inscrição num torneio que fecha às 18:00 quando são 15:55 em Araranguá', async () => {
        categoriaFindFirst.mockResolvedValue(categoriaComPrazo(FECHA_AS_18))

        const resultado = await submitInscription({ status: 'idle' }, formulario())
        const mensagem = 'message' in resultado ? resultado.message : ''

        // Passou da checagem de prazo: quem barrou foi a falta de sessão, não a data.
        expect(resultado).toMatchObject({ status: 'error' })
        expect(mensagem).not.toMatch(/prazo/i)
        expect(mensagem).toMatch(/sess[ãa]o/i)
    })

    it('continua recusando quando o prazo realmente venceu', async () => {
        categoriaFindFirst.mockResolvedValue(categoriaComPrazo(FECHOU_AS_15))

        const resultado = await submitInscription({ status: 'idle' }, formulario())
        const mensagem = 'message' in resultado ? resultado.message : ''

        expect(resultado).toMatchObject({ status: 'error' })
        expect(mensagem).toMatch(/prazo de inscri[çc][õo]es.*terminou/i)
    })
})
