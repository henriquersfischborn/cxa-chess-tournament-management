import 'server-only'

import { redirect } from 'next/navigation'
import { requireAdmin, requireUser, UnauthorizedError, type SessionUser } from './auth-guard'

/**
 * Guardas para **páginas** (Server Components).
 *
 * A diferença em relação a `requireAdmin`/`requireUser` é o que acontece quando
 * a sessão não tem permissão: aqui o usuário é mandado para a home; lá o erro é
 * lançado.
 *
 * **Por que duas versões.** Um `throw` dentro de um Server Component não tem
 * onde ser tratado. Sem `app/error.tsx`, o Next mostrava a tela de erro dele —
 * sem identidade visual e sem caminho de volta (era o K11). Foi exatamente o que
 * aconteceu em `/gerenciamento/torneios` (e em todas as outras telas do painel):
 * o banco ficou sem nenhum administrador, o JWT ainda dizia `admin: true`
 * (congelado por até 30 dias), o `proxy.ts` liberou a navegação e a página
 * estourou `UnauthorizedError` no render — o usuário via a página de erro do
 * Next/Vercel em vez de qualquer tela do sistema.
 *
 * Em Server Action o desenho continua sendo o do `auth-guard`: **lançar** é o
 * contrato, e quem chama captura o `UnauthorizedError` e devolve mensagem ao
 * formulário ([`DECISIONS.md`](../docs/DECISIONS.md), B3). Por isso este módulo
 * é separado em vez de mudar o `auth-guard.ts`, que é a fronteira de
 * autorização do sistema.
 *
 * O `redirect` é o mesmo destino que o `proxy.ts` usa para quem não é
 * administrador: a home. Ele lança `NEXT_REDIRECT`, e esse erro **não** pode ser
 * engolido — por isso o `catch` só trata `UnauthorizedError` e repassa o resto.
 */

/** Exige administrador; sem permissão, redireciona para a home. */
export async function requireAdminPage(): Promise<SessionUser> {
    try {
        return await requireAdmin()
    } catch (error) {
        if (error instanceof UnauthorizedError) {
            redirect('/')
        }

        throw error
    }
}

/** Exige usuário autenticado; sem sessão, redireciona para a home. */
export async function requireUserPage(): Promise<SessionUser> {
    try {
        return await requireUser()
    } catch (error) {
        if (error instanceof UnauthorizedError) {
            redirect('/')
        }

        throw error
    }
}
