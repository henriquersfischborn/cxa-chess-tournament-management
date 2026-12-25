/**
 * Trava do banco usada pela suíte de integração.
 *
 * Existe por causa do [K36](../../docs/KNOWN_ISSUES.md#k36-resolvido-em-25122026-a-suíte-de-integração-apagava-o-public):
 * o Prisma **qualifica toda query de modelo** com o schema que o adaptador
 * recebe em `PrismaPgOptions.schema` (`lib/db.ts`), e vale `public` quando nada
 * é passado. `options=-c search_path=` na `DATABASE_URL` só afeta
 * `$queryRaw`/`$executeRaw` — foi por isso que a suíte apagou as linhas do
 * `public` de produção enquanto `select current_schema()` respondia `cxa_test`.
 *
 * A proteção aqui não confia em nenhuma configuração: **grava um canário pelo
 * caminho de modelo** e confere, por SQL qualificado, em que schema ele nasceu.
 * Se o canário não estiver no schema de teste, nada é apagado e a suíte para.
 */
import db from '@/lib/db'

export const SCHEMA_TESTE = (process.env.CXA_TEST_SCHEMA ?? '').trim()

/** O arquivo de integração não roda sem um schema isolado de verdade. */
export function exigirSchemaDeTeste(): string {
    if (!SCHEMA_TESTE || SCHEMA_TESTE === 'public') {
        throw new Error(
            'Teste de integração exige CXA_TEST_SCHEMA apontando para um schema isolado ' +
                '(ex.: CXA_TEST_SCHEMA=cxa_test). Ver docs/TESTING.md §2.2.'
        )
    }

    return SCHEMA_TESTE
}

let jaConfirmado = false

const TABELAS = [
    'usuario',
    'passwordresettoken',
    'torneio',
    'tempo',
    'divisoes',
    'categoria',
    'emails',
    'incricao'
] as const

let fotoDaProducao: Record<string, number> | null = null

/** Conta as linhas de cada tabela do `public` (somente leitura). */
async function contarProducao(): Promise<Record<string, number>> {
    const contagem: Record<string, number> = {}

    for (const tabela of TABELAS) {
        const [linha] = await db.$queryRawUnsafe<{ n: number }[]>(
            `select count(*)::int as n from "public"."${tabela}"`
        )

        contagem[tabela] = Number(linha?.n ?? -1)
    }

    return contagem
}

/**
 * Tira a foto do `public` no começo da execução.
 *
 * É a segunda linha de defesa: se um dia alguma query de modelo escapar para o
 * `public` de novo, `conferirProducaoIntacta()` falha no fim do arquivo e o
 * problema aparece na hora, em vez de ser descoberto dias depois — foi assim
 * que o K36 passou despercebido.
 */
export async function fotografarProducao(): Promise<void> {
    fotoDaProducao ??= await contarProducao()
}

/** Compara com a foto do começo; lança se alguma tabela de `public` mudou. */
export async function conferirProducaoIntacta(): Promise<void> {
    if (!fotoDaProducao) return

    const agora = await contarProducao()
    const mudaram = TABELAS.filter((t) => agora[t] !== fotoDaProducao![t])

    if (mudaram.length > 0) {
        throw new Error(
            'O schema `public` MUDOU durante os testes: ' +
                mudaram.map((t) => `${t} ${fotoDaProducao![t]} → ${agora[t]}`).join(', ') +
                '. A suíte vazou para produção — pare e investigue antes de rodar de novo. ' +
                'Ver docs/KNOWN_ISSUES.md#k36.'
        )
    }
}

/**
 * Prova que o caminho de modelo do Prisma (create/deleteMany) cai no schema de
 * teste. Roda uma vez por processo; depois disso é só um `return`.
 *
 * A conferência é feita com **INSERT + SELECT qualificado**, não com uma
 * leitura de configuração: é o único jeito de provar o que o Prisma realmente
 * faz. Se o adaptador voltar a qualificar com `public`, o canário nasce lá, a
 * conferência falha e o `throw` acontece antes de qualquer `delete`.
 */
export async function confirmarBancoDeTeste(): Promise<void> {
    const schema = exigirSchemaDeTeste()

    if (jaConfirmado) return

    if (process.env.CXA_DB_SCHEMA !== schema) {
        throw new Error(
            `CXA_DB_SCHEMA (${process.env.CXA_DB_SCHEMA ?? 'ausente'}) não é o schema de teste ` +
                `"${schema}". Nada foi apagado. Ver docs/TESTING.md §2.2.`
        )
    }

    const email = `canario-${Date.now()}-${Math.floor(Math.random() * 1e6)}@teste.invalid`

    // Canário pelo caminho de MODELO — é ele que precisa cair no schema de teste.
    await db.usuario.create({ data: { email, password: 'canario' } })

    const [noTeste] = await db.$queryRawUnsafe<{ n: number }[]>(
        `select count(*)::int as n from "${schema}"."usuario" where email = $1`,
        email
    )

    if (Number(noTeste?.n) !== 1) {
        // O canário foi para outro schema (o de produção). Remove de onde ele
        // caiu antes de abortar — é uma linha falsa, criada por esta função.
        for (const alvo of [`"${schema}"`, '"public"']) {
            await db
                .$queryRawUnsafe(`delete from ${alvo}."usuario" where email = $1`, email)
                .catch(() => {})
        }

        throw new Error(
            `O Prisma NÃO está escrevendo em "${schema}": o canário não apareceu lá. ` +
                'Nada foi apagado. Verifique `lib/db.ts` (opção `schema` do PrismaPg) ' +
                'e docs/TESTING.md §2.2.'
        )
    }

    // Já provado: este delete pelo modelo também é seguro.
    await db.usuario.delete({ where: { email } })

    jaConfirmado = true

    // A partir daqui dá para fotografar o `public` com confiança.
    await fotografarProducao()
}

/**
 * Zera o schema de teste, respeitando a ordem das FKs e reiniciando as
 * sequences. Recusa rodar antes de `confirmarBancoDeTeste()` passar.
 */
export async function limparBancoDeTeste(): Promise<void> {
    await confirmarBancoDeTeste()

    await db.passwordresettoken.deleteMany()
    await db.incricao.deleteMany()
    await db.categoria.deleteMany()
    await db.emails.deleteMany()
    await db.divisoes.deleteMany()
    await db.torneio.deleteMany()
    await db.tempo.deleteMany()
    await db.usuario.deleteMany()

    // Sem isto, os SERIAL continuam crescendo entre os testes e os ids deixam de
    // ser previsíveis (admin = 1, jogador = 2).
    for (const sequencia of [
        'usuario_id_seq',
        'passwordresettoken_id_seq',
        'torneio_id_seq',
        'tempo_id_seq',
        'divisoes_id_seq',
        'emails_id_seq'
    ]) {
        await db.$executeRawUnsafe(
            `ALTER SEQUENCE "${SCHEMA_TESTE}"."${sequencia}" RESTART WITH 1`
        )
    }
}
