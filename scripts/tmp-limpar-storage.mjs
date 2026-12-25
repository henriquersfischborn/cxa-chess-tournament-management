// Temporário: remove do bucket os arquivos criados pelos testes desta sessão
// (ids existentes apenas no schema isolado cxa_test). Antes de apagar, lista.
import path from 'node:path'
import { config as loadEnv } from 'dotenv'
import pg from 'pg'
import { createClient } from '@supabase/supabase-js'

loadEnv({ path: path.join(process.cwd(), '.env') })
loadEnv({ path: path.join(process.cwd(), '.env.local') })

const APAGAR = process.argv.includes('--apagar')

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } })
await db.connect()

const { rows } = await db.query('select id from cxa_test.torneio order by id')
const ids = new Set(rows.map((r) => String(r.id)))
await db.end()

const supa = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)

let total = 0

for (const pasta of ['folders', 'regulamentos', 'qrCodes']) {
    const { data, error } = await supa.storage.from('publics').list(pasta)

    if (error) {
        console.log(`${pasta}: erro ao listar`, error.message)
        continue
    }

    for (const arquivo of data) {
        const alvo = ids.has(arquivo.name)

        console.log(`${pasta}/${arquivo.name} — ${alvo ? 'criado pelos testes (remover)' : 'pré-existente (manter)'}`)

        if (alvo && APAGAR) {
            const { error: erroRemocao } = await supa.storage.from('publics').remove([`${pasta}/${arquivo.name}`])
            console.log(erroRemocao ? `   falhou: ${erroRemocao.message}` : '   removido')
            if (!erroRemocao) total++
        }
    }
}

console.log(`\n${APAGAR ? 'removidos' : 'a remover'}: ${APAGAR ? total : 'rode com --apagar'}`)
