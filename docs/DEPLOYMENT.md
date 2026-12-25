# Deployment

> Ambientes, build, publicação e configuração. Para rodar localmente, ver
> [`DEVELOPMENT.md`](./DEVELOPMENT.md).

## 1. Ambientes

| Ambiente | Onde | Banco | Como é atualizado |
| --- | --- | --- | --- |
| **Desenvolvimento** | máquina local (`npm run dev`) | o mesmo Postgres do Supabase, ou um banco local criado com `prisma db push` | — |
| **Produção** | Vercel, domínio `cxararangua.com.br` (registrado no Registro.br) | projeto Supabase | deploy automático a partir de `main` |

Não existe ambiente de *staging* nem de homologação. Isso significa que **o
banco de desenvolvimento é o mesmo de produção** se você usar o `.env` real — é a
principal fonte de acidentes. Para trabalho destrutivo, use
`scripts/reset-data.js` **apenas** contra um banco descartável.

## 2. Build

```bash
npm ci
npm run build      # next build (Turbopack)
npm run start      # next start — só se for hospedar fora da Vercel
```

`npm ci` roda `prisma generate` no `postinstall`, que cria `generated/prisma/` —
**obrigatório**, porque o código importa de `@/generated/prisma/*` e a pasta está
no `.gitignore`.

### O que o build exige

| Exigência | Por quê |
| --- | --- |
| `DATABASE_URL` acessível no momento do build | páginas são dinâmicas (o layout raiz chama `auth()`), mas o cliente Prisma é instanciado no carregamento do módulo |
| Variáveis do Supabase | `lib/supabase.ts` valida na chamada, não no import — mas telas de listagem chamam no primeiro request |
| Nenhuma migration automática | não há `prisma migrate deploy` em script de build; o schema é gerido fora do pipeline (ver §5) |

### Observação sobre Next.js 16

