# Problemas conhecidos e dívida técnica

> Defeitos e limitações **verificados** no código. Cada item traz a evidência
> (arquivo e linha), o impacto e o encaminhamento. Para sintomas e diagnóstico,
> ver [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md).
>
> Este documento **não** é uma lista de desejos: itens aqui foram confirmados por
> leitura do código ou por execução. Quando algo é hipótese, está marcado como
> **hipótese**.

## Resumo por severidade

| Severidade | Significado | Itens |
| --- | --- | --- |
| **Crítica** | dado errado sai do sistema, ou a rede de segurança não existe | K2 (K1, K3, K4 e K36 resolvidos) |
| **Alta** | funcionalidade principal falha em produção ou pode causar perda de acesso a dados | K5–K11, K38 |
| **Média** | comportamento incorreto em cenário real, com contorno manual | K12–K20.1, K31, K33–K34, K37 |
| **Baixa** | dívida técnica, código morto, inconsistência cosmética | K21–K30, K35 |

> **Resolvidos:** K1 (configuração do Vitest), K3 e K4 (exportação do Swiss
> Manager), K32 (colunas de nome no TXT), K36 (a suíte de integração apagava o
> `public`), K37 (data e hora do torneio dependiam do fuso do processo) e K38
> (divisão mista gravada como masculina).
> Continuam no documento para registrar o que era e como foi corrigido.

---

## Crítica

### K1. (resolvido) A suíte de testes não executava

**Era.** `npm test` → `Test Files 23 failed (23)`, cada um com
`Error: Cannot find package '@/lib/…'`. Não existia `vitest.config.ts` e o stub
`tests/stubs/server-only.ts` não estava aliado a nada.

**Estado atual.** `vitest.config.ts` existe (alias `@` + stub de `server-only` +
`tests/setup/vitest-env.ts`) e `npm test` roda **276 testes em 25 arquivos,
todos passando**. A camada de integração (`tests/integration/system.test.ts`,
54 casos) roda contra um schema Postgres isolado. Detalhes e comandos em
[`TESTING.md`](./TESTING.md).

**O que a configuração precisa manter.** O alias de `server-only` não é
opcional: o pacote real lança fora da condição `react-server`, que é o ambiente
de teste. E `tests/integration/**` fica excluído do `include` padrão — sem
`CXA_TEST_SCHEMA`, o arquivo de integração apagaria o schema `public`.

### K36. (resolvido em 25/12/2026) A suíte de integração apagava o `public`

**Era.** `CXA_TEST_SCHEMA` só reescrevia a `DATABASE_URL` com
`options=-c search_path=<schema>`. Isso **não isola o Prisma**: o adaptador
qualifica toda query de modelo com um schema explícito
(`PrismaPgOptions.schema`), que vale `public` quando não é informado. Só
`$queryRaw`/`$executeRaw` respeitavam o `search_path` da conexão — daí a
armadilha: `select current_schema()` respondia `cxa_test` e os `deleteMany` de
`limparBanco()` apagavam `"public"."incricao"`.

**Impacto.** Cada `npm run test:integracao` apagava os dados reais: usuários,
torneios, inscrições e o catálogo `tempo`. A execução de 25/12/2026 apagou as
**2 contas de `usuario`** e a linha `1 + 0` de `tempo` que existiam no banco.

**Correção.** `lib/db.ts` passa `{ schema: process.env.CXA_DB_SCHEMA }` ao
adaptador (a variável só existe nos testes); `tests/setup/vitest-env.ts` define
`CXA_DB_SCHEMA` a partir de `CXA_TEST_SCHEMA`; e `limparBanco()` **lança** antes
de apagar qualquer coisa quando `CXA_DB_SCHEMA` não é o schema de teste.

**Como verificar que continua isolado.** Os contadores do Postgres não mentem:

```sql
select schemaname, relname, n_tup_ins, n_tup_del
from pg_stat_user_tables
where relname in ('usuario', 'tempo', 'torneio') and schemaname in ('public', 'cxa_test');
```

Rode a suíte e compare: `cxa_test` tem de crescer, `public` tem de ficar
**igual**. Uma verificação por `select current_schema()` (só a via crua) passaria
mesmo com o defeito presente — foi assim que ele sobreviveu até aqui.


### K2. As migrations não descrevem o banco

**Evidência.** `prisma/migrations/` tem **uma** migration
(`20260129181726_init/migration.sql`, 11 linhas) que cria **apenas** `usuario`.
`schema.prisma` declara 8 modelos e 3 enums.

**Impacto.** Não é possível reconstruir o banco a partir do repositório. Um
ambiente novo exige `db push` (que pode divergir do real) ou acesso ao banco de
produção. Não há histórico de evolução do schema — mudanças foram aplicadas
direto no Supabase.

