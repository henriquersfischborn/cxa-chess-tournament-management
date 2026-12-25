import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Regressão do aceite dos termos de uso.
 *
 * A caixa da página de inscrição bloqueia o botão, mas `submitInscription` é um
 * endpoint POST público: sem a checagem no servidor, dá para criar a inscrição
 * mandando o formulário na mão sem aceitar os termos e a política de
 * privacidade. O teste também garante que a recusa acontece antes de qualquer
 * consulta ao banco.
 */

const { categoriaFindFirst, incricaoCreate } = vi.hoisted(() => ({
    categoriaFindFirst: vi.fn(),
    incricaoCreate: vi.fn()
}))

vi.mock('@/lib/db', () => ({
    default: {
        categoria: { findFirst: categoriaFindFirst },
        incricao: { create: incricaoCreate, findFirst: vi.fn().mockResolvedValue(null) }
    }
}))

vi.mock('@/auth', () => ({ auth: vi.fn() }))
vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ getSupabaseAdmin: vi.fn() }))
vi.mock('@/app/api/email/new-inscription/send', () => ({ sendNewInscription: vi.fn() }))
vi.mock('@/app/api/email/inscription-solicited/send', () => ({ sendRequestedMessageEmail: vi.fn() }))

import { submitInscription } from '@/app/torneios-abertos/[torneio]/form/submit-inscription'

const estadoInicial = { status: 'idle' as const }

/** Formulário com todos os campos obrigatórios, menos o aceite. */
function formulario(aceite?: string) {
    const form = new FormData()

    form.set('name', 'Jogador de Teste')
    form.set('city', 'Araranguá')
    form.set('borndate', '01/01/2000')
    form.set('genre', 'masc')
    form.set('uuidCat', 'categoria-de-teste')
    form.set('hasFide', 'false')

    if (aceite !== undefined) form.set('acceptTerms', aceite)

    return form
}

beforeEach(() => {
    categoriaFindFirst.mockReset().mockResolvedValue(null)
    incricaoCreate.mockReset()
})

describe('aceite dos termos de uso', () => {
    it('recusa a inscrição quando a caixa não foi marcada', async () => {
        const resultado = await submitInscription(estadoInicial, formulario())
        const mensagem = 'message' in resultado ? resultado.message : ''

        expect(resultado).toMatchObject({ status: 'error' })
        expect(mensagem).toMatch(/termos de uso/i)
    })

    it('recusa quando o campo chega com outro valor', async () => {
        const resultado = await submitInscription(estadoInicial, formulario('false'))

        expect(resultado).toMatchObject({ status: 'error' })
        expect(incricaoCreate).not.toHaveBeenCalled()
    })

    it('recusa antes de consultar o banco', async () => {
        await submitInscription(estadoInicial, formulario())

        expect(categoriaFindFirst).not.toHaveBeenCalled()
    })
})
