'use client'

// Reaproveita o CSS da tela de 404: a mensagem muda, a moldura é a mesma.
// O nome do arquivo não pode voltar a ser "not-found.css" — ver o comentário
// no topo do CSS.
import './not-found-page.css'

// Não exporte `metadata` daqui: `error.tsx` é Client Component e o Next recusa
// o export. O título da aba fica o do layout raiz.

/**
 * Tela de erro das rotas. Cobre qualquer exceção que escape de um Server
 * Component (banco fora do ar, variável de ambiente ausente, guarda de
 * autorização) **abaixo do layout raiz**.
 *
 * Sem este arquivo, o Next mostra a tela de erro genérica dele: nenhuma
 * identidade visual e nenhum caminho de volta — foi o que apareceu em
 * `/gerenciamento/torneios` (ver [`TROUBLESHOOTING.md`](../docs/TROUBLESHOOTING.md)).
 *
 * `reset` é o que o Next entrega para tentar renderizar o trecho de novo. Ele
 * resolve o caso passageiro (uma consulta que falhou uma vez); para o caso
 * permanente — a sessão não é mais de administrador, por exemplo — o botão de
 * voltar para a home é a saída.
 *
 * Continua valendo: exceção no **layout raiz** não passa por aqui; para isso
 * seria preciso um `global-error.tsx`.
 */
export default function Error({
    reset
}: {
    error: Error & { digest?: string }
    reset: () => void
}) {
    return (
        <div id='not-found'>
            <img
                src='/logo.png'
                alt='Clube de Xadrez Araranguá'
                width='190'
                height='auto'
                fetchPriority='low'
                decoding='async'
            />

            <h1>Algo deu errado</h1>

            <p id='nf-text'>
                Não foi possível carregar esta página. Pode ser uma falha
                passageira — tente de novo. Se continuar, volte para a página
                inicial e entre novamente no sistema.
            </p>

            <div id='nf-actions'>
                <button className='button red' onClick={() => reset()}>Tentar de novo</button>
                <a href='/' className='button black'>Voltar para a página inicial</a>
            </div>
        </div>
    )
}
