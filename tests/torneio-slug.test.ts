import { describe, expect, it } from 'vitest'

import { slugToTitle, titleToSlug } from '@/lib/torneio-slug'

/**
 * O título do torneio é o identificador dele na URL, e o Next entrega o segmento
 * percent-encoded em `params`. Estes casos cobrem o caminho de ida (link) e de
 * volta (busca no banco) para os títulos que já quebraram a navegação.
 */
describe('slug do título do torneio', () => {
    it('ida e volta preservam um título com acentos e "°"', () => {
        const titulo = '3° Edição Amistoso Araranguá'

        const slug = titleToSlug(titulo)

        expect(slug).toBe('3%C2%B0~Edi%C3%A7%C3%A3o~Amistoso~Ararangu%C3%A1')
        expect(slugToTitle(slug)).toBe(titulo)
    })

    it('ida e volta preservam um título só com ASCII', () => {
        expect(titleToSlug('Torneio 1')).toBe('Torneio~1')
        expect(slugToTitle('Torneio~1')).toBe('Torneio 1')
    })

    it('os espaços viram "~", nunca "%20"', () => {
        expect(titleToSlug('Copa de Verão')).not.toContain('%20')
    })

    it('caracteres que cortariam a URL vão escapados', () => {
        const titulo = 'Aberto 100% #1 / Etapa 2?'

        const slug = titleToSlug(titulo)

        expect(slug).not.toMatch(/[#/?]/)
        expect(slugToTitle(slug)).toBe(titulo)
    })

    it('segmento com "%" solto não estoura a página', () => {
        expect(() => slugToTitle('100%~Aberto')).not.toThrow()
        expect(slugToTitle('100%~Aberto')).toBe('100% Aberto')
    })

    it('segmento que chega já decodificado continua funcionando', () => {
        expect(slugToTitle('3°~Edição~Amistoso~Araranguá')).toBe('3° Edição Amistoso Araranguá')
    })
})
