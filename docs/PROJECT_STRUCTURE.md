# Estrutura do projeto

> Mapa de diretórios e responsabilidades. Para o "porquê" da organização, ver
> [`ARCHITECTURE.md`](./ARCHITECTURE.md); para comandos, ver
> [`DEVELOPMENT.md`](./DEVELOPMENT.md).

## 1. Raiz

```
cxa/
├── AGENTS.md                  instruções para agentes de IA (ponto de entrada)
├── CLAUDE.md                  instruções específicas do Claude Code
├── README.md / README-english.md   apresentação pública do projeto
├── auth.ts                    configuração do Auth.js (NextAuth v5)
├── proxy.ts                   guarda de navegação (antigo middleware.ts)
├── next.config.ts             única configuração: bodySizeLimit 20mb
├── prisma.config.ts           configuração do Prisma 7 (schema, migrations, URL)
├── tsconfig.json              strict, alias @/* → ./*
├── eslint.config.mjs          flat config, eslint-config-next
├── postcss.config.mjs         @tailwindcss/postcss
├── global.d.ts                declaração de módulos *.css
├── package.json               scripts e dependências
├── app/                       rotas, páginas, actions, CSS por rota
├── components/                componentes reutilizáveis (header, footer, ui)
├── lib/                       módulos compartilhados e regras puras
├── prisma/                    schema + migrations
├── generated/prisma/          cliente Prisma gerado (IGNORADO pelo git)
├── scripts/                   utilitários de banco e worker FIDE (Node puro)
├── tests/                     suíte Vitest
├── public/                    imagens, ícones, fontes, template XLSX
├── screenshots/               capturas usadas no README
└── docs/                      esta documentação
```

