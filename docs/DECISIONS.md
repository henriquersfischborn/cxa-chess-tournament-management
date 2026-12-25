# Decisões técnicas

> Registro das decisões arquiteturais que explicam o formato atual do código.
> **Formato:** contexto → decisão → consequência → onde está registrada.
> A coluna "Registro" diz se a justificativa está no código (comentário), no
> artigo do TCC ou se é uma **inferência** desta documentação a partir do
> comportamento observado.

Antes de reverter uma decisão marcada como deliberada, leia o comentário que a
acompanha — quase sempre ele descreve um defeito que a decisão corrigiu.

---

## A. Plataforma e dependências

### A1. Monólito Next.js full-stack, sem API própria

**Contexto.** Sistema pequeno, mantido por uma pessoa, com uma única equipe de
front e back.

**Decisão.** Um único projeto Next.js (App Router) servindo páginas, Server
Components e Server Actions. Sem camada REST/GraphQL intermediária.

**Consequência.** Menos código e menos deploy. Em troca, toda Server Action é um
endpoint POST público, e por isso a autorização precisa ser revalidada **dentro
de cada action** ([`SECURITY.md`](./SECURITY.md)). Também não há contrato de API
versionado: o "contrato" é o tipo do estado de retorno.

**Registro.** `README.md` (tabela de tecnologias); artigo do TCC §3.2.

### A2. Prisma 7 com `@prisma/adapter-pg` e singleton em `globalThis`

**Contexto.** Hot-reload do `next dev` reavalia módulos, criando um
`PrismaClient` novo a cada recompilação e esgotando conexões.

**Decisão.** `lib/db.ts` guarda o cliente em `globalThis.prismaGlobal` fora de
produção e exporta um único `db`. O driver é `PrismaPg` sobre `DATABASE_URL`.

**Consequência.** Em produção, um cliente por processo. Em desenvolvimento,
reaproveitado entre recargas. Nunca instancie `PrismaClient` em outro arquivo.

**Registro.** Código: `lib/db.ts:11-23`.

### A3. Cliente Prisma gerado em `generated/prisma`, fora de `node_modules`

**Contexto.** O gerador `prisma-client` (novo, no Prisma 7) exige `output`.

**Decisão.** `output = "../generated/prisma"`, importado como
`@/generated/prisma/client`. A pasta é **ignorada pelo git** e gerada no
`postinstall` (`"postinstall": "prisma generate"`).

**Consequência.** Clone limpo precisa de `npm install` antes de qualquer
importação funcionar; `git status` não mostra mudanças em `generated/`; nunca
edite esses arquivos.

**Registro.** `prisma/schema.prisma:1-4`, `package.json:11`, `.gitignore`.

### A4. Supabase como banco + Storage, com acesso sempre privilegiado

**Decisão.** PostgreSQL gerenciado pelo Supabase e bucket `publics` acessado
**exclusivamente** pelo cliente `service_role` do servidor.

