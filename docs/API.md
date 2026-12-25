# API e contratos

> O sistema **não tem API REST de negócio**. As entradas do servidor são
> **Server Actions** (chamadas por hash de build, tratadas como endpoints POST
> públicos) e **duas rotas HTTP** em `app/api/`.
>
> Este documento é o lugar para conferir autorização, validação e retorno de
> qualquer action — antes de alterá-la e ao revisar segurança.

## 0. Como ler esta página

- **Assinatura** é a assinatura TypeScript real.
- **Autorização** indica qual guarda é chamada (`requireUser`, `requireAdmin`,
  `auth()`, ou nenhuma).
- **Retorno** é o contrato que o cliente recebe. Lembre-se: Server Actions são
  chamáveis por POST direto, sem passar pela UI
  (`node_modules/next/dist/docs/01-app/02-guides/data-security.md:281`).

## 1. Tabela-resumo das Server Actions

| # | Action | Módulo | Autorização | Efeito | Retorno |
| --- | --- | --- | --- | --- | --- |
| A1 | `loginWithGoogle(formData)` | `app/(auth)/actions.ts` | nenhuma (é o login) | redireciona ao consentimento Google | nunca retorna (redireciono) |
| A2 | `logout()` | `app/(auth)/(logout)/action.ts` | — | apaga o cookie de sessão | `void` |
| A3 | `registerAction(prev, formdata)` | `app/(auth)/cadastro/form/action.ts` | nenhuma (é o cadastro) | cria `usuario` + `signIn` | `FormState` |
| A4 | `loginAction(prev, formdata)` | `app/(auth)/entrar/form/action.ts` | nenhuma (é o login) | `signIn('credentials')` | `FormState` |
| A5 | `sendEmailAction(email)` | `app/(auth)/esqueci-minha-senha/form/action.ts` | nenhuma + rate limit | cria token e envia e-mail | `{ ok: true }` sempre |
| A6 | `resetPasswordAction(prev, formdata)` | `app/(auth)/redefinir-senha/form/action.ts` | token | troca a senha e consome o token | `FormState` |
| A7 | `verifyTypes(value)` / `verifyEmail(value)` | `app/(auth)/cadastro/form/verify-types.ts` | nenhuma | **nenhum** (só valida) | `boolean` |
| A8 | `verifyFideId(id, opcoes)` | `app/torneios-abertos/[torneio]/form/verify-player.ts` | nenhuma | consulta a FIDE (scraping) | `LookupResult` |
| A9 | `verifyCbxId(id, opcoes)` | idem | nenhuma | consulta a CBX | `LookupResult` |
| A10 | `submitInscription(prev, formData)` | `app/torneios-abertos/[torneio]/form/submit-inscription.ts` | `auth()` | cria `incricao` + upload + e-mails | `InscriptionState` |
| A11 | `requestCancellation(uuid)` | `app/minhas-inscricoes/action.ts` | `requireUser()` + posse + rate limit | e-mail de solicitação | `{ ok, message? }` |
| A12 | `actionInscriIndividual(prev, formdata)` | `app/minhas-inscricoes/[inscricao]/editar-informacoes/form/action.ts` | `requireUser()` + posse | atualiza `incricao` + upload + e-mail | `FormState` |
| A13 | `searchCat(id, date, genre)` | `.../editar-informacoes/form/search-cat.ts` | **nenhuma** | lê categorias de um torneio | objeto ad hoc |
| A14 | `addTournmentForm(prev, formdata)` (criar) | `app/gerenciamento/torneios/adicionar-torneio/form/action.ts` | `requireAdmin()` | cria torneio, divisões, categorias, e-mails, uploads | `NewTournment` |
| A15 | `addTournmentForm(prev, formdata)` (editar) | `app/gerenciamento/torneios/[torneio]/editar/form/action.ts` | `requireAdmin()` | atualiza em transação + sincroniza categorias | `NewTournment` |
| A16 | `getTimes()` | `.../adicionar-torneio/getTimes.ts` e `.../editar/getTimes.ts` | nenhuma | lê `tempo` | `{time, plus}[]` |
| A17 | `verifyCategorieDates(categories)` | `.../categories/verifydates.ts` (duas cópias) | nenhuma | valida sobreposição de faixas | `{ error, organized }` |
| A18 | `closeInscri(id)` / `openInscri(id)` | `app/gerenciamento/torneios/editOpenInscri.ts` | `requireAdmin()` | alterna `inscri_closed_by_arbiter` | `void` |
| A19 | `getplayers(id)` / `getCategories(id)` / `getDivisons(id)` | `.../analisar-jogadores/getInformations.ts` | `requireAdmin()` | lê inscrições/categorias/divisões | arrays convertidos |
| A20 | `updateDataBase(prev, formdata)` | `.../analisar-jogadores/client/updateDataBase.ts` | `requireAdmin()` | grava campos em transação + e-mails de status | `{ message }` |
| A21 | `deleteInscricao(uuid)` | `.../analisar-jogadores/client/deleteInscricao.ts` | `requireAdmin()` | apaga inscrição + comprovante | `{ ok, message }` |
| A22 | `deleteTournment(id)` | `.../deletar-jogadores/action.ts` | `requireAdmin()` | apaga torneio + inscrições + arquivos | `void` (lança em erro) |
| A23 | `changeFunction(email, admin)` | `app/gerenciamento/usuarios/changeFunction.ts` | `requireAdmin()` | altera `usuario.admin` | `{ ok, message? }` |

