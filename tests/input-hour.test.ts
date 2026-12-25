import { describe, expect, it } from 'vitest'

import { backspaceAntesDoSeparador, normalizeHourInput } from '@/components/ui/input-hour'

/**
 * A máscara do campo de hora é a mesma do campo de data, separada em hora e
 * minutos. O comportamento que estes casos protegem é o que o usuário relatou:
 * apagar um dígito "desconfigurava tudo", porque a máscara antiga colava os
 * quatro dígitos e regravava o campo a cada tecla.
 */
describe('máscara do campo de hora', () => {
    const digitar = (texto: string) => normalizeHourInput(texto, texto.length).value

    it('agrupa em hora e minutos conforme os dígitos chegam', () => {
        expect(digitar('1')).toBe('1')
        expect(digitar('18')).toBe('18')
        expect(digitar('183')).toBe('18:3')
        expect(digitar('1830')).toBe('18:30')
    })

    it('apagar um dígito da hora não mexe nos minutos', () => {
        expect(digitar('8:00')).toBe('8:00')
        expect(digitar('1:30')).toBe('1:30')
    })

    it('apagar um dígito dos minutos não mexe na hora', () => {
        expect(digitar('18:5')).toBe('18:5')
        expect(digitar('18:0')).toBe('18:0')
    })

    it('limita a hora a 23 e o minuto a 59', () => {
        expect(digitar('25')).toBe('23')
        expect(digitar('18:60')).toBe('18:59')
        expect(digitar('2960')).toBe('23:59')
    })

    it('não deixa passar de quatro dígitos', () => {
        expect(digitar('183000')).toBe('18:30')
    })

    it('aceita os dois-pontos digitados pelo usuário', () => {
        expect(digitar('7:05')).toBe('7:05')
        expect(digitar('07::05')).toBe('07:05')
    })

    it('mantém o cursor sobre o mesmo dígito depois de reformatar', () => {
        // Depois do "9" de "18:30" o cursor pula os dois-pontos, como no campo
        // de data: o próximo dígito já cai nos minutos.
        expect(normalizeHourInput('1830', 2)).toEqual({ value: '18:30', caret: 3 })
    })
})

describe('Backspace no campo de hora', () => {
    it('com o cursor depois dos dois-pontos, apaga o último dígito da hora', () => {
        expect(backspaceAntesDoSeparador('18:30', 3)).toEqual({ value: '1:30', caret: 1 })
    })

    it('devolve null nos casos em que o navegador deve apagar sozinho', () => {
        // Sobre um dígito dos minutos.
        expect(backspaceAntesDoSeparador('18:30', 5)).toBeNull()
        // Entre a hora e os dois-pontos: apaga o "8" normalmente.
        expect(backspaceAntesDoSeparador('18:30', 2)).toBeNull()
        // No começo do campo.
        expect(backspaceAntesDoSeparador('18:30', 1)).toBeNull()
    })
})
