# Segurança

> Autenticação, autorização, permissões e proteção de dados. Leia antes de
> alterar `auth.ts`, `proxy.ts`, `lib/auth-guard.ts` ou qualquer Server Action.

## 1. Modelo de ameaça resumido

| Ativo | Exposição se falhar |
| --- | --- |
| Dados dos jogadores (nome, nascimento, cidade, clube, IDs, ratings) | dados pessoais; o comprovante de pagamento pode conter dados bancários |
| Comprovantes de pagamento | imagens em bucket **público** por URL |
| Conta e senha | hash argon2; token de reset |
| Papel de administrador | controle total do painel: apagar inscrições, criar torneios, promover contas |
| Chave `service_role` do Supabase | acesso total ao banco e ao Storage, ignorando RLS |

O sistema **não** processa pagamento, **não** armazena cartão e **não** tem dados
fiscais. O risco principal é de integridade de dados (o rating e a categoria
errados contaminam o torneio) e de acesso indevido ao painel.

## 2. A fronteira de autorização

Há **duas camadas independentes**, e confundir as duas é a falha mais provável
neste projeto.

```mermaid
flowchart TB
    subgraph C1["Camada 1 — navegação (proxy.ts)"]
        N1["matcher por caminho"] --> N2["auth() do Auth.js"] --> N3["token.user.admin"]
    end
    subgraph C2["Camada 2 — dado (lib/auth-guard.ts)"]
        M1["requireUser() / requireAdmin()"] --> M2["auth()"] --> M3["findUserByEmail()<br/>(banco = fonte da verdade)"]
    end
    C1 -->|"redireciona"| R["GET de página"]
    C2 -->|"lança UnauthorizedError"| A["Server Action / Server Component"]
```

### Camada 1 — `proxy.ts`

Protege **navegação por caminho**. Matcher (`proxy.ts:5-16`) cobre
`/gerenciamento`, `/api`, `/entrar`, `/cadastro`, `/esqueci-minha-senha`,
`/redefinir-senha`, `/minhas-inscricoes`, `/torneios-abertos`.

| Caminho | Regra |
| --- | --- |
| `/entrar`, `/cadastro`, `/esqueci-minha-senha`, `/redefinir-senha` | com sessão → redireciona para `/` |
| `/minhas-inscricoes` | sem sessão → `/` |
| `/gerenciamento` | sem sessão ou sem `token.user.admin` → `/` |
| `/torneios-abertos` | sem sessão → `/entrar?urlBack=<caminho>` |

> No Next.js 16, `middleware.ts` foi renomeado para `proxy.ts`
> (`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md:11`).
> Não crie um `middleware.ts` — ele não seria executado.

### Camada 2 — `lib/auth-guard.ts` (a que importa)

```ts
const getCurrentUser = cache(async () => {
    const session = await auth()
    if (!session?.user?.email) return null
    const user = await findUserByEmail(session.user.email)   // BANCO, não o JWT
    return user ? { id: user.id, email: user.email, admin: user.admin, socio: user.socio } : null
})

export async function requireUser(): Promise<SessionUser>   // lança 'unauthenticated'
export async function requireAdmin(): Promise<SessionUser>  // lança 'unauthenticated' | 'forbidden'
```

**Por que reconferir o banco.** A flag `admin` fica congelada no JWT por até 30
dias; um administrador rebaixado continuaria com acesso se o token fosse a única
fonte. `cache()` do React deduplica a consulta dentro da mesma requisição.

**Por que lançar em vez de retornar.** Torna impossível esquecer a checagem.

**Por que `lib/auth-guard.ts` não leva `'use server'`.** O marcador transformaria
`requireUser` e `requireAdmin` em Server Actions públicas — exatamente o oposto
do objetivo. O aviso está no próprio arquivo (`lib/auth-guard.ts:16-20`).

### Onde cada proteção está aplicada