> Duas actions expõem **funções internas** porque o arquivo tem `'use server'`:
> **A7** (validação pura) e **A13** (consulta de categorias). Não são um risco
> crítico, mas não propague o padrão — ver
> [`CONVENTIONS.md`](./CONVENTIONS.md#2-marcadores-de-módulo--a-regra-mais-importante).

## 2. Rotas HTTP (`app/api/`)

### 2.1 `app/api/auth/[...nextauth]/route.ts`

```ts
import { handlers } from "@/auth"
export const { GET, POST } = handlers
```

Repassa `GET`/`POST` ao Auth.js: login (`/api/auth/signin`),
callback do OAuth (`/api/auth/callback/google`), sessão, CSRF. Não altere
sem ler [`SECURITY.md`](./SECURITY.md#3-autenticação).

### 2.2 `GET /api/diagnostico-fide`

Rota de **diagnóstico**, criada porque as falhas de consulta só aparecem
hospedadas. É **pública** e o próprio comentário sugere apagá-la depois do ajuste.

| Parâmetro | Obrigatório | Formato | Padrão |
| --- | --- | --- | --- |
| `id` | não | `/^\d{4,9}$/` (ID FIDE) | `2108356` |
| `cbx` | não | `/^\d{1,9}$/` (ID CBX) | ausente = não consulta a CBX |
| `proxy` | não | `0` desliga o `FIDE_PROXY` **só nesta resposta** | usa o proxy |

Resposta `200`:

```json
{
  "onde": "Vercel (região gru1)",
  "proxyConfigurado": true,
  "resultado": { "status": "found", "player": { "...": "..." }, "duracaoMs": 1820 },
  "cbx": { "status": "unavailable", "motivo": "tempo esgotado", "duracaoMs": 8001 }
}
```

Resposta `400` em parâmetro malformado: `{ "erro": "..." }`.
Headers: `cache-control: no-store`.

**Segurança:** não devolve a URL do proxy (que carrega a chave). Usa
`delete process.env.FIDE_PROXY` dentro de `try/finally` para restaurar a variável
— funciona porque `verify-player.ts` lê a variável a cada chamada.

## 3. Detalhamento das actions mais relevantes

### A3 — `registerAction` (cadastro)

```ts
async function registerAction(preState: FormState, formdata: FormData): Promise<FormState>
```

| Etapa | Regra |
| --- | --- |
| Chaves aceitas | apenas `email` e `password` (`verifyTypes`); chaves técnicas `$…` são descartadas |
| Campos vazios | acumulados em `emptyFields` |
| Formato do e-mail | regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` (`verifyEmail`) |
| E-mail já existente | recusado ("Este e-mail já existe"), comparando **sem diferenciar maiúsculas** |
| Gravação | `argon2.hash` e `usuario.create` |
| Login automático | `signIn('credentials', { redirect: false })` |

**Defeito conhecido (K6):** o retorno é `{ message: ['Sucesso'] }`
incondicionalmente, mesmo quando o `signIn` falhou. Ver
[`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k6-registeraction-devolve-sucesso-mesmo-quando-o-login-falha).

### A5 — `sendEmailAction` (recuperação de senha)

```ts
async function sendEmailAction(email: string): Promise<{ ok: true }>
```

Contrato: **sempre** `{ ok: true }`. Nunca revela existência da conta, limite
atingido nem falha de envio. Detalhes de segurança em
[`SECURITY.md`](./SECURITY.md#recuperação-de-senha).

### A6 — `resetPasswordAction`

```ts
async function resetPasswordAction(prevState: FormState, formdata: FormData): Promise<FormState>
```

FormData: `password`, `token`.

| Situação | Mensagem |
| --- | --- |
| senha vazia | "Informe a nova senha." + `emptyFields: ['password']` |
| senha inválida | motivo de `validarSenha` |
| token ausente/desconhecido/já usado | "Este link de redefinição é inválido ou já foi usado…" |
| token expirado | "Este link de redefinição expirou…" |
| sucesso | `{ message: ['Sucesso'] }` |

**Nunca devolve** a senha nem o token em `values`.

### A8/A9 — `verifyFideId` / `verifyCbxId`

```ts
async function verifyFideId(id: string, opcoes?: { prazoMs?: number }): Promise<LookupResult>
async function verifyCbxId(id: string, opcoes?: { prazoMs?: number }): Promise<LookupResult>

type LookupResult =
  | { status: 'found'; player: OfficialPlayer }
  | { status: 'not-found' }
  | { status: 'unavailable'; motivo?: string }
```

**Nunca lançam.** Orçamento padrão de 8 s (`PRAZO_TOTAL_MS`). A FIDE tenta a
busca e, se ela ficar `unavailable`, o perfil com o tempo restante.

`OfficialPlayer` (`form/types.ts:10-20`): `name`, `bornYear`, `genre` (`'m'|'f'|null`),
`title`, `federation`, `idFide`, `ratings { standard, rapid, blitz }`.

**São públicas.** Qualquer um pode chamar e consumir a cota do proxy. Aceitável
para consulta de dado público, mas não adicione aí operação com efeito colateral.

### A10 — `submitInscription` (inscrição nova)

```ts
async function submitInscription(_previousState: InscriptionState, formData: FormData): Promise<InscriptionState>
```

**FormData esperado:**

| Campo | Obrigatório | Observação |
| --- | --- | --- |
| `name` | sim | usado se a FIDE não responder |
| `city` | sim | `incricao.city` é `NOT NULL` |
| `club` ou `team` | não | `club` tem precedência |
| `borndate` | sim | `dd/mm/aaaa` |
| `genre` | sim | `masc` \| `fem` |
| `uuidCat` | sim | categoria do torneio |
| `acceptTerms` | sim | `'true'` = aceite dos termos de uso e da política de privacidade |
| `division` | não | **nome** da divisão escolhida; ausente = divisão padrão |
| `hasFide` | não | `'true'` habilita a leitura de `idfide`/`idcbx` |
| `idfide`, `idcbx` | não | inteiros |
| `fileComprovante` | não | `File` de imagem até 20 MB |

**Ordem de execução** (importa: cada passo pode encerrar a action):

1. campos obrigatórios presentes? → `{ status: 'error' }`
2. aceite dos termos (`acceptTerms === 'true'`)? → erro, **antes de qualquer consulta ao banco**
3. categoria existe? → erro genérico
4. **torneio aberto?** (`validarTorneioAberto`) → motivo
5. duplicidade por ID (em paralelo com `auth()`) → `{ status: 'duplicate' }`
6. sessão tem e-mail? → erro de sessão
7. `Promise.all` de: usuário, divisões, categorias, consulta FIDE, consulta CBX
8. `validarCategoria` → motivo
9. escolha da divisão + `validarDivisao` → motivo
10. `classifyTime` → classe de tempo
11. comprovante válido? → motivo
12. `db.incricao.create`
13. upload do comprovante (falha → desfaz a inscrição)
14. `after()`: retentativa FIDE/CBX e os dois e-mails

**Retorno:** `idle | duplicate | error{message} | success`.
Um sucesso **não garante** comprovante nem rating — só a criação da linha.

### A11 — `requestCancellation`

```ts
async function requestCancellation(inscricaoUuid: string): Promise<{ ok: boolean; message?: string }>
```

- Guarda: `requireUser()`; a posse (`id_usuario: user.id`) participa da consulta.
- Rate limit: 3 por 10 min, chave `cancelamento:<id do usuário>`, contando **só
  as que passaram pela checagem de posse**.
- **Não altera o status.** Só envia e-mail aos organizadores do torneio.

Este é o exemplo de referência de proteção contra IDOR do projeto.

### A12 — `actionInscriIndividual` (edição pelo jogador)

```ts
async function actionInscriIndividual(prev: FormState, formdata: FormData): Promise<FormState>
```

FormData inclui `uuid` (a inscrição), `uuidCat`, `division`, `borndate`,
`genre`, `name`, `city`, `team`, `idfide`, `idcbx`, `hasFide` e
`fileComprovante` opcional.

| Regra | Comportamento |
| --- | --- |
| Autorização | `requireUser()` + `id_usuario` **na leitura e no `updateMany`** |
| Inscrição não encontrada | **lança** `Error("Inscrição não encontrada")` |
| Categoria de outro torneio | recusada (T15) — `cat.id_torneio` tem de bater |
| `id_torneio` | **não é escrito** — a inscrição nunca muda de torneio |
| Prazo do torneio | **não é conferido** (deliberado) |
| Categoria/divisão | `validarCategoria` + `validarDivisao` |
| Duplicidade | `buscarInscricaoDuplicada` com `ignorarUuid` |
| Dados oficiais | reconsultados; se indisponível, **preserva o rating atual** (`ratingParaGravar`) |
| Comprovante | validado antes de gravar; falha no upload → dados salvos + aviso |
| **Status** | **volta para `Pendente`** a cada edição |
| E-mail | `sendUpdateInscriptionEmail(antigas, novas, título, id)` |

Retorno: `{ message: ['Sucesso', '/minhas-inscricoes/'], values: [resData] }`.

> O arquivo tem **~325 linhas de código morto comentado** no início (a versão
> anterior da action). Está lá como histórico; não é executado.

### A14/A15 — criação e edição de torneio

Ambas se chamam `addTournmentForm` (mesmo nome, arquivos diferentes).

**Criação** (`adicionar-torneio/form/action.ts`):

- autorização primeiro, com `requireAdmin()` em `try/catch` devolvendo
  `{ message: 'Sessão expirada ou sem permissão' }`;
- **valida antes de escrever**: título e local obrigatórios, as duas datas
  (`getAll('borndate')[0..1]` + `getAll('hour')[0..1]`) precisam ser datas reais,
  e o JSON de `divisions` precisa ter ao menos uma divisão **com** ao menos uma
  categoria. Campo ausente vira `{ message }`, nunca exceção;
- a conversão `dd/mm/aaaa` + `hh:mm` → `Date` é `lerDataEHora`
  ([`lib/data-torneio.ts`](../lib/data-torneio.ts)): a hora digitada é hora de
  parede de Araranguá e **não** depende do fuso do processo (ver
  [`DATABASE.md`](./DATABASE.md#8-convenções-ao-mexer-no-banco), item 9);
- lê os dois `select` de ritmo (`timeAnalog`, `timeDigital`) no formato `"m+i"` e
  resolve o `id` na tabela `tempo` por `(time, plus)`;
- **índice 0 = data/hora do evento, índice 1 = encerramento das inscrições**;
- grava torneio, e-mails, divisões e categorias em **`db.$transaction`** (tudo ou
  nada); título repetido (`UNIQUE` em `torneio.title`) devolve mensagem própria;
- gênero: `Masculino/Feminino` (o rótulo do rádio misto) vira `ambos` **antes** dos
  prefixos — sem isso a divisão mista era gravada como `masculino` e o jogador do
  gênero feminino era recusado na inscrição; depois, prefixo `mascul…`/`femin…`,
  senão `ambos` — a versão
  anterior fazia `toLowerCase()` do texto raspado do DOM e podia gerar valor
  inválido para o enum;
- valor da categoria: converte `"R$ 30,00"` → `30`;
- uploads (`folders`, `regulamentos`, `qrCodes`) rodam **depois** da transação:
  falha não desfaz o torneio, mas volta como `warning` e a tela avisa — antes o
  `error` era ignorado (ver
  [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k201-uploads-de-arquivo-do-torneio-ignoram-o-erro));
- **contrato**: `{ message: 'Sucesso' }` | `{ message: 'Sucesso', warning }` |
  `{ message: <motivo> }`. O formulário navega para a lista apenas no primeiro
  caso; em qualquer outro mostra a mensagem na própria tela.

**Edição** (`editar/form/action.ts`):

- exige `defaultTournment` (JSON) com `id` válido;
- nomeia os uploads por **`id`**, não por título (correção documentada em
  `:30-34`);
- lê o flag `difference` — se `"true"`, sincroniza categorias/divisões;
- as datas passam pelo mesmo `lerDataEHora` da criação e, se não forem reais,
  a edição devolve `{ message: 'Confira as datas e os horários…' }` — antes ela
  montava `new Date(...)` direto e uma data vazia derrubava com `TypeError`;
- **tudo em `db.$transaction`**, com a sincronização **primeiro**, porque ela pode
  recusar (ver A17/T09);
- substitui os e-mails (`deleteMany` + `createMany`);
- retorna `{ message: 'Sucesso' }` ou `{ message: <motivo> }`.

### A17 — `verifyCategorieDates` e `sincronizarCategorias`

Duas coisas diferentes, ambas sobre categorias:

**`verifyCategorieDates(categories)`** — roda **no cliente** (é `'use server'`,
mas chamada do formulário). Valida a **última** categoria adicionada contra as
anteriores e devolve a lista reordenada; `error: true` quando há sobreposição de
faixa de anos.

**`sincronizarCategorias(tx, idTorneio, divisoes)`** — roda **no servidor**,
dentro da transação da edição. Regras:

1. valida **antes de escrever**: categoria/divisão que tem inscrição e
   desapareceu do formulário bloqueia a edição inteira;
2. identifica categoria por `(divisão, nome)` e atualiza **pelo `uuid`**, então
   `incricao.uuid_cat` continua válido;
3. identifica divisão por `nome` e atualiza pelo `id`, então `incricao.id_division`
   continua válido;
4. só apaga o que não tem inscrição.

**Limitação registrada no arquivo:** renomear categoria/divisão com inscrições é
indistinguível de excluir e criar — e nesse caso a edição é **recusada**, nunca
apaga.

> Contexto: antes, a edição fazia `deleteMany` nas categorias e recriava. Como
> `incricao.uuid_cat` tem `onDelete: Cascade`, isso **apagava todas as inscrições
> do torneio**. `sincronizar-categorias.ts:1-27` explica a correção.

### A20 — `updateDataBase` (tabela de análise)

```ts
async function updateDataBase(prev: { message: string }, formdata: FormData): Promise<{ message: string }>
```

FormData: `defaultInscri` (estado original) e `nowInscri` (estado atual), ambos
**JSON stringificado** de um mapa `uuid → inscrição`.

**`CAMPOS_EDITAVEIS`** (`updateDataBase.ts:22-37`) é a fronteira de segurança:
14 campos, e `uuid`, `id_usuario`, `id_torneio` ficam **de fora** de propósito.

| Grupo | Campos | Validação |
| --- | --- | --- |
| status | `status` | um de `Pendente`/`Confirmada`/`Recusada` |
| texto | `name` (≤120, obrigatório), `city` (≤100), `club` (≤100, nulável), `federation` (≤10), `titulo` (≤30, nulável) | `texto` / `textoOuNulo` |
| número | `id_fide`, `id_cbx`, `rtg_fide`, `rtg_cbx`, `id_division` | inteiro 0..1e12 ou `null` |
| data | `data_nasc` | `Date` válida, ≥1900 e ≤ agora |
| booleano | `genre` | `boolean` estrito |
| vínculo | `uuid_cat` (UUID), `id_division` | **`validarVinculos` dentro da transação** |

Comportamento:

- só grava o campo que **mudou** (compara `defaultInscri` com `nowInscri`);
- se nada mudou → `{ message: 'Alterações salvas' }` sem abrir transação;
- tudo em **uma transação interativa**: ou todas as inscrições são gravadas, ou
  nenhuma; falha em qualquer uma → `{ message: 'Erro' }` e nada commitado;
- **depois do commit**, envia e-mail só para quem mudou para `Confirmada`
  (`sendConfirmedMessageEmail`) ou `Recusada` (`sendCancelledMessageEmail`),
  relendo a linha do banco (`inscricaoParaEmail`) — o conteúdo do e-mail **nunca**
  vem do payload do navegador.

### A21 — `deleteInscricao`

```ts
async function deleteInscricao(uuid: string): Promise<{ ok: boolean; message: string }>
```

Ordem deliberada: **Storage antes do banco**. Se o arquivo não sair, a inscrição
permanece e o administrador pode tentar de novo; a ordem inversa deixaria um
comprovante órfão. Remove de um caminho inexistente não é erro.

### A22 — `deleteTournment`

Apaga, nesta ordem:

1. arquivos nos caminhos `regulamentos`, `qrCodes`, `folders`, `comprovantes`
   (recursivamente dentro da pasta do `id`);
2. em **uma transação**: `incricao.deleteMany({ id_torneio })` e depois
   `torneio.delete`.

O `deleteMany` explícito das inscrições antes do torneio é deliberado: quando a
FK de `incricao.uuid_cat` deixar de ser `Cascade`, depender do cascade passaria a
falhar (`action.ts:118-127`).

### A23 — `changeFunction`

```ts
async function changeFunction(email: string, admin: boolean): Promise<{ ok: boolean; message?: string }>
```

- `requireAdmin()`; e-mail e booleano validados;
- usuário inexistente → `{ ok: false, message: 'Usuário não encontrado.' }`;
- idempotente: repetir a função atual devolve `{ ok: true }` sem escrever;
- **recusa rebaixar o último administrador**;
- a contagem não é atômica (pendência T43 registrada no arquivo).

## 4. Contratos de retorno (tipos)

```ts
// lib/types.ts:5-9
type FormState = {
  message?: string[]
  emptyFields?: string[]
  values?: Record<string, string>[]
}

// app/torneios-abertos/[torneio]/form/types.ts:50-54
type InscriptionState =
  | { status: 'idle' }
  | { status: 'duplicate' }
  | { status: 'error'; message: string }
  | { status: 'success' }

// lib/types.ts:31-38
type NewTournment = { message?: string; emptyFields?: string[]; values?: { title: string } }

// app/minhas-inscricoes/action.ts:9-12
type CancelSolicitationResult = { ok: boolean; message?: string }

// app/gerenciamento/usuarios/changeFunction.ts:7-10
type ChangeFunctionResult = { ok: boolean; message?: string }

// app/gerenciamento/torneios/[torneio]/analisar-jogadores/client/deleteInscricao.ts:23-26
type DeleteInscricaoResult = { ok: boolean; message: string }
```

Convenções:

- `FormState`: **sucesso** ⟺ `message[0] === 'Sucesso'`;
- `NewTournment`: sucesso ⟺ `message === 'Sucesso'`;
- `updateDataBase`: sucesso ⟺ `message === 'Alterações salvas'`;
- nunca devolva senha, token ou linha crua do banco.

## 5. Validação — onde cada regra é imposta

| Regra | Módulo de validação | Autoridade |
| --- | --- | --- |
| Campos obrigatórios da inscrição | `submit-inscription.ts:139-145` | servidor |
| Aceite dos termos de uso (`acceptTerms`) | `submit-inscription.ts` (bloco logo após os campos obrigatórios) | servidor |
| Torneio aberto | `lib/regras-inscricao.ts:194-207` | servidor |
| Categoria elegível | `lib/regras-inscricao.ts:76-147` | servidor |
| Divisão permitida | `lib/regras-inscricao.ts:155-185` | servidor |
| Duplicidade | `lib/inscricao-duplicada.ts` | servidor |
| Comprovante (tipo/tamanho) | `lib/comprovante.ts` | servidor |
| Senha | `lib/password.ts` | servidor |
| Data de nascimento (análise) | `updateDataBase.ts:146-163` | servidor |
| Faixas de categoria sem sobreposição | `verifydates.ts` / `sincronizar-categorias.ts` | servidor (sync) |
| Campos editáveis da análise | `updateDataBase.ts:22-37` | servidor |
| Vínculo categoria/divisão ao torneio | `updateDataBase.ts:333-408` | servidor, dentro da transação |

## 6. Rota de diagnóstico

Ver §2.2.

## 7. Exportação Swiss Manager (TXT)

Não é endpoint: é gerado **no navegador** por
[`generateTXT.ts`](../app/gerenciamento/torneios/[torneio]/analisar-jogadores/client/generateTXT.ts)
a partir dos dados já carregados na tela de análise.

**Formato:** texto puro, separador `;`, uma linha de cabeçalho + uma linha por
inscrição, terminador `\n`, datas em `dd.mm.aaaa` em **UTC**.

**Cabeçalho** (`generateTXT.ts:25`), 26 colunas:

```
No;Nome Completo;Título;ID;Elonac;FIDE;DNasc;Fed;Sexo;Cat;Gr;NoClube;Nome Clube;id FIDE;Fonte;Pts;Des1;Des2;Des3;Des4;Des5;Des6;Clas;Sobrenome;Nome;Atítulo
```

**Linha de dados:**

| Coluna | Valor | Origem |
| --- | --- | --- |
| `No` | contador sequencial a partir de 1 | gerado |
| `Nome Completo` | `"<parte 2> <parte 1>"` de `name.split(',')` | `incricao.name` |
| `Título` | `titulo` ou vazio | `incricao.titulo` |
| `ID` | `id_cbx` ou `0` | `incricao.id_cbx` |
| `Elonac` | `rtg_cbx` ou `0` | `incricao.rtg_cbx` |
| `FIDE` | `rtg_fide` ou `0` | `incricao.rtg_fide` |
| `DNasc` | `dd.mm.aaaa` (UTC) | `incricao.data_nasc` |
| `Fed` | `federation` ou `BRA` | `incricao.federation` |
| `Sexo` | `'W'` se feminino, vazio se masculino | `incricao.genre` |
| `Cat` | **vazio** de propósito | — |
| `Gr` | `city` | `incricao.city` |
| `NoClube` | `0` fixo | — |
| `Nome Clube` | `club` ou vazio | `incricao.club` |
| `id FIDE` | `id_fide` ou `0` | `incricao.id_fide` |
| `Fonte` | **vazio** de propósito | — |
| `Pts`..`Des6`, `Clas` | `0` fixo | — |
| `Sobrenome` | `<parte 1>` de `name.split(',')` | `incricao.name` |
| `Nome` | `<parte 2>` de `name.split(',')` | `incricao.name` |
| `Atítulo` | vazio | — |

> **Só entram as inscrições com `status === 'Confirmada'`** (`generateTXT.ts:34`).
> `Pendente` e `Recusada` ficam fora — o arquivo é a lista que vai ser pareada.
>
> **Defeito (K26):** nomes sem vírgula produzem `undefined` nas colunas de nome.
>
> O download em si está em `client/client.tsx:19-30`: `Blob` +
> `URL.createObjectURL` + `<a download="Exp.TXT">`. A fonte dos dados é
> `defaultInscri` (o estado **como veio do banco**), não `nowInscri` — ou seja,
> alterações não salvas na tabela **não** entram no arquivo.
>
> O formato acima é o contrato que o Swiss Manager importa — **a ordem das
> colunas não pode mudar**.