O projeto é Next.js **16.5.3**. O `AGENTS.md` da raiz manda ler
`node_modules/next/dist/docs/` antes de escrever código, porque a versão tem
mudanças em relação às anteriores — `middleware.ts` virou `proxy.ts`, `params`
é uma `Promise`, etc. Resumo em
[`ARCHITECTURE.md`](./ARCHITECTURE.md#9-nextjs-16-o-que-é-diferente).

O `next dev` reescreve sozinho os blocos `<!-- BEGIN:nextjs-agent-rules -->` e
`<!-- BEGIN:nextjs-agent-upgrade -->` do `AGENTS.md`. **Não remova** esses blocos
no diff: eles voltam como alteração não commitada. Commite-os junto com o seu
trabalho (é o que o próprio arquivo orienta).

## 3. Vercel

O repositório **não versiona** `vercel.json`. A configuração é a padrão da
plataforma, feita pelo painel:

1. **Framework preset:** Next.js (detectado automaticamente).
2. **Build command:** `npm run build` (padrão).
3. **Install command:** `npm install` (padrão) — o `postinstall` roda
   `prisma generate`.
4. **Root directory:** a raiz do repositório.
5. **Função com mais tempo:** a página de inscrição declara
   `export const maxDuration = 60` (`app/torneios-abertos/[torneio]/page.tsx`),
   porque a action daquela rota faz scraping de dois sites externos.

### Variáveis de ambiente na Vercel

Configuradas em *Settings → Environment Variables*. Nomes e papéis na
[`DEVELOPMENT.md`](./DEVELOPMENT.md#2-variáveis-de-ambiente). As específicas de
produção:

| Variável | Produção |
| --- | --- |
| `FIDE_PROXY` | **já configurada** — a FIDE não funciona a partir da Vercel sem ela (IP de datacenter bloqueado). A chave do Worker foi perdida: ver §4 |
| `NEXT_PUBLIC_APP_URL` | deve apontar para o domínio público, porque os e-mails montam URLs a partir dela |
| `DATABASE_URL` | string de conexão do Supabase, **com pooler** se o projeto estiver no modo *connection pooling*. O host direto `db.<ref>.supabase.co` é **IPv6-only**: se a saída da Vercel não tiver IPv6, use o pooler (IPv4) com `sslmode=verify-full` + CA da Supabase — ver [`TROUBLESHOOTING.md` §15](./TROUBLESHOOTING.md#15-home-e-telas-de-banco-dão-500-getaddrinfo-enoent) |
| `AUTH_SECRET` | **precisa ser diferente** do usado em desenvolvimento; qualquer rotação invalida todas as sessões ativas |
| `AUTH_TRUST_HOST` | **só fora da Vercel.** Na Vercel o Auth.js confia no host sozinho (variável `VERCEL` presente); em VPS, Docker ou outro PaaS, sem `AUTH_TRUST_HOST=true` (ou `AUTH_URL`) **todo login falha** com `UntrustedHost` e a tela mostra "Erro desconhecido" — ver [K33](./KNOWN_ISSUES.md#k33-next-start-local-e-hospedagem-fora-da-vercel-quebra-todo-login) |

Depois de mexer em `FIDE_PROXY`, **faça um novo deploy**: a variável é lida em
tempo de execução, mas o worker da Vercel precisa ser recriado para pegar o valor
novo em todas as instâncias.

## 4. O proxy da FIDE (dependência de infraestrutura)

> **Estado atual:** `FIDE_PROXY` **está configurada na Vercel** e a consulta
> funciona em produção. O que se perdeu foi a **chave privada/token do Worker**.
> Consequência: não é possível rotacionar o token nem republicar o Worker a
> partir do repositório (onde o `TOKEN` é o placeholder `'troque-esta-senha'`).
> Ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k5-fide_proxy-existe-em-produção-mas-a-chave-do-worker-foi-perdida).

A FIDE (`ratings.fide.com`) não responde a requisições vindas de IP de nuvem. Sem
intervenção, a consulta funciona em `localhost` e falha em produção — é o
sintoma que já foi reportado como "fica só carregando".

A solução adotada é um **Cloudflare Worker** que busca a página e devolve o HTML.
O código do Worker e o passo a passo de publicação estão em
[`scripts/worker-fide.js`](../scripts/worker-fide.js) (leia o cabeçalho do
arquivo; é um tutorial completo, de criar a conta a testar o resultado).

Pontos de segurança que o Worker já implementa — **não remova**:

- exige um `token` na query string; sem isso seria um proxy aberto;
- só permite o destino `ratings.fide.com` (`ALVO_PERMITIDO`), recusando qualquer
  outro host;
- envia os mesmos cabeçalhos de navegador (`User-Agent`, `Referer`,
  `X-Requested-With`) que o app usa.

**Verificação pós-deploy:**

```
https://<domínio>/api/diagnostico-fide?id=<ID FIDE válido>
```

Se a rota devolver os dados do jogador, o proxy está funcionando. Se devolver
motivo `tempo esgotado` ou `resposta vazia`, o `FIDE_PROXY` não está sendo
aplicado ou o Worker não foi republicado. Ver
[`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md#2-a-consulta-à-fide-falha-em-produção).

## 5. Banco de dados em produção

**Não há migration aplicada pelo pipeline.** O estado real do banco foi criado no
Supabase e o `prisma/schema.prisma` foi gerado a partir dele (`db pull`) — o
diretório `prisma/migrations/` contém apenas a criação da tabela `usuario`. Ver
[`DATABASE.md`](./DATABASE.md#4-migrations).

Consequências práticas para quem publica:

1. Mudou o `schema.prisma`? Aplique manualmente no banco (`npx prisma db push`
   apontando para produção, ou SQL no painel do Supabase) **antes** de publicar o
   código que depende da coluna nova.
2. Faça backup do banco antes de qualquer `db push` em produção — ele pode
   propor **perda de dados** (mudança de tipo, coluna removida).
3. Não rode `prisma migrate dev` em produção: geraria uma migration que não
   corresponde ao banco real.

## 6. Domínio e HTTPS

- Domínio registrado no **Registro.br**, com DNS apontando para a Vercel.
- HTTPS é provido pela Vercel (certificado automático).
- Auth.js e os cookies de sessão exigem HTTPS em produção; por isso `localhost`
  e `cxararangua.com.br` são os dois ambientes testáveis, e um IP de rede local
  pode exigir configuração extra de cookie.

## 7. Checklist de publicação

Antes do merge em `main` (que dispara o deploy):

- [ ] `npx tsc --noEmit` passa
- [ ] nenhum erro novo de `npx eslint` nos arquivos alterados
- [ ] se o schema mudou: alteração aplicada no banco de produção **primeiro**
- [ ] se a mudança toca a FIDE/CBX: `FIDE_PROXY` está configurada e o Worker está
      publicado
- [ ] se a mudança toca e-mails: `RESEND_API_KEY` válida e um e-mail de teste
      enviado
- [ ] se a mudança toca o Storage: bucket `publics` existe e é **público**
      (as URLs usadas são `getPublicUrl`)
- [ ] fluxo manual correspondente executado (roteiro em
      [`DEVELOPMENT.md`](./DEVELOPMENT.md#8-teste-manual-mínimo-por-área))
- [ ] documentação atualizada

Depois do deploy:

- [ ] home carrega com CSS e lista os torneios
- [ ] login por senha funciona
- [ ] `/api/diagnostico-fide?id=<id válido>` responde com dados
- [ ] uma inscrição de teste chega ao banco com `rtg_fide` preenchido

## 8. Reversão

Não há processo formal de rollback de dados. Na Vercel é possível promover um
deploy anterior (*Deployments → … → Promote to Production*), o que reverte o
**código** instantaneamente. O **banco** não volta: alterações de schema e dados
precisam de restauração manual pelo painel do Supabase.

Por isso a regra prática: mudanças de schema exigem backup prévio e janela de
baixa, não apenas um deploy.
