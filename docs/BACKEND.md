# Backend

> Como o lado servidor é organizado e quais padrões ele segue. O catálogo de
> cada action (assinatura, validação, retorno) está em [`API.md`](./API.md);
> aqui está o **porquê** e o **como** transversal.

## 1. Onde vive o backend

Não há servidor separado: o backend é composto por três tipos de módulo dentro do
projeto Next.js.

| Tipo | Marcador | Quem chama | Exemplo |
| --- | --- | --- | --- |
| **Server Component** | nenhum (`async` + `await db`) | o framework, durante o render | `app/gerenciamento/torneios/page.tsx` |
| **Server Action** | `'use server'` | `<form action={…}>` / `useActionState` — **e qualquer POST externo** | `submitInscription`, `updateDataBase` |
| **Route Handler** | `GET`/`POST` exportado em `route.ts` | HTTP direto | `app/api/diagnostico-fide/route.ts` |
| **Módulo de servidor** | `import 'server-only'` | só outros módulos de servidor | `lib/db.ts`, `lib/supabase.ts`, `lib/auth-guard.ts` |
| **Módulo puro** | nenhum | cliente, servidor e testes | `lib/regras-inscricao.ts` |

Regra de escolha:

```mermaid
flowchart TD
    A["Preciso de lógica de negócio"] --> B{"Toca banco, segredo<br/>ou service_role?"}
    B -->|sim| C["Server Component / Action<br/>+ server-only"]
    B -->|não| D{"É regra testável<br/>e pura?"}
    D -->|sim| E["lib/*.ts sem marcador"]
    D -->|não| F["Dentro da action/página<br/>que precisa dela"]
```

## 2. A ordem obrigatória de uma action

Este é o esqueleto que todas as actions sensíveis seguem. **A ordem importa** —
há comentários no código justificando cada posição.

```ts
'use server'

export async function minhaAction(prev, formData) {
    // 1. AUTORIZAÇÃO — antes de qualquer consulta, upload ou efeito
    try {
        await requireAdmin()
    } catch (error) {
        if (error instanceof UnauthorizedError) {
            return { message: 'Sessão expirada ou sem permissão' }
        }
        throw error  // erro inesperado NÃO é mascarado
    }

    // 2. EXTRAÇÃO + VALIDAÇÃO DE FORMA (tipo, obrigatoriedade)
    // 3. VALIDAÇÃO DE REGRA (módulo puro de lib/)
    // 4. CONSULTAS NECESSÁRIAS (em Promise.all quando independentes)
    // 5. ESCRITA (em transação quando há mais de uma)
    // 6. EFEITOS EXTERNOS (upload, e-mail) — em after() quando lentos
    // 7. RETORNO serializável
}
```

### Por que a autorização vem antes dos uploads

`editar/form/action.ts:10-11`:

> "A action é pública e este arquivo envia uploads antes de gravar, então a
> checagem precisa vir antes de qualquer efeito colateral."

### Exceção: quando `requireAdmin` é deixado lançar

Nem toda action converte o erro em mensagem. `updateDataBase`, `deleteInscricao`,
`deleteTournment`, `closeInscri`/`openInscri` e `changeFunction` **deixam
`requireAdmin()` lançar**. É intencional: o chamador é a tela administrativa, que
já foi protegida no render, e uma chamada anônima deve falhar de forma visível.

As actions de formulário (criar/editar torneio) convertem, porque precisam
devolver um `FormState` que a tela sabe exibir.