| Superfície | Proteção | Observação |
| --- | --- | --- |
| Páginas `/gerenciamento/**` | `requireAdminPage()` em **cada** `page.tsx` | o layout é Client Component e **não** protege nada. A variante `…Page` desvia para `/` em vez de lançar — o `throw` no render virava a tela de erro do Next |
| `/minhas-inscricoes/**` | `requireUserPage()` + filtro por `id_usuario` na consulta | ver §4 |
| Server Actions administrativas | `requireAdmin()` na primeira linha | ver [`API.md`](./API.md) |
| Server Actions do jogador | `requireUser()`/`auth()` + verificação de dono | ver §4 |
| `/api/diagnostico-fide` | **nenhuma** | rota pública de diagnóstico — ver §7 |
| `/api/auth/[...nextauth]` | gerenciada pelo Auth.js | — |

**Consequência direta para quem cria página nova:** uma `page.tsx` em
`/gerenciamento` **nasce sem proteção**. Copie o `requireAdminPage()` da página
vizinha (`lib/auth-page.ts`); a decisão de autorizar continua sendo
`requireAdmin()`, o que muda é só a resposta — redirecionar em vez de estourar o
render.

### Por que isso é necessário (documentação oficial)

`node_modules/next/dist/docs/01-app/02-guides/data-security.md`:

> "By default, when a Server Action is created and exported, it is reachable via
> a direct POST request, not just through your application's UI." (L281)

> "A page-level authentication check does not extend to the Server Actions
> defined within it. Always re-verify inside the action." (L339)

## 3. Autenticação

### Provedores (`auth.ts`)

| Provedor | Quando está ativo | Como autentica |
| --- | --- | --- |
| `Credentials` | sempre | `findUserByCredentials` → `argon2.verify` (`lib/user.ts:12-28`) |
| `Google` | só se `AUTH_GOOGLE_ID` **e** `AUTH_GOOGLE_SECRET` existirem (`auth.ts:10-12,79-82`) | OAuth; `signIn` cria a conta se não existir (`auth.ts:34-44`) |

`pages.signIn` e `pages.error` apontam para `/entrar` (`auth.ts:74-77`), então
erros de OAuth caem na tela de entrada.

### Sessão (JWT)

| Aspecto | Comportamento |
| --- | --- |
| Callback `jwt` | com Google, recarrega `admin` do banco e **sobrescreve `token.sub`** com o id do banco, para os dois provedores gerarem a mesma sessão (`auth.ts:53-70`) |
| Callback `session` | expõe apenas `session.user.email` e `session.user.admin` (`auth.ts:47-51`) |
| Validade | padrão do Auth.js (30 dias) — não configurada explicitamente |
| Invalidação | **não há revogação**: trocar a senha não encerra sessões ativas; rotacionar `AUTH_SECRET` encerra todas |

### Senhas

| Regra | Valor | Onde |
| --- | --- | --- |
| Mínimo | 8 caracteres | `lib/password.ts:8` |
| Máximo | 128 | `lib/password.ts:9` |
| Proibido | só espaços | `lib/password.ts:18-20` |
| Hash | argon2 (parâmetros padrão da lib) | `lib/user.ts:20,59` |
| Conta do Google | senha aleatória de 32 bytes, desconhecida | `lib/user.ts:59` |

Requisito de complexidade (maiúscula, número, símbolo): **não existe**. É uma
decisão de produto, não um esquecimento — não acrescente sem combinar.

### Recuperação de senha

```mermaid
sequenceDiagram
    participant U as Usuário
    participant A as action (esqueci)
    participant DB as passwordresettoken
    participant R as Resend
    participant P as action (redefinir)

    U->>A: informa e-mail
    A->>A: rate limit (3 / 10 min, por instância)
    A->>DB: upsert (createdby @unique)<br/>token = SHA-256, expira em 30 min
    A->>R: envia token CRU por e-mail
    A-->>U: sempre a mesma resposta

    U->>P: token (URL) + nova senha
    P->>DB: findUnique por SHA-256
    alt inexistente / expirado
        P-->>U: "inválido" ou "expirado"
    else válido
        P->>DB: $transaction([update senha, deleteMany token])
        P-->>U: sucesso
    end
```

Propriedades de segurança, todas deliberadas:

