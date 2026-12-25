'use client'

import { useState } from "react"
import { formatarHoraDoTorneio, agoraDoTorneio } from "@/lib/data-torneio"

const CARACTERES_VALIDOS = 5

const isDigit = (char: string | undefined) => char !== undefined && char >= '0' && char <= '9'
const onlyDigits = (value: string) => value.replace(/\D/g, '')

/** Limita uma parte já completa ao máximo permitido (hora ≤ 23, minuto ≤ 59). */
function limitar(parte: string, maximo: number) {
    if (parte.length < 2) return parte

    const numero = Number(parte)

    return numero > maximo ? String(maximo) : parte
}

/**
 * Separa o texto digitado em hora e minutos. Gêmeo de `splitGroups` de
 * `input-date.tsx`, e é isso que conserta a digitação: cada parte é limitada
 * sozinha, então apagar um dígito dos minutos não mexe na hora, e o dígito que
 * passa do limite de uma parte vai para o começo da próxima.
 */
function splitGroups(value: string): string[] {
    const partes = value.split(':')

    if (partes.length === 1) {
        const digits = onlyDigits(value)

        return [limitar(digits.slice(0, 2), 23), limitar(digits.slice(2, 4), 59)]
    }

    const digits = partes.map(onlyDigits)
    let horas = digits[0] ?? ''
    let minutos = digits.slice(1).join('')

    if (horas.length > 2) {
        minutos = horas.slice(2) + minutos
        horas = horas.slice(0, 2)
    }

    return [limitar(horas, 23), limitar(minutos.slice(0, 2), 59)]
}

/** Monta o texto de volta, sem as partes vazias do final. */
function renderGroups(groups: string[]) {
    const partes = [...groups]

    while (partes.length > 1 && partes[partes.length - 1] === '') partes.pop()

    return partes.join(':')
}

/** Posição do cursor depois do enésimo dígito dentro do texto formatado. */
function caretAfterDigits(formatted: string, digitCount: number) {
    if (digitCount <= 0) return 0

    let seen = 0

    for (let index = 0; index < formatted.length; index++) {
        if (!isDigit(formatted[index])) continue

        seen++

        if (seen === digitCount) {
            let caret = index + 1

            while (caret < formatted.length && !isDigit(formatted[caret])) caret++

            return caret
        }
    }

    return formatted.length
}

/** Reformata o campo mantendo o cursor sobre o mesmo dígito. */
export function normalizeHourInput(rawValue: string, caretRaw: number) {
    const value = renderGroups(splitGroups(rawValue))
    const digitsBeforeCaret = onlyDigits(rawValue.slice(0, caretRaw)).length
    const caret = caretAfterDigits(value, Math.min(digitsBeforeCaret, onlyDigits(value).length))

    return { value, caret }
}

/**
 * Backspace com o cursor logo depois dos dois-pontos: apaga o último dígito da
 * hora em vez de não fazer nada. Devolve `null` quando é um Backspace comum,
 * para o navegador tratar.
 */
export function backspaceAntesDoSeparador(value: string, caret: number) {
    if (caret < 3) return null
    if (isDigit(value[caret - 1]) || !isDigit(value[caret - 2])) return null

    const { value: formatado } = normalizeHourInput(
        value.slice(0, caret - 2) + value.slice(caret - 1),
        caret - 1
    )

    // O cursor fica onde o dígito apagado estava (sem pular os dois-pontos).
    return { value: formatado, caret: Math.min(caret - 2, formatado.length) }
}

/** Hora atual no mesmo formato do campo (`hh:mm`). */
function horaAtual() {
    return formatarHoraDoTorneio(agoraDoTorneio())
}

type InputHourProps = {
    blur?: (input: HTMLInputElement) => void
    /** Valor inicial (`hh:mm`). Sem ele o campo começa vazio. */
    defaultValue?: string
    /**
     * Responde se a data que acompanha este campo é hoje (ou ainda está vazia).
     * Quando é, um horário já passado é trocado pelo horário atual ao sair do
     * campo — a mesma regra que `InputDate` aplica à data com `now`.
     */
    now?: () => boolean
}

export default function InputHour({blur, defaultValue, now}: InputHourProps) {
    const [error, setError] = useState<boolean>(false)

    function applyValue(input: HTMLInputElement, rawValue: string, caretRaw: number) {
        const { value, caret } = normalizeHourInput(rawValue, caretRaw)

        if (value !== rawValue) {
            input.value = value
            input.setSelectionRange(caret, caret)
        }
    }

    function handleInput(event: React.FormEvent<HTMLInputElement>) {
        const input = event.currentTarget

        applyValue(input, input.value, input.selectionStart ?? input.value.length)
    }

    function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
        if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
            return
        }

        if (event.key !== 'Backspace') return

        const input = event.currentTarget
        const caret = input.selectionStart ?? 0

        if (input.selectionStart !== input.selectionEnd) return

        const apagado = backspaceAntesDoSeparador(input.value, caret)

        if (!apagado) return

        event.preventDefault()

        input.value = apagado.value
        input.setSelectionRange(apagado.caret, apagado.caret)
    }

    function handleBlur(event: React.FocusEvent<HTMLInputElement>) {
        const input = event.currentTarget

        // Horário que já passou, com a data de hoje: vira o horário atual.
        // Antes de avisar o formulário, para ele conferir o valor já corrigido.
        if (now && now() && input.value.length === CARACTERES_VALIDOS && input.value < horaAtual()) {
            input.value = horaAtual()
        }

        if (blur) blur(input)

        setError(input.value !== '' && input.value.length !== CARACTERES_VALIDOS)
    }

    return (
        <>
            <input
                type="text"
                inputMode="numeric"
                name='hour'
                className='needed'
                autoComplete="off"
                placeholder="hh:mm"
                defaultValue={defaultValue}
                maxLength={CARACTERES_VALIDOS}
                onInput={handleInput}
                onKeyDown={handleKeyDown}
                onBlur={handleBlur}
            />
            {error ? (
                <p className="error">*Esta não é uma hora válida</p>
            ) : ('')}
        </>
    )
}
