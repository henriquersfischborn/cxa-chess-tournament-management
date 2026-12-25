# Desenvolvimento

> Como colocar o projeto para rodar, comandar e semear. Para publicar, ver
> [`DEPLOYMENT.md`](./DEPLOYMENT.md). Para testar, [`TESTING.md`](./TESTING.md).

## 1. Requisitos

| Requisito | Versão | Observação |
| --- | --- | --- |
| Node.js | 20 ou superior | o projeto usa `AbortSignal.timeout`, `crypto.randomBytes`, `structuredClone` |
| npm | 10+ | `package-lock.json` versionado |
| PostgreSQL | 14+ | local **ou** um projeto Supabase |
| Conta Supabase | — | precisa do bucket `publics` e de uma coluna `gen_random_uuid()` disponível (extensão `pgcrypto`) |
| Conta Resend | — | opcional em desenvolvimento: sem chave, os e-mails falham e o erro é registrado |

Não há Docker, `docker-compose`, devcontainer ou `.nvmrc` no repositório.

## 2. Variáveis de ambiente

O projeto lê dois arquivos, ambos **ignorados pelo git** (`.gitignore:34`, regra
`.env*`): `.env` e `.env.local`. Scripts de `scripts/` carregam os dois
explicitamente com `dotenv`.

> **Nunca versione valores reais, nunca cole valores em documento, issue ou
> conversa.** A tabela abaixo lista apenas **nomes** e o papel de cada um.

| Variável | Onde é lida | Obrigatória? | Papel |
| --- | --- | --- | --- |
| `DATABASE_URL` | `lib/db.ts:8`, `prisma.config.ts`, `scripts/*` | **sim** | string de conexão PostgreSQL usada pelo Prisma e pelos scripts (via `pg`) |
| `AUTH_SECRET` | Auth.js (implícito) | **sim** | segredo de assinatura do JWT de sessão |
| `AUTH_TRUST_HOST` | Auth.js (implícito) | **em build de produção fora da Vercel** | confia no cabeçalho `Host` da requisição. Sem ela, todo login falha com `UntrustedHost` — ver a nota abaixo e [K33](./KNOWN_ISSUES.md#k33-next-start-local-e-hospedagem-fora-da-vercel-quebra-todo-login) |
| `AUTH_URL` | Auth.js (implícito) | alternativa a `AUTH_TRUST_HOST` | URL pública do app; defini-la também marca o host como confiável |
| `AUTH_GOOGLE_ID` | `auth.ts:11` | não | `client id` do OAuth Google; sem ele o botão do Google não aparece |
| `AUTH_GOOGLE_SECRET` | `auth.ts:11` | não | `client secret` do OAuth Google |
| `NEXT_PUBLIC_SUPABASE_URL` | `lib/supabase.ts:15` | **sim** | URL do projeto Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | `lib/supabase.ts:16` | **sim** | chave privilegiada (ignora RLS). **Só no servidor** |
| `RESEND_API_KEY` | os 7 `app/api/email/*/send.ts` | sim, para e-mail | chave da API do Resend |
| `NEXT_PUBLIC_APP_URL` | `app/api/email-elements/email-layout.tsx` | não | URL pública usada nos links/imagens dos e-mails |
| `FIDE_PROXY` | `verify-player.ts:74`, `submit-inscription.ts`, `app/api/diagnostico-fide/route.ts` | **configurada na Vercel**; opcional em `localhost` | template de proxy para a consulta à FIDE. A chave do Worker foi perdida — ver §6 e [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k5-fide_proxy-existe-em-produção-mas-a-chave-do-worker-foi-perdida) |

### Variáveis presentes no `.env` mas **não usadas pelo código**

`ACCESS_TOKEN`, `DIRECT_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

> **Sobre o host em `DATABASE_URL`.** O host direto `db.<ref>.supabase.co` só
> publica registro AAAA (IPv6). Em rede sem rota IPv6 — como a daqui —, todo
> acesso ao banco falha com `getaddrinfo ENOENT`. Use o **pooler**
> (`aws-1-sa-east-1.pooler.supabase.com:5432`, usuário `postgres.<ref>`) com
> `sslmode=verify-full&sslrootcert=~/.cxa/supabase-root-2021.crt`. O passo a
> passo, com o diagnóstico, está em
> [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md#15-home-e-telas-de-banco-dão-500-getaddrinfo-enoent).

Existem no arquivo local provavelmente por sobra de configuração inicial. Não
remova sem confirmar com o responsável (algumas podem ser necessárias para
ferramentas externas), mas **não as use em código novo** — se você precisar do
client anônimo do Supabase, decida e documente antes.

### `FIDE_PROXY`

Opcional em `localhost` (IP residencial), **obrigatória** em produção (ver §6).

Formato, template com `{url}` no lugar do endereço:

```
FIDE_PROXY="https://proxy-fide.SEU-USUARIO.workers.dev/?token=SUA_SENHA&url={url}"
```

Sem `{url}`, o endereço é anexado ao final da variável
(`verify-player.ts:73-83`). Os logs nunca imprimem a query string, para a chave
não vazar (`urlParaLog`, `verify-player.ts:89-96`).

### Login em build de produção (`AUTH_TRUST_HOST`)

`auth.ts` não define `trustHost`, e o Auth.js decide assim
(`@auth/core/lib/utils/env.js:40`): confia no host quando existe `AUTH_URL`,
`AUTH_TRUST_HOST`, `VERCEL` ou `CF_PAGES`, **ou** quando
`NODE_ENV !== "production"`.

Consequência prática:

| Cenário | Login funciona? |
| --- | --- |
| `npm run dev` | ✅ (`NODE_ENV=development`) |
| `npm run build && npm start` em localhost | ❌ `UntrustedHost` — a tela mostra **"Erro desconhecido"** |
| Vercel | ✅ (`VERCEL` está definida) |
| VPS/Docker/outro PaaS | ❌ sem `AUTH_TRUST_HOST=true` ou `AUTH_URL` |

Para conferir um build de produção na sua máquina:

```bash
AUTH_TRUST_HOST=true npm start
```

Detalhes e o que isso significa para o deploy em
[`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k33-next-start-local-e-hospedagem-fora-da-vercel-quebra-todo-login).