- **O token cru nunca é armazenado** — só o SHA-256 (`esqueci-minha-senha/form/action.ts:48-49`).
- **Uma linha por usuário** (`createdby` é `@unique`): pedir um novo link
  invalida o anterior, por `upsert`.
- **Uso único**, garantido pela transação (`redefinir-senha/form/action.ts:67-75`).
- **Resposta genérica**: a tela nunca revela se o e-mail existe, se foi limitado
  ou se o envio falhou — inclusive o rate limit entra na conta quando o e-mail
  **não** existe, senão o limite seria um sinal de existência.
- **O estado do formulário nunca devolve a senha nem o token**
  (`redefinir-senha/form/action.ts:12-17`).

### Rate limiting

| Uso | Chave | Limite | Janela |
| --- | --- | --- | --- |
| Recuperação de senha | `reset-senha:<email minúsculo>` | 3 | 10 min |

Implementação em memória (`lib/rate-limit.ts`). **Não é proteção contra ataque
distribuído**: cada instância serverless tem seu mapa, e o contador zera na
reciclagem. Ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k18-rate-limit-em-memória-por-instância).

Não há rate limit em **login**, **cadastro** nem **inscrição**.

## 4. Autorização por objeto (IDOR)

O risco clássico: uma action recebe um `uuid` e opera sobre ele sem verificar se
aquele objeto pertence ao usuário da sessão.

**Regra do projeto:** a consulta **precisa filtrar por `id_usuario` da sessão**,
não apenas pelo identificador recebido.

**Padrão correto** (usado em `editar-informacoes`):

```ts
const user = await requireUser()
const inscricao = await db.incricao.findFirst({
  where: { uuid, id_usuario: user.id }     // ← o filtro é a proteção
})
```

**Ao revisar uma action, procure:**

1. `requireUser()`/`requireAdmin()` presente?
2. A consulta filtra pelo dono (`id_usuario`, `id_torneio` do escopo)?
3. O identificador vem do cliente como **nome** ou valor manipulável
   (ex.: preço, categoria, status, papel)? Se sim, **reconsulte no servidor**.
4. A resposta é usada como "existe"? Um `{ error }` para objeto de outro usuário
   também revela que o uuid existe.

A tabela de autorização de cada action, uma por uma, está em
[`API.md`](./API.md) — é o lugar de conferir ao criar ou alterar uma.

## 5. Dados sensíveis

| Dado | Onde fica | Proteção |
| --- | --- | --- |
| hash da senha | `usuario.password` | argon2; **nunca** incluído no `select` de tela (ver `gerenciamento/usuarios/page.tsx`, que usa `select: { email, admin }`) |
| token de reset | `passwordresettoken.token` | armazenado só como SHA-256 |
| `SUPABASE_SERVICE_ROLE_KEY` | variável de ambiente | `lib/supabase.ts` importa `server-only` → **o build falha** se um Client Component importar o módulo |
| `DATABASE_URL`, `RESEND_API_KEY`, `AUTH_SECRET` | variáveis de ambiente | lidas só no servidor |
| comprovantes | bucket `publics` | **URL pública** — ver K10 |
| dados do jogador | tabela `incricao` | controle de acesso por sessão |

### O bucket é público

`lib/supabase.ts` usa `service_role` (ignora RLS) e as telas obtêm `getPublicUrl`.
Isso significa:

- o arquivo **não** é protegido por autenticação na leitura;
- quem obtém a URL acessa a imagem, mesmo deslogado;
- a URL contém `<id do torneio>/<id do usuário>/<uuid da inscrição>` — o `uuid`
  é a única parte difícil de adivinhar.