Arquivos **não versionados** que você verá na máquina: `.env`, `.env.local`,
`.next/`, `node_modules/`, `generated/prisma/`, `tsconfig.tsbuildinfo`. Ver
[`DEVELOPMENT.md`](./DEVELOPMENT.md#2-variáveis-de-ambiente).

## 2. `app/` — rotas

O App Router usa o sistema de arquivos como roteador. Convenções deste projeto:

- `page.tsx` — a tela. Server Component por padrão.
- `layout.tsx` — moldura da rota (nem toda rota tem).
- `action.ts` — Server Actions da rota. Também aparecem como `*.ts` com
  `'use server'` quando fazem parte do formulário (`form/submit-inscription.ts`,
  `form/verify-player.ts`, `form/search-cat.ts`).
- `unique.css` + `responsive.css` — estilos exclusivos da rota.
- Colchetes — segmento dinâmico (`[torneio]`, `[inscricao]`).
- Parênteses — grupo de rota que **não** aparece na URL (`(auth)`, `(logout)`).

```
app/
├── layout.tsx                      layout raiz: header + footer + <html lang="pt-br">
├── page.tsx                        home institucional + torneios abertos
├── globals.css                     CSS global (fontes, variáveis, botões)
├── responsive.css                  media queries globais
├── unique.css / responsive-unique.css   CSS exclusivo da home
├── icon.png                        favicon
├── not-found.tsx                   página 404
├── not-found-page.css              CSS do 404 (nome não pode mudar — ver FRONTEND.md)
│
├── (auth)/                         rotas de autenticação (sem segmento na URL)
│   ├── actions.ts                  loginWithGoogle
│   ├── (logout)/action.ts          logout
│   ├── cadastro/                   /cadastro    (page.tsx, form/{action,form,verify-types}.tsx)
│   ├── entrar/                     /entrar      (page.tsx, form/{action,form}.tsx)
│   ├── esqueci-minha-senha/        /esqueci-minha-senha
│   └── redefinir-senha/            /redefinir-senha
│
├── (legal)/                        páginas institucionais (sem segmento na URL)
│   ├── layout.tsx                  moldura compartilhada (#legal-page); importa o CSS das duas
│   ├── unique.css, responsive.css  estilos das duas páginas
│   ├── termos-de-uso/              /termos-de-uso
│   └── politica-de-privacidade/    /politica-de-privacidade
│
├── api/
│   ├── auth/[...nextauth]/route.ts reexporta handlers do Auth.js
│   ├── diagnostico-fide/route.ts   GET de diagnóstico da consulta à FIDE
│   ├── email/<evento>/send.ts      7 arquivos: um por e-mail transacional
│   └── email-elements/             templates React Email + layout compartilhado
│
├── torneios-abertos/
│   ├── page.tsx                    lista de torneios com inscrição aberta
│   ├── tournaments-list.tsx        componente de lista
│   ├── [torneio]/
│   │   ├── layout.tsx              carrega o torneio e publica o TournamentContext
│   │   ├── page.tsx                renderiza o formulário (maxDuration = 60)
│   │   ├── redirect.ts             resolve o slug → torneio (ou volta para a lista)
│   │   └── form/
│   │       ├── inscription-form.tsx    formulário (Client)
│   │       ├── player-fields.tsx       campos de identificação do jogador
│   │       ├── select-category.ts      escolha de categoria (puro, cliente)
│   │       ├── submit-inscription.ts   'use server' — grava a inscrição
│   │       ├── verify-player.ts        'use server' — scraping FIDE/CBX
│   │       ├── confirmacao-cbx.ts      confirmação de dados com o usuário
│   │       ├── types.ts                tipos do fluxo (LookupResult, InscriptionState)
│   │       └── utils.ts                formatCurrency, handleEnterBlur, consultarComPrazo
│   └── unique.css, responsive.css
│
├── minhas-inscricoes/
│   ├── page.tsx                    lista as inscrições do usuário logado
│   ├── inscriptions-list.tsx       componente de lista
│   ├── buttonCancelSolicitation.tsx    solicitar cancelamento
│   ├── action.ts                   'use server' — solicita/cancela
│   └── [inscricao]/editar-informacoes/
│       ├── layout.tsx              carrega a inscrição e o TournamentContext
│       ├── page.tsx                formulário de edição
│       ├── redirect.ts             resolve o uuid → inscrição
│       └── form/
│           ├── action.ts           (829 linhas) 'use server' — grava a edição
│           ├── fields.tsx, individual.tsx, selectCategorie.tsx
│           └── search-cat.ts       'use server' — sugere categoria (servidor)
│
└── gerenciamento/                  área do árbitro
    ├── layout.tsx                  Client: sidebar + children (SEM checagem de acesso)
    ├── menu.tsx                    menu lateral (Torneios, Usuários)
    ├── torneios/
    │   ├── page.tsx                lista todos os torneios
    │   ├── buttonsOpenClose.tsx    abre/fecha inscrições
    │   ├── editOpenInscri.ts       'use server' — grava abertura/encerramento
    │   ├── adicionar-torneio/      formulário de criação
    │   │   ├── page.tsx, getTimes.ts
    │   │   └── form/{action.ts, form.tsx, categories/{catArea.tsx, verifydates.ts}}
    │   └── [torneio]/
    │       ├── editar/             formulário de edição (quase cópia do de criação)
    │       ├── analisar-jogadores/ tabela de conferência e confirmação
    │       │   ├── page.tsx, getInformations.ts
    │       │   └── client/{client.tsx, updateDataBase.ts, deleteInscricao.ts,
    │       │               generateTXT.ts, converter-valor.ts}
    │       └── deletar-jogadores/  action.ts + button.tsx
    └── usuarios/                   page.tsx, usersTable.tsx, changeFunction.ts
```

### Regra de ouro para orientar-se

`page.tsx` busca, `form/*.tsx` apresenta, `action.ts` (ou `*.ts` com `'use server'`)
grava. Se a lógica não depende de banco nem de React, ela pertence a `lib/`.

## 3. `components/`

```
components/
├── header/       header.tsx, menuList.tsx (+ unique.css, responsive.css)
├── footer/       footer.tsx (+ unique.css, responsive.css)
├── auth/         google-signin.tsx
├── ui/           logo.tsx, input-date.tsx, input-hour.tsx, switch/  (switch é código morto)
└── TournmentProvider.tsx   provider do TournamentContext
```

`menuList.tsx` é montado quatro vezes por página (header e footer, versão desktop
e mobile) — ver [`FRONTEND.md`](./FRONTEND.md#menu-montado-quatro-vezes).

## 4. `lib/`

Módulos compartilhados entre Server Components, Server Actions e testes.
A maioria **não** leva `'use server'` de propósito.

| Arquivo | Responsabilidade | `server-only`? |
| --- | --- | --- |
| [`db.ts`](../lib/db.ts) | singleton do `PrismaClient` com adapter `pg` | sim |
| [`user.ts`](../lib/user.ts) | busca usuário por e-mail (case-insensitive), verifica senha argon2, cria usuário do Google | sim |
| [`supabase.ts`](../lib/supabase.ts) | cliente privilegiado do Supabase | sim |
| [`auth-guard.ts`](../lib/auth-guard.ts) | `requireUser()`, `requireAdmin()`, `UnauthorizedError` — **fronteira de autorização** | sim |
| [`auth-page.ts`](../lib/auth-page.ts) | `requireAdminPage()`, `requireUserPage()` — as mesmas guardas para páginas, desviando para `/` em vez de lançar (ver [TROUBLESHOOTING §11](./TROUBLESHOOTING.md#11-ninguém-consegue-entrar-no-gerenciamento)) | sim |
| [`regras-inscricao.ts`](../lib/regras-inscricao.ts) | elegibilidade de categoria e divisão; prazo de inscrição | não (puro) |
| [`inscricao-duplicada.ts`](../lib/inscricao-duplicada.ts) | detecta mesmo jogador duas vezes no torneio | não (usa `db`) |
| [`password.ts`](../lib/password.ts) | requisitos mínimos de senha | não (puro) |
| [`comprovante.ts`](../lib/comprovante.ts) | valida tipo e tamanho do comprovante | não (puro) |
| [`rate-limit.ts`](../lib/rate-limit.ts) | limitador em memória por instância | não (puro) |
| [`torneio-slug.ts`](../lib/torneio-slug.ts) | título ↔ segmento de URL | não (puro) |
| [`classifyTime.ts`](../lib/classifyTime.ts) | bullet/blitz/rapid/standard | não (puro) |
| [`types.ts`](../lib/types.ts) | tipos compartilhados entre cliente e servidor | não (só tipos) |
| [`context.ts`](../lib/context.ts) | `TournamentContext` (React context) | não |

Convenções de marcador — **leia antes de criar módulo em `lib/`**:

- `import 'server-only'` → o build falha se um Client Component importar. Use em
  tudo que toca `db`, `service_role` ou segredo.
- `'use server'` → transforma **cada export** em Server Action pública. Só use em
  arquivo cujo propósito é ser action. Em módulo de `lib/` é erro.
- Nenhum dos dois → módulo puro, importável em qualquer lugar. É o caso da
  maioria dos arquivos de `lib/`.

## 5. `prisma/`, `generated/` e `scripts/`

- [`prisma/schema.prisma`](../prisma/schema.prisma) — 8 modelos + 3 enums.
  **Fonte de verdade do schema** (as migrations não refletem o banco; ver
  [`DATABASE.md`](./DATABASE.md)).
- `prisma/migrations/20260129181726_init/migration.sql` — cria **apenas**
  `usuario`. Ver a dívida correspondente em [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md).
- `generated/prisma/` — cliente gerado por `prisma generate` (roda no
  `postinstall`). **Está no `.gitignore`** mas existe no disco; nunca edite à mão,
  e não se surpreenda se não aparecer em `git status`.
- `scripts/` — utilitários Node/CommonJS para semear e inspecionar o banco, além
  de um Worker Cloudflare que serve de proxy para a FIDE. Ver [`DEVELOPMENT.md`](./DEVELOPMENT.md#5-scripts).

## 6. `tests/`

25 arquivos `*.test.ts` (276 casos), `stubs/server-only.ts` (alias obrigatório do
Vitest), `setup/vitest-env.ts` (carrega `.env` e isola o schema) e
`integration/system.test.ts` (50 casos contra Postgres real, só rodam com
`CXA_TEST_SCHEMA`). Ver [`TESTING.md`](./TESTING.md).

## 7. `public/`

```
public/
├── logo.png, icons/*, images/*      ativos da interface
├── fonts/Poppins-*.ttf              9 pesos (a fonte real da UI)
├── templateXLSX.xlsx                modelo de planilha
├── qrcodeteste.webp
└── folderteste.jpeg
```

Arquivos institucionais usados pela home seguem nomes posicionais
(`images/founders/imagem{i+4}.png`, `images/sliderTop/imagem{i+5}.png`,
`images/sliderBottom/imagem{i+12}.png`): **a posição importa**. Trocar a ordem
das imagens muda o que aparece em cada card.

## 8. Onde está o quê — índice por tarefa

| Tarefa | Comece por |
| --- | --- |
| mudar texto/estilo da home | `app/page.tsx` + `app/unique.css` + `app/responsive-unique.css` |
| mudar regra de categoria | `lib/regras-inscricao.ts` → `form/select-category.ts` → `form/search-cat.ts` |
| mudar formato do comprovante aceito | `lib/comprovante.ts` |
| mudar e-mails | `app/api/email-elements/` (template) + `app/api/email/<evento>/send.ts` |
| mudar o layout do TXT do Swiss Manager | `analisar-jogadores/client/generateTXT.ts` |
| mudar scraping da FIDE/CBX | `torneios-abertos/[torneio]/form/verify-player.ts` |
| adicionar campo ao torneio | `prisma/schema.prisma` → `adicionar-torneio/form/form.tsx` → `editar/form/form.tsx` → `analisar-jogadores/client/client.tsx` |
| adicionar campo à inscrição | `prisma/schema.prisma` → `form/inscription-form.tsx` + `form/player-fields.tsx` → `submit-inscription.ts` → `editar-informacoes/form/{individual,fields}.tsx` + `form/action.ts` → `analisar-jogadores/client/updateDataBase.ts` (`CAMPOS_EDITAVEIS`) → `generateTXT.ts` se for exportado. Detalhe em [`DATABASE.md`](./DATABASE.md#8-convenções-ao-mexer-no-banco) |
| mudar autenticação | `auth.ts` + `lib/user.ts` + `lib/auth-guard.ts` + `app/(auth)/` |
| mudar permissões de rota | `proxy.ts` (navegação) **e** o `require*` da página/action (dado) |
| mudar senha/recuperação | `app/(auth)/esqueci-minha-senha/`, `app/(auth)/redefinir-senha/`, `lib/password.ts`, `lib/rate-limit.ts` |
