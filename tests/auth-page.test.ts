import { beforeEach, describe, expect, it, vi } from 'vitest'

const { authMock, findUserByEmailMock } = vi.hoisted(() => ({
    authMock: vi.fn(),
    findUserByEmailMock: vi.fn()
}))

// `cache` do React precisa de um render em andamento; nos testes ele vira
// passagem direta para a função original. Mesmo tratamento de auth-guard.test.ts.
vi.mock('react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react')>()

    return {
        ...actual,
        cache: (fn: unknown) => fn
    }
})

vi.mock('@/auth', () => ({
    auth: authMock
}))

vi.mock('@/lib/user', () => ({
    findUserByEmail: findUserByEmailMock
}))

import { requireAdminPage, requireUserPage } from '@/lib/auth-page'

const usuarioComum = { id: 7, email: 'jogador@exemplo.com', admin: false, socio: false }
const usuarioAdmin = { id: 1, email: 'admin@exemplo.com', admin: true, socio: true }

beforeEach(() => {
    authMock.mockReset()
    findUserByEmailMock.mockReset()
})

/**
 * Destino do `redirect()` do Next, lido do mesmo jeito que ele lê: o digest é
 * `NEXT_REDIRECT;tipo;destino;status;`.
 *
 * É a asserção central deste arquivo: a página **desvia**, em vez de deixar o
 * `UnauthorizedError` subir e derrubar o render (o que mostrava a tela de erro
 * do Next em `/gerenciamento/torneios` — ver `docs/TROUBLESHOOTING.md`).
 */
function destinoDoDesvio(error: unknown): string | null {
    const digest = (error as { digest?: string } | null)?.digest

    if (typeof digest !== 'string' || !digest.startsWith('NEXT_REDIRECT;')) {
        return null
    }

    return digest.split(';').slice(2, -2).join(';')
}

async function erroDaLinha(executar: () => Promise<unknown>): Promise<unknown> {
    try {
        await executar()
    } catch (error) {
        return error
    }

    throw new Error('a guarda devolveu sessão para quem não tem permissão')
}

describe('requireAdminPage', () => {
    it('devolve o administrador', async () => {
        authMock.mockResolvedValue({ user: { email: usuarioAdmin.email } })
        findUserByEmailMock.mockResolvedValue(usuarioAdmin)

        await expect(requireAdminPage()).resolves.toMatchObject({ id: 1, admin: true })
    })

    it('sem sessão, desvia para a home em vez de lançar', async () => {
        authMock.mockResolvedValue(null)

        expect(destinoDoDesvio(await erroDaLinha(() => requireAdminPage()))).toBe('/')
    })

    it('usuário comum desvia para a home em vez de lançar', async () => {
        authMock.mockResolvedValue({ user: { email: usuarioComum.email } })
        findUserByEmailMock.mockResolvedValue(usuarioComum)

        expect(destinoDoDesvio(await erroDaLinha(() => requireAdminPage()))).toBe('/')
    })

    it('administrador revogado no banco desvia para a home, mesmo com o token dizendo que é admin', async () => {
        // O caso real que quebrou o painel: o JWT fica até 30 dias com
        // `admin: true` e o banco já respondeu `false`.
        authMock.mockResolvedValue({ user: { email: usuarioComum.email, admin: true } })
        findUserByEmailMock.mockResolvedValue({ ...usuarioComum, admin: false })

        expect(destinoDoDesvio(await erroDaLinha(() => requireAdminPage()))).toBe('/')
    })

    it('não esconde erro que não é de autorização', async () => {
        // Banco fora do ar, variável de ambiente ausente, consulta quebrada: tem
        // de continuar subindo para o `app/error.tsx`, e não virar um redirect.
        authMock.mockResolvedValue({ user: { email: usuarioAdmin.email } })
        findUserByEmailMock.mockRejectedValue(new Error('banco fora do ar'))

        await expect(requireAdminPage()).rejects.toThrow('banco fora do ar')
    })
})

describe('requireUserPage', () => {
    it('devolve o usuário autenticado', async () => {
        authMock.mockResolvedValue({ user: { email: usuarioComum.email } })
        findUserByEmailMock.mockResolvedValue(usuarioComum)

        await expect(requireUserPage()).resolves.toMatchObject({ id: 7, admin: false })
    })

    it('sessão que não existe mais no banco desvia para a home', async () => {
        authMock.mockResolvedValue({ user: { email: 'fantasma@exemplo.com' } })
        findUserByEmailMock.mockResolvedValue(null)

        expect(destinoDoDesvio(await erroDaLinha(() => requireUserPage()))).toBe('/')
    })

    it('não esconde erro que não é de autorização', async () => {
        authMock.mockResolvedValue({ user: { email: usuarioComum.email } })
        findUserByEmailMock.mockRejectedValue(new Error('conexão encerrada'))

        await expect(requireUserPage()).rejects.toThrow('conexão encerrada')
    })
})
