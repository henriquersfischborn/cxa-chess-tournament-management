/**
 * O título do torneio é o identificador dele na URL (`/torneios-abertos/<slug>`
 * e `/gerenciamento/torneios/<slug>/editar`).
 *
 * O título é texto livre digitado no formulário, então pode ter acento, `°`,
 * `#`, `/`... Duas coisas acontecem na ida para a URL:
 *
 * - os espaços viram `~`, senão o título ocuparia vários segmentos de caminho;
 * - o resto é percent-encoded, senão `#` e `?` cortariam a URL e um `°` cru
 *   viraria bytes fora do ASCII.
 *
 * `slugToTitle` desfaz as duas. Ele **não** pode contar com o Next para
 * decodificar: a partir do Next 16 o `params` das rotas dinâmicas chega cru,
 * exatamente como veio na URL. Era esse o defeito que fazia o torneio
 * "3° Edição Amistoso Araranguá" redirecionar para `/torneios-abertos` — o
 * segmento chegava como `3%C2%B0~Edi%C3%A7%C3%A3o~...` e a busca por título não
 * achava nada. Títulos só com ASCII (`Torneio~1`) passavam, o que escondia o
 * problema.
 */

/** Título do torneio -> segmento de URL. */
export function titleToSlug(title: string): string {
    return encodeURIComponent(title.split(' ').join('~'))
}

/** Segmento de URL -> título do torneio. */
export function slugToTitle(slug: string): string {
    let decoded = slug

    try {
        decoded = decodeURIComponent(slug)
    } catch {
        // Segmento com `%` solto: segue com o texto como veio em vez de estourar
        // a página inteira.
    }

    return decoded.split('~').join(' ')
}
