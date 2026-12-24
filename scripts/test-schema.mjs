#!/usr/bin/env node
/**
 * Prepara e remove o schema Postgres isolado usado pelos testes de integração.
 *
 *   node scripts/test-schema.mjs create    # cria o schema e as tabelas
 *   node scripts/test-schema.mjs drop      # apaga o schema inteiro (cascade)
 *   node scripts/test-schema.mjs status    # conta as linhas por tabela
 *   node scripts/test-schema.mjs test      # roda a suíte de integração
 *
 * O comando `test` existe para não depender de `VAR=x comando`, que não
 * funciona no `cmd.exe` do Windows (é o que `npm run` usa por padrão).
 *
 * O schema é criado a partir do DDL que o próprio Prisma gera para
 * `prisma/schema.prisma` (`prisma migrate diff --from-empty`), então os testes
 * rodam contra a mesma estrutura que o app espera — com FKs, enums e defaults.
 *
 * IMPORTANTE: nunca toca em `public`. Todas as operações são qualificadas pelo
 * schema, e o nome `public` é recusado explicitamente.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { config as loadEnv } from 'dotenv'
import pg from 'pg'

const raiz = process.cwd()

loadEnv({ path: path.join(raiz, '.env') })
loadEnv({ path: path.join(raiz, '.env.local') })

const SCHEMA = process.env.CXA_TEST_SCHEMA || 'cxa_test'
const DDL_CACHE = path.join(raiz, '.cxa-test-ddl.sql')

if (!/^[a-z_][a-z0-9_]*$/.test(SCHEMA) || SCHEMA === 'public') {
    console.error(`Nome de schema inválido: "${SCHEMA}".`)
    process.exit(1)
}

function conexao(searchPath) {
    const base = process.env.DATABASE_URL

    if (!base) {
        console.error('DATABASE_URL não definida.')
        process.exit(1)
    }

    const separador = base.includes('?') ? '&' : '?'

    return new pg.Client({
        connectionString:
            base +
            separador +
            'options=' +
            encodeURIComponent(`-c search_path=${searchPath}`),
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 20000
    })
}

/**
 * Executa um pacote local direto pelo Node (`node_modules/<entrada>`).
 *
 * Evita `npx`, que no Windows é um `.cmd`: binário de lote só roda com
 * `shell: true`, e isso dispara o aviso DEP0190 (argumentos concatenados sem
 * escape). Chamando o próprio `node`, vale em qualquer plataforma.
 */
function executar(entrada, args, opcoes = {}) {
    return execFileSync(process.execPath, [path.join(raiz, entrada), ...args], {
        cwd: raiz,
        encoding: 'utf8',
        ...opcoes
    })
}

function gerarDDL() {
    if (fs.existsSync(DDL_CACHE)) return fs.readFileSync(DDL_CACHE, 'utf8')

    const sql = executar('node_modules/prisma/build/index.js', [
        'migrate',
        'diff',
        '--from-empty',
        '--to-schema',
        'prisma/schema.prisma',
        '--script'
    ])

    // A primeira instrução criaria o schema `public`; os testes não precisam.
    const limpo = sql.replace(/CREATE SCHEMA IF NOT EXISTS "public";?/g, '')

    fs.writeFileSync(DDL_CACHE, limpo)

    return limpo
}

async function create() {
    let client = conexao('public')
    await client.connect()
    await client.query(`drop schema if exists "${SCHEMA}" cascade`)
    await client.query(`create schema "${SCHEMA}"`)
    await client.end()

    client = conexao(SCHEMA)
    await client.connect()
    await client.query(`set search_path to "${SCHEMA}"`)
    await client.query(gerarDDL())

    const { rows } = await client.query(
        `select table_name from information_schema.tables where table_schema = $1 order by 1`,
        [SCHEMA]
    )

    console.log(`schema "${SCHEMA}" pronto: ${rows.length} tabela(s) — ${rows.map((r) => r.table_name).join(', ')}`)

    await client.end()
}

async function drop() {
    const client = conexao('public')
    await client.connect()
    await client.query(`drop schema if exists "${SCHEMA}" cascade`)
    await client.end()

    if (fs.existsSync(DDL_CACHE)) fs.rmSync(DDL_CACHE)

    console.log(`schema "${SCHEMA}" removido.`)
}

async function status() {
    const client = conexao(SCHEMA)
    await client.connect()

    const tabelas = [
        'usuario',
        'passwordresettoken',
        'torneio',
        'tempo',
        'divisoes',
        'categoria',
        'emails',
        'incricao'
    ]

    for (const tabela of tabelas) {
        const { rows } = await client.query(
            `select count(*)::int as n from "${SCHEMA}"."${tabela}"`
        )
        console.log(String(tabela).padEnd(22), rows[0].n)
    }

    await client.end()
}

async function testar() {
    // A suíte de integração recusa rodar sem CXA_TEST_SCHEMA, então a variável é
    // passada explicitamente para o processo filho.
    try {
        executar('node_modules/vitest/vitest.mjs', ['run', '--no-color', ...process.argv.slice(3)], {
            stdio: 'inherit',
            env: { ...process.env, CXA_TEST_SCHEMA: SCHEMA }
        })
    } catch (erro) {
        // Saída do Vitest já foi para o terminal (`stdio: 'inherit'`); aqui só se
        // propaga o código. Sem código, o processo nem chegou a rodar — mostre o
        // motivo em vez de sair em silêncio com 1.
        if (typeof erro.status === 'number') process.exit(erro.status)

        console.error('Não foi possível executar o Vitest:', erro.message)
        process.exit(1)
    }
}

const comando = process.argv[2]

const acoes = { create, drop, status, test: testar }

if (!acoes[comando]) {
    console.error('Uso: node scripts/test-schema.mjs <create|drop|status|test>')
    process.exit(1)
}

acoes[comando]().catch((erro) => {
    console.error('Falhou:', erro.code || '', erro.message)
    process.exit(1)
})
