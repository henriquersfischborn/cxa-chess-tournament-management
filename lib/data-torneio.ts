/**
 * Data e hora do torneio (`date_event` e `date_inscri`).
 *
 * As duas colunas são `timestamptz`, mas o que o administrador digita é **hora
 * de parede** — "o torneio começa às 15:00", sem fuso. O código antigo montava a
 * data com `new Date(ano, mes - 1, dia, horas, minutos)`, que interpreta a hora
 * digitada no fuso do **processo**: o servidor local roda em
 * `America/Sao_Paulo` e a Vercel roda em UTC, então a mesma hora digitada era
 * gravada — e exibida — com três horas de diferença dependendo de onde o código
 * rodava. Era isso que fazia a lista de torneios mostrar uma hora que não era a
 * do torneio.
 *
 * A regra agora é uma só e não depende de onde o código roda:
 *
 * 1. **gravar** (`lerDataEHora`): a hora digitada é gravada como está, via
 *    `Date.UTC(...)`. O valor guardado carrega a hora de parede;
 * 2. **exibir** (`formatarDataDoTorneio`, `formatarHoraDoTorneio`): a formatação
 *    também é em UTC, então mostra exatamente o que foi digitado, em servidor
 *    ou em componente de cliente;
 * 3. **comparar com agora** (`agoraDoTorneio`): o "agora" é convertido para a
 *    hora de parede de Araranguá para que o prazo de inscrição feche na hora
 *    certa para quem está no clube, e não três horas antes.
 *
 * Sem `server-only`: os componentes de cliente (formulário de edição, campo de
 * hora) também precisam formatar.
 */

/** Fuso em que o clube marca os horários. A hora gravada é a hora de parede daqui. */
export const FUSO_DO_TORNEIO = 'America/Sao_Paulo'

/**
 * Formata o instante atual nas partes da hora de parede de Araranguá.
 * `hourCycle: 'h23'` evita o "24" que alguns ICU devolvem para a meia-noite.
 */
const HORA_DE_PAREDE = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO_DO_TORNEIO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
})

/**
 * Agora, no mesmo formato em que as datas do torneio são guardadas.
 *
 * É o valor a usar em qualquer comparação com `date_event`/`date_inscri`
 * (prazo de inscrição aberto ou fechado, por exemplo). `new Date()` continua
 * certo para data de nascimento, que é `DATE` sem hora.
 */
export function agoraDoTorneio(): Date {
    const partes: Record<string, string> = {}

    for (const parte of HORA_DE_PAREDE.formatToParts(new Date())) {
        partes[parte.type] = parte.value
    }

    return new Date(Date.UTC(
        Number(partes.year),
        Number(partes.month) - 1,
        Number(partes.day),
        Number(partes.hour),
        Number(partes.minute),
        Number(partes.second)
    ))
}

/**
 * `dd/mm/aaaa` + `hh:mm` digitados no formulário → data do torneio.
 *
 * Devolve `null` quando falta alguma parte ou quando a data/hora não existe
 * (31/02, mês 13, 24:00, 12:75) — quem chama decide a mensagem.
 */
export function lerDataEHora(
    textoData: string | null | undefined,
    textoHora: string | null | undefined
): Date | null {
    if (!textoData || !textoHora) {
        return null
    }

    const [dia, mes, ano] = textoData.split('/').map(Number)
    const [horas, minutos] = textoHora.split(':').map(Number)

    if (![dia, mes, ano, horas, minutos].every((numero) => Number.isInteger(numero))) {
        return null
    }

    if (horas < 0 || horas > 23 || minutos < 0 || minutos > 59) {
        return null
    }

    const data = new Date(Date.UTC(ano, mes - 1, dia, horas, minutos))

    // 31/02 vira 03/03 sem aviso: conferir as três partes pega esse caso.
    if (
        data.getUTCFullYear() !== ano ||
        data.getUTCMonth() !== mes - 1 ||
        data.getUTCDate() !== dia
    ) {
        return null
    }

    return data
}

/** Data do torneio no formato `dd/mm/aaaa`, como foi digitada. */
export function formatarDataDoTorneio(data: Date): string {
    return data.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

/** Hora do torneio no formato `hh:mm`, como foi digitada. */
export function formatarHoraDoTorneio(data: Date): string {
    return data.toLocaleTimeString('pt-BR', {
        timeZone: 'UTC',
        hour: '2-digit',
        minute: '2-digit'
    })
}

/** Ano do torneio, na hora de parede em que ele foi marcado. */
export function anoDoTorneio(data: Date): number {
    return data.getUTCFullYear()
}

/**
 * Mês do torneio (0 = janeiro), na hora de parede em que ele foi marcado.
 * Mesma base do `getMonth()` que as listagens já usavam.
 */
export function mesDoTorneio(data: Date): number {
    return data.getUTCMonth()
}
