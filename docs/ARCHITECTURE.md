# Arquitetura

> Como o sistema é montado e como as partes se comunicam. Para o catálogo de
> arquivos, ver [`PROJECT_STRUCTURE.md`](./PROJECT_STRUCTURE.md).

## 1. Estilo arquitetural

Aplicação **full-stack monolítica** em Next.js 16 (App Router): não há backend
separado, não há API REST própria para o frontend consumir, não há camada de
serviço intermediária. A fronteira entre cliente e servidor é a **árvore de
Server Components** e as **Server Actions**.

```mermaid
flowchart TB
    subgraph Browser["Navegador"]
        UI["Client Components<br/>(formulários, tabelas, menus)"]
    end

    subgraph Vercel["Aplicação Next.js (Vercel)"]
        PX["proxy.ts<br/>guarda de navegação"]
        RSC["Server Components<br/>(page.tsx / layout.tsx)"]
        SA["Server Actions<br/>('use server')"]
        RH["Route Handlers<br/>(app/api/**/route.ts)"]
        LIB["lib/<br/>regras puras + acesso a dados"]
    end

    subgraph Externos
        PG[("PostgreSQL<br/>Supabase")]
        SB[("Supabase Storage<br/>bucket 'publics'")]
        FIDE["ratings.fide.com"]
        CBX["cbx.org.br"]
        RESEND["Resend<br/>(e-mail)"]
        GOOGLE["Google OAuth"]
    end

    UI -->|"navegação"| PX
    PX --> RSC
    UI -->|"POST (action id)"| SA
    RSC --> LIB
    SA --> LIB
    LIB -->|"Prisma + @prisma/adapter-pg"| PG
    SA -->|"service_role"| SB
    RSC -->|"service_role"| SB
    SA -->|"fetch + Cheerio"| FIDE
    SA -->|"fetch + Cheerio"| CBX
    SA -->|"after()"| RESEND
    UI -->|"signIn('google')"| GOOGLE
    RH --> LIB
```

### Consequências práticas

1. **Sem API pública de negócio.** As "rotas" que o navegador chama são Server
   Actions, identificadas por hash de build. A documentação dessas entradas está
   em [`API.md`](./API.md).
2. **Acesso a dados direto na página/action.** Não há repositório nem camada de
   serviço: `db.torneio.findMany(...)` aparece dentro de `page.tsx`. O único
   módulo de dados compartilhado é [`lib/db.ts`](../lib/db.ts).
3. **Regra de negócio testável isolada em `lib/`.** O que precisa ser provado
   por teste vive em módulos puros ([`lib/regras-inscricao.ts`](../lib/regras-inscricao.ts),
   [`lib/password.ts`](../lib/password.ts), [`lib/comprovante.ts`](../lib/comprovante.ts),
   [`lib/torneio-slug.ts`](../lib/torneio-slug.ts), [`lib/rate-limit.ts`](../lib/rate-limit.ts),
   [`lib/inscricao-duplicada.ts`](../lib/inscricao-duplicada.ts)).
4. **Autenticação na borda errada.** `proxy.ts` filtra navegação; a autorização
   real está em [`lib/auth-guard.ts`](../lib/auth-guard.ts), chamada por cada
   página/ação sensível. Ver [`SECURITY.md`](./SECURITY.md).

## 2. Camadas

| Camada | Onde | Responsabilidade |
| --- | --- | --- |
| Apresentação | `app/**/*.tsx`, `components/**` | renderização, formulários, feedback |
| Borda / roteamento | [`proxy.ts`](../proxy.ts) | redirecionamento por sessão e papel |
| Orquestração | `app/**/page.tsx`, `app/**/layout.tsx`, `app/**/action.ts`, `app/**/form/*.ts` | buscar dados, validar, decidir, chamar integrações |
| Regra de negócio | `lib/*.ts` (módulos puros) | elegibilidade, senha, comprovante, slug, limite de taxa, duplicidade |
| Persistência | [`lib/db.ts`](../lib/db.ts) + [`prisma/schema.prisma`](../prisma/schema.prisma) | cliente Prisma único por processo |
| Integrações | `verify-player.ts`, `lib/supabase.ts`, `app/api/email/**` | FIDE/CBX, Storage, e-mail |
| Templates de e-mail | `app/api/email-elements/**` | React Email |

## 3. Stack e o papel de cada dependência

Versões reais em [`package.json`](../package.json).

