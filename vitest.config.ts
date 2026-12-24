import { configDefaults, defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const raiz = fileURLToPath(new URL('.', import.meta.url))

/**
 * A suíte de integração (`tests/integration/**`) apaga o banco entre os testes.
 * Por isso ela só entra quando `CXA_TEST_SCHEMA` aponta para um schema isolado:
 * sem isso, `npm test` rodaria contra o `public` de produção.
 *
 * `tests/integration/system.test.ts` recusa rodar sem essa variável também, para
 * o caso de alguém chamar o arquivo direto.
 */
const schemaDeTeste = (process.env.CXA_TEST_SCHEMA ?? '').trim()
const rodarIntegracao = schemaDeTeste !== '' && schemaDeTeste !== 'public'

/**
 * Configuração do Vitest.
 *
 * Existe por dois motivos, sem os quais nenhum teste do projeto roda:
 *
 * 1. o alias `@/` do `tsconfig.json` — o Vitest não lê `paths` do TypeScript;
 * 2. o stub de `server-only` — o pacote real lança fora da condição
 *    `react-server` (que é justamente o ambiente de teste), então importar
 *    `@/lib/db`, `@/lib/user`, `@/lib/supabase` ou `@/lib/auth-guard` explodiria.
 *
 * Ver `docs/TESTING.md`.
 */
export default defineConfig({
    resolve: {
        alias: {
            '@': raiz,
            'server-only': fileURLToPath(new URL('./tests/stubs/server-only.ts', import.meta.url))
        }
    },
    test: {
        environment: 'node',
        include: ['tests/**/*.test.ts'],
        exclude: rodarIntegracao
            ? [...configDefaults.exclude]
            : [...configDefaults.exclude, 'tests/integration/**'],
        setupFiles: ['./tests/setup/vitest-env.ts']
    }
})
