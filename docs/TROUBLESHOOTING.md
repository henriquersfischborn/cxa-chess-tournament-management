# Problemas conhecidos e diagnóstico

> Sintoma → causa provável → o que fazer. Se o sintoma não estiver aqui, comece
> por [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) (defeitos conhecidos) e por
> [`DEVELOPMENT.md`](./DEVELOPMENT.md#8-teste-manual-mínimo-por-área).

## Índice por sintoma

| Sintoma | Vá para |
| --- | --- |
| "Fica só carregando" ao informar o ID FIDE | [§2](#2-a-consulta-à-fide-falha-em-produção) |
| Erro de import `@/generated/prisma/...` | [§1](#1-o-projeto-não-compila-nada-é-encontrado) |
| "Server Action … was not found on the server" | [§3](#3-página-desatualizada-após-deploy) |
| Home sem CSS depois de sair | [§4](#4-home-sem-estilo-depois-do-logout) |
| Torneio com acento redireciona para a lista | [§5](#5-torneio-com-acento-não-abre) |
| `npm test` falha em todos os arquivos | [§6](#6-nenhum-teste-executa) |
| `npm run lint` falha | [§7](#7-o-lint-falha) |
| E-mail não chega | [§8](#8-e-mail-não-chega) |
| Comprovante não aparece / não sobe | [§9](#9-comprovante-não-sobe-ou-não-aparece) |
| Inscrição aceita jogador duplicado | [§10](#10-inscrição-duplicada-passa) |
| Admin perdeu o acesso ao painel (redireciona ou mostra erro) | [§11](#11-ninguém-consegue-entrar-no-gerenciamento) |
| "Adicionar torneio" dá erro / a tela some / nada é gravado | [§14](#14-adicionar-torneio-dá-erro-e-a-tela-some) |
| Home e telas de banco dão 500 (`getaddrinfo ENOENT`) | [§15](#15-home-e-telas-de-banco-dão-500-getaddrinfo-enoent) |
| Build da Vercel falha | [§12](#12-build-falha-na-vercel) |
| Login só falha no build de produção ("Erro desconhecido") | [§13](#13-login-cai-em-erro-desconhecido-em-build-de-produção) |

---

## 1. O projeto não compila: nada é encontrado

**Sintoma.** `Cannot find module '@/generated/prisma/client'`,
`@/generated/prisma/models/...`, ou o TypeScript reclama de tipos do Prisma.

**Causa.** O cliente Prisma é **gerado** e a pasta `generated/prisma/` está no
`.gitignore`. Um clone limpo ou um `git clean -xdf` apagam o que o código
importa.

**Solução.**

```bash
npm install      # roda prisma generate no postinstall
# ou
npx prisma generate
```

Se o erro citar um modelo que existe no `schema.prisma` mas não no cliente, o
cliente está velho: rode `npx prisma generate` depois de alterar o schema.

---

## 2. A consulta à FIDE falha em produção

**Sintoma.** No `localhost` funciona; na Vercel o jogador informa o ID FIDE e o
formulário fica parado ("Enviando..." ou "Consultando...") até estourar prazo, e
o log mostra `[consulta-oficial] tentativa 1/2 falhou … tempo esgotado` ou
`resposta vazia`. Também aparece como "a FIDE não respondeu".

**Causa.** A FIDE **não atende requisição vinda de IP de nuvem**. É o IP de
origem que decide; nenhuma biblioteca HTTP, User-Agent ou retry resolve. O caso
está documentado em [`verify-player.ts:60-72`](../app/torneios-abertos/[torneio]/form/verify-player.ts)
e no cabeçalho de [`scripts/worker-fide.js`](../scripts/worker-fide.js).

**Solução.** Configurar `FIDE_PROXY` apontando para o Cloudflare Worker
(receita completa em `scripts/worker-fide.js`):

```
FIDE_PROXY="https://proxy-fide.SEU-USUARIO.workers.dev/?token=SUA_SENHA&url={url}"
```

Na Vercel, criar a variável e **refazer o deploy**.

> **Estado atual da produção:** a variável **já está configurada** e funciona. O
> problema em aberto é outro — o **token do Worker foi perdido**, então não há
> como rotacioná-lo nem republicar o Worker. Se a consulta começar a falhar sem
> que ninguém tenha mexido em nada, suspeite primeiro de: Worker removido pela
> Cloudflare, token trocado, ou a variável tendo saído do ambiente da Vercel.
> Ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k5-fide_proxy-existe-em-produção-mas-a-chave-do-worker-foi-perdida).

**Verificação.** `GET /api/diagnostico-fide?id=<ID FIDE válido>`. Deve devolver
os dados do jogador. Se devolver `tempo esgotado`, o proxy não está sendo
aplicado (variável ausente, nome errado ou deploy antigo); se devolver
`resposta vazia` com o proxy configurado, o Worker precisa ser **republicado**
com a versão atual — a busca da FIDE exige o cabeçalho `X-Requested-With`, e um
Worker antigo pode não repassá-lo.

**Diagnóstico alternativo.** Se o log mostra `página inesperada da FIDE` seguido
de trecho de HTML, a FIDE devolveu captcha ou página de bloqueio; o texto das
primeiras 300 letras está no log exatamente para isso.

**Se a CBX falhar** (motivo diferente): a estrutura do site
(`cbx.org.br/jogador/<id>`) pode ter mudado. Os seletores estão em
`extrairPerfilCbx` (`verify-player.ts:610-638`). A consulta à CBX **não** usa
proxy, então ela funciona de IP de nuvem — se falhar, é layout.

---

## 3. "Página desatualizada" após deploy

**Sintoma.** O formulário responde "página desatualizada — recarregue com
Ctrl+Shift+R", ou o console mostra `Server Action ... was not found on the server`.

**Causa.** Não é falha de rede: é uma **aba aberta antes do último deploy**. O
Next identifica cada Server Action por um hash que muda a cada build; a página
velha pede uma action que não existe mais.

**Solução.** Recarregar com `Ctrl+Shift+R`. A mensagem já diz isso — o texto
técnico é traduzido em [`form/utils.ts:28-36`](../app/torneios-abertos/[torneio]/form/utils.ts).
Se acontecer com frequência, o problema é de cache de página: verifique se o
navegador está servindo HTML antigo.

---

## 4. Home sem estilo depois do logout

**Sintoma.** Depois de clicar em "Sair", a página inicial aparece **sem CSS**.

**Causa.** Um redirecionamento disparado de dentro do Server Action de logout
vira navegação suave (client-side), e nesse caminho o CSS importado pela página
(`app/unique.css`) não é aplicado.

**Solução (já implementada — não desfaça).** A action só apaga o cookie
(`signOut({ redirect: false })`) e o cliente faz
`window.location.replace('/')`, forçando navegação completa
(`app/(auth)/(logout)/action.ts:5-12`, `components/header/menuList.tsx:16-20`).

Se o sintoma reaparecer, alguém substituiu o `window.location.replace` por
`router.push` ou reintroduziu `redirect: true` no `signOut`.

---

## 5. Torneio com acento não abre

**Sintoma.** Clicar no torneio `3° Edição Amistoso Araranguá` leva de volta para
`/torneios-abertos`.

**Causa.** O título é a chave de URL. Espaços viram `~` e o resto é
percent-encoded; no Next 16 o segmento `params` chega **cru**, então quem lê
`params.torneio` precisa decodificar **duas vezes** (percent-decode e `~` → espaço).
Títulos só com ASCII (`Torneio~1`) passam, o que esconde o defeito.

**Solução.** Toda leitura de `params.torneio` deve passar por `slugToTitle` de
[`lib/torneio-slug.ts`](../lib/torneio-slug.ts). Verifique
`app/torneios-abertos/[torneio]/redirect.ts` e
`app/gerenciamento/torneios/[torneio]/editar/page.tsx`.

**Não faça** `decodeURIComponent` manual nem conte com o framework para
decodificar. Detalhes em [`DECISIONS.md`](./DECISIONS.md#e2-params-chegam-percent-encoded-no-next-16).

---

## 6. Testes: nada roda ou a integração é ignorada

**Sintoma A.** `npm test` termina com `Test Files 23 failed (23)` e, em cada
arquivo, `Error: Cannot find package '@/lib/…'`.

**Causa.** Não existia `vitest.config.ts`. O Vitest não lê os `paths` do
`tsconfig.json`, então o alias `@/` não era resolvido, e o stub
`tests/stubs/server-only.ts` não estava aliado a nada.

**Solução.** Já está no repositório: `vitest.config.ts` registra
`resolve.alias['@']` → raiz e `resolve.alias['server-only']` → o stub (o pacote
real lança fora da condição `react-server`, e é isso que o stub substitui).
`npm test` hoje roda 276 casos e passa. Se voltar a falhar assim, alguém
removeu a configuração — ver [`TESTING.md`](./TESTING.md).

**Sintoma B.** `npx vitest run tests/integration/system.test.ts` diz
`No test files found`, mesmo com o caminho certo.

**Causa.** É proposital: `tests/integration/**` só entra no `include` quando
`CXA_TEST_SCHEMA` está definido, porque essa suíte **apaga o banco** entre os
testes. Sem a variável, o alvo seria o schema `public` de produção.

**Solução.** Use `npm run test:integracao` (cria o ambiente e passa a variável
para o processo filho). Antes, `node scripts/test-schema.mjs create`.

**Sintoma C.** A integração falha em `limparBanco()` com
`relation "usuario" does not exist`.

**Causa.** O schema de teste não existe ou está vazio.

**Solução.** `node scripts/test-schema.mjs create` (gera o DDL pelo próprio
Prisma) e rode de novo. `… status` mostra as contagens por tabela.

**Se você já criou a configuração e ainda falha** com
`Vitest failed to access its internal state`, provavelmente há dois `vitest`
instalados (direto e transitivo) — remova a duplicata.

---

## 7. O lint falha

**Sintoma.** `npm run lint` termina com `✖ 163 problems (61 errors, 102 warnings)`.

**Causa.** Dois grupos: `scripts/*.js` usam `require()` (CommonJS) e o preset do
Next proíbe (`@typescript-eslint/no-require-imports`), e os três arquivos de
`editar-informacoes/form/` têm variáveis/imports não usados.

**Solução.** É dívida conhecida. Para trabalhar sem travar:

```bash
npx eslint <arquivo que você alterou>
```

Não desative regras nem adicione `eslint-disable` para "resolver" — a correção
combinada é excluir `scripts/**` do lint e limpar os três arquivos de formulário
(ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md)).

---

## 8. E-mail não chega

**Sintoma.** A inscrição é criada, mas nem o jogador nem os organizadores
recebem e-mail.

**Causas, em ordem de probabilidade:**

1. **`RESEND_API_KEY` ausente ou inválida.** O envio é feito em `after()`, então
   a falha **não** aparece para o usuário — está só no log da Vercel.
2. **Domínio não verificado no Resend.** Sem verificação de domínio, só é
   possível enviar para o e-mail do dono da conta.
3. **Nenhum e-mail de organizador cadastrado no torneio.** Os destinatários dos
   avisos administrativos vêm da tabela `emails`, vinculada ao torneio — um
   torneio sem linhas ali não notifica ninguém.
4. **`NEXT_PUBLIC_APP_URL` errada**, fazendo os links/imagens do template
   apontarem para um host inválido (o e-mail chega, mas quebrado).

**Onde olhar.** Log da função na Vercel; templates em
`app/api/email-elements/`; remetentes e destinatários em
`app/api/email/*/send.ts`.

**Para testar templates localmente:** `npm run email` abre o React Email em modo
de desenvolvimento apontando para `app/api/email-elements`.

---

## 9. Comprovante não sobe ou não aparece

**Sintoma A — erro ao enviar.** A mensagem é "Não foi possível enviar o
comprovante, então sua inscrição não foi concluída."

**Causa.** Upload falhou e a inscrição foi **desfeita** de propósito
(`submit-inscription.ts:302-329`). Causas prováveis: `SUPABASE_SERVICE_ROLE_KEY`
inválida, bucket `publics` inexistente, ou arquivo recusado pela validação.

**Sintoma B — erro ao enviar, mas a inscrição existe.** A mensagem diz que a
inscrição "ficou registrada sem comprovante". Significa que o upload falhou **e**
o desfazer também falhou.

**Sintoma C — arquivo recusado.** "O comprovante precisa ser uma imagem". A
validação ([`lib/comprovante.ts`](../lib/comprovante.ts)) aceita qualquer MIME
`image/*` **ou** as extensões `.jpg .jpeg .jpe .jfif .png .gif .webp .bmp .heic
.heif .avif .tif .tiff`. PDF **não** é aceito.

**Sintoma D — arquivo grande.** Acima de 20 MB a mensagem informa o tamanho e o
limite.

**Sintoma E — arquivo entre 10 e 20 MB falha sem explicação.** O `bodySizeLimit`
das Server Actions é 20 MB, mas o `proxy.ts` intercepta as rotas e o Next
bufferiza o corpo no proxy com limite padrão de **10 MB**
(`experimental.proxyClientMaxBodySize`). Hipótese registrada em
[`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) — se reproduzir, reduza a imagem ou eleve
esse limite.

**Sintoma F — comprovante não aparece para o árbitro.** O caminho no bucket é
`comprovantes/<id torneio>/<id usuário>/<uuid da inscrição>`. A tela de análise
lista a pasta por usuário; se o arquivo está no bucket mas não na tela, o `id` do
usuário ou o `uuid` da inscrição não conferem.

---

## 10. Inscrição duplicada passa

**Sintoma.** O mesmo jogador aparece duas vezes no mesmo torneio.

**Causas possíveis:**

1. **Jogador sem ID FIDE e sem ID CBX.** Por decisão de projeto, sem
   identificador não há checagem (comparar por nome barraria homônimos) —
   `lib/inscricao-duplicada.ts:56-59`.
2. **Corrida.** Duas requisições simultâneas podem passar as duas pela checagem,
   porque **não existe `@@unique`** no banco. Risco residual conhecido
   (`lib/inscricao-duplicada.ts:11-15`).
3. **IDs diferentes** informados em cada inscrição (uma com FIDE, outra com CBX
   de outra pessoa).

**Solução.** O árbitro remove a duplicata em
`/gerenciamento/torneios/<slug>/analisar-jogadores` (ação de deletar). A solução
definitiva exigiria um índice único no banco — ver
[`DECISIONS.md`](./DECISIONS.md#c1-duplicidade-por-identidade-do-jogador-sem-restrição-de-banco).

---

## 11. Ninguém consegue entrar no gerenciamento

**Sintoma A.** `/gerenciamento` redireciona para `/` mesmo com o usuário logado.

**Sintoma B (24/12/2026).** As telas do painel — `/gerenciamento/torneios` e
todas as outras — mostram a **tela de erro padrão do Next/Vercel** ("Application
error: a server-side exception has occurred"), em inglês, e não o 404
personalizado do site. O log da função na Vercel mostra `UnauthorizedError`.

**Causas:**

1. A conta não tem `usuario.admin = true`. O `proxy.ts` checa
   `token.user.admin` **e** cada página chama a guarda, que reconfere o
   **banco** (`lib/auth-guard.ts:102-114`). Um admin rebaixado perde o acesso na
   hora.
2. O último administrador foi rebaixado. `changeFunction.ts` **recusa** esse
   rebaixamento ("Este é o último administrador"), mas a checagem não é atômica:
   dois admins se rebaixando ao mesmo tempo podem zerar os admins
   ([`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k9-a-proteção-do-último-administrador-não-é-atômica)).
   Um `update` feito à mão no Supabase (ou a recriação do banco) também zera,
   sem passar pela proteção.

**Por que os dois sintomas dependem do mesmo estado.** O `proxy.ts` olha o JWT,
que fica **congelado por até 30 dias**. Sessão emitida quando a conta era admin
+ banco já sem `admin` = proxy libera e a página recusa. Sessão nova, com
`admin` falso no token, = proxy barra e redireciona (sintoma A). Por isso a
mesma causa aparece de duas formas.

**Como confirmar em 10 segundos.**

```sql
select count(*) filter (where admin) as admins,
       count(*)                       as contas
from public.usuario;
```

`admins = 0` fecha o diagnóstico.

**Solução.** Promova a conta direto no banco:

```sql
update public.usuario set admin = true where lower(email) = '<email>';
```

Depois **saia e entre de novo** (o JWT antigo continua dizendo `admin: false`,
e é o token que o `proxy.ts` lê). Ou use `scripts/reset-data.js`, que reconfirma
o usuário mantido como admin, mas ele **apaga todo o resto** — não é a
ferramenta certa para este caso.

**O que já está protegido no código.** Desde 24/12/2026 existe `app/error.tsx`,
então o sintoma B deixa de ser a tela do Next: aparece a tela de erro do sistema,
com caminho de volta. E as guardas de página (`lib/auth-page.ts`) desviam para
`/` em vez de lançar, o que faz o sintoma B se comportar como o A.

---

## 12. Build falha na Vercel

| Mensagem | Causa | Solução |
| --- | --- | --- |
| `Cannot find module '@/generated/prisma/...'` | `prisma generate` não rodou | confirme que o install command é `npm install` (o `postinstall` faz a geração) |
| erro de tipo em `params` | alguém não fez `await params` (Next 16) | ver [`ARCHITECTURE.md`](./ARCHITECTURE.md#9-nextjs-16-o-que-é-diferente) |
| `useSearchParams() should be wrapped in a suspense boundary` | o layout raiz parou de ler a sessão, tornando a rota estática | ver [`FRONTEND.md`](./FRONTEND.md#layout-raiz) |
| falha ao conectar no banco durante o build | `DATABASE_URL` ausente/inválida no ambiente de build | configure a variável em *Settings → Environment Variables* |
| `Module not found: Can't resolve 'server-only'` em teste/script | tentativa de rodar código de servidor fora do Next | não importe `lib/db.ts` em script Node; use `pg` cru, como os scripts fazem |

---

## 13. Login cai em "Erro desconhecido" em build de produção

**Sintoma.** Em `npm run dev` o login funciona. Depois de `npm run build &&
npm start` (ou em deploy fora da Vercel), qualquer tentativa de entrar devolve
**"Erro desconhecido"**, e o log do servidor repete:

```
[auth][error] UntrustedHost: Host must be trusted. URL was: http://localhost:3000/api/auth/session
```

**Causa.** O Auth.js só confia no host da requisição quando existe `AUTH_URL`,
`AUTH_TRUST_HOST`, `VERCEL` ou `CF_PAGES` — ou quando
`NODE_ENV !== "production"` (`@auth/core/lib/utils/env.js:40`). Em build de
produção sem nenhuma dessas variáveis, toda leitura de sessão falha. O
`loginAction` não distingue essa exceção de senha errada e cai no `catch`
genérico, daí "Erro desconhecido" (`entrar/form/action.ts:49-56`).

**Solução.** Defina `AUTH_TRUST_HOST=true` (ou `AUTH_URL` com a URL pública) no
ambiente de produção. Para testar localmente:

```bash
AUTH_TRUST_HOST=true npm start
```

Não resolva com `trustHost: true` fixo no `auth.ts` sem `AUTH_URL`: isso passa a
aceitar qualquer cabeçalho `Host`. Ver
[`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k33-next-start-local-e-hospedagem-fora-da-vercel-quebra-todo-login).

---

## 14. "Adicionar torneio" dá erro e a tela some

**Sintoma.** No envio do formulário de criação de torneio aparecem a logo e
"Algo deu errado" (a tela de `app/error.tsx`, que usa o mesmo CSS da 404 — por
isso é comum descrever o sintoma como "caiu na página 404"), ou então o clique
volta ao normal sem nenhuma mensagem — e nenhum torneio aparece na lista.

**Causas, em ordem de probabilidade:**

1. **Arquivos grandes.** A função da Vercel recusa corpo acima de ~4,5 MB antes
   de a action rodar, então **nada** é gravado e não há log dela. Desde
   2026-12-25 o formulário soma os três anexos e bloqueia acima de 4 MB, com
   mensagem — se o aviso aparecer, é esta a causa. Detalhes em
   [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k17-corpo-da-requisição-acima-de-45-mb-falha-sem-mensagem-confirmado-no-formulário-de-torneio).
2. **Aba aberta antes de um deploy.** O hash da Server Action muda a cada build
   e a página velha pede uma action que não existe mais (§3). Desde 2026-12-25 a
   tela mostra "Página desatualizada — recarregue com Ctrl+Shift+R".
3. **Título repetido.** `torneio.title` é `UNIQUE`; até 2026-12-25 a violação
   derrubava a tela. Hoje aparece "Já existe um torneio com esse título".
4. **Divisão sem categoria.** O JSON `divisions` que o formulário envia só
   carrega divisões que receberam categoria; o servidor recusa divisão vazia com
   mensagem na tela.

**Como confirmar.** Se o log da Vercel **não** tem nenhuma linha da action, a
requisição nunca chegou (causa 1 ou 2). Se tem
`[adicionar-torneio] falha ao gravar o torneio` seguida de
`PrismaClientKnownRequestError`, é a causa 3 ou um erro de banco — o texto real
está no log; a tela mostra só a mensagem amigável.

**O que já está garantido (não desfaça).** A action devolve `{ message }` para
toda falha de negócio e o formulário exibe; gravação é transação (não sobra
torneio sem divisão); e `form.tsx` traduz falha de transporte. A regra existe
porque uma exceção não tratada dentro de uma Server Action não tem onde ser
capturada no cliente — o Next troca a tela inteira pela página de erro.

---

## 15. Home e telas de banco dão 500 (`getaddrinfo ENOENT`)

**Sintoma.** A home e todas as telas que leem o banco respondem 500, e o log do
servidor mostra:

```
⨯ Error [PrismaClientKnownRequestError]:
Invalid `db.torneio.findMany()` invocation …
getaddrinfo ENOENT db.<ref>.supabase.co
```

As telas que **não** tocam o banco (`/entrar`, `/cadastro`, `/termos-de-uso`,
`/politica-de-privacidade`) continuam 200 — é isso que isola a falha no banco.

**Causa.** O host direto do Supabase (`db.<ref>.supabase.co`) só publica
registro **AAAA (IPv6)** e esta rede não tem rota IPv6 default: o `getaddrinfo`
termina em `ENOENT`. Não existe registro A, então não há caminho IPv4 para esse
hostname — não é DNS quebrado da máquina, é o host que não tem IPv4.

```bash
nslookup -type=A db.<ref>.supabase.co 8.8.8.8      # sem resposta: não há IPv4
nslookup -type=AAAA db.<ref>.supabase.co 8.8.8.8   # devolve 2600:1f1e:… (AWS sa-east-1)
```

**Solução (aplicada no `.env` local).** Usar o **pooler** do Supabase, que tem
IPv4, em modo sessão (porta 5432) e com o usuário `postgres.<ref>`:

```
DATABASE_URL="postgresql://postgres.<ref>:<senha>@aws-1-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=<caminho>/supabase-root-2021.crt"
```

- O cluster é **`aws-1-sa-east-1`** para este projeto — `aws-0-sa-east-1`
  responde `tenant/user postgres.<ref> not found`. A região sai do prefixo IPv6
  do host direto: `2600:1f1e::/36` é AWS `sa-east-1`
  (`https://ip-ranges.amazonaws.com/ip-ranges.json`).
- A CA da Supabase não está no repositório de CAs do Node. O certificado
  `Supabase Root 2021 CA` sai da própria cadeia
  (`openssl s_client -starttls postgres -connect <pooler>:5432 -showcerts`) e
  fica em `~/.cxa/supabase-root-2021.crt`; `sslrootcert` aponta para ele.
  Sem isso, `sslmode=verify-full` falha com `SELF_SIGNED_CERT_IN_CHAIN`, e
  `sslmode=no-verify` desligaria a verificação.
- **Sem `sslmode`, o `pg` conecta sem TLS.** Foi como o projeto rodou até aqui;
  não volte a esse estado.
- Porta **5432** (sessão), não 6543 (transação): este app usa `@prisma/adapter-pg`
  e não declara `pgbouncer=true`.

**Produção.** A migração do Supabase para IPv6-only vale também para a Vercel:
confira a `DATABASE_URL` de lá (pooler + CA, ou o add-on IPv4 do Supabase) antes
de considerar o deploy saudável.

---

## 16. Como investigar o que não está aqui

1. **Reproduza com o mínimo de dados.** Use `node scripts/inspect-data.js` para
   ver o estado real (é somente leitura).
2. **Leia o log com o prefixo do módulo.** O projeto loga com
   `[consulta-oficial]`, `[inscricao]`, e mensagens em português. Procure por
   eles no log da Vercel.
3. **Confirme a camada.** O sintoma está na tela (frontend), na action
   (backend), na regra (`lib/`) ou no banco? `requireAdmin()` falhando parece
   "bug de UI"; um redirect do `proxy.ts` também.
4. **Cheque os três portões, nesta ordem:** `npx tsc --noEmit` (passa?),
   `npx eslint <arquivo>` (você adicionou erro?), e o roteiro manual de
   [`DEVELOPMENT.md`](./DEVELOPMENT.md#8-teste-manual-mínimo-por-área).
5. **Se descobrir a causa, documente aqui** — é assim que este arquivo continua
   útil.