**Consequência.** O Storage ignora RLS por definição — a proteção é o módulo
`lib/supabase.ts` importar `server-only`, o que faz o **build falhar** se algum
Client Component tentar usá-lo. Arquivos são servidos por URL pública
(`getPublicUrl`): **quem tiver o link, acessa**. Ver
[`SECURITY.md`](./SECURITY.md#5-dados-sensíveis).

**Registro.** Código: `lib/supabase.ts:1-22`.

### A5. Auth.js v5 com Google **condicional**

**Contexto.** O login com Google depende de credenciais OAuth que ambientes de
desenvolvimento podem não ter.

**Decisão.** O provider `Google` só é registrado se `AUTH_GOOGLE_ID` **e**
`AUTH_GOOGLE_SECRET` existirem (`auth.ts:10-12,79-82`); o botão é escondido
quando `googleEnabled` é falso (`components/auth/google-signin.tsx`).

**Consequência.** O sistema funciona sem OAuth configurado, e o botão nunca
aparece quebrado. Testar login social exige as duas variáveis.

**Registro.** Código: `auth.ts:6-12`.

### A6. CSS global por `#id`, sem CSS Modules

**Contexto.** Não há registro da motivação original. A hipótese mais simples é
que o projeto começou com CSS por página e cresceu.

**Decisão observada.** CSS global escrito à mão, um par
`unique.css` + `responsive.css` por rota, seletores por `#id` e classes
utilitárias (`.button.*`). Tailwind 4 está configurado mas só uma utility
(`antialiased`) é usada.

**Consequência.** Simples de ler e sem etapa de build adicional, mas sem
isolamento: ids iguais em arquivos diferentes já colidem na prática
(`#img`, `#p-content`). Ver [`FRONTEND.md`](./FRONTEND.md#4-estilos).

**Registro.** **Inferência** — não há comentário justificando.

### A7. Três dependências param no teto do ecossistema, não no `latest`

**Contexto.** `npm outdated` acusa versões maiores que a ferramenta que consome
o pacote ainda não suporta. Trocar só o número no `package.json` quebra o
projeto.

**Decisão.** Em dez/2026:

| Pacote | Fica em | Por quê |
| --- | --- | --- |
| `typescript` | **6.0.x** | `typescript-eslint@8.72` e `eslint-config-next@16.5.3` declaram peer `typescript >=4.8.4 <6.1.0`. O 7.x também não publica `lib/typescript.js`, que é exatamente o caminho que `next build` resolve (`next/dist/lib/typescript/runTypeScriptCli.js:56`); sem ele o build aborta com "TypeScript não instalado". |
| `eslint` | **9.x** | `eslint@10` é aceito pela `eslint-config-next`, mas os plugins que ela embute (`eslint-plugin-import`, `jsx-a11y`, `react`) declaram peer `<=9`: `npm ls eslint` passa a listar `invalid` / `ELSPROBLEMS`. |
| `prisma` | **7.10.1** | `prisma@8.0.1` existe só para a CLI; `@prisma/client` e `@prisma/adapter-pg` ainda não têm release 8 — e os três têm de andar juntos. |

**Consequência.** Subir qualquer um dos três depende de release da
`eslint-config-next`, do `typescript-eslint` ou do `@prisma/client` — não é
trabalho de troca de versão. `@types/node` acompanha o runtime (Node 26).

**Registro.** Verificado com `npx tsc --noEmit`, `npx next build`, `npm test` e
`npm ls`; números em [`ARCHITECTURE.md`](./ARCHITECTURE.md#3-stack-e-o-papel-de-cada-dependência).

---

## B. Autenticação e autorização

### B1. `admin` é reconferido no banco a cada verificação

**Contexto.** A flag `admin` fica congelada no JWT por até 30 dias. Um
administrador rebaixado continuaria com acesso ao painel.

**Decisão.** `lib/auth-guard.ts` busca a linha do usuário no banco por e-mail a
cada `requireUser()`/`requireAdmin()`, usando `cache()` do React para uma única
consulta por requisição.

**Consequência.** Rebaixamento tem efeito imediato. Custo: uma consulta por
verificação (mitigada pelo `cache`). O JWT passa a ser **dica**, não verdade.

**Registro.** Código: `lib/auth-guard.ts:54-67` — o comentário diz exatamente
isso.

### B2. `proxy.ts` protege navegação; as actions se protegem sozinhas

**Contexto.** `proxy.ts` roda por caminho de URL. Server Actions são POSTs ao
endpoint da página e não passam por uma checagem "de rota" confiável.

**Decisão.** Duas camadas independentes: `proxy.ts` para UX/redirecionamento, e
`requireUser()`/`requireAdmin()` em cada página e action sensível.

**Consequência.** Uma página nova em `/gerenciamento` **nasce desprotegida**,
porque o layout administrativo não checa nada. É a pegadinha número um do
projeto para quem chega.

**Registro.** Código: `lib/auth-guard.ts:7-20`; e a documentação oficial do
Next: `node_modules/next/dist/docs/01-app/02-guides/data-security.md:279-368`
("Built-in Server Actions Security features", "A page-level authentication check
does not extend to the Server Actions defined within it").

### B3. `UnauthorizedError` é lançado, não retornado

**Decisão.** `requireUser()`/`requireAdmin()` **lançam** `UnauthorizedError` com
`reason: 'unauthenticated' | 'forbidden'`.

**Consequência.** É impossível esquecer de checar o retorno; quem precisa de
mensagem amigável captura e inspeciona `reason`.

**Registro.** Código: `lib/auth-guard.ts:32-52`.

### B4. Conta criada pelo Google recebe senha aleatória

**Contexto.** O schema exige `usuario.password` não nulo. Adicionar coluna
`provider` exigiria migration.

**Decisão.** Ao entrar pela primeira vez com Google, a conta é criada com o hash
argon2 de 32 bytes aleatórios, que ninguém conhece. O login por senha continua
impossível até o usuário fazer uma recuperação de senha.

**Consequência.** Nenhuma coluna nova no banco; o "esqueci minha senha" funciona
como caminho para definir senha em conta criada pelo Google. Em corrida de duas
requisições simultâneas, o `catch` refaz a busca em vez de estourar erro.

**Registro.** Código: `lib/user.ts:45-72`.

### B5. Recuperação de senha com token de uso único, hasheado no banco

**Decisão.** Token de 32 bytes vai por e-mail; **só o SHA-256** é gravado. Uma
linha por usuário (`passwordresettoken.createdby` é `@unique`), trocada com
`upsert` a cada solicitação, validade de 30 minutos, consumo em transação
(`update senha` + `deleteMany token`).

**Consequência.** O link anterior deixa de funcionar ao pedir um novo (é o
comportamento desejado); o token só vale uma vez mesmo em duas abas; vazamento
do banco não revela tokens utilizáveis.

**Registro.** Código: `app/(auth)/esqueci-minha-senha/form/action.ts:52-61` e
`app/(auth)/redefinir-senha/form/action.ts:64-75`.

### B6. Resposta genérica em "esqueci minha senha"

**Decisão.** A tela mostra a mesma frase sempre — e-mail existe ou não, foi
limitado ou não, o envio falhou ou não.

**Consequência.** Não dá para usar o formulário para descobrir quem tem conta no
site. O rate limit entra na conta **mesmo quando o e-mail não existe**, senão o
próprio limite seria um sinal de existência.

**Registro.** Código: `app/(auth)/esqueci-minha-senha/form/action.ts:18-25,37-40,64-68`.

### B7. Rate limit em memória, por instância

**Contexto.** Conter abuso proporcional sem adicionar infraestrutura.

**Decisão.** `Map` em memória (`lib/rate-limit.ts`).

**Consequência.** **Não é proteção contra ataque distribuído**: cada instância
serverless tem seu mapa e o contador zera quando a instância é reciclada. O
próprio código registra a alternativa: tabela no banco ou cache compartilhado.

**Registro.** Código: `lib/rate-limit.ts:1-12`.

### B8. Logout sem redirecionamento do `signOut()`

**Contexto.** Redirecionamento disparado de dentro do Server Action vira
navegação suave (client-side), e nela o CSS da home não é aplicado — a página
chega sem estilo.

**Decisão.** A action só apaga o cookie (`signOut({ redirect: false })`) e quem
chamou faz `window.location.replace('/')` (navegação completa).

**Consequência.** O logout é "manual" no cliente. Quem refatorar `menuList.tsx`
precisa preservar a navegação completa.

**Registro.** Código: `app/(auth)/(logout)/action.ts:5-12` e
`components/header/menuList.tsx:16-20`.

### B9. Sem banner de cookies: só existem cookies essenciais

**Contexto.** O sistema guarda dados pessoais de jogadores (inclusive menores) e
não tinha nenhum documento de termos ou de privacidade. Ao publicá-los, a
pergunta era se faltava também um pedido de consentimento de cookies.

**Decisão.** Não existe banner. Os únicos cookies são os do Auth.js —
`authjs.session-token`, `authjs.csrf-token` e `authjs.callback-url` —, todos
estritamente necessários para manter a sessão e proteger o formulário contra
CSRF. Não há análise de audiência, publicidade, pixel nem rastreamento de
terceiros, e a orientação da ANPD não exige consentimento para cookie
estritamente necessário.

**Consequência.** Se algum dia entrar um script de medição (Vercel Analytics,
Google Analytics, pixel), o banner deixa de ser dispensável e precisa vir junto
com a atualização da política de privacidade. A lista de cookies e de
operadores também está lá (`app/(legal)/politica-de-privacidade/page.tsx`) —
mexer em integração nova obriga a revisar aquela página.

**Registro.** Cookies: `auth.ts` (nenhuma configuração de `cookies`, então valem
os padrões do Auth.js). Texto: `app/(legal)/politica-de-privacidade/page.tsx`
(item 4).

---

## C. Regras de inscrição

### C1. Duplicidade por identidade do jogador, sem restrição de banco

**Contexto.** Uma conta pode inscrever vários jogadores (inclusive no mesmo
torneio), então a chave não pode ser `[id_usuario, id_torneio]`.

**Decisão.** A checagem é feita em código, por `id_fide` **ou** `id_cbx`, e
deliberadamente **não** por nome. Não existe `@@unique` correspondente.

**Consequência.** Duas requisições simultâneas do mesmo jogador podem passar as
duas pela checagem — risco residual **conhecido e aceito**. Jogador sem nenhum
ID nunca é bloqueado.

**Registro.** Código: `lib/inscricao-duplicada.ts:1-16` (o comentário cita a
decisão do dono do projeto).

### C2. Categoria validada por propriedade, não por uuid

**Contexto.** Os dois fluxos (inscrição e edição) calculam a categoria com
desempates diferentes dentro da mesma faixa.

**Decisão.** A validação de servidor aceita qualquer categoria que satisfaça a
regra (faixa + gênero + cascata "mais próxima"), em vez de exigir um uuid
específico.

**Consequência.** Os dois fluxos continuam válidos sem precisar unificar o
cálculo. Em troca, a validação é mais difícil de ler.

**Registro.** Código: `lib/regras-inscricao.ts:1-17`.

### C3. Prazo de inscrição vale só para inscrição nova

**Decisão.** `validarTorneioAberto` é usada **apenas** no cadastro. A edição de
uma inscrição existente não é bloqueada pelo prazo.

**Consequência.** O jogador pode corrigir os próprios dados depois do
encerramento — inclusive o próprio nome e categoria. Se um dia for preciso
congelar dados pós-confirmação, é regra nova, não ajuste desta.

**Registro.** Código: `lib/regras-inscricao.ts:187-207`.

### C4. Rating conforme a classe de tempo do torneio

**Decisão.** O rating gravado é o da classe (`standard`/`rapid`/`blitz`)
calculada sobre `time + plus` do tempo **digital** do torneio. Torneio `bullet`
não grava rating nenhum.

**Consequência.** Um torneio com tempos digitais e analógicos divergentes é
classificado pelo digital. Ver [`BUSINESS_RULES.md`](./BUSINESS_RULES.md#r6-rating-por-classe-de-tempo).

**Registro.** Código: `lib/classifyTime.ts:1-3` e `submit-inscription.ts:261-268`.

### C5. A edição não mostra o aviso de "FIDE indisponível"

**Contexto.** Na inscrição, quando a FIDE não responde, o jogador vê um aviso. Na
edição, não.

**Decisão (registrada no código).**

> "A FIDE não responder não vira aviso na tela: o jogador não tem o que fazer com
> isso, e a conferência segue pela CBX. O estado `fideIndisponivel` continua
> existindo só para não travar o resto do formulário."
> — `editar-informacoes/form/individual.tsx:252-257`

**Consequência.** As duas telas se comportam diferente de propósito. O estado
`fideIndisponivel` só participa da condição que desabilita o formulário; não há
mensagem. Não "corrija" isso para ficar igual à inscrição sem combinar.

**Registro.** Código: `individual.tsx:252-259`.

### C6. Aceite dos termos validado no cliente e no servidor

**Contexto.** A inscrição passou a exigir aceite dos termos de uso e da política
de privacidade. A tentação era validar só na tela, já que o botão fica
desabilitado — mas toda Server Action é um endpoint POST público.

**Decisão.** O aceite é checado nos dois lados: a tela tira o envio de
`canSubmit` sem a caixa marcada e `submitInscription` recusa `acceptTerms`
diferente de `'true'` **antes** de qualquer consulta ao banco (falha barata,
mensagem clara, e o teste `tests/aceite-termos.test.ts` garante que o banco não é
tocado).

**Consequência.** O aceite **não** é persistido: não existe coluna para ele, e
criar uma exige autorização para mexer no schema. A prova datada é o e-mail
"Inscrição solicitada", que informa ao jogador o que ele aceitou. Guardar data e
versão dos termos é dívida registrada (ver §F).

**Registro.** `form/inscription-form.tsx`, `form/submit-inscription.ts`,
`tests/aceite-termos.test.ts`.

---

## D. Integrações e resiliência

### D1. A inscrição nunca depende de um site externo

**Contexto.** FIDE e CBX são instáveis, bloqueiam requisições de nuvem e mudam
de layout.

**Decisão.** A consulta oficial só **enriquece** o cadastro. Se falhar, a
inscrição é gravada com o nome digitado e o rating do site fica vazio.

**Consequência.** Nenhum jogador fica impedido de se inscrever por causa da
FIDE. O preço é que o árbitro às vezes completa rating à mão.

**Registro.** Código: `submit-inscription.ts:39-50,195-210`.

### D2. Prazo de 3 s no envio + retentativa em `after()` com 9 s

**Contexto.** O jogador aceita esperar ~3 s com o aviso "Solicitando inscrição..."
na tela, não 25 s. Mas a FIDE às vezes responde em 5–10 s quando cai no perfil.

**Decisão.** Duas tentativas assimétricas: 3 s no caminho da resposta, e uma
retentativa com 9 s agendada com `after()` quando a primeira ficou
`unavailable`. Se a retentativa achar, o registro é atualizado.

**Consequência.** Rating pode aparecer no banco alguns segundos depois da
inscrição. Os valores estão em `submit-inscription.ts:90,102`.

**Registro.** Código: `submit-inscription.ts:84-102,365-411`.

### D3. Orçamento de tempo por consulta (8 s totais, 2 tentativas de 6 s)

**Contexto.** Antes, 2 tentativas de 12 s deixavam o jogador 24,5 s diante de um
formulário parado, sem aviso.

**Decisão.** `PRAZO_TOTAL_MS = 8000` para a consulta inteira,
`PRAZO_POR_TENTATIVA_MS = 6000`, `TENTATIVAS = 2`, e não repetir quando o
motivo é `tempo esgotado` ou `resposta vazia` (repetir dobraria a espera sem
chance de sucesso).

**Registro.** Código: `verify-player.ts:10-31,140-183`.

### D4. `FIDE_PROXY` para contornar o bloqueio de IP de nuvem

**Contexto.** A FIDE não responde (ou deixa a conexão pendurada) para IP de
datacenter, que é o caso da Vercel. Nenhuma biblioteca HTTP resolve: o que
decide é o IP de origem.

**Decisão.** Variável opcional `FIDE_PROXY`, template com `{url}`, desviando
**somente** a consulta da FIDE. Sem a variável, a consulta vai direto (é o que
acontece em `localhost`).

**Consequência.** Está configurada em produção e é obrigatória lá; em
`localhost` a consulta vai direto. Os logs usam `urlParaLog`, que remove a query
string, para a chave da API do proxy não ir para o log. **A chave do Worker foi
perdida** — não há como rotacioná-la nem republicar o Worker sem recriá-lo
([`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k5-fide_proxy-existe-em-produção-mas-a-chave-do-worker-foi-perdida)).

**Registro.** Código: `verify-player.ts:60-96`.

### D5. Busca da FIDE como caminho principal, perfil como alternativa

**Contexto.** A página `index.phtml?search=` é só uma casca preenchida por AJAX;
o perfil é 80× mais pesado (~136 KB) e cai com frequência.

**Decisão.** `incl_search_l.php?search=<id>&simple=1` (~1,7 KB) primeiro, com o
cabeçalho `X-Requested-With: XMLHttpRequest` (sem ele: HTTP 200 com corpo
vazio). O perfil só entra quando a busca ficou `unavailable`, e traz de bônus o
gênero.

**Consequência.** A busca não informa gênero; o código infere pelo título
feminino (`wgm`/`wim`/`wfm`/`wcm`) ou deixa `null` para o formulário perguntar.

**Registro.** Código: `verify-player.ts:46-58,258-343,504-585`.

### D6. Extração tolerante a mudança de layout

**Decisão.** Seletores CSS alternativos, leitura de coluna por cabeçalho (com
posições fixas como fallback), regex com `(?<!\d)` para não confundir
"10 record(s) found" com "0 record(s) found", e `try/catch` em torno de cada
extração.

**Consequência.** O scraping já sobreviveu a três mudanças de layout (ver
histórico do git: "Refazer pesquisa fide" t2..t5). Quando a página muda de
verdade, o sistema **não quebra**: devolve `unavailable` e registra as primeiras
300 letras do HTML recebido no log — é assim que se descobre se a resposta foi
bloqueio ou captcha.

**Registro.** Código: `verify-player.ts:378-392,404-492,511-585`.

### D7. Trabalho lento fora do caminho da resposta (`after()`)

**Decisão.** E-mails e retentativa de consulta rodam em `after()` do
`next/server`, depois de a resposta chegar ao jogador.

**Consequência.** O jogador não espera o Resend; e-mail com problema não desfaz
a inscrição. `after()` **não** torna a rota dinâmica (documentado em
`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`).

**Registro.** Código: `submit-inscription.ts:413-421`.

### D8. Falha de upload desfaz a inscrição

**Decisão.** Se o comprovante é válido mas o upload falha, a inscrição
recém-criada é apagada. Se o próprio apagar falhar, a mensagem ao usuário muda
("ficou registrada sem comprovante").

**Consequência.** O sistema nunca diz que desfez o que não desfez.

**Registro.** Código: `submit-inscription.ts:302-329`.

---

## E. Modelo de dados e URLs

### E1. Título do torneio é a chave de URL

**Contexto.** Não existe coluna `slug`; criar uma exigiria migration e
backfill.

**Decisão.** `titleToSlug` troca espaço por `~` e percent-encoda o resto;
`slugToTitle` desfaz as duas operações. O slug é derivado, nunca armazenado.

**Consequência.** URL legível, sem coluna nova. Porém **renomear um torneio
quebra todos os links já divulgados** — e `torneio.title` é `@unique`, então dois
títulos iguais são recusados pelo banco.

**Registro.** Código: `lib/torneio-slug.ts:1-19`.

### E2. `params` chegam percent-encoded no Next 16

**Contexto.** O defeito que fazia "3° Edição Amistoso Araranguá" redirecionar
para `/torneios-abertos` era o segmento chegando como
`3%C2%B0~Edi%C3%A7%C3%A3o~...`, e a busca por título não achar nada. Títulos só
com ASCII passavam, o que escondia o problema.

**Decisão.** `slugToTitle` **sempre** decodifica, com `try/catch` para `%`
solto. Nunca contar com o framework para decodificar.

**Consequência.** Toda rota que recebe `[torneio]` precisa passar por
`slugToTitle`. A afirmação "o Next 16 entrega `params` cru" está no código e no
teste, mas **não** foi encontrada nos documentos locais do Next — trate como
convenção do projeto e não remova a decodificação.

**Registro.** Código: `lib/torneio-slug.ts:12-18`; teste:
`tests/torneio-slug.test.ts:5-9`.

### E3. `incricao` sem "s" e nomes de coluna herdados do banco

**Decisão observada.** O modelo e a tabela se chamam `incricao` (grafia
original), e as colunas seguem nomes que vieram da modelagem manual no Supabase
(`date_inscri`, `inscri_closed_by_arbiter`, `time-digital` mapeado para
`time_digital`).

**Consequência.** Renomear exige migration + atualização do Prisma + de todos os
usos. A coluna `"time-digital"` tem **hífen no banco** e é mapeada por `@map`.
Não é cosmético: `grep` por `id_torneio` encontra tudo, `grep` por
`idTorneio` não encontra nada.

**Registro.** `prisma/schema.prisma:47-90`.

---

## F. Dívidas que ainda não têm decisão registrada

Itens em que o código tomou uma direção, mas ninguém registrou o motivo. Se você
trabalhar em algum deles, **decida e documente**.

| Item | Situação | Pergunta em aberto |
| --- | --- | --- |
| `/torneios-abertos` exige login | `proxy.ts:53-57` exige sessão, mas o menu oferece o link a visitantes | a lista deveria ser pública? |
| `FIDE_PROXY` em produção sem dono da chave | a variável está configurada na Vercel e funciona, mas o token do Worker foi perdido | recriar o Worker com token novo? ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k5-fide_proxy-existe-em-produção-mas-a-chave-do-worker-foi-perdida) |
| Dois cálculos de categoria | `select-category.ts` (cliente) e `search-cat.ts` (servidor) | unificar em um módulo puro, como já foi feito com `lib/regras-inscricao.ts`? |
| Tailwind configurado e não usado | `@import "tailwindcss"` em `globals.css:73` | remover a dependência ou migrar de verdade? |
| `imask` declarado e não usado | `package.json` | remover? |
| `components/ui/switch` completo e não usado | sem coluna de "ativo" no schema | abandonado ou pendente? |
| Migrations não refletem o schema | só `usuario` está em `prisma/migrations` | gerar baseline a partir do banco? ver [`DATABASE.md`](./DATABASE.md) |
| Suíte de testes não executava | faltava `vitest.config.ts` | resolvido: 276 unitários + 50 de integração — ver [`TESTING.md`](./TESTING.md) |
| Aceite dos termos não é persistido | a caixa é obrigatória, mas não há coluna com data/versão; a prova é o e-mail do jogador | criar `incricao.aceite_em`/`aceite_versao` (exige autorização para alterar o schema)? |