**Encaminhamento.** Gerar um *baseline* a partir do banco real
(`prisma migrate diff` → migration inicial) e passar a versionar as seguintes.
Exige autorização humana: ver [`AGENT-PROTOCOL.md`](./AGENT-PROTOCOL.md#10-quando-uma-decisão-exige-autorização-humana).

### K3. (resolvido) A exportação do Swiss Manager ignorava o status

**Era.**

```ts
// app/gerenciamento/torneios/[torneio]/analisar-jogadores/client/generateTXT.ts:32
if (players[i].status == 'Confirmada' || true) {
```

O `|| true` tornava a condição sempre verdadeira: o arquivo entregue à arbitragem
levava **todos** os inscritos, pendentes e recusados incluídos.

**Correção.** A comparação passou a decidir sozinha
(`if (players[i].status === 'Confirmada')`, linha 34). Coberto por
`tests/integration/system.test.ts` — "exporta só as inscrições confirmadas"
(nenhum confirmado ⇒ só o cabeçalho; Confirmada entra, Pendente e Recusada não)
e pelo fluxo completo da §9.

### K4. (resolvido) Rating FIDE podia ser exportado como 0 mesmo existindo

**Era.**

```ts
// generateTXT.ts:39
cont += `${players[i].rtg_cbx ? players[i].rtg_fide : 0};` //FIDE
```

A condição testava **`rtg_cbx`**, mas o valor emitido era **`rtg_fide`**: jogador
com rating FIDE e sem rating CBX saía com `0` na coluna FIDE — justamente o dado
que define o emparceiramento.

**Correção.** A condição passou a testar `rtg_fide` (linha 41). Coberto por
"mantém o rating FIDE de quem não tem rating CBX" e pelo fluxo completo, onde a
jogadora com `rtg_cbx` nulo sai com `Elonac;FIDE` = `0;1750`.

---

## Alta

### K5. `FIDE_PROXY` existe em produção, mas a chave do Worker foi perdida

**Situação (confirmada pelo responsável do projeto).** A variável `FIDE_PROXY`
**está configurada na Vercel** e a consulta à FIDE funciona em produção. O que se
perdeu foi a **chave privada/token do Cloudflare Worker** que serve de proxy.

**Evidência no código.** `verify-player.ts:60-96`: a FIDE recusa IP de nuvem, e
`FIDE_PROXY` desvia só a consulta da FIDE. O Worker está em
[`scripts/worker-fide.js`](../scripts/worker-fide.js) e protege-se por um `TOKEN`
(`const TOKEN = 'troque-esta-senha'`) e por um destino fixo
(`ALVO_PERMITIDO = 'ratings.fide.com'`). A variável **não** está no `.env` local —
só na Vercel.

**Impacto operacional.** Enquanto o token for desconhecido:

- **não é possível rotacionar** a credencial do Worker;
- **não é possível republicar** o Worker a partir do código do repositório (o
  `TOKEN` ali é o placeholder `'troque-esta-senha'`);
- quem souber a URL completa (que carrega `token=…`) pode usar o proxy;
- se a Vercel perder a variável ou o Worker for recriado, **a consulta à FIDE
  para de funcionar em produção** e o jogador volta a esperar o prazo inteiro.

**Encaminhamento.**

1. Recriar o Worker com um token novo (passo a passo no cabeçalho de
   `scripts/worker-fide.js`) e atualizar `FIDE_PROXY` na Vercel.
2. Guardar o token num gerenciador de segredos — ele **não** deve ir para o
   repositório.
3. Depois de trocar, validar com
   `GET /api/diagnostico-fide?id=<ID FIDE>` (§ [`API.md`](./API.md#22-get-apidiagnostico-fide)).
4. Criar `.env.example` com o **nome** `FIDE_PROXY` e o formato esperado, sem
   valor.

Enquanto isso, o sistema continua funcionando: a consulta oficial é "best
effort" e nunca bloqueia a inscrição.

### K6. `registerAction` devolve "Sucesso" mesmo quando o login falha

**Evidência.**

```ts
// app/(auth)/cadastro/form/action.ts:85-98
} catch(e: unknown) {
    if (/* CredentialsSignin */) {
        error = true
        message.push('Senha ou usuário incorretos')
    } else { error = true; message.push('Erro desconhecido') }
}

return { message: ['Sucesso'], values: [resData] }
```

O bloco `if (error) return …` está **acima** (L54-60) e não é alcançado depois do
`signIn`. O retorno de sucesso é incondicional.

**Impacto.** Se a conta é criada mas o login automático falha, o usuário vê
"Sucesso" e o formulário redireciona — provavelmente para uma sessão que não
existe. O sintoma visível é "criei a conta e continuei deslogado".

**Encaminhamento.** Mover o retorno de erro para depois do `try/catch` do
`signIn` (ou retornar imediatamente dentro do `catch`). Comportamento esperado:
conta criada + erro de login → mensagem pedindo para entrar manualmente.

### K7. `search-cat.ts` pode estourar `TypeError` antes do próprio guarda

**Evidência.**

```ts
// app/minhas-inscricoes/[inscricao]/editar-informacoes/form/search-cat.ts:62-73
const categorie = cat2.filter(...)[0]            // pode ser undefined
const divisions = await db.divisoes.findMany({
    where: { id_torneio: categorie.id_torneio }  // ← acesso a undefined
})

// só depois:
if (categorie) { ... } else { return { error: true } }
```

**Impacto.** O guarda `if (categorie)` está depois do uso. Quando nenhuma
categoria elegível existe (torneio recém-criado, divisão do gênero sem
categoria), a action lança em vez de devolver erro tratado. Como é
`'use server'`, é um endpoint público: a exceção sobe para o cliente.

**Encaminhamento.** Tratar `categorie === undefined` imediatamente após o
`filter`, antes de qualquer consulta.

### K8. Duplicidade de inscrição não é garantida pelo banco

**Evidência.** `lib/inscricao-duplicada.ts:11-15` documenta a ausência de
`@@unique` e o risco de corrida. Não há índice único equivalente em
`prisma/schema.prisma`.

**Impacto.** Duas requisições simultâneas do mesmo jogador podem criar duas
inscrições. Não há proteção no nível de dados.

**Encaminhamento.** Exigiria índice único parcial (ex.: `(id_torneio, id_fide)`
`WHERE id_fide IS NOT NULL`) — decisão de schema, logo autorização humana. Ver
[`DECISIONS.md`](./DECISIONS.md#c1-duplicidade-por-identidade-do-jogador-sem-restrição-de-banco).

### K9. A proteção do "último administrador" não é atômica

**O que já existe.** `app/gerenciamento/usuarios/changeFunction.ts` **recusa**
rebaixar quando `admin = true` é a função de apenas um usuário:

> "O sistema nunca pode ficar sem administrador: sem isso ninguém mais consegue
> gerenciar torneios nem usuários."

**O que falta.** A contagem (`db.usuario.count`) e o `update` não estão na mesma
transação. Dois administradores que se rebaixem exatamente ao mesmo tempo podem
passar os dois pela checagem e zerar os admins — o próprio arquivo registra isso
como **pendência T43**, sugerindo transação interativa com
`isolationLevel: Serializable` e tratamento de `P2034`.

**Impacto.** Janela de corrida estreita, mas consequência total: o clube fica sem
acesso ao painel e o contorno exige SQL direto
([`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md#11-ninguém-consegue-entrar-no-gerenciamento)).

**Encaminhamento.** Fechar a janela com transação serializável, como o próprio
comentário propõe.

### K10. Comprovantes e regulamentos são públicos por URL

**Evidência.** `lib/supabase.ts` usa a chave `service_role` e as telas usam
`getPublicUrl` (`app/page.tsx:60-63`, `torneios-abertos/[torneio]/layout.tsx`,
`analisar-jogadores/page.tsx`). O bucket se chama `publics`.

**Impacto.** Quem tiver a URL de um comprovante acessa a imagem, incluindo dados
bancários do jogador. Não há autenticação na leitura do arquivo: a única
"proteção" é a URL não ser adivinhável (contém ids sequenciais e `uuid`).

**Encaminhamento.** Considerar *signed URLs* de curta duração para comprovantes e
bucket privado. É mudança de arquitetura de Storage — autorização humana. Ver
[`SECURITY.md`](./SECURITY.md).

### K11. Nenhuma página tinha tratamento de erro — **resolvido em 24/12/2026**

**Evidência (antes).** Não existia `error.tsx`, `global-error.tsx` nem
`loading.tsx` em nenhum segmento de rota.

**Como se manifestou.** Uma exceção em Server Component (K7, banco fora do ar,
variável de ambiente ausente, guarda de autorização) mostrava a tela padrão do
Next, sem identidade visual e sem caminho de volta. Foi o que apareceu em
`/gerenciamento/torneios` quando a conta perdeu a coluna `admin`: a guarda
lançou `UnauthorizedError` no render e o painel inteiro virou uma página de erro
em inglês (ver
[TROUBLESHOOTING §11](./TROUBLESHOOTING.md#11-ninguém-consegue-entrar-no-gerenciamento)).

**O que foi feito.**

1. [`app/error.tsx`](../app/error.tsx) — a tela de erro do sistema, no mesmo
   visual do 404, com *tentar de novo* (`reset`) e *voltar para a home*.
2. [`lib/auth-page.ts`](../lib/auth-page.ts) — `requireAdminPage()` e
   `requireUserPage()`: as guardas de página desviam para `/` em vez de deixar a
   exceção subir. O `auth-guard.ts` continua lançando, que é o contrato das
   Server Actions (B3).

**O que continua aberto.** `global-error.tsx` (erro no layout raiz) e
`loading.tsx` em todos os segmentos.

### K38. (resolvido em 25/12/2026) Divisão mista era gravada como masculina

**Evidência.** `adicionar-torneio/form/action.ts:44-50` (`lerGenero`): o gênero
chega do formulário como `"Masculino/Feminino"` (rótulo do primeiro rádio, em
`form.tsx`) e a função testava os prefixos `mascul…`/`femin…` **antes** de
reconhecer a divisão mista. `"Masculino/Feminino".startsWith('mascul')` é `true`,
então a divisão era gravada como `masculino`.

**Impacto.** Toda divisão mista ficava restrita ao gênero masculino: a jogadora
que se inscrevia ouvia "A divisão 'Absoluto' não é do gênero selecionado" e não
conseguia se inscrever — mesmo o formulário oferecendo a divisão para ela.

**Encaminhamento/Estado.** `lerGenero` reconhece `/` (ou `ambos`) antes dos
prefixos. Coberto pela suíte de integração ("cria torneio, divisões,
categorias…", que confere `genre` das divisões no banco, e "recusa categoria de
gênero incompatível").

---

## Média

### K12. O item "Gerenciamento" do menu nunca aparece selecionado

**Evidência.** `components/header/menuList.tsx:38` compara
`pathname == '/gerenciamento'`, mas o link aponta para `/gerenciamento/torneios`.

**Impacto.** Perda de orientação de navegação; nada mais.

**Encaminhamento.** Usar `pathname.startsWith('/gerenciamento')`.

### K13. Dois cálculos de categoria que podem divergir

**Evidência.** `form/select-category.ts` (cliente, desempate por intervalo mais
estreito) vs. `form/search-cat.ts` (servidor, desempate pela ordem do banco).
Reconhecido em `lib/regras-inscricao.ts:12-16`.

**Impacto.** A mesma pessoa pode receber categorias diferentes na inscrição e na
edição. A validação de servidor aceita as duas, então nenhuma é "errada" — mas a
inconsistência aparece para o usuário.

**Encaminhamento.** Extrair o cálculo para um módulo puro (como já foi feito com
`lib/regras-inscricao.ts`) e usar nos dois fluxos.

### K14. Os formulários impõem limites de dígitos que não existem

**Regra correta (confirmada pelo responsável do projeto).** `id_fide` e `id_cbx`
**não têm quantidade fixa de dígitos** — aceitam qualquer número de dígitos.

**O que o código faz:**

| Onde | Regra imposta | Efeito |
| --- | --- | --- |
| `inscription-form.tsx:364,388` | `maxLength={8}` nos dois campos | **impede digitar** um ID com mais de 8 dígitos |
| `individual.tsx` (edição, FIDE) | `if (id.length !== 7 && id.length !== 8) → erro` | rejeita ID com 1–6 ou 9+ dígitos |
| `individual.tsx:161-165` (edição, CBX) | `if (id.length < 4 \|\| id.length > 6) → erro` | rejeita ID com menos de 4 ou mais de 6 dígitos |
| `lib/inscricao-duplicada.ts:30-36` (`idNumerico`) | qualquer inteiro positivo | **correto** |
| `submit-inscription.ts:27-33` (`toInteger`) | qualquer inteiro | **correto** |

**Impacto.** O servidor aceita, o cliente recusa. O jogador com ID FIDE de 9
dígitos não consegue nem digitar; o de 6 dígitos digita, sai do campo, e recebe
"*Insira um ID válido" sem explicação. Na edição, o mesmo jogador pode ter o ID
que cadastrou na inscrição rejeitado.

**Encaminhamento.** Remover a validação de tamanho dos dois fluxos (cliente) e o
`maxLength={8}`; manter apenas "dígitos, não vazio" e deixar a existência ser
confirmada pela consulta oficial ao sair do campo. No servidor, nenhuma mudança é
necessária.

### K15. Raspagem do DOM em componentes React

**Evidência.** `document.getElementById('input-date')` e
`document.querySelectorAll('.radio-genre')` em `selectCategorie.tsx:33,43-47`;
`document.getElementsByName('divisions')[0].value`; `individual.tsx:88-89` lê
`#qr-key`/`#qr-src` que o layout renderiza como `<h1 hidden>`
(`editar-informacoes/layout.tsx:160-162`).

**Impacto.** Qualquer refatoração de markup quebra a lógica **sem erro de tipo e
sem erro em build**. É a armadilha mais cara do projeto.

**Encaminhamento.** Passar esses valores por props/estado. Fazer isso ao tocar
nesses arquivos, não em tarefa separada.

### K16. `window.location.href` executado durante o render

**Evidência.** `individual.tsx:96-100`; em
`adicionar-torneio/form/form.tsx` isso foi **corrigido em 2026-12-25** (a
navegação passou para um `useEffect`).

**Impacto.** Efeito colateral em render pode disparar duas vezes, atrapalhar o
modo estrito do React e navegar no meio da renderização.

O caso de `individual.tsx` tem um segundo defeito na mesma linha: a condição
checa `state.message.includes('Sucesso')` e então acessa `state.message[1]`
sem verificar se ele existe. Uma resposta de sucesso com apenas um elemento em
`message` lança `TypeError` (`undefined.startsWith`) e a tela quebra em vez de
navegar.

**Encaminhamento.** Mover para `useEffect` e guardar o índice
(`const destino = state.message?.[1]; if (destino) …`).

### K17. Corpo da requisição acima de ~4,5 MB falha sem mensagem (confirmado no formulário de torneio)

**Evidência.** `next.config.ts` eleva `serverActions.bodySizeLimit` para `20mb`,
mas esse número **não vale em produção**: a função da Vercel recusa corpo acima
de ~4,5 MB antes de a action rodar, e `proxy.ts` só bufferiza 10 MB
(`experimental.proxyClientMaxBodySize`, ver
`node_modules/next/dist/docs/app/api-reference/config/next-config-js/proxyClientMaxBodySize.md`).
Acima disso o corpo chega truncado ou nem chega.

**Impacto.** Confirmado em 2026-12-25: o envio de "Adicionar torneio" com
arquivos anexados no site publicado não gravou **nenhuma** linha em `torneio` —
a action não chegou a executar. Como o formulário não tratava falha de
transporte, o administrador não recebia explicação (o clique voltava ao normal)
e, quando a action chegava a lançar, a tela era a de `app/error.tsx` — que usa o
mesmo CSS da 404.

**Tratamento aplicado (2026-12-25).** `adicionar-torneio/form/form.tsx` passou a
somar os três arquivos e a bloquear o envio acima de **4 MB** com mensagem, além
de traduzir falha de transporte ("página desatualizada" / "reduza o tamanho dos
arquivos").

**Continua aberto.** O formulário público de inscrição ainda aceita comprovante
de até **20 MB** (`lib/comprovante.ts:36`), então o mesmo limite da Vercel pode
derrubar uma inscrição com foto grande. Decidir o teto real (imagem legível vs.
limite da hospedagem) antes de mudar: é decisão de produto, não de código.

### K18. Rate limit em memória, por instância

**Evidência.** `lib/rate-limit.ts:1-12` e comentário do próprio módulo.

**Impacto.** Em serverless, cada instância tem seu mapa: o limite real é
"3 por instância", não 3 no total. Não protege contra ataque distribuído.

**Encaminhamento.** Documentado como decisão
([`DECISIONS.md`](./DECISIONS.md#b7-rate-limit-em-memória-por-instância)). Se
precisar valer de verdade, migrar para tabela no banco ou cache compartilhado.

### K19. `params` decodificados por convenção não documentada no framework

**Evidência.** `lib/torneio-slug.ts:12-18` afirma que no Next 16 `params` chegam
crus/percent-encoded. A afirmação **não foi encontrada** nos documentos locais do
Next (`dynamic-routes.md` não menciona decodificação).

**Impacto.** Se um upgrade do Next passar a decodificar, `slugToTitle` decodifica
duas vezes e voltam os links quebrados com acento — o mesmo defeito de antes.

**Encaminhamento.** Manter o `try/catch` de `slugToTitle` (ele já absorve `%`
solto) e cobrir com teste o caso `3° Edição Amarguá`. O teste existe
(`tests/torneio-slug.test.ts`), mas não roda (K1).

### K20. As consultas oficiais são endpoints públicos, sem limite

**Evidência.** `verifyFideId` e `verifyCbxId`
(`app/torneios-abertos/[torneio]/form/verify-player.ts`) são `'use server'` e
**não** chamam `requireUser()` nem rate limit. O mesmo vale para `searchCat`
(`editar-informacoes/form/search-cat.ts`) e `getTimes`.

**Impacto.** Qualquer pessoa pode chamar esses endpoints em laço. No caso da
FIDE, isso consome a cota do `FIDE_PROXY` (o Worker da Cloudflare, que tem o seu
próprio token mas não um limite por chamador) e pode degradar a experiência real
de inscrição. Nos demais, o impacto é ler dados públicos.

**Encaminhamento.** Aplicar `allowAttempt` por IP/sessão nas duas consultas
oficiais, ou exigir sessão (a inscrição já exige). É mudança de segurança — ver
[`SECURITY.md`](./SECURITY.md#7-superfícies-de-ataque-conhecidas).

### K20.1. Uploads de arquivo do torneio ignoram o erro

**Evidência.** `app/gerenciamento/torneios/adicionar-torneio/form/action.ts:78`,
`:89`, `:99`:

```ts
const {error} = await supabaseAdmin.storage.from('publics').upload(...)
```

O `error` é desestruturado e **nunca lido**. A action segue e retorna
`{ message: 'Sucesso' }`.

**Impacto.** O administrador vê "Sucesso" mesmo quando o cartaz (`folders/<id>`),
o regulamento (`regulamentos/<id>`) ou o QR Code (`qrCodes/<id>`) não foram
enviados. O sintoma aparece depois, como "o regulamento não abre para ninguém".

**Encaminhamento.** Tratar o erro como em `submit-inscription.ts:302-329`:
mensagem específica dizendo qual arquivo falhou (não precisa desfazer o torneio,
que já é válido).

**Estado (2026-12-25).** Resolvido na **criação**: `adicionar-torneio/form/action.ts`
lê o `error` de cada upload e devolve `{ message: 'Sucesso', warning }`, que a
tela mostra. Continua aberto no **formulário de edição**
(`[torneio]/editar/form/action.ts`), que ainda descarta o erro.

### K37. Data e hora do torneio dependiam do fuso do processo

**Evidência.** `date_event` e `date_inscri` são `timestamptz`, mas a hora
digitada no formulário era montada com `new Date(ano, mes - 1, dia, horas,
minutos)` — em `adicionar-torneio/form/action.ts:39-70` e em
`[torneio]/editar/form/action.ts:98-105`. Essa chamada interpreta a hora no fuso
**do processo**, e a exibição (`toLocaleTimeString('pt-BR')`) também: o servidor
local roda em `America/Sao_Paulo` e a Vercel em UTC.

**Impacto.** A mesma hora digitada era gravada com três horas de diferença
dependendo de onde o código rodava. O sintoma visível: a lista de
`/gerenciamento/torneios` mostrava uma hora que não era a do torneio, e o
formulário de edição (que roda no navegador, em `America/Sao_Paulo`) mostrava
outra para o mesmo torneio. O prazo de inscrição também fechava três horas antes
em servidor UTC, porque era comparado com `new Date()`.

**Encaminhamento/Estado (2026-12-25).** Resolvido: a hora digitada é hora de
parede de Araranguá, gravada sem deslocamento e exibida pela mesma convenção, em
[`lib/data-torneio.ts`](../lib/data-torneio.ts) — `lerDataEHora` (gravação),
`formatarDataDoTorneio`/`formatarHoraDoTorneio` (exibição) e `agoraDoTorneio`
(comparação com o prazo). Regra registrada em
[`DATABASE.md`](./DATABASE.md#8-convenções-ao-mexer-no-banco), item 9.

**O caminho da inscrição também estava afetado.** `validarTorneioAberto`
(`lib/regras-inscricao.ts`) comparava o prazo com `new Date()`, então quem tentava
se inscrever num torneio que fechava às 18:00 recebia "O prazo de inscrições
deste torneio terminou" já a partir das 15:00. O parâmetro `agora` passou a ser
**obrigatório** (sem valor padrão) e a action passa `agoraDoTorneio()`; há
regressão em `tests/prazo-inscricao.test.ts`, com o relógio preso em 18:55 UTC
(15:55 em Araranguá).

**Atenção ao dado antigo.** Linhas gravadas antes da correção carregam a hora
que o processo escreveu na época, que pode não ser a hora real do torneio. Como
agora a tela mostra exatamente o valor guardado, corrigir é digitar a hora certa
em "Editar informações" e salvar.

### K31. O formulário aparece para torneio encerrado

**Evidência.** A rota `/torneios-abertos/[torneio]` sempre renderiza o
formulário: `page.tsx` tem 9 linhas e só faz
`return <InscriptionForm />`. `redirectTournment` apenas resolve o torneio pelo
slug (`redirect.ts:5-50`) — não olha `date_inscri` nem
`inscri_closed_by_arbiter`. O `layout.tsx` também renderiza `{children}` sem
condição.

O filtro de data/estado existe **apenas** na lista
(`app/torneios-abertos/page.tsx:33-40`).

**Impacto.** Quem chega pela URL direta (link antigo, WhatsApp, favorito) de um
torneio já encerrado preenche o formulário inteiro — inclusive consultando FIDE e
CBX — e só descobre que não pode se inscrever ao enviar. O comentário em
`submit-inscription.ts:165-167` afirma o contrário ("a tela esconde o formulário
quando o prazo venceu"), então quem confiar no comentário pode enfraquecer a
validação de servidor.

**Encaminhamento.** Renderizar um aviso em vez do formulário quando
`inscri_closed_by_arbiter` for `true` ou `date_inscri` já passou, no `page.tsx`
ou no `layout.tsx` — **mantendo** `validarTorneioAberto` no servidor. Corrigir
também o comentário enganoso.

### K32. (resolvido) As colunas `Sobrenome` e `Nome` do TXT estavam trocadas

**Era.** No cabeçalho (`generateTXT.ts:25`) as duas últimas colunas são
`…;Clas;Sobrenome;Nome;Atítulo`. No preenchimento:

```ts
cont += `${String(players[i].name.split(',')[1]).trim()};` // Sobrenome
cont += `${String(players[i].name.split(',')[0]).trim()};` // Nome
```

O nome no banco está no formato `"Sobrenome, Nome"` (ver K26), então
`split(',')[0]` é o sobrenome e `split(',')[1]` o nome — o código escrevia o
inverso do que o comentário e o cabeçalho prometiam.

**Correção.** Os índices foram trocados (linhas 61-62), mantendo o cabeçalho como
contrato: ele é o texto que o Swiss Manager lê para saber o que há em cada
posição. [`API.md`](./API.md#7-exportação-swiss-manager-txt) já documentava essa
ordem — era o único lugar onde a intenção estava registrada. Coberto pelo teste
de formato e pelo fluxo completo (`Silva`/`João`, `Souza`/`Ana`).

### K33. `next start` local (e hospedagem fora da Vercel) quebra todo login

**Evidência.** `auth.ts` não define `trustHost`, e nenhuma variável equivalente
(`AUTH_URL`, `AUTH_TRUST_HOST`) está no `.env`/`.env.local`. O Auth.js deriva
essa opção assim (`node_modules/@auth/core/lib/utils/env.js:40`):

```js
config.trustHost ?? (config.trustHost = !!(envObject.AUTH_URL ??
    envObject.AUTH_TRUST_HOST ?? envObject.VERCEL ?? envObject.CF_PAGES ??
    envObject.NODE_ENV !== "production"));
```

Ou seja: em `next dev` (`NODE_ENV=development`) o host é confiado e o login
funciona; em processo de **produção** sem `AUTH_*` e sem `VERCEL`, **não é**.
Verificado: com o build de produção servido por `next start` em localhost, toda
leitura de sessão falha com

```
[auth][error] UntrustedHost: Host must be trusted. URL was: http://localhost:3210/api/auth/session
```

e as rotas protegidas redirecionam como se não houvesse sessão. Com
`AUTH_TRUST_HOST=true` no ambiente, a mesma build devolve `null` em
`/api/auth/session` sem erro.

**Impacto.** Quem roda `npm run build && npm start` para conferir uma alteração
não consegue entrar — e a mensagem que chega na tela é **"Erro desconhecido"**,
porque `loginAction` cai no `catch` genérico (`action.ts:49-56`). O sintoma
parece defeito de senha. O mesmo vale para qualquer deploy fora da Vercel (VPS,
Docker, outro PaaS): a sessão nunca é criada.

**Encaminhamento.** Definir `AUTH_TRUST_HOST=true` no ambiente de produção —
ou, se o host é sempre o mesmo, `AUTH_URL` com a URL pública — e documentar isso
em [`DEPLOYMENT.md`](./DEPLOYMENT.md). **Não** use `trustHost: true` fixo no
`auth.ts` sem `AUTH_URL`: isso aceita qualquer cabeçalho `Host`.

### K34. Redirecionamento aberto pelo `urlBack` no cliente

**Evidência.** O servidor valida o `urlBack` antes de redirecionar
(`app/(auth)/actions.ts:13`):

```ts
const redirectTo = urlBack.startsWith('/') && !urlBack.startsWith('//') ? urlBack : '/'
```

O cliente, não (`app/(auth)/entrar/form/form.tsx:30-45`):

```ts
const urlBack = params.get('urlBack')
// …
if (urlBack) {
    window.location.href = urlBack
} else {
    window.location.href = '/'
}
```

`params` vem da URL, não do `FormData`. Um link como
`/entrar?urlBack=//exemplo-invasor.com` leva a pessoa, **depois de um login bem
sucedido**, para o domínio do link.

**Impacto.** Redirecionamento aberto: o endereço começa no domínio do clube e
termina em outro, o que serve de miolo para página de phishing ("entre de novo
para continuar") logo após o login. Não expõe sessão nem senha, porque o cookie
é do domínio do clube.

**Encaminhamento.** Reutilizar no cliente a mesma regra do servidor
(`startsWith('/') && !startsWith('//')`), de preferência exportada de um único
lugar para as duas cópias não divergirem. `/entrar?urlBack=…` também deveria ser
o único caminho — hoje o `proxy.ts:55` monta exatamente esse formato.

---

## Baixa (dívida técnica)

### K21. `npm run lint` falha

61 erros e 102 avisos. Duas famílias: `require()` em `scripts/*.js` (19 erros) e
variáveis/imports mortos nos três formulários de
`editar-informacoes/form/` (19 erros). Distribuição completa em
[`CONVENTIONS.md`](./CONVENTIONS.md#11-qualidade-automática).

**Encaminhamento.** Excluir `scripts/**` do lint (são utilitários CommonJS) e
limpar os três arquivos. Não adicione erro novo enquanto isso não for feito.

### K22. Código morto

| Item | Evidência |
| --- | --- |
| `components/ui/switch/` completo | só em blocos comentados de `torneios/page.tsx:132-140,214-222` |
| `imask` declarado | não importado em nenhum arquivo |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `ACCESS_TOKEN`, `DIRECT_URL` no `.env` | não lidos pelo código |
| `import { error } from "console"` | `editar-informacoes/form/fields.tsx:8` |
| `import { isAbsolute } from "path"` | `catArea.tsx:5` (shadowed na L63) |
| `<input name='' hidden …>` | `editar/form/form.tsx` (final do arquivo) |
| bloco quase inteiro comentado | `analisar-jogadores/getInformations.ts` (mantido como histórico) |

### K23. `export const dynamic` em Client Component

**Evidência.** `editar-informacoes/form/selectCategorie.tsx:2`.

**Impacto.** Route segment config só é lida em `page`/`layout`/`route`. Aqui é
**inerte** — não causa erro, mas não faz nada e sugere um controle que não existe.

### K24. Consultas N+1 no Storage

**Evidência.** `app/page.tsx:52-67` e `gerenciamento/torneios/page.tsx:58-73`
chamam `storage.list('folders')` **dentro** do laço de torneios.

**Impacto.** Uma requisição ao Supabase por torneio por carregamento de página.
O padrão correto já existe em `app/torneios-abertos/page.tsx:45-46`.

### K25. Cópias quase literais de arquivos

| Par | Risco |
| --- | --- |
| `adicionar-torneio/form/form.tsx` ↔ `[torneio]/editar/form/form.tsx` (568 / 601 linhas) | corrigir em um e esquecer o outro |
| `catArea.tsx` (duas versões, uma com `normalizarGenero`) | idem |
| `verifydates.ts` (duas cópias idênticas) | idem |
| `redirect.ts` (duas versões, com conteúdos diferentes) | idem |
| `classifyTime` em `lib/` e em `app/page.tsx:69-82` | mudar os limites em um lugar só |
| `esqueci-minha-senha/unique.css` ≡ `redefinir-senha/unique.css` | idem |

### K26. Nome do torneio assume o formato `"Sobrenome, Nome"`

**Evidência.** `generateTXT.ts:35,57-58` faz `name.split(',')[1]` e
`name.split(',')[0]`.

**Impacto.** Se o nome vier da FIDE como `"Silva, João"`, funciona. Se vier sem
vírgula (nome digitado à mão, ou consulta indisponível), as colunas saem
`undefined`.

**Encaminhamento.** Tratar o caso sem vírgula (usar o nome inteiro na coluna
`Nome Completo` e derivar sobrenome de forma defensiva). Ao mexer aqui, veja
também K32: as linhas 57-58 escrevem as colunas `Sobrenome`/`Nome` invertidas.

### K27. Logs de depuração em produção

**Evidência.** `app/page.tsx:108` (`console.log(folders)`), `search-cat.ts:9,68`,
`generateTXT.ts:23`, `verifydates.ts:73-74`, `cadastro/form/action.ts:27`.

**Impacto.** Ruído no log da Vercel, que é justamente onde se procura o
`[consulta-oficial]` quando algo falha.

### K28. Dívidas de acessibilidade

Labels com `htmlFor` órfão, radios de gênero sem `<label>`, `id="input-date"`
repetido por linha da tabela, `alt` genéricos, `<th>` sem `scope`, `height='auto'`
como atributo HTML em `not-found.tsx`. Detalhamento em
[`FRONTEND.md`](./FRONTEND.md#dívidas-de-acessibilidade).

### K29. CSS duplicado e ids globais colidindo em potencial

`#img` e `#p-content` definidos em `app/unique.css` e em
`app/(auth)/entrar/unique.css`. Não colidem hoje apenas porque as rotas não
compartilham a carga de CSS.

### K30. Funcionalidades citadas e ausentes

| Item | Evidência | Situação |
| --- | --- | --- |
| Reembolso (RF05 do artigo) | nenhum campo ou fluxo | **não implementado** |
| `/gerenciamento/tempos` | menu comentado `gerenciamento/menu.tsx:15-17` | rota inexistente |
| `/historico-de-eventos`, `/nossa-historia` | links comentados | rota inexistente; conteúdo na home |
| Estado "ativo" do torneio | `components/ui/switch` + blocos comentados | sem coluna no schema |
| `.env.example` | não existe | onboarding depende de conhecimento oral |

### K35. A senha volta preenchida no formulário depois de um login que falhou

**Evidência.** `loginAction` devolve os campos recebidos em `values`
(`app/(auth)/entrar/form/action.ts:59-64`), e o formulário usa isso como valor
inicial (`form.tsx:98`):

```tsx
<input id="password" type="password" … defaultValue={state.values && state.values[0] ? state.values[0].password : ''}/>
```

O `input` é `type="password"`, então a senha aparece como bolinhas — mas o valor
em texto claro vai no payload da resposta do Server Action e no atributo `value`
do HTML.

**Impacto.** A senha em claro trafega de volta ao navegador e fica no DOM/HTML
da página, onde extensão de terceiro, "salvar página" ou uma captura da aba de
inspeção a expõem. Também atrapalha o gerenciador de senhas, que passa a
oferecer de novo a senha antiga.

**Encaminhamento.** Não devolver `password` em `values` — devolver só o e-mail e
deixar o campo de senha vazio.

---

## Itens que **não** são bugs

Registrados aqui para evitar "correções" indevidas.

| Comportamento | Por que está certo |
| --- | --- |
| Jogador capacitado sem ID FIDE/CBX não é bloqueado na duplicidade | comparar por nome barraria homônimos — [`DECISIONS.md`](./DECISIONS.md#c1-duplicidade-por-identidade-do-jogador-sem-restrição-de-banco) |
| Inscrição não é bloqueada quando FIDE/CBX caem | o sistema é "best effort"; o árbitro completa |
| Edição funciona depois do prazo de inscrição | decisão deliberada — [`BUSINESS_RULES.md`](./BUSINESS_RULES.md#r2-prazo-e-encerramento-das-inscrições) |
| Todas as rotas são dinâmicas | o layout raiz lê a sessão |
| A edição **não** mostra o aviso de "FIDE indisponível", enquanto a inscrição mostra | decidido no código: "o jogador não tem o que fazer com isso, e a conferência segue pela CBX" (`individual.tsx:252-259`). O formulário apenas não é travado |
| `app/not-found-page.css` tem nome estranho | `not-found.css` colide com chunk do Turbopack e perde as regras |
| `--ligthblue` com erro de grafia | é o nome real; renomear quebra os usos |
| `.env` não está no git | está no `.gitignore` (regra `.env*`) |
| `generated/prisma/` não aparece em `git status` | é ignorado e gerado no `postinstall` |
