import './unique.css'
import './responsive.css'

/**
 * Moldura das páginas institucionais: Termos de uso e Política de privacidade.
 *
 * As duas rotas ficam no mesmo grupo de rota `(legal)`, que não aparece na URL,
 * para compartilharem esta folha de estilo — é o par `unique.css` +
 * `responsive.css` da rota, só que em comum às duas páginas.
 *
 * Não há checagem de acesso: as duas são públicas de propósito (é o que permite
 * abrir o link dentro da inscrição) e o `proxy.ts` não cobre estes caminhos.
 */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
    return (
        <div id='legal-page'>
            <div id='legal-content'>{children}</div>
        </div>
    )
}
