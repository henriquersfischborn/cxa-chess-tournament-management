# Testes

> Estado atual: **a suíte executa e está verde.** Duas camadas: 276 testes
> unitários (25 arquivos, sem banco) e 54 testes de integração (2 arquivos, contra
> um Postgres isolado) + 1 teste de rede **desligado por padrão**. Este documento
> explica como rodar, o que está coberto e quais convenções seguir ao escrever um
> teste novo.

## 1. Estado atual (verificado)

| Camada | Comando | Resultado |
| --- | --- | --- |
| Unitária | `npm test` | **25 arquivos, 276 testes, todos passam** |
| Integração | `npm run test:integracao` | **27 arquivos, 331 testes** (330 passam + 1 pulado) |
| Rede real | `CXA_TESTE_REDE=1 …` (§2.3) | 40 inscrições e ~80–130 requisições à FIDE/CBX |

`npm test` **exclui** `tests/integration/**`. Não é detalhe de organização: a
suíte de integração apaga o banco antes de cada teste, e sem um schema isolado
esse banco seria o `public` de produção. O `include` só muda quando
`CXA_TEST_SCHEMA` está definido (`vitest.config.ts:14-16`), e o próprio arquivo
de integração recusa rodar sem a variável.

### 1.1 O que a configuração contém

