'use server'

import { requireAdmin, UnauthorizedError } from "@/lib/auth-guard"
import db from "@/lib/db"
import { lerDataEHora } from "@/lib/data-torneio"
import { getSupabaseAdmin } from "@/lib/supabase"
import { NewTournment } from "@/lib/types"

/**
 * Criação de torneio.
 *
 * Regra de ouro desta action: **ela nunca lança por falha de negócio**. Uma
 * exceção não tratada aqui não tem onde ser capturada no cliente — o Next mostra
 * a tela de `app/error.tsx`, que usa o mesmo CSS da página de 404 e não diz nada
 * sobre o que aconteceu (foi o que o usuário via como "página 404"). O caminho
 * de falha é sempre devolver `{ message }` e deixar o formulário exibir o texto.
 * Só a falta de sessão administrativa já era tratada; o resto não era.
 *
 * O que muda em relação à versão anterior:
 * 1. os campos do `FormData` são lidos e validados antes de tocar no banco, e
 *    um campo ausente vira mensagem em vez de `TypeError`;
 * 2. torneio, divisões, categorias e e-mails são gravados em **uma transação** —
 *    antes, uma falha no meio deixava torneio sem divisão ou sem categoria;
 * 3. título repetido (o banco tem `UNIQUE` em `torneio.title`) devolve mensagem
 *    própria em vez de derrubar a tela;
 * 4. o erro do upload deixa de ser ignorado e vira aviso na tela.
 */

const MENSAGEM_PADRAO =
    'Não foi possível salvar o torneio. Tente novamente; se continuar, avise o suporte.'

/** Texto opcional: campo vazio vira `null`, para as colunas anuláveis. */
function textoOpcional(valor: FormDataEntryValue | null): string | null {
    const texto = String(valor ?? '').trim()

    return texto === '' ? null : texto
}

/** Data dd/mm/aaaa + hora hh:mm → `Date`, ou `null` se não for data real. */
// A conversão mora em `lib/data-torneio.ts`: a hora digitada é hora de parede de
// Araranguá e não pode depender do fuso do processo (Vercel roda em UTC).

/** Gênero da divisão a partir do texto do formulário, tolerante a espaços. */
function lerGenero(genre: FormDataEntryValue | string | undefined) {
    const normalizado = String(genre ?? '').trim().toLowerCase()

    // A divisão mista chega como "Masculino/Feminino" (é o rótulo do primeiro
    // rádio do formulário). Sem esta checagem antes dos prefixos, ela era gravada
    // como `masculino` e o jogador do gênero feminino era recusado na inscrição.
    if (normalizado.includes('/') || normalizado.startsWith('ambos')) return 'ambos'

    if (normalizado.startsWith('mascul')) return 'masculino'
    if (normalizado.startsWith('femin')) return 'feminino'

    return 'ambos'
}

/** Valor em reais a partir de "R$ 1.234,56". */
function lerValor(valor: unknown): number {
    const numero = Number(
        String(valor ?? '').replace('R$', '').replace(/\./g, '').replace(',', '.').trim()
    )

    return Number.isFinite(numero) && numero > 0 ? numero : 0
}

type CategoriaLida = {
    name: string
    value: unknown
    from: number
    to: number
}

type DivisaoLida = {
    name: string
    isAbsolute: boolean
    genre: string
    categories: CategoriaLida[]
}

/** Lê o JSON das divisões que o formulário monta no cliente. */
function lerDivisoes(valor: FormDataEntryValue | null): DivisaoLida[] | string {
    let lido: unknown

    try {
        lido = JSON.parse(String(valor ?? '[]'))
    } catch {
        return 'Não foi possível ler as divisões do formulário. Recarregue a página e monte as divisões de novo.'
    }

    if (!Array.isArray(lido) || lido.length === 0) {
        return 'Adicione ao menos uma divisão com categorias antes de salvar o torneio.'
    }

    for (const divisao of lido as DivisaoLida[]) {
        if (!divisao || String(divisao.name ?? '').trim() === '') {
            return 'Toda divisão precisa de um nome.'
        }

        if (!Array.isArray(divisao.categories) || divisao.categories.length === 0) {
            return `A divisão "${divisao.name}" está sem categorias. Adicione ao menos uma categoria nela.`
        }

        for (const categoria of divisao.categories) {
            if (!Number.isInteger(Number(categoria.from)) || !Number.isInteger(Number(categoria.to))) {
                return `A categoria "${categoria.name}" está com intervalo de anos inválido.`
            }
        }
    }

    return lido as DivisaoLida[]
}

/** E-mails que receberão a lista de jogadores. */
function lerEmails(valor: FormDataEntryValue | null): string[] {
    try {
        const lido = JSON.parse(String(valor ?? '[]'))

        return Array.isArray(lido) ? lido.map((email) => String(email)) : []
    } catch {
        return []
    }
}

/** Id do ritmo escolhido, ou `undefined` quando não houver correspondência. */
async function buscarTempo(valor: FormDataEntryValue | null): Promise<number | undefined> {
    const [tempo, adicional] = String(valor ?? '').split('+').map(Number)

    if (!Number.isFinite(tempo) || !Number.isFinite(adicional)) {
        return undefined
    }

    const encontrado = await db.tempo.findFirst({
        where: {
            time: tempo,
            plus: adicional
        },
        select: {
            id: true
        }
    })

    return encontrado ? Number(encontrado.id) : undefined
}

