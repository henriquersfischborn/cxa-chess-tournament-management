import { describe, expect, it } from 'vitest'

import {
    agoraDoTorneio,
    anoDoTorneio,
    formatarDataDoTorneio,
    formatarHoraDoTorneio,
    lerDataEHora,
    mesDoTorneio
} from '@/lib/data-torneio'

/**
 * As datas do torneio são hora de parede de Araranguá guardada sem
 * deslocamento. O que estes casos protegem é o que já quebrou em produção: a
 * hora gravada e a hora exibida mudavam conforme o fuso do processo (o servidor
 * local roda em `America/Sao_Paulo`, a Vercel em UTC).
 */
describe('data e hora do torneio', () => {
    it('grava a hora digitada sem deslocamento de fuso', () => {
        const data = lerDataEHora('25/12/2026', '15:30')

        expect(data?.toISOString()).toBe('2026-12-25T15:30:00.000Z')
    })

    it('exibe exatamente a hora gravada, qualquer que seja o fuso do processo', () => {
        const data = new Date(Date.UTC(2026, 11, 25, 15, 30))

        expect(formatarDataDoTorneio(data)).toBe('25/12/2026')
        expect(formatarHoraDoTorneio(data)).toBe('15:30')
        expect(anoDoTorneio(data)).toBe(2026)
        expect(mesDoTorneio(data)).toBe(11)
    })

    it('ida e volta preservam a hora digitada', () => {
        for (const hora of ['00:00', '07:05', '15:30', '23:59']) {
            const data = lerDataEHora('01/03/2027', hora)

            expect(data).not.toBeNull()
            expect(formatarHoraDoTorneio(data as Date)).toBe(hora)
        }
    })

    it('recusa data e hora que não existem', () => {
        expect(lerDataEHora('31/02/2026', '10:00')).toBeNull()
        expect(lerDataEHora('01/13/2026', '10:00')).toBeNull()
        expect(lerDataEHora('01/03/2026', '24:00')).toBeNull()
        expect(lerDataEHora('01/03/2026', '12:75')).toBeNull()
        expect(lerDataEHora('01/03/2026', '')).toBeNull()
        expect(lerDataEHora('', '10:00')).toBeNull()
        expect(lerDataEHora(undefined, undefined)).toBeNull()
    })

    it('"agora" sai na hora de parede de Araranguá, não em UTC', () => {
        const agora = agoraDoTorneio()

        const partes: Record<string, string> = {}

        for (const parte of new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23'
        }).formatToParts(new Date())) {
            partes[parte.type] = parte.value
        }

        const esperado = Date.UTC(
            Number(partes.year),
            Number(partes.month) - 1,
            Number(partes.day),
            Number(partes.hour),
            Number(partes.minute)
        )

        // As duas leituras são do mesmo instante; o minuto pode virar entre elas.
        expect(Math.abs(agora.getTime() - esperado)).toBeLessThan(60_000)
    })
})