Comprovante de PIX pode conter nome, CPF parcial e dados bancários do jogador.
Se isso for inaceitável para o clube, o caminho é *signed URL* de curta duração
com bucket privado — mudança de arquitetura, exige decisão explícita
([`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k10-comprovantes-e-regulamentos-são-públicos-por-url)).

### Row Level Security

O `schema.prisma` traz, em quase todo modelo, o comentário gerado pelo Prisma:

> `/// This model contains row level security and requires additional setup for migrations.`

Ou seja: **RLS está habilitado nas tabelas do Supabase**, resultado do estado do
banco de produção. Consequências:

- o Prisma conecta com um papel que **precisa** de acesso às tabelas; se as
  policies bloquearem esse papel, todas as consultas passam a falhar;
- o cliente do app usa `service_role`, que **ignora** RLS — então a RLS não é a
  proteção que se aplica às leituras do sistema;
- o acesso anônimo do Supabase (`NEXT_PUBLIC_SUPABASE_ANON_KEY`) **não é usado
  pelo código**, então as policies de RLS não protegem nenhuma rota do app.

Ver [`DATABASE.md`](./DATABASE.md) para o estado real do banco. **Não desligue
RLS nem altere policies sem autorização** — é a camada que protege o banco contra
acesso direto por terceiros.

## 6. Segredos e configuração

| Regra | Detalhe |
| --- | --- |
| `.env` e `.env.local` não vão para o git | `.gitignore:34`, regra `.env*` — confirmado, não estão versionados |
| Nunca colar valor de credencial em issue, documento ou conversa | use o nome da variável |
| Chave `service_role` só no servidor | garantido por `server-only` em `lib/supabase.ts` |
| URL do proxy da FIDE carrega token na query | `urlParaLog` remove a query antes de logar (`verify-player.ts:89-96`) |
| Worker da FIDE exige token e destino fixo | `scripts/worker-fide.js` (`TOKEN`, `ALVO_PERMITIDO`) |
| `.env.example` | **não existe** — lacuna de onboarding |

## 7. Superfícies de ataque conhecidas

| Superfície | Risco | Situação |
| --- | --- | --- |
| Server Actions | POST público, chamável fora da UI | mitigado por `requireUser`/`requireAdmin`; o [`API.md`](./API.md) lista action por action |
| `/api/diagnostico-fide` | **sem autenticação**; faz o servidor buscar uma URL da FIDE e devolve o resultado | pode ser usado para consumir a cota do proxy; o log não expõe a chave, porque `urlParaLog` remove a query |
| `loginWithGoogle` | parâmetro `urlBack` | validado: só aceita caminho interno (`startsWith('/')` e não `startsWith('//')`), o que bloqueia redirect aberto — `app/(auth)/actions.ts:12-13` |
| `search-cat` / `searchCat` | Server Action pública | pode lançar exceção (K7) e revela categorias de qualquer torneio por id |
| Scraping da FIDE/CBX | conteúdo HTML de terceiro entra no servidor | processado com Cheerio e regex, sem `eval`/`innerHTML` no servidor; nunca é executado |
| Upload de comprovante | arquivo arbitrário de até 20 MB | validado por MIME/extensão (`lib/comprovante.ts`); **não** há verificação de conteúdo real (magic bytes) |
| CSRF | Server Actions só aceitam POST e comparam `Origin` com `Host` | proteção do framework (data-security.md:546-550) |
| Enumeração de usuários | cadastro e login revelam se o e-mail existe | `cadastro` responde "Este e-mail já existe" de propósito (UX); a recuperação de senha **não** revela |

## 8. Checklist de revisão de segurança

Ao revisar uma mudança, ou antes de entregar:

- [ ] Toda Server Action nova começa com `requireUser()`/`requireAdmin()`?
- [ ] Toda consulta a objeto do cliente filtra por dono (`id_usuario`)?
- [ ] Todo valor manipulado (preço, categoria, status, papel, divisão) é
      reconsultado/revalidado no servidor?
- [ ] Nenhum estado de formulário devolve senha, token ou hash?
- [ ] Nenhum módulo com segredo perdeu o `import 'server-only'`?
- [ ] Nenhum módulo de `lib/` ganhou `'use server'` sem necessidade?
- [ ] Página nova em `/gerenciamento` tem `requireAdminPage()`?
- [ ] Rota nova fora de `/gerenciamento` que exige login foi adicionada ao
      matcher do `proxy.ts` **e** tem `requireUserPage()`?
- [ ] Log novo não imprime URL com query, token, e-mail completo ou dado do
      jogador?
- [ ] `select` de Prisma não traz `password` para a UI?
- [ ] Nenhuma credencial foi escrita em arquivo, comentário, documentação ou
      mensagem de commit?