| Dependência | Versão | Papel | Observações |
| --- | --- | --- | --- |
| `next` | 16.4.3 | framework full-stack | ver §9 — **não é o Next que você conhece** |
| `react` / `react-dom` | 19.3.x | UI | Server Components + `useActionState` |
| `typescript` | 5.9.x | tipagem | `strict: true`; `tsc --noEmit` passa limpo |
| `prisma` / `@prisma/client` | 7.10.x | ORM | gerador `prisma-client`, saída em `generated/prisma` |
| `@prisma/adapter-pg` + `pg` | 7.10.x / 8.23.x | driver | conexão via `DATABASE_URL` |
| `next-auth` | 5.0.0-beta.32 | autenticação | Auth.js v5, com `Google` + `Credentials` |
| `argon2` | 0.45.x | hash de senha | `argon2.hash` / `argon2.verify` |
| `@supabase/supabase-js` | 2.118.x | Storage | client privilegiado (`service_role`) só no servidor |
| `cheerio` | 1.2.x | scraping | lê HTML da FIDE e da CBX |
| `i18n-iso-countries` | 7.14.x | normalização de federação | converte `BR`↔`BRA` |
| `resend` + `@react-email/components` | 6.35.x / 1.0.x | e-mail transacional | templates em `app/api/email-elements` |
| `tailwindcss` + `@tailwindcss/postcss` | 4.3.x | CSS | **quase não usado** — ver [`FRONTEND.md`](./FRONTEND.md#4-estilos) |
| `imask` | 7.6.x | máscara de input | **não importado em lugar nenhum** |
| `vitest` | 5.0.x | testes | 264 testes unitários + 50 de integração — ver [`TESTING.md`](./TESTING.md) |
| `server-only` | 0.0.1 | marcador | usado em `lib/db.ts`, `lib/user.ts`, `lib/supabase.ts`, `lib/auth-guard.ts` |

## 4. Fluxo de dados: leitura

```mermaid
sequenceDiagram
    participant B as Navegador
    participant P as proxy.ts
    participant S as Server Component
    participant D as Prisma
    participant SU as Supabase Storage

    B->>P: GET /gerenciamento/torneios
    P->>P: auth() → token e token.user.admin
    alt sem sessão ou sem admin
        P-->>B: 302 → /
    else autorizado
        P->>S: renderiza page.tsx
        S->>S: requireAdmin()
        S->>D: db.torneio.findMany(...)
        D-->>S: linhas
        S->>SU: storage.from('publics').list('folders')
        SU-->>S: lista de pastas
        S-->>B: HTML (RSC payload)
    end
```

`requireAdmin()` reconfere o banco: a flag `admin` do JWT fica congelada por até
30 dias, então o token é tratado como dica, não como verdade
([`lib/auth-guard.ts:54-67`](../lib/auth-guard.ts)).

## 5. Fluxo de dados: escrita (Server Action)

```mermaid
sequenceDiagram
    participant B as Navegador (form)
    participant A as Server Action
    participant G as lib/regras-*
    participant D as Prisma
    participant E as Externo
    participant R as after()

    B->>A: POST formData
    A->>A: requireUser() / requireAdmin()
    A->>G: validação de regra (puro, testável)
    G-->>A: ok | motivo
    alt inválido
        A-->>B: estado de erro para o formulário
    else válido
        A->>D: create / update / delete
        A->>E: consulta oficial / upload / e-mail
        A->>R: agenda e-mail e retentativa
        A-->>B: estado de sucesso
    end
```

Três padrões recorrentes e deliberados:

1. **Validar no servidor mesmo quando o cliente já validou.** O formulário pode
   ser burlado; toda ação de escrita revalida com os módulos de `lib/`
   (comentários em `submit-inscription.ts:165-167` e `lib/regras-inscricao.ts:1-17`).
2. **`after()` do `next/server` para trabalho que não deve segurar a resposta.**
   E-mails (`submit-inscription.ts:413-421`) e a segunda tentativa de consulta à
   FIDE/CBX (`:370-411`) rodam depois do envio da resposta. `after` não torna a
   rota dinâmica — confirmado em
   `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`.
3. **Consultas externas em paralelo com o banco.** `Promise.all` em
   `submit-inscription.ts:209-224` faz o jogador esperar o maior caminho, não a
   soma.

## 6. Persistência

Um único `PrismaClient` por processo, escoltado por `server-only`:

```ts
// lib/db.ts:7-23 (resumido)
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL })
const db = globalThis.prismaGlobal ?? new PrismaClient({ adapter })
```

O padrão de singleton com `globalThis` existe para o hot-reload do
desenvolvimento não abrir uma conexão nova a cada recompilação.

O schema é do PostgreSQL do Supabase (`prisma/schema.prisma:6-8`), com o gerador
`prisma-client` (não `prisma-client-js`) escrevendo em `generated/prisma`.
Detalhes, incluindo o estado das migrations, em [`DATABASE.md`](./DATABASE.md).

## 7. Armazenamento de arquivos

Supabase Storage, bucket **`publics`**, acessado **sempre** pelo cliente
privilegiado (`SUPABASE_SERVICE_ROLE_KEY`, ignora RLS). O módulo
[`lib/supabase.ts`](../lib/supabase.ts) importa `server-only` exatamente para o
build falhar se algum Client Component tentar usar a chave.

Layout de caminhos:

| Caminho | Conteúdo | Gravado por |
| --- | --- | --- |
| `comprovantes/<id do torneio>/<id do usuário>/<uuid da inscrição>` | imagem do comprovante | `submit-inscription.ts:104-123` |
| `folders/<id do torneio>` | cartaz/imagem do evento | criação e edição de torneio |
| `regulamentos/<id do torneio>` | PDF/imagem do regulamento | criação e edição de torneio |
| `qrCodes/<id do torneio>` | imagem do QR Code PIX | criação e edição de torneio |

Os três últimos são nomeados pelo **`id` do torneio**, nunca pelo título.
`editar/form/action.ts:30-34` registra por que: nomear pelo título fazia o
arquivo ficar invisível para as telas, que procuram por `id`.

Leituras usam `getPublicUrl` (URL pública) nas telas; ver
[`WORKFLOWS.md`](./WORKFLOWS.md).

## 8. Integrações externas

| Integração | Módulo | Estratégia | Risco conhecido |
| --- | --- | --- | --- |
| **FIDE** (rating) | `app/torneios-abertos/[torneio]/form/verify-player.ts` | duas URLs: busca `incl_search_l.php` (principal) e `profile/<id>` (alternativa); orçamento total de 8 s, 2 tentativas de até 6 s | a FIDE **recusa IP de nuvem**; funciona em `localhost` e falha na Vercel sem `FIDE_PROXY` |
| **CBX** | idem, `verifyCbxId` | perfil `cbx.org.br/jogador/<id>`, HTML raspado com regex | depende do layout da CBX |
| **Supabase** | `lib/supabase.ts` | SDK oficial com `service_role` | chave nunca pode chegar ao cliente |
| **Resend** | `app/api/email/*/send.ts` | templates React Email | falhas são registradas, não desfazem a inscrição |
| **Google OAuth** | `auth.ts:79-82` | provider condicional a `AUTH_GOOGLE_ID`/`AUTH_GOOGLE_SECRET` | sem as variáveis, o botão não aparece |
| **Swiss Manager** | `generateTXT.ts` | não é integração: gera um `.txt` para download manual | formato `;`-separado, ver [`API.md`](./API.md) |

Como a consulta oficial é frágil por natureza, ela **nunca bloqueia** a
inscrição: se o site não responde, o nome digitado é usado e a consulta é
refeita em segundo plano (`submit-inscription.ts:365-411`).

## 9. Next.js 16: o que é diferente

O projeto usa **Next.js 16.4.3**, com mudanças em relação ao que a maioria dos
modelos aprendeu. Confirme antes de escrever código, nos documentos locais em
`node_modules/next/dist/docs/` (o próprio `AGENTS.md` da raiz manda fazer isso).

| Assunto | Nesta versão | Implicação neste projeto |
| --- | --- | --- |
| `middleware.ts` | **renomeado para `proxy.ts`** (`…/03-file-conventions/proxy.md:11`) | o arquivo raiz é `proxy.ts`; não crie `middleware.ts` |
| Export do proxy | `export default function proxy(req)` | `proxy.ts:18` |
| `params` de rota dinâmica | é uma **Promise** (`dynamic-routes.md:22-38`) | sempre `await params` |
| `params` percent-encoded | o código assume que **chega cru** (`lib/torneio-slug.ts:12-18`) | não remova `slugToTitle`; a afirmação não está nos docs locais — trate como convenção do projeto |
| Route segment config | vale só em `page`/`layout`/`route` | `export const dynamic` em `form/selectCategorie.tsx` (Client Component) é **inerte**; `maxDuration` em `torneios-abertos/[torneio]/page.tsx` está correto |
| `useSearchParams` em página estática | exige `<Suspense>` em produção | não é problema aqui porque o layout raiz chama `auth()` e tudo é dinâmico |
| Server Actions | tamanho de corpo padrão **1 MB** | elevado a `20mb` em `next.config.ts` |
| Proxy e corpo da requisição | `experimental.proxyClientMaxBodySize`, padrão **10 MB** (`…/05-config/01-next-config-js/proxyClientMaxBodySize.md`) | risco teórico para comprovantes entre 10 e 20 MB: o proxy limita o *buffer* do corpo. Ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) |

## 10. Decisões de arquitetura e seus efeitos

Resumo; justificativas e alternativas descartadas em [`DECISIONS.md`](./DECISIONS.md).

| Decisão | Efeito observável |
| --- | --- |
| Monólito Next.js, sem API própria | menos código, mas Server Actions são endpoints públicos — daí a regra de `requireUser`/`requireAdmin` em toda action |
| Banco e Storage no Supabase | um único provedor; o acesso ao Storage é sempre privilegiado |
| Regras puras em `lib/` | testáveis sem banco; é onde a lógica deve morar |
| Consulta oficial "best effort" | inscrição nunca é bloqueada por site externo; dados podem ficar incompletos até o árbitro corrigir |
| Duplicidade por ID, não por nome | homônimos não são bloqueados; jogador sem ID não é checado |
| Título do torneio como chave de URL | URL legível, mas renomear um torneio quebra links já divulgados |
| CSS global por `#id` | simples e legível, sem isolamento entre telas |
| `admin` reconferido no banco a cada requisição | um admin rebaixado perde o acesso imediatamente, ao custo de uma consulta por verificação (mitigada por `cache()` do React) |