`vitest.config.ts`, criado para destravar a suíte ([K1](./KNOWN_ISSUES.md#k1-resolvido-a-suíte-de-testes-não-executava)):

1. **alias `@`** para a raiz — o Vitest não lê `paths` do `tsconfig.json`;
2. **alias `server-only`** para `tests/stubs/server-only.ts` — o pacote real tem
   `exports: { "react-server": "./empty.js", "default": "./index.js" }` e
   **lança** fora da condição `react-server`, que é o ambiente de teste. Sem o
   stub, importar `@/lib/db`, `@/lib/user`, `@/lib/supabase` ou
   `@/lib/auth-guard` explode;
3. **`setupFiles: ['./tests/setup/vitest-env.ts']`** — carrega `.env`/`.env.local`
   e, só quando `CXA_TEST_SCHEMA` existe, reescreve `DATABASE_URL` para
   `search_path=<schema>`. Ele **recusa** `public` e schema vazio.

## 2. Inventário da suíte unitária

25 arquivos, 276 casos. O alvo de cada um:

| Arquivo | Unidade sob teste | Casos |
| --- | --- | --- |
| [`regras-inscricao.test.ts`](../tests/regras-inscricao.test.ts) | `lib/regras-inscricao.ts` | 22 |
| [`update-database.test.ts`](../tests/update-database.test.ts) | `analisar-jogadores/client/updateDataBase.ts` | 34 |
| [`consulta-sites-oficiais.test.ts`](../tests/consulta-sites-oficiais.test.ts) | `form/verify-player.ts` (parsers FIDE/CBX) | 21 |
| [`dados-oficiais-comprovante.test.ts`](../tests/dados-oficiais-comprovante.test.ts) | `form/submit-inscription.ts` | 14 |
| [`inscricao-regras.test.ts`](../tests/inscricao-regras.test.ts) | `form/submit-inscription.ts` | 12 |
| [`sincronizar-categorias.test.ts`](../tests/sincronizar-categorias.test.ts) | `editar/form/sincronizar-categorias.ts` | 12 |
| [`genero-analise.test.ts`](../tests/genero-analise.test.ts) | `client/converter-valor.ts` | 11 |
| [`redefinir-senha.test.ts`](../tests/redefinir-senha.test.ts) | `(auth)/redefinir-senha/form/action.ts` | 11 |
| [`recuperar-senha.test.ts`](../tests/recuperar-senha.test.ts) | `(auth)/esqueci-minha-senha/form/action.ts` | 9 |
| [`cancel-solicitation.test.ts`](../tests/cancel-solicitation.test.ts) | `app/minhas-inscricoes/action.ts` | 8 |
| [`duplicidade-inscricao.test.ts`](../tests/duplicidade-inscricao.test.ts) | `lib/inscricao-duplicada.ts` | 8 |
| [`editar-inscricao-regras.test.ts`](../tests/editar-inscricao-regras.test.ts) | `editar-informacoes/form/action.ts` | 8 |
| [`deletar-inscricao.test.ts`](../tests/deletar-inscricao.test.ts) | `client/deleteInscricao.ts` | 7 |
| [`editar-inscricao-duplicada.test.ts`](../tests/editar-inscricao-duplicada.test.ts) | `editar-informacoes/form/action.ts` | 7 |
| [`auth-guard.test.ts`](../tests/auth-guard.test.ts) | `lib/auth-guard.ts` | 6 |
| [`auth-page.test.ts`](../tests/auth-page.test.ts) | `lib/auth-page.ts` (desvio para `/` em vez de lançar) | 8 |
| [`error-page.test.ts`](../tests/error-page.test.ts) | `app/error.tsx` (tela de erro do sistema) | 4 |
| [`change-function.test.ts`](../tests/change-function.test.ts) | `usuarios/changeFunction.ts` | 6 |
| [`torneio-slug.test.ts`](../tests/torneio-slug.test.ts) | `lib/torneio-slug.ts` | 6 |
| [`users-page.test.ts`](../tests/users-page.test.ts) | `gerenciamento/usuarios/page.tsx` | 6 |
| [`senha.test.ts`](../tests/senha.test.ts) | `lib/password.ts` | 5 |
| [`confirmacao-fide-cbx.test.ts`](../tests/confirmacao-fide-cbx.test.ts) | `form/confirmacao-cbx.ts` | 4 |
| [`editar-torneio-action.test.ts`](../tests/editar-torneio-action.test.ts) | `editar/form/action.ts` | 3 |
| [`rate-limit.test.ts`](../tests/rate-limit.test.ts) | `lib/rate-limit.ts` | 3 |
| [`admin-pages-guard.test.ts`](../tests/admin-pages-guard.test.ts) | as quatro páginas administrativas de torneio (guarda + desvio) | 14 |

### 2.1 A regressão de 24/12/2026

O painel inteiro respondia com a **tela de erro padrão do Next** (não o 404 do
site) quando a conta logada tinha `usuario.admin = false` no banco e o JWT ainda
dizia `admin: true`. Causa e diagnóstico em
[`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md#11-ninguém-consegue-entrar-no-gerenciamento).

O que os testes passaram a fixar:

| Garantia | Onde |
| --- | --- |
| Página administrativa **desvia para `/`** (em vez de lançar) sem sessão, com usuário comum e com admin revogado no banco | `admin-pages-guard.test.ts`, `users-page.test.ts` |
| O desvio acontece **antes** de qualquer consulta ao banco ou ao Storage | `admin-pages-guard.test.ts` (`nadaFoiConsultado()`) |
| Erro que **não** é de autorização continua subindo (não virou redirect silencioso) | `auth-page.test.ts` |
| Existe uma tela de erro do sistema, com "tentar de novo" e volta para a home, e ela não vaza a mensagem técnica | `error-page.test.ts` |

A asserção do desvio lê o `digest` do erro que o `redirect()` do Next lança
(`NEXT_REDIRECT;tipo;destino;status;`), do mesmo jeito que o próprio Next lê —
não é preciso servidor nem navegador para provar o redirecionamento.

### 2.2 Suíte de integração

[`tests/integration/system.test.ts`](../tests/integration/system.test.ts) — 54
casos. Roda as **Server Actions reais** contra um Postgres real, com o schema do
Prisma aplicado. É a única camada que prova o fluxo ponta a ponta (criar torneio
→ inscrever → analisar → exportar).

A §9 do arquivo é a bateria completa: cria o torneio pela action do formulário,
inscreve três jogadores pela action pública (com os dados oficiais vindos dos
fixtures da FIDE/CBX), confirma dois pela tabela de análise e gera o TXT do Swiss
Manager. Ela **grava o arquivo** em `.scratch/swiss-manager-txt/inscritos.txt`
para inspeção — pasta ignorada pelo git.

A §11 é a carga: **40 inscrições simultâneas** (`Promise.all`) de 40 contas
distintas, cada uma com o seu ID FIDE/CBX, sobre um torneio no ritmo `10+3`.
Confere que nenhuma resposta vira erro, que nascem 40 linhas com 40 donos
diferentes e que os 40 e-mails agendados com `after()` rodam depois da resposta.
Para dar a cada requisição simultânea um usuário diferente, o dublê de `@/auth`
consome `estado.sessoesConcorrentes` (uma fila de e-mails) quando ela existe.

O mesmo bloco tem um caso que **documenta um risco conhecido**: cinco envios
simultâneos do MESMO jogador gravam cinco inscrições, porque a checagem de
duplicidade é um `findFirst` seguido de `create`, sem restrição única no banco
([`DECISIONS.md`](./DECISIONS.md#c1-duplicidade-por-identidade-do-jogador-sem-restrição-de-banco)).
Ele só exige "pelo menos uma" inscrição; se o projeto ganhar uma trava, a
expectativa deve subir para uma.

```bash
node scripts/test-schema.mjs create   # cria o schema cxa_test com FKs/enums/defaults
npm run test:integracao              # roda com CXA_TEST_SCHEMA=cxa_test
node scripts/test-schema.mjs status   # conta as linhas por tabela
node scripts/test-schema.mjs drop     # apaga o schema e o cache de DDL
```

O schema é criado a partir do DDL que o próprio Prisma gera
(`prisma migrate diff --from-empty --to-schema prisma/schema.prisma`), então a
estrutura é a mesma do app — não é um banco "parecido".

**Por que `npm run test:integracao` e não `CXA_TEST_SCHEMA=… npm test`:** no
Windows, `npm run` usa `cmd.exe`, que não entende `VAR=x comando`. O script
passa a variável para o processo filho, e o comentário em
`scripts/test-schema.mjs` registra isso.

**Isolamento.** O schema de teste chega ao Prisma por `CXA_DB_SCHEMA`: o
`tests/setup/vitest-env.ts` a define a partir de `CXA_TEST_SCHEMA` e o
`lib/db.ts` a passa como `schema` ao adaptador `@prisma/adapter-pg`, que
**qualifica** cada query de modelo com ela. Nada é escrito em `public`.

> **Não volte a isolar por `options=-c search_path=` na `DATABASE_URL`.** Isso
> só vale para `$queryRaw`/`$executeRaw`: as queries de modelo são sempre
> qualificadas com um schema explícito, `public` por padrão. Foi esse engano que
> fazia a suíte apagar os dados de produção ([K36](./KNOWN_ISSUES.md#k36-resolvido-em-25122026-a-suíte-de-integração-apagava-o-public)).
>
> `limparBancoDeTeste()` (`tests/integration/guarda-banco.ts`) faz três coisas
> antes de apagar qualquer linha: exige `CXA_TEST_SCHEMA`, exige que
> `CXA_DB_SCHEMA` seja esse schema e **grava um canário pelo caminho de modelo**
> (`db.usuario.create`) para conferir por SQL qualificado em que schema ele
> nasceu. Se o canário não estiver no schema de teste, nada é apagado e a suíte
> para. É a única prova que sobrevive a uma refatoração do `lib/db.ts` — ler
> configuração, não.
>
> Para conferir que o isolamento continua valendo, compare os contadores de
> `pg_stat_user_tables` de `public` e de `cxa_test` antes e depois de rodar a
> suíte: só os de `cxa_test` podem mudar. `select current_schema()` **não**
> serve de prova — responde `cxa_test` mesmo com o defeito presente.

**O que é real:** Prisma e o schema completo (FKs, cascatas, `RESTRICT`, enums),
todas as Server Actions, `lib/auth-guard`, `lib/user` (argon2), as regras de
`lib/`, e os parsers da FIDE/CBX.

**O que é substituído, e por quê:**

| Módulo | Substituto |
| --- | --- |
| `@/auth` | sessão injetada (`estado.sessao`); não há navegador/cookie em teste |
| `@/lib/supabase` | Storage falso em memória — não grava no bucket de produção |
| `next/server` (`after`) | fila drenada pelo próprio teste; o trabalho pós-resposta é aguardado |
| os 7 módulos de e-mail | registram em `emailLog`; nenhum e-mail sai |
| `global.fetch` | HTML fixo dos sites oficiais; não depende de rede |

**Limites conhecidos.** Não renderiza tela (é teste de servidor), não exercita
`proxy.ts` (o guarda de rota), e não cobre envio de e-mail de verdade.

### 2.3 Carga com rede real (`rede-real.test.ts`)

[`tests/integration/rede-real.test.ts`](../tests/integration/rede-real.test.ts)
repete a carga da §11 **sem dublê de rede**: as 40 inscrições consultam
`ratings.fide.com` e `cbx.org.br` de verdade. O `global.fetch` não é trocado, só
**envolto** por um instrumento que registra host, status, latência e tamanho de
cada requisição.

```bash
node scripts/test-schema.mjs create
CXA_TESTE_REDE=1 node scripts/test-schema.mjs test tests/integration/rede-real.test.ts
```

Roda **desligado por padrão** (`describe.skipIf`): em `npm run test:integracao`
ele conta como "1 pulado". Não faz sentido depender da internet nem martelar os
sites oficiais em toda execução.

O teste não exige que as consultas deem certo — a inscrição é desenhada para
gravar mesmo com os sites fora do ar. O que ele **exige** é o que o sistema
promete: 40 respostas `success`, 40 linhas no banco, 40 donos distintos.

**Aferição de 25/12/2026** (40 inscrições em paralelo, sem `FIDE_PROXY`):

| Medida | Valor |
| --- | --- |
| Inscrições gravadas | 40/40, `success` em 40/40 |
| Tempo de parede até a resposta | **3.596 ms** (dominado pelo prazo de 3 s da FIDE) |
| Requisições HTTP | 129 (82 FIDE, 47 CBX) — mais que 80 por causa das repetições |
| Respostas HTTP 200 · sem resposta | 80 · 49 (tempo esgotado, status 0) |
| Latência | p50 1.931 ms · p95 3.012 ms · máx 6.016 ms |
| Inscrições com rating FIDE · CBX | 1 · 31 |
| Tarefas de `after()` | 90 s, **sequenciais no teste** |

Duas leituras que valem guardar: a FIDE **sem proxy** derruba por prazo em
~metade das tentativas (é o K5 na prática) e a action absorve isso — grava a
inscrição sem rating e agenda a repetição. E os 90 s do `after()` são um
artefato do teste, que `await`a as tarefas em série; em produção cada inscrição é
uma requisição própria, com a sua tarefa em paralelo.

## 3. Convenções da suíte

Todas as decisões abaixo estão nos arquivos; siga-as para um teste novo não
destoar.

### 3.1 `vi.hoisted` para os mocks

Mocks precisam existir antes dos `vi.mock`, e `vi.mock` é içado para o topo do
arquivo. O padrão usado:

```ts
// tests/update-database.test.ts:3-27
const { authMock, findUserByEmailMock, transactionMock, updateMock, … } =
    vi.hoisted(() => ({
        authMock: vi.fn(),
        findUserByEmailMock: vi.fn(),
        // …
    }))
```

### 3.2 `cache` do React virando passagem direta

`lib/auth-guard.ts` usa `cache()` do React, que exige um render em andamento.
Em teste, ele é substituído por uma função identidade:

```ts
// tests/auth-guard.test.ts:8-18
vi.mock('react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react')>()
    return { ...actual, cache: (fn: unknown) => fn }
})
```

**Todo teste que importa `lib/auth-guard.ts` (direta ou indiretamente) precisa
desse mock.**

### 3.3 Sessão e usuário

```ts
vi.mock('@/auth', () => ({ auth: authMock }))
vi.mock('@/lib/user', () => ({ findUserByEmail: findUserByEmailMock }))
```

`requireUser`/`requireAdmin` chamam `auth()` e depois `findUserByEmail` — o teste
controla os dois.

### 3.4 Banco: objeto falso à mão, não `PrismaClient`

O `db` é substituído por um objeto com os métodos que a unidade usa:

```ts
// tests/update-database.test.ts:41-51
vi.mock('@/lib/db', () => ({
    default: {
        incricao: { update: updateForaDaTransacaoMock, findUnique: findUniqueMock },
        $transaction: transactionMock
    }
}))
```

Note o comentário do arquivo: `update` no client de fora existe **de propósito**
para provar que a action **não** escreve por ele — toda gravação tem que passar
pelo client da transação.

**Não há banco real, nem container, nem `DATABASE_URL`.** Todo o banco é falso.

### 3.5 Dependências de e-mail e integrações

Módulos de e-mail são mockados por caminho completo:

```ts
vi.mock('@/app/api/email/confirmed-inscription/send', () => ({
    sendConfirmedMessageEmail: sendConfirmedMock
}))
```

`fetch` é mockado quando o teste exercita o scraping
(`consulta-sites-oficiais.test.ts` alimenta HTML real da FIDE/CBX nas fixtures).

### 3.6 Fixtures

- UUIDs fixos e legíveis (`UUID_1 = '11111111-…'`), nunca `crypto.randomUUID()`.
- `BigInt` explícito (`BigInt(ID_TORNEIO)`, `{ id: BigInt(3) }`) — o schema usa
  BigInt e o teste também.
- Um segundo torneio (`OUTRO_TORNEIO`) existe para os testes de vínculo.

## 4. O que está coberto

| Área | Cobertura |
| --- | --- |
| Regras de categoria/divisão/prazo | **boa** (`regras-inscricao`, 22 casos, por propriedade) |
| Inscrição nova (validação, duplicidade, comprovante, dados oficiais) | **boa** (`inscricao-regras`, `dados-oficiais-comprovante`) |
| Edição da inscrição | **boa** (`editar-inscricao-*`) |
| Tabela de análise (`updateDataBase`) | **muito boa** (34 casos, inclui vínculo e transação) |
| Autorização (`auth-guard`, guardas de página) | **boa** |
| Senha e token | **boa** |
| Duplicidade | **boa** |
| Rate limit | **básica** (3 casos) |
| Scraping FIDE/CBX | **boa** nos parsers (21 casos) |
| Slug do torneio | **boa** |
| Sincronização de categorias | **boa** (12 casos) |
| Gênero na análise (`converterValor`) | **boa** (11 casos — cobre o bug de `Boolean('false')`) |

## 5. O que **não** está coberto

A suíte de integração reduziu bastante esta lista. O que continua sem teste
dedicado — se você alterar, teste manualmente pelo roteiro de
[`DEVELOPMENT.md`](./DEVELOPMENT.md#8-teste-manual-mínimo-por-área):

| Unidade | Por que não é coberto |
| --- | --- |
| `proxy.ts` | é o guarda de rota do Next; exige requisição HTTP real. Só foi verificado manualmente, com `next start` |
| `app/(auth)/(logout)/action.ts` | — |
| `app/api/email/*/send.ts` | a suíte mocka o envio; nenhum teste confere o HTML do e-mail |
| `app/api/diagnostico-fide/route.ts` | rota de diagnóstico da FIDE |
| Renderização de página | nenhum teste monta componente React; erros de tela não aparecem aqui |
| `verifydates.ts` (sobreposição de faixas) | a action de criação é testada, mas não a função de validação isolada |

Coberto **pela integração** (não precisa de teste unitário novo): `registerAction`,
`loginAction`, `redefinir-senha`, `recuperar-senha`, `verify-types`,
`lib/comprovante`, `search-cat`, `select-category`, `editOpenInscri`,
`deletar-jogadores`, `adicionar-torneio/form/action.ts`, `generateTXT`,
`getInformations`, `lib/user`, `changeFunction`, `sincronizar-categorias` e
`updateDataBase`. A suíte encontrou K3, K4 e K32 na exportação — os três já
**corrigidos**, com teste que exige o comportamento certo (ver
[`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md)).

## 6. Convenções ao escrever um teste novo

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

// 1. mocks içados
const { dbMock } = vi.hoisted(() => ({ dbMock: { /* … */ } }))

