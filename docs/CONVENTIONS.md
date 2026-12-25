# Convenções

> Padrões observados no código existente. Siga-os: a consistência com o
> restante do projeto vale mais do que a preferência pessoal. Quando o padrão
> atual é ruim, ele está apontado em [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) — não
> o replique "porque sempre foi assim", mas também não o mude de passagem numa
> tarefa não relacionada.

## 1. Nomenclatura

### Arquivos e pastas

| Tipo | Convenção | Exemplo |
| --- | --- | --- |
| Rota | `kebab-case` em português | `torneios-abertos/`, `esqueci-minha-senha/`, `analisar-jogadores/` |
| Segmento dinâmico | `[colchetes]`, singular | `[torneio]/`, `[inscricao]/` |
| Server Action de rota | `action.ts` (dentro de `form/` quando é do formulário) | `form/action.ts` |
| Server Action auxiliar | `<verbo>-<objeto>.ts` | `submit-inscription.ts`, `deleteInscricao.ts`, `editOpenInscri.ts` |
| Componente de rota | `kebab-case.tsx` | `inscription-form.tsx`, `tournaments-list.tsx` |
| Componente compartilhado | `kebab-case.tsx` em `components/<área>/` | `components/ui/input-date.tsx` |
| Módulo de `lib/` | `kebab-case.ts` | `regras-inscricao.ts`, `torneio-slug.ts` |
| CSS | sempre o par `unique.css` + `responsive.css` | ver [`FRONTEND.md`](./FRONTEND.md#convenção-uniquecss--responsivecss) |

Há **inconsistências históricas** que você vai encontrar e deve deixar como
estão: `usersTable.tsx` (camelCase), `TournmentProvider.tsx` (camelCase e sem o
"a" de "Tournament"), `deleteInscricao.ts` / `editOpenInscri.ts` (camelCase em
ação). Não renomeie sem uma tarefa específica para isso.

### Identificadores no código

| Tipo | Convenção | Exemplo |
| --- | --- | --- |
| Componente React | `PascalCase` | `InscriptionForm`, `MenuListAdmin` |
| Função/hook | `camelCase` | `submitInscription`, `formatCurrency` |
| Constante de módulo | `SCREAMING_SNAKE_CASE` | `PRAZO_TOTAL_MS`, `TAMANHO_MAXIMO_COMPROVANTE` |
| Tipo/interface | `PascalCase` | `LookupResult`, `TournamentCategory` |
| Coluna do banco | `snake_case` (vem do Prisma) | `id_fide`, `date_inscri`, `inscri_closed_by_arbiter` |
| Modelo Prisma | `minúsculo`, singular, **como está no banco** | `torneio`, `incricao`, `divisoes` |

### Idioma

- **Identificadores**: há mistura e nenhuma regra é seguida em 100% do código.
  A tendência nos arquivos mais recentes é **inglês para a API de framework e
  para tipos de dados** (`LookupResult`, `submitInscription`) e **português para
  regras de negócio e mensagens** (`validarComprovante`, `divisaoAceitaGenero`).
  Escolha uma das duas e seja consistente **dentro do arquivo e do módulo**.
- **Comentários e mensagens de UI**: **sempre português**.
- **Documentação**: português.
- **Nomes no banco**: inglês e português misturados (`torneio`, `incricao` são
  português; `title`, `status` são inglês). **Nunca renomeie coluna existente**
  sem migration e sem atualizar o Prisma — ver [`DATABASE.md`](./DATABASE.md).

## 2. Marcadores de módulo — a regra mais importante

Três estados, e escolher errado tem consequência de segurança.

| Marcador | Significado | Consequência de errar |
| --- | --- | --- |
| `import 'server-only'` | só pode ser importado no servidor | protege segredos; **use** em tudo que toca `db`, `service_role` ou chave |
| `'use server'` | **cada export** vira Server Action pública (endpoint POST) | expõe função interna como endpoint — é falha de segurança |
| nenhum dos dois | módulo puro, importável em cliente e servidor | é o padrão correto para tipos e regras |

```ts
// CERTO — lib/supabase.ts
import 'server-only'
export async function getSupabaseAdmin() { /* usa service_role */ }

// CERTO — lib/regras-inscricao.ts (puro)
export function validarCategoria(...) { /* sem banco */ }

// ERRADO — expõe getSupabaseAdmin como endpoint público
'use server'
import 'server-only'
export async function getSupabaseAdmin() { /* ... */ }
```

`lib/auth-guard.ts:16-20` traz o aviso explícito de por que **não** leva
`'use server'`. Leia antes de editar aquele arquivo.

**Exceção conhecida e feia:** `app/(auth)/cadastro/form/verify-types.ts` é
`'use server'` e exporta `verifyTypes` e `verifyEmail`, que são funções puras.
Isso as torna endpoints públicos. Não propague esse padrão — se criar um módulo
de validação novo, deixe-o sem marcador.

## 3. Como escrever uma Server Action

Esqueleto que o projeto segue:

```ts
'use server'

import { requireAdmin } from '@/lib/auth-guard'

export async function minhaAction(prevState: Estado, formData: FormData): Promise<Estado> {
    // 1. autorização SEMPRE primeiro
    await requireAdmin()            // ou requireUser()

    // 2. extração e normalização do formulário
    const name = toText(formData.get('name'))

    // 3. validação de regra com módulo puro de lib/
    //    (o cliente já validou; o servidor valida de novo)

    // 4. escrita no banco
    // 5. trabalho lento fora do caminho da resposta:
    //    after(async () => { ... })

    return { status: 'success' }    // estado serializável
}
```

Regras:

1. **Autorização é a primeira linha.** `requireUser()`/`requireAdmin()` de
   [`lib/auth-guard.ts`](../lib/auth-guard.ts) — ver
   [`SECURITY.md`](./SECURITY.md).
2. **Nunca confie no cliente** para dado que já existe no banco (preço,
   categoria, status, papel). Reconsulte e revalide no servidor.
3. **Devolva um estado discriminado**, não lance para a UI:
   `{ status: 'error', message }` / `{ status: 'success' }`. Ver §4.
4. **Nunca devolva dado sensível** no estado — o valor vai serializado para o
   navegador. `redefinir-senha/form/action.ts:12-17` registra isso
   explicitamente: `values` com a senha ou o token seria vazamento.
5. **Trânsito lento** (e-mail, retentativa de consulta oficial) vai em `after()`
   do `next/server`, não no caminho crítico.
6. **Mensagens de erro para o usuário em português, sem jargão técnico.** Se a
   falha é de transporte, traduza: `form/utils.ts:28-36` converte "Server Action
   was not found on the server" em "página desatualizada — recarregue".

## 4. Contratos de retorno

Não invente um quarto formato. Os três existentes:

```ts
// 1. FormState — autenticação e edição de inscrição
type FormState = {
    message?: string[]                    // message[0] === 'Sucesso' quando deu certo
    emptyFields?: string[]                // nomes dos campos a destacar
    values?: Record<string, string>[]      // repovoar o formulário
}

// 2. InscriptionState — inscrição nova (união discriminada, preferível)
type InscriptionState =
    | { status: 'idle' } | { status: 'duplicate' }
    | { status: 'error'; message: string } | { status: 'success' }

// 3. { message: string } — tabela de análise (comparação de string exata)
```

O formato 2 é o melhor e o que se deve preferir em código novo.

## 5. Acesso a dados

- **Um único cliente:** importe `db` de [`lib/db.ts`](../lib/db.ts). Nunca
  instancie `PrismaClient` em outro lugar.
- **`select`/`include` explícitos** quando a tabela tem coluna sensível. Exemplo
  obrigatório: `app/gerenciamento/usuarios/page.tsx` usa
  `select: { email, admin }` para não vazar `password`.
- **O Prisma importado é de `@/generated/prisma/*`**, não de `@prisma/client`:
  o gerador é `prisma-client` com `output = "../generated/prisma"`. Tipos vêm de
  `@/generated/prisma/models/...` e enums de `@/generated/prisma/enums`.
- **BigInt:** `torneio.id`, `incricao.id_torneio`, `categoria.default_division`
  e os IDs oficiais são `BigInt` no Prisma. Converta com `Number(...)` ao montar
  objeto para a UI ou para e-mail (ver `submit-inscription.ts:331-363`), porque
  `BigInt` não é serializável para Client Components.
- **Não faça consulta dentro de laço.** Já existe dívida nesse sentido em
  `app/page.tsx:52-67` e `app/gerenciamento/torneios/page.tsx:58-73` (listam o
  Storage uma vez por torneio). O padrão correto está em
  `app/torneios-abertos/page.tsx:45-46`: uma listagem, reaproveitada.

## 6. React e componentes

- **Server Component é o padrão.** `'use client'` só com estado, evento ou
  `usePathname`/`useTransition`.
- **Busque dados no `page.tsx`**, não no Client Component: passe props
  serializáveis. Exceção: `search-cat.ts` é uma action chamada do cliente.
- **Não leia o DOM em React.** Existem vários casos hoje
  (`document.getElementById('input-date')`, `document.querySelectorAll('.radio-genre')`,
  `document.getElementsByName('divisions')[0].value`) e todos são frágeis: uma
  mudança de markup quebra a lógica **sem erro de tipo**. Em código novo, use
  estado React.
- **Não execute efeito colateral no corpo do componente.** `window.location.href`
  durante o render existe em `individual.tsx:98-100`; o correto é `useEffect`
  (foi o que `adicionar-torneio/form/form.tsx` passou a fazer em 2026-12-25).
- **`key`** deve ser estável; o projeto às vezes usa o índice do `map`
  (`app/page.tsx:207-208`). Aceitável para listas estáticas, não para listas que
  reordenam.

## 7. Estilo

- CSS **global** por `#id` + classes utilitárias (`.button.*`). Não use CSS
  Modules nem utilities Tailwind isoladas: o Tailwind está configurado, mas só
  `antialiased` é usado. Ver [`FRONTEND.md`](./FRONTEND.md#4-estilos).
- Cada rota tem `unique.css` + `responsive.css` com um único
  `@media (max-width: 768px)`.
- Respeite os nomes de variável de cor existentes, inclusive o typo
  `--ligthblue` / `--ligthgray`.
- Não renomeie `app/not-found-page.css`.

## 8. Comentários

O código deste projeto é **bem comentado**, e o comentário costuma explicar
**por que**, não o que. Esse é o padrão a manter.

```ts
/**
 * O título é texto livre digitado no formulário, então pode ter acento, `°`,
 * `#`, `/`... Duas coisas acontecem na ida para a URL:
 *
 * - os espaços viram `~`, senão o título ocuparia vários segmentos de caminho;
 * - o resto é percent-encoded, senão `#` e `?` cortariam a URL.
 */
// lib/torneio-slug.ts:1-10
```

Regras:

- Comente **decisões e armadilhas**, não a sintaxe.
- Se você tomou uma decisão que outra pessoa questionaria, escreva **por que** no
  código e registre em [`DECISIONS.md`](./DECISIONS.md).
- Se você descobriu um comportamento de plataforma (ex.: "sem
  `X-Requested-With` a FIDE responde 200 com corpo vazio"), **documente no
  código** — foi assim que o projeto sobreviveu a três mudanças de layout da
  FIDE.
- Evite `console.log` de depuração no código entregue: há vários
  (`app/page.tsx:108`, `search-cat.ts:9,68`, `generateTXT.ts:23`,
  `verifydates.ts:73-74`). Não adicione mais.

## 9. Tratamento de erro

| Situação | Padrão no projeto |
| --- | --- |
| Erro esperado de regra | retorne estado com `motivo` em português; não lance |
| Integração externa | **nunca lançar**: capture e devolva `{ status: 'unavailable' }` |
| Erro inesperado de escrita | `try/catch` → `console.error` com prefixo `[contexto]` → mensagem genérica ao usuário |
| Falha de autorização | **lance** `UnauthorizedError` (é o desenho do `auth-guard`) |
| E-mail | `Promise.allSettled` — uma falha não impede as outras |

Prefixo de log usado no projeto: `[consulta-oficial]`, `[inscricao]`. Mantenha.

## 10. Git

| Item | Convenção |
| --- | --- |
| Idioma das mensagens | português, livres e curtas (`"Correção erros nos titulos"`, `"Refazer pesquisa fide t5"`) |
| Branches | `main` é a única linha ativa; existe `backup-antes-de-editar` (backup, não integre nela) |
| Commits | geralmente direto em `main`; não há histórico de PRs |
| Coautor de IA | **não adicionar** — ver a nota do projeto sobre isso em [`AGENT-PROTOCOL.md`](./AGENT-PROTOCOL.md#8-commits) |

Commits incrementais pequenos, com mensagem descrevendo o defeito corrigido, são
o padrão observado.

## 11. Qualidade automática

| Ferramenta | Comando | Estado atual |
| --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | **passa limpo** |
| ESLint | `npm run lint` | **falha**: 61 erros e 102 avisos (ver abaixo) |
| Testes | `npm test` | **passa**: 276 casos em 25 arquivos (integração: `npm run test:integracao`) |

Distribuição dos erros de lint, por arquivo (dez/2026):

| Arquivo | Erros | Avisos |
| --- | --- | --- |
| `app/minhas-inscricoes/[inscricao]/editar-informacoes/form/selectCategorie.tsx` | 7 | 3 |
| `…/editar-informacoes/form/fields.tsx` | 6 | 6 |
| `…/editar-informacoes/form/individual.tsx` | 6 | 5 |
| `scripts/seed-famous-players.js` | 5 | 0 |
| `app/page.tsx` | 4 | 14 |
| `scripts/inspect-data.js`, `scripts/reset-data.js` | 4 cada | 0 |
| `scripts/seed-times.js`, `scripts/seed-tournament.js` | 3 cada | 0 |
| `…/analisar-jogadores/client/client.tsx` | 2 | 4 |
| outros 20 arquivos | 1–2 cada | — |

Duas famílias de erro, ambas fáceis de eliminar se alguém quiser resolver:

1. **`scripts/*.js`** — `@typescript-eslint/no-require-imports`: os scripts são
   CommonJS (`require`) e o preset do Next proíbe. A correção natural é ignorar
   `scripts/**` no `eslint.config.mjs` (são utilitários de linha de comando, não
   código de aplicação) — mas isso é mudança de configuração, ver
   [`DECISIONS.md`](./DECISIONS.md).
2. **`editar-informacoes/form/*`** — variáveis não usadas, `any` implícito e
   imports mortos (`import { error } from "console"`, `import { isAbsolute } from "path"`).

**Não use `--no-verify`, não desative regra no arquivo e não ignore arquivo por
conta própria** para deixar o lint verde numa tarefa não relacionada.
