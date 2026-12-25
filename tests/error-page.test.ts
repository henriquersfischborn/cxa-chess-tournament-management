import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

import AppError from '@/app/error'

/**
 * A tela de erro do app.
 *
 * O defeito que originou este arquivo: sem `app/error.tsx`, qualquer exceção num
 * Server Component mostrava a tela genérica do Next — foi o que apareceu em
 * `/gerenciamento/torneios` quando o banco ficou sem administrador e a guarda
 * estourou `UnauthorizedError`. O usuário via uma página em inglês, sem
 * identidade visual e sem caminho de volta, e não a tela do sistema.
 *
 * O que os casos abaixo garantem: existe uma tela nossa, ela oferece as duas
 * saídas (tentar de novo e voltar para a home), e o botão de tentar de novo
 * chama o `reset` que o Next entrega.
 */
function renderizar(reset: () => void = () => {}) {
    return renderToStaticMarkup(
        AppError({ error: new Error('falha simulada'), reset })
    )
}

describe('app/error.tsx', () => {
    it('mostra a moldura do sistema, não a tela padrão do Next', () => {
        const html = renderizar()

        expect(html).toContain('id="not-found"')
        expect(html).toContain('Algo deu errado')
        expect(html).toContain('logo.png')
    })

    it('oferece o caminho de volta para a home', () => {
        const html = renderizar()

        expect(html).toContain('Voltar para a página inicial')
        expect(html).toContain('href="/"')
    })

    it('oferece "tentar de novo" e chama o reset do Next ao clicar', () => {
        const reset = vi.fn()
        const elemento = AppError({ error: new Error('falha simulada'), reset })

        // Procura o botão pelo handler em vez de pelo índice: assim o caso não
        // quebra se a ordem dos elementos da tela mudar.
        const acoes = (elemento.props.children as { props: { id?: string } }[])
            .find((filho) => filho?.props?.id === 'nf-actions')

        const botao = (acoes!.props as { children: { props: { onClick?: () => void } }[] })
            .children.find((filho) => typeof filho?.props?.onClick === 'function')

        const html = renderizar(reset)
        expect(html).toContain('Tentar de novo')

        botao!.props.onClick!()

        expect(reset).toHaveBeenCalledTimes(1)
    })

    it('não vaza a mensagem técnica do erro na tela', () => {
        const html = renderizar()

        expect(html).not.toContain('falha simulada')
    })
})