// 2. mocks de módulo (na ordem das dependências da unidade)
vi.mock('react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react')>()
    return { ...actual, cache: (fn: unknown) => fn }
})
vi.mock('@/lib/db', () => ({ default: dbMock }))
vi.mock('@/auth', () => ({ auth: vi.fn() }))

// 3. import DEPOIS dos mocks
import { minhaFuncao } from '@/lib/meu-modulo'

// 4. fixtures nomeadas e legíveis
const UUID = '11111111-1111-4111-8111-111111111111'

beforeEach(() => { vi.clearAllMocks() })

describe('minhaFuncao', () => {
    it('recusa X quando Y', async () => { /* … */ })
})
```

Regras:

1. **Nome do arquivo** em kebab-case, descrevendo o assunto:
   `<unidade>-<aspecto>.test.ts` (`editar-inscricao-duplicada.test.ts`).
2. **`describe` com o nome da função**; `it` descrevendo o comportamento em
   português, no imperativo ("recusa…", "preserva…", "não grava…").
3. **Teste a regra, não a implementação.** `regras-inscricao.test.ts` valida por
   **propriedade** (aceita qualquer categoria que satisfaça a regra), e é por isso
   que ele não quebra quando o desempate muda.
4. **Um comportamento por `it`.** Os arquivos grandes (`update-database`, 34
   casos) seguem essa granularidade.
5. **Não use banco real.** Faça um duplo com os métodos usados.
6. **`BigInt` explícito** nas fixtures.
7. **Não dependa da data de hoje.** Se a regra envolve "ano atual" ou "agora",
   injete o valor (é o que `validarTorneioAberto(torneio, agora)` permite) em vez
   de usar `new Date()`.

## 7. Antes de confiar em "os testes passaram"

A suíte executa, mas ela não cobre tudo (ver §5). O roteiro mínimo antes de
fechar uma alteração:

1. `npx tsc --noEmit` — pega erro de tipo que os testes não pegam;
2. `npm test` — 276 casos unitários, segundos de execução;
3. `npm run test:integracao` — quando você mexeu em action, regra de negócio ou
   schema. Exige o schema criado e conexão com o banco;
4. `npx eslint <arquivo>` **só nos arquivos tocados** — `npm run lint` já falha
   antes de qualquer mudança ([K21](./KNOWN_ISSUES.md#k21-npm-run-lint-falha));
5. o roteiro manual de
   [`DEVELOPMENT.md`](./DEVELOPMENT.md#8-teste-manual-mínimo-por-área) para o
   que é tela (nada aqui renderiza componente).

`npm test` verde **não** significa aplicação correta: os testes unitários usam
dublês e a integração mocka e-mail, Storage e rede. Se a mudança depende de
serviço externo, valide também com `npm run dev`.