## 3. Instalação

```bash
git clone <repositório>
cd cxa
npm install          # roda "prisma generate" no postinstall
```

`npm install` já executa `prisma generate` (`package.json:11`) e cria
`generated/prisma/`. **Sem isso, nada compila**: os imports são de
`@/generated/prisma/client`.

Depois:

```bash
# 1. crie .env e .env.local com as variáveis da §2
# 2. sincronize o schema com o banco
npx prisma db push        # banco de desenvolvimento vazio
#   ou
npx prisma db pull        # banco já existente (é o fluxo real deste projeto)
# 3. suba o dev server
npm run dev               # http://localhost:3000
```

### Atenção ao `db pull` / `db push`

O repositório **não tem migrations que descrevam o banco** (ver
[`DATABASE.md`](./DATABASE.md)). Portanto:

- Em banco **existente** (Supabase), use `npx prisma db pull` — ele reescreve
  `schema.prisma` a partir do banco. **Confira o diff** antes de commitar: o
  introspection pode renomear relações e reordenar campos.
- Em banco **vazio**, `npx prisma db push` cria tudo a partir do
  `schema.prisma`. É o caminho mais rápido para ter um ambiente de trabalho.
- `npx prisma migrate dev` **não é** o fluxo deste projeto: geraria uma migration
  que conflita com o estado real do banco.

## 4. Comandos

```bash
npm run dev      # next dev  (Turbopack)
npm run build    # next build
npm run start    # next start (produção, após build) — login exige AUTH_TRUST_HOST, ver K33
npm run lint     # eslint .   → FALHA hoje: 61 erros / 102 avisos
npm test         # vitest run → 276 testes unitários, todos passam
npm run test:integracao   # 50 testes contra o schema Postgres isolado
npm run email    # react-email dev --dir app/api/email-elements
```

Comandos úteis fora do `package.json`:

```bash
npx tsc --noEmit                 # checagem de tipos — passa limpo
npx prisma generate              # regenera o cliente
npx prisma studio                # explorador do banco
npx eslint <arquivo>             # lint de um arquivo só
npx vitest run tests/senha.test.ts   # um arquivo de teste só
node scripts/test-schema.mjs status  # linhas por tabela no schema de teste
```