Em **página** (Server Component) o contrato é outro: não existe quem capture o
erro, então as guardas de página vêm de `lib/auth-page.ts` —
`requireAdminPage()` e `requireUserPage()` chamam `requireAdmin()`/
`requireUser()` e desviam para `/` quando o erro é `UnauthorizedError`. Sem isso
o `throw` virava a tela de erro padrão do Next (ver
[`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md#11-ninguém-consegue-entrar-no-gerenciamento)).

## 3. Validação

### Camadas

```mermaid
flowchart LR
    C["Validação no cliente<br/>(UX, imediata)"] --> A["Validação na action<br/>(autoridade)"]
    A --> L["Módulos puros de lib/<br/>(testáveis, reutilizáveis)"]
    A --> T["Transação com validação<br/>de vínculo (integridade)"]
```

**O cliente nunca é autoridade.** Três comentários no código dizem isso
explicitamente:

- `submit-inscription.ts:165-167` — "esta action é um POST público: sem a
  checagem aqui, dá para inscrever em torneio encerrado mandando o formulário na
  mão";
- `submit-inscription.ts:195-198` (T16) — os dados oficiais não vêm do JSON do
  navegador;
- `updateDataBase.ts:307-312` — o que não está em `CAMPOS_EDITAVEIS` "nunca chega
  ao Prisma, mesmo que o payload traga a chave".

### Onde cada validação mora

| Validação | Módulo | Pura? |
| --- | --- | --- |
| Elegibilidade de categoria e divisão | `lib/regras-inscricao.ts` | sim |
| Prazo / encerramento do torneio | `lib/regras-inscricao.ts` | sim |
| Duplicidade por identidade | `lib/inscricao-duplicada.ts` | não (usa `db`) |
| Comprovante (tipo, tamanho) | `lib/comprovante.ts` | sim |
| Requisitos de senha | `lib/password.ts` | sim |
| Slug do torneio | `lib/torneio-slug.ts` | sim |
| Limite de tentativas | `lib/rate-limit.ts` | sim (estado em memória) |
| Campo por campo da análise | `updateDataBase.ts` (local) | sim |
| Faixas de categoria sem sobreposição | `verifydates.ts` / `sincronizar-categorias.ts` | não (segunda usa `tx`) |

**Padrão:** se a regra pode ser testada sem banco, ela pertence a `lib/`. Foi
exatamente essa a motivação declarada de `lib/regras-inscricao.ts:1-17`.

### Lista de permissão em vez de lista de proibição

`updateDataBase.ts:22-37` define `CAMPOS_EDITAVEIS` como um **array fechado**, e
`montarDados` constrói o objeto de escrita campo a campo. Depois há uma rede de
segurança:

```ts
// updateDataBase.ts:306-312
const foraDaLista = Object.keys(dados).find(
    (campo) => !CAMPOS_EDITAVEIS.includes(campo as CampoEditavel)
)
if (foraDaLista) return { ok: false, motivo: `${foraDaLista}: campo não permitido` }
```

Use esse padrão em qualquer action que receba um objeto grande do cliente.

## 4. Transações

| Operação | Forma | Por quê |
| --- | --- | --- |
| Editar torneio (T15/T09) | `db.$transaction(async (tx) => …)` | a sincronização de categorias precisa **ler antes de decidir** e pode recusar |
| Salvar tabela de análise | `db.$transaction(async (tx) => …)` | ou todas as inscrições, ou nenhuma |
| Redefinir senha | `db.$transaction([update, deleteMany])` | grava a senha e consome o token juntos |
| Apagar torneio | `db.$transaction([deleteMany incricao, delete torneio])` | não depender da ordem do cascade |

**Forma de array** quando as operações não dependem uma da outra;
**forma de callback** quando é preciso ler dentro da transação.

`updateDataBase.ts:521-531` explica por que **não** usa `Serializable`:

> "Isolation level padrão (read committed): Serializable exigiria tratar P2034
> com retry, e o conflito real aqui é improvável — a leitura e a escrita ficam na
> mesma transação."

Já `changeFunction.ts` registra o oposto: ali a contagem e o update **não** estão
na mesma transação, e a correção prevista é justamente Serializable com retry
(pendência T43). Ou seja: a decisão é por caso, e está documentada em cada um.

### Validação dentro da transação

`validarVinculos` (`updateDataBase.ts:333-408`) roda **com o `tx`**, não com
`db`:

> "Conferir fora dela abriria uma janela entre a leitura e a escrita. Divergência
> vira exceção, que reverte a transação inteira."

Vínculo sem essa checagem: a FK só exige que a categoria **exista**, não que seja
**do mesmo torneio** da inscrição. Mandar um `uuid_cat` de outro torneio moveria
a inscrição de torneio (era o defeito T15).

## 5. Trabalho fora do caminho da resposta (`after()`)

`after` do `next/server` agenda trabalho para depois de a resposta sair. Não é
API de tempo de requisição e **não** torna a rota dinâmica
(`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`).

Usado em:

| Onde | O que roda depois |
| --- | --- |
| `submit-inscription.ts:370-411` | segunda consulta à FIDE (9 s) e à CBX, com `update` do registro quando dá certo |
| `submit-inscription.ts:416-421` | os dois e-mails da inscrição, em `Promise.allSettled` |

Regra prática:

- **e-mail** → `after()`, sempre;
- **retentativa de integração** → `after()`;
- **upload do comprovante** → **não**: ele faz parte do resultado (se falhar, a
  inscrição é desfeita);
- **gravação no banco** → **não**: o usuário precisa saber que falhou.

## 6. Serialização: BigInt e Date

`BigInt` não atravessa a fronteira Server → Client (nem JSON). Todo campo
`BigInt` do Prisma é convertido antes de sair:

- `Number(...)` explícito ao montar `Player` para e-mail ou tela
  (`submit-inscription.ts:331-363`, `requestCancellation`, etc.);
- `convertBigIntToNumber` recursivo em `getInformations.ts:71-95` e em
  `updateDataBase.ts:80-100` (**duas implementações da mesma ideia** — a
  unificação está prevista como T39, registrada no código).

`Date` é serializável, mas ao formatar `data_nasc` (coluna `DATE`, sem hora) use
`timeZone: 'UTC'`, senão o dia volta um.

## 7. Tratamento de erro

| Situação | Padrão |
| --- | --- |
| Regra violada | retorne `{ message: motivo }` em português, sem jargão |
| Falha de autorização em action de formulário | capture `UnauthorizedError` → mensagem amigável |
| Falha de autorização em action de tela administrativa | deixe lançar |
| Integração externa | **nunca** lançar — devolva `{ status: 'unavailable' }` |
| Erro inesperado de escrita | `console.error` com prefixo → mensagem genérica |
| Falha de e-mail | registrada; **não** desfaz nada |
| Falha de upload do comprovante | desfaz a inscrição, com mensagem diferenciada se o desfazer também falhar |

Prefixos de log usados: `[consulta-oficial]`, `[inscricao]`,
`deleteInscricao:`, `updateDataBase:`. Mantenha o padrão.

**Nunca engula um erro sem mensagem ao usuário e sem log.** O caso do upload de
arquivo do torneio (`const { error } = …` sem uso) é exatamente o antipadrão —
ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k201-uploads-de-arquivo-do-torneio-ignoram-o-erro).

## 8. Acesso a dados

- **Sempre** `import db from '@/lib/db'`. Nunca instancie `PrismaClient`.
- **`select` explícito** quando a tabela tem coluna sensível. `usuario.password`
  nunca deve sair; `app/gerenciamento/usuarios/page.tsx` usa
  `select: { email, admin }`.
- **`deleteMany` em vez de `delete`** quando você precisa saber se a linha
  existia sem distinguir a exceção do Prisma
  (`deleteInscricao.ts:73-81`).
- **`updateMany` com a posse no `where`** quando a escrita deve ser
  condicionada ao dono (`actionInscriIndividual:685-719`); `count === 0` significa
  "não é seu".
- **Evite consulta dentro de laço.** Onde já existe, está registrado como dívida
  (`app/page.tsx:52-67`, `gerenciamento/torneios/page.tsx:58-73`). O padrão
  correto está em `torneios-abertos/page.tsx:45-46`.
- **Cache por requisição:** `cache()` do React deduplica
  `getCurrentUser` (`lib/auth-guard.ts:68`). `analisar-jogadores/page.tsx` usa um
  `Map` local para não listar o Storage duas vezes por usuário.

## 9. Integrações

### FIDE / CBX

Implementação em `verify-player.ts`. Princípios:

1. **Nunca lançar** — toda falha vira `LookupResult`.
2. **Orçamento de tempo** (8 s padrão, configurável por `prazoMs`).
3. **Não repetir o que não vai melhorar** — `valeRepetir` não reexecuta em
   `tempo esgotado` nem em `resposta vazia`.
4. **Distinguir `not-found` de `unavailable`** — só o segundo justifica nova
   tentativa.
5. **Log com diagnóstico** — primeiras 300 letras do HTML recebido quando a
   página é inesperada.
6. **Três seletores alternativos por campo**, para sobreviver a mudança de
   layout.

Detalhes de negócio em [`BUSINESS_RULES.md`](./BUSINESS_RULES.md#r5-dados-oficiais-da-fide-e-da-cbx);
diagnóstico em [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md#2-a-consulta-à-fide-falha-em-produção).

### Supabase Storage

Sempre via `getSupabaseAdmin()` (`service_role`). Caminhos:

| Caminho | Operação | Onde |
| --- | --- | --- |
| `comprovantes/<torneio>/<usuário>/<uuid>` | upload `upsert` / remove | `submit-inscription.ts`, `actionInscriIndividual`, `deleteInscricao.ts` |
| `folders/<id>`, `regulamentos/<id>`, `qrCodes/<id>` | upload `upsert` | actions de criar/editar torneio |
| listagem de pasta | `storage.list` | `page.tsx` da home, listas e análise |

**Ordem deliberada na exclusão:** Storage antes do banco
(`deleteInscricao.ts:51-53`). Se o arquivo não sair, a linha continua e a operação
pode ser repetida; a ordem inversa deixaria arquivo órfão.

### Resend

7 módulos em `app/api/email/<evento>/send.ts`. **Não são Server Actions**: dois
deles têm comentário explícito dizendo que o `'use server'` foi **removido de
propósito** — com ele, qualquer visitante poderia disparar e-mail com o
remetente do clube.

Contratos inconsistentes (dívida): cinco devolvem `{ success, data|error }` e dois
(`reset-password`, `update-infos`) devolvem `Response.json(...)`.
`requestCancellation` verifica `resultado.success`, então **não** troque o
contrato desses dois sem ajustar o chamador.

## 10. Revalidação e navegação

O projeto **não usa** `revalidatePath`/`revalidateTag`. A atualização de tela é
feita por:

- **navegação completa**: `window.location.reload()` após
  confirmar/abrir/fechar/deletar (`buttonsOpenClose.tsx`, `button.tsx`,
  `buttonCancelSolicitation.tsx`);
- **redirecionamento do cliente**: `window.location.href` ou
  `router.replace('/minhas-inscricoes')` após salvar.

Consequência: nada é cacheado entre requisições de dado (as páginas são
dinâmicas por causa do `auth()` no layout raiz), mas o usuário paga um reload
inteiro a cada ação administrativa. Se um dia introduzir `revalidatePath`,
documente — hoje a ausência é o padrão.

## 11. Restrições de execução

| Restrição | Onde | Motivo |
| --- | --- | --- |
| `export const maxDuration = 60` | `app/torneios-abertos/[torneio]/page.tsx` | a action daquela rota faz scraping de dois sites externos |
| `export const dynamic = 'force-dynamic'` | `app/api/diagnostico-fide/route.ts` | diagnóstico precisa medir a rede agora |
| `export const runtime = 'nodejs'` | 5 dos 7 `send.ts` | `Resend`/`render` |
| `bodySizeLimit: '20mb'` | `next.config.ts` | comprovante de até 20 MB |
| `export const dynamic` em Client Component | `form/selectCategorie.tsx` | **inerte** — route segment config só vale em `page`/`layout`/`route` |

## 12. O que não existe (não invente)

- **Camada de serviço/repositório.** Acesso a dados é direto na página/action.
- **Middleware de validação.** Cada action valida o seu.
- **Fila/worker.** O trabalho assíncrono é `after()`.
- **Cache de dados** (`unstable_cache`, `revalidateTag`). Nada é cacheado.
- **Logging estruturado.** Só `console.log`/`console.error`.
- **Testes de integração de servidor.** Ver [`TESTING.md`](./TESTING.md).
- **Rate limit em login, cadastro ou inscrição.** Só em recuperação de senha e
  cancelamento.
- **Idempotência de actions.** Salvar duas vezes a mesma edição grava duas vezes
  (a segunda sem diferença, porque `montarDados` só inclui campo alterado).