/** Código dos erros conhecidos do Prisma (P2002 = violação de `UNIQUE`). */
function codigoDoPrisma(error: unknown): string | undefined {
    if (typeof error === 'object' && error !== null && 'code' in error) {
        return String((error as { code?: unknown }).code ?? '')
    }

    return undefined
}

export default async function addTournmentForm(prev: NewTournment, formdata: FormData): Promise<NewTournment> {
    // A action é pública: sem administrador, ela nem começa.
    try {
        await requireAdmin()
    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return { message: 'Sessão expirada ou sem permissão' }
        }

        throw error
    }

    // ---- Validação dos campos obrigatórios, antes de qualquer escrita ----
    const title = String(formdata.get('title') ?? '').trim()
    const local = String(formdata.get('local') ?? '').trim()

    if (title === '' || local === '') {
        return { message: 'Informe o título e o local do torneio.' }
    }

    const dataDates = formdata.getAll('borndate') as string[]
    const dataHours = formdata.getAll('hour') as string[]

    const date_e = lerDataEHora(dataDates[0], dataHours[0])
    const date_i = lerDataEHora(dataDates[1], dataHours[1])

    if (!date_e || !date_i) {
        return { message: 'Confira as datas e os horários do evento e do encerramento das inscrições.' }
    }

    const divisions = lerDivisoes(formdata.get('divisions'))

    if (typeof divisions === 'string') {
        return { message: divisions }
    }

    const emails = lerEmails(formdata.get('emails'))

    // ---- Gravação: tudo ou nada ----
    let tournment: { id: bigint }

    try {
        const timeAnalog = await buscarTempo(formdata.get('timeAnalog'))
        const timeDigital = await buscarTempo(formdata.get('timeDigital'))

        tournment = await db.$transaction(async (tx) => {
            const criado = await tx.torneio.create({
                data: {
                    title,
                    time_analog: timeAnalog,
                    time_digital: timeDigital,
                    local,
                    local_link: textoOpcional(formdata.get('localLink')),
                    date_event: date_e,
                    date_inscri: date_i,
                    chave_pix: textoOpcional(formdata.get('chave-pix')),
                    link_chessresults: textoOpcional(formdata.get('link-chess-results'))
                }
            })

            for (const email of emails) {
                await tx.emails.create({
                    data: {
                        id_torneio: criado.id,
                        email
                    }
                })
            }

            for (const division of divisions) {
                const div = await tx.divisoes.create({
                    data: {
                        name: String(division.name).trim(),
                        id_torneio: criado.id,
                        isAbsolute: Boolean(division.isAbsolute),
                        genre: lerGenero(division.genre)
                    }
                })

                for (const categoria of division.categories) {
                    await tx.categoria.create({
                        data: {
                            name: String(categoria.name).trim(),
                            id_torneio: criado.id,
                            value: lerValor(categoria.value),
                            min_y: Number(categoria.from),
                            max_y: Number(categoria.to),
                            default_division: div.id
                        }
                    })
                }
            }

            return criado
        })
    } catch (error) {
        // O erro real fica no log do servidor; na tela vai o que o administrador
        // consegue resolver sozinho.
        console.error('[adicionar-torneio] falha ao gravar o torneio', error)

        if (codigoDoPrisma(error) === 'P2002') {
            return { message: 'Já existe um torneio com esse título. Escolha outro título.' }
        }

        return { message: MENSAGEM_PADRAO }
    }

    // ---- Uploads: não desfazem o torneio, mas precisam ser avisados ----
    const falhas: string[] = []

    async function enviarArquivo(
        campo: string,
        pasta: string,
        descricao: string
    ) {
        const arquivo = formdata.get(campo)

        if (!(arquivo instanceof File) || arquivo.size === 0) {
            return
        }

        try {
            const supabaseAdmin = await getSupabaseAdmin()
            const { error } = await supabaseAdmin.storage
                .from('publics')
                .upload(`${pasta}/${tournment.id}`, arquivo, {
                    upsert: true,
                    contentType: arquivo.type
                })

            if (error) {
                console.error(`[adicionar-torneio] falha no upload de ${pasta}/${tournment.id}`, error)
                falhas.push(descricao)
            }
        } catch (error) {
            console.error(`[adicionar-torneio] falha no upload de ${pasta}/${tournment.id}`, error)
            falhas.push(descricao)
        }
    }

    await enviarArquivo('fileFolder', 'folders', 'o folder')
    await enviarArquivo('fileReg', 'regulamentos', 'o regulamento')
    await enviarArquivo('fileQr', 'qrCodes', 'o QR Code')

    if (falhas.length > 0) {
        return {
            message: 'Sucesso',
            warning:
                `Torneio criado, mas o envio de ${falhas.join(' e ')} falhou. ` +
                'Anexe o arquivo de novo em "Editar informações".'
        }
    }

    return { message: 'Sucesso' }
}
