/**
 * Preparação comum a todos os testes.
 *
 * Carrega `.env`/`.env.local` e, **somente quando `CXA_TEST_SCHEMA` está
 * definido**, reescreve `DATABASE_URL` para apontar para esse schema Postgres
 * isolado. Isso permite que a suíte de integração rode contra um banco de
 * verdade sem escrever uma linha sequer em `public` (o schema usado em
 * produção).
 *
 * Sem `CXA_TEST_SCHEMA`, `DATABASE_URL` fica exatamente como está no `.env` —
 * e isso é seguro porque nenhum teste unitário abre conexão: eles trocam
 * `@/lib/db` por um duplo.
 */
import path from 'node:path'
import { config as loadEnv } from 'dotenv'

const raiz = process.cwd()

loadEnv({ path: path.join(raiz, '.env') })
loadEnv({ path: path.join(raiz, '.env.local') })

const schema = process.env.CXA_TEST_SCHEMA

if (schema) {
    // Trava de segurança: o schema de teste nunca pode ser o de produção.
    if (schema === 'public' || schema.trim() === '') {
        throw new Error(
            `CXA_TEST_SCHEMA inválido ("${schema}"). Use um schema isolado, como cxa_test.`
        )
    }

    const base = process.env.DATABASE_URL

    if (!base) {
        throw new Error('CXA_TEST_SCHEMA definido, mas DATABASE_URL está vazio.')
    }

    // IMPORTANTE: `options=-c search_path=` na URL NÃO basta. Só a consulta crua
    // (`$queryRaw`) respeita o search_path da conexão; as queries de modelo do
    // Prisma são sempre qualificadas com um schema explícito, que o adaptador
    // tira de `PrismaPgOptions.schema` — e vale `public` quando não é passado.
    // Era por isso que a suíte apagava as linhas do `public` de produção mesmo
    // com `CXA_TEST_SCHEMA` definido. `lib/db.ts` lê esta variável.
    process.env.CXA_DB_SCHEMA = schema
}