### Estado da qualidade automática (dez/2026)

| Comando | Resultado |
| --- | --- |
| `npx tsc --noEmit` | ✅ passa, sem saída |
| `npm run build` | ✅ compila; 17 rotas, todas dinâmicas |
| `npm test` | ✅ 25 arquivos, 276 testes |
| `npm run test:integracao` | ✅ 24 arquivos, 314 testes (com o schema criado) |
| `npm run lint` | ❌ 61 erros, 102 avisos — distribuição em [`CONVENTIONS.md`](./CONVENTIONS.md#11-qualidade-automática) |

Resta o lint. Detalhes e histórico em [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md)
(K1 resolvido, K21 pendente).

## 5. Scripts

Todos em `scripts/`, **CommonJS**, executados direto com `node` (não há entrada
no `package.json`). Carregam `.env` e `.env.local` via `dotenv`. Falam com o
banco por `pg` cru (não pelo Prisma) e com o Storage pelo SDK do Supabase.

> **São destrutivos ou dependem de estado.** Leia o cabeçalho do arquivo antes de
> rodar; todos recusam rodar quando o pré-requisito não é atendido e explicam o
> motivo na mensagem de erro.

| Script | O que faz | Destrutivo | Pré-requisito |
| --- | --- | --- | --- |
| `node scripts/inspect-data.js` | **somente leitura**: contagem por tabela, lista de usuários, buckets e arquivos do Storage | não | — |
| `node scripts/reset-data.js [email]` | apaga **todos** os dados das tabelas (em transação, na ordem das FKs) e **todos** os arquivos do bucket `publics`, mantendo um usuário (padrão `henriquewordpress5@gmail.com`), que é reconfirmado como admin | **sim, altamente** | o usuário a manter tem de existir e ser único, senão aborta sem apagar nada |
| `node scripts/seed-times.js` | recria a tabela `tempo` com a lista padrão de 14 ritmos do clube (ids 1..14) | **sim** (só `tempo`) | a tabela `tempo` precisa estar **vazia** |
| `node scripts/seed-tournament.js` | cria o torneio `"Torneio Teste"` com divisão Absoluto (categoria `Absoluto`, de 1900 até o ano de quem tem 19 anos) e divisões Masculino/Feminino com Sub 8/10/12/14/16 | cria dados | ritmo `10 + 0` precisa existir em `tempo`; o título não pode existir |
| `node scripts/seed-famous-players.js ["Título"]` | cria a conta `demo@exemplo.com` e inscreve jogadores famosos no torneio indicado (padrão `"3° Edição Amistoso Araranguá"`), buscando nome/título/federação/rating **na FIDE na hora** | cria dados | o torneio precisa existir; depende de acesso à FIDE (mesmo problema de IP) |
| `scripts/worker-fide.js` | **não é script local**: é o código de um Cloudflare Worker que serve de `FIDE_PROXY`. Traz instruções de publicação no cabeçalho | — | — |
| `node scripts/test-schema.mjs <create\|drop\|status\|test>` | ciclo de vida do schema Postgres **isolado** usado pela suíte de integração (`cxa_test`). `create` gera o DDL pelo próprio Prisma; `test` roda o Vitest com `CXA_TEST_SCHEMA` já definido | **sim, mas só no schema de teste** — recusa `public` | `DATABASE_URL` |

`seed-famous-players.js` é o mais sensível ao ambiente: ele replica as regras de
inscrição (categoria por ano, rating do ritmo **digital**, sem duplicidade por
ID FIDE, status `Pendente`, sem comprovante) e **vai à FIDE** para obter os
dados — sem `FIDE_PROXY`, e de IP de nuvem, ele não funciona.

`seed-tournament.js` documenta uma regra de negócio importante: só usa
**categorias Sub pares** (8, 10, 12, 14, 16) porque faixas vizinhas (Sub 8 e
Sub 9, por exemplo) se sobrepõem — e `verifydates.ts` recusa sobreposição.

## 6. A consulta à FIDE em desenvolvimento

Em `localhost` a consulta à FIDE funciona: o IP residencial é aceito. Em produção
(Vercel), não — ver [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md#2-a-consulta-à-fide-falha-em-produção).

Se você precisa reproduzir o comportamento de produção localmente, aponte
`FIDE_PROXY` para o Worker da Cloudflare descrito em `scripts/worker-fide.js`.
Para diagnosticar sem subir o app inteiro:

```
GET /api/diagnostico-fide?id=<ID FIDE>
```

Ele devolve o que a consulta à FIDE respondeu. Detalhes em [`API.md`](./API.md#6-rota-de-diagnóstico).

## 7. Fluxo de trabalho de desenvolvimento

1. `git switch -c <tarefa>` — `main` é a única linha ativa hoje, então trabalhe
   em branch e faça merge depois (ver [`AGENT-PROTOCOL.md`](./AGENT-PROTOCOL.md#6-branches-e-git-worktrees)).
2. Leia [`CONVENTIONS.md`](./CONVENTIONS.md#2-marcadores-de-módulo--a-regra-mais-importante)
   antes de criar módulo em `lib/`.
3. Faça a alteração.
4. `npx tsc --noEmit` **precisa** passar — é o único portão automático confiável
   hoje.
5. `npx eslint <arquivos alterados>` — não precisa estar verde no repositório
   inteiro (já não está), mas não adicione erro novo no arquivo que você tocou.
6. Teste o fluxo manualmente (§8).
7. Atualize a documentação que descreve o que você mudou.

## 8. Teste manual mínimo por área

Não há suíte executável, então o roteiro manual é obrigatório.

### Autenticação

1. Criar conta em `/cadastro` → deve entrar automaticamente.
2. Tentar criar conta com o mesmo e-mail → "Este e-mail já existe".
3. Sair em `/` (botão "Sair") → a home deve voltar **com CSS**.
4. `/esqueci-minha-senha` → pedir link; conferir o e-mail; abrir o link e trocar a
   senha; tentar reusar o mesmo link → "inválido ou já foi usado".
5. `/esqueci-minha-senha` com e-mail inexistente → mesma mensagem de sucesso.

### Inscrição

1. Com um torneio aberto, abrir `/torneios-abertos/<slug>`.
2. Preencher data de nascimento → a categoria deve aparecer sozinha.
3. Informar ID FIDE válido → nome/rating devem ser preenchidos.
4. ID FIDE inválido (que não existe) → mensagem de "não encontrado", não de erro.
5. Enviar sem comprovante → inscrição criada, sem arquivo no bucket.
6. Enviar com comprovante PDF → recusado antes de gravar.
7. Repetir a mesma inscrição (mesmo ID FIDE) → "duplicada".
8. Inscrever **outro** jogador na mesma conta → permitido.

### Administração

1. Entrar como admin → `/gerenciamento/torneios` lista todos os torneios.
2. Criar torneio com duas categorias de faixa sobreposta → recusado.
3. Abrir/fechar inscrições → refletir na home e em `/torneios-abertos`.
4. `/gerenciamento/torneios/<slug>/analisar-jogadores` → confirmar um inscrito
   (e-mail de confirmação) e recusar outro.
5. Exportar TXT → conferir cabeçalho e que datas estão em `dd.mm.aaaa`.
6. `/gerenciamento/usuarios` → promover e rebaixar uma conta de teste.
7. Voltar como usuário rebaixado → `/gerenciamento` deve redirecionar para `/`.

### Slug com acento

Criar torneio com título `3° Edição Amistoso Araranguá` e abrir o link a partir da
home. Se voltar para a lista, a decodificação do slug quebrou — ver
[`DECISIONS.md`](./DECISIONS.md#e2-params-chegam-percent-encoded-no-next-16).

## 9. Editor

Não há configuração de editor versionada (nem `.vscode/`, nem `.editorconfig`).
Recomendações que casam com o código existente: indentação de **4 espaços** nos
arquivos `.ts`/`.tsx` de `app/` e `lib/` (2 em `components/` e nos configs),
aspas **simples** em TS/JS, ponto e vírgula **opcional** (o código mistura),
UTF-8.
