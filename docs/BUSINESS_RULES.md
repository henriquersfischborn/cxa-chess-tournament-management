# Regras de negócio

> O comportamento do sistema que não é óbvio pelo código. Cada regra indica
> **onde vive** e **quem mais depende dela**. Antes de mudar qualquer regra,
> leia a seção correspondente de [`API.md`](./API.md) e [`TESTING.md`](./TESTING.md).

## 0. Mapa das regras

```mermaid
flowchart TD
    R1["R1. Quem pode se inscrever"] --> R2["R2. Prazo e encerramento"]
    R2 --> R3["R3. Categoria e divisão"]
    R3 --> R4["R4. Duplicidade"]
    R4 --> R5["R5. Dados oficiais FIDE/CBX"]
    R5 --> R6["R6. Rating por classe de tempo"]
    R6 --> R7["R7. Comprovante"]
    R7 --> R8["R8. Status e confirmação"]
    R8 --> R9["R9. Cancelamento"]
    R8 --> R10["R10. Exportação Swiss Manager"]
```

---

## R1. Quem pode se inscrever

**Regra.** É preciso **estar autenticado**. Qualquer usuário logado pode se
inscrever — não existe restrição por `socio`, por idade, por clube ou por
filiação à CBX.

**Onde.** `app/torneios-abertos/[torneio]/form/submit-inscription.ts:189-193`
(`auth()` + checagem de e-mail na sessão); `proxy.ts:53-57` (redireciona
anônimo para `/entrar?urlBack=…`).

**Detalhe importante.** O vínculo da inscrição é com a **conta**, não com a
pessoa. Uma mesma conta pode inscrever **vários jogadores**, inclusive no mesmo
torneio (ver R4). Não existe entidade "jogador" no banco: os dados do jogador
ficam na própria linha de `incricao` (`name`, `data_nasc`, `genre`, `id_fide`…).

---

## R2. Prazo e encerramento das inscrições

**Regra.** A inscrição nova é recusada quando, **e somente quando**:

1. `torneio.inscri_closed_by_arbiter = true`, ou
2. `torneio.date_inscri` já passou.

**Onde.** [`lib/regras-inscricao.ts:194-207`](../lib/regras-inscricao.ts)
(`validarTorneioAberto`), chamada por `submit-inscription.ts:168-170`.

**Onde a checagem acontece — e onde NÃO acontece.**

| Camada | Verifica prazo/encerramento? |
| --- | --- |
| `/torneios-abertos` (lista) | **sim** — só lista `inscri_closed_by_arbiter != true` e `date_inscri > agora` (`page.tsx:33-40`) |
| `/torneios-abertos/<slug>` (detalhe) | **não** — o formulário é sempre renderizado. `redirectTournment` só resolve o torneio pelo slug |
| `submitInscription` (servidor) | **sim** — `validarTorneioAberto` |

Ou seja: o filtro da lista é de **descoberta**; a barreira real é a validação de
servidor. Quem abre a URL direta de um torneio encerrado vê o formulário inteiro
e só descobre o encerramento ao enviar. O comentário em
`submit-inscription.ts:165-167` afirma que "a tela esconde o formulário quando o
prazo venceu" — **o código atual não faz isso**; a frase descreve a intenção, não
o comportamento. Ver
[`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k31-o-formulário-aparece-para-torneio-encerrado).

O comentário que justifica a validação dupla no código:

> "A tela esconde o formulário quando o prazo venceu ou o árbitro encerrou, mas
> esta action é um POST público: sem a checagem aqui, dá para inscrever em
> torneio encerrado mandando o formulário na mão."
> — `submit-inscription.ts:165-167`

A conclusão vale, mas a premissa não está implementada. Como a tela **não**
protege, a validação de servidor é a **única** barreira — nunca a remova.

**Exceção deliberada e crítica:** a regra **não** se aplica à **edição** de uma
inscrição existente. O jogador continua podendo corrigir os próprios dados
depois do prazo:

> "Usado **apenas** no cadastro de inscrição nova. A edição de uma inscrição
> existente não é bloqueada pelo prazo."
> — `lib/regras-inscricao.ts:190-193`

Ao mexer nisso, verifique o outro fluxo (`minhas-inscricoes/.../editar-informacoes/form/action.ts`)
para não quebrar essa distinção.

**Visibilidade do torneio.** Um torneio aparece como "aberto" quando
`inscri_closed_by_arbiter != true` **e** `date_inscri > agora`
(`app/page.tsx:36-43`). O encerramento manual é feito em
`app/gerenciamento/torneios/editOpenInscri.ts`.

---

## R3. Escolha de categoria e divisão

Esta é a regra mais ramificada do sistema e existe em **três implementações**
que precisam concordar.

### R3.1 Categoria pela data de nascimento

**Regra (cascata), aplicada somente entre as categorias elegíveis por gênero:**

1. a categoria cuja faixa `min_y ≤ ano ≤ max_y` cobre o ano de nascimento do
   jogador;
2. senão, a **mais próxima abaixo** (maior `max_y` menor que o ano);
3. senão, a **mais próxima acima** (menor `min_y` maior que o ano).

**Desempate dentro da faixa:** o formulário de inscrição escolhe a **de
intervalo mais estreito** (`max_y - min_y`), para uma categoria de idade vencer
a absoluta que aceita todos os anos (`select-category.ts:41-43`). A edição usa a
ordem devolvida pelo banco (`search-cat.ts:21-31`). **Os dois resultados podem
divergir** — por isso a validação de servidor aceita qualquer categoria que
satisfaça a propriedade, e não um uuid específico:

> "Os dois divergem apenas no desempate **dentro** da faixa […]. Por isso a
> validação aqui é por propriedade e não por igualdade de uuid."
> — `lib/regras-inscricao.ts:12-16`

**Onde.**

| Implementação | Arquivo | Executa em |
| --- | --- | --- |
| Sugestão na inscrição nova | [`form/select-category.ts`](../app/torneios-abertos/[torneio]/form/select-category.ts) | cliente |
| Sugestão na edição | [`form/search-cat.ts`](../app/minhas-inscricoes/[inscricao]/editar-informacoes/form/search-cat.ts) | servidor (consulta o banco) |
| **Validação (autoritativa)** | [`lib/regras-inscricao.ts:76-147`](../lib/regras-inscricao.ts) (`validarCategoria`) | servidor, nos dois fluxos |

`validarCategoria` também recusa:

- categoria que não pertence ao torneio;
- ano de nascimento fora de `1900 ≤ ano ≤ ano atual`;
- categoria cuja divisão padrão não existe (torneio mal configurado);
- categoria cuja divisão não aceita o gênero do jogador.

**Se você mudar a cascata, mude as três.** Há teste por propriedade em
`tests/regras-inscricao.test.ts`; a suíte não roda hoje (ver
[`TESTING.md`](./TESTING.md)).

### R3.2 Gênero

**No formulário:** `'masc' | 'fem'` (`form/types.ts:1`).
**Na divisão:** `'masculino' | 'feminino' | 'ambos'` (enum `genero`).
**No banco:** `incricao.genre` é **booleano** — `true` = masculino
(`submit-inscription.ts:292`). A tradução entre os dois mundos é
`lib/regras-inscricao.ts:38-50` (`GENERO_DA_DIVISAO`, `divisaoAceitaGenero`).

Uma divisão `ambos` aceita os dois gêneros. `divisaoAceitaGenero` é a única
função que deve decidir isso.

### R3.3 Divisão

**Regra.** Só duas divisões são legítimas para uma inscrição:

1. a **divisão padrão da categoria** (`categoria.default_division`), ou
2. a **divisão absoluta do torneio** (a única com `divisoes.isAbsolute = true`).

E, em qualquer dos casos, a divisão precisa aceitar o gênero do jogador.

**Onde.** [`lib/regras-inscricao.ts:155-185`](../lib/regras-inscricao.ts)
(`validarDivisao`). No formulário, a escolha aparece apenas quando **as duas**
existem (`select-category.ts:57-64`); o envio manda o **nome** da divisão
escolhida e o servidor resolve pelo nome da absoluta
(`submit-inscription.ts:243-259`).

**Consequência.** Se o torneio não tem divisão absoluta, o campo não aparece e a
inscrição usa a divisão padrão da categoria.

### R3.4 Categorias e divisões administrativas

- Categorias têm faixa de anos que **não pode se sobrepor** — validado em
  [`form/categories/verifydates.ts`](../app/gerenciamento/torneios/adicionar-torneio/form/categories/verifydates.ts),
  que valida a **última categoria adicionada** contra as anteriores e devolve a
  lista reordenada.
- O formulário gera categorias `Sub N` para `N` de 4 a 18, usa
  `MIN_YEAR = 1900` e, para a divisão absoluta, `ABSOLUTE_VALUE = 19`
  (`catArea.tsx:58-69`, `:283-287`).
- `verifydates.ts` existe em **duas cópias** (`adicionar-torneio/.../categories/`
  e `[torneio]/editar/.../categories/`) — corrija nas duas.

---

## R4. Duplicidade de inscrição

**Regra.** O mesmo **jogador** não pode ter duas inscrições no mesmo torneio.
"Mesmo jogador" é definido **exclusivamente** por `id_fide` **ou** `id_cbx`.
Nunca por nome, nunca por conta.

**Onde.** [`lib/inscricao-duplicada.ts`](../lib/inscricao-duplicada.ts)
(`buscarInscricaoDuplicada`), usada em `submit-inscription.ts:179-187`.

**Corolários, todos deliberados:**

| Caso | Comportamento | Por quê |
| --- | --- | --- |
| Mesma conta inscreve dois jogadores diferentes | **permitido** | a conta não identifica a pessoa |
| Mesmo jogador, IDs diferentes no FIDE e no CBX | **bloqueado** | a busca é `OR id_fide OR id_cbx` |
| Jogador **sem nenhum** dos dois IDs | **nunca bloqueado** | comparar por nome barraria homônimos e erraria em grafias |
| Edição de uma inscrição | não compara consigo mesma | parâmetro `ignorarUuid` |
| Duas requisições simultâneas do mesmo jogador | **podem passar as duas** | não há `@@unique` no banco |

A última linha é o risco residual conhecido e aceito. O comentário em
`lib/inscricao-duplicada.ts:12-15` registra a decisão do dono do projeto: a
chave única não pode ser `[id_usuario, id_torneio]` porque a conta pode ter
várias inscrições.

**Efeito na UI.** A action devolve `{ status: 'duplicate' }` e o formulário
mostra uma mensagem específica, não um erro genérico.

---

## R5. Dados oficiais da FIDE e da CBX

### R5.1 Prioridade das fontes

| Campo da inscrição | Fonte |
| --- | --- |
| `name` | **FIDE**, se a consulta retornou; senão o nome digitado |
| `federation` | FIDE |
| `titulo` | FIDE (abreviado, minúsculo) |
| `rtg_fide` | FIDE, no rating da classe de tempo do torneio |
| `rtg_cbx` | CBX, no rating da classe de tempo do torneio |
| `data_nasc`, `city`, `club`, `genre` | **digitados pelo jogador** (nunca vêm dos sites) |
| `id_fide`, `id_cbx` | digitados pelo jogador |

**Onde.** `submit-inscription.ts:195-300`.

### R5.2 O cliente não é fonte de verdade

Os dados oficiais **não** são aceitos do JSON que o navegador envia
(`playerFide`/`playerCbx`). O servidor reconsulta a partir dos IDs:

> "T16: os dados oficiais NÃO vêm do JSON que o navegador envia. Nome, federação,
> título e ratings são buscados aqui, direto na FIDE e na CBX, a partir dos IDs
> informados — é esta consulta que grava `rtg_fide` e `rtg_cbx`."
> — `submit-inscription.ts:195-198`

### R5.3 A consulta nunca bloqueia a inscrição

Os dois sites são consultados **sempre**, em paralelo, com prazo curto
(**3 s** cada, `PRAZO_CONSULTA_NO_ENVIO_MS`). Se um não responder:

- a inscrição é gravada do mesmo jeito;
- o campo daquele site fica vazio (o árbitro completa à mão);
- a consulta é **refeita em segundo plano** com 9 s (`after()`), e o registro é
  atualizado se der certo (`submit-inscription.ts:365-411`).

Nenhuma função de `verify-player.ts` lança: falha de rede, timeout, HTML
inesperado e página de bloqueio viram `{ status: 'unavailable', motivo }`.

### R5.4 Três estados, não dois

```ts
type LookupResult =
  | { status: 'found'; player: OfficialPlayer }
  | { status: 'not-found' }            // resposta definitiva do site
  | { status: 'unavailable'; motivo? } // não deu para saber
```

A distinção importa: `not-found` é definitivo (o ID não existe), `unavailable`
autoriza nova tentativa depois. Não colapse os dois.

### R5.5 Interpretação dos títulos e do gênero

- A FIDE escreve o título por extenso no perfil e abreviado na busca; o sistema
  guarda **abreviação minúscula** (`gm`, `wim`…), traduzida por
  `lerTitulo` (`verify-player.ts:195-240`).
- A **busca** da FIDE não informa gênero. A única pista é um título feminino
  (`wgm`/`wim`/`wfm`/`wcm`) — sem ele, o gênero vem `null`. O **perfil** traz o
  sexo por extenso (`verify-player.ts:566-574`).
- Gênero `null` **não** é erro: o formulário pergunta ao jogador.
- Federação é normalizada para 3 letras (`BRA`) via `i18n-iso-countries`
  (`verify-player.ts:242-249`).

### R5.6 Prioridade das URLs da FIDE

1. **Busca** `incl_search_l.php?search=<id>&simple=1` — leve (~1,7 KB), exige o
   cabeçalho `X-Requested-With: XMLHttpRequest` (sem ele, 200 com corpo vazio).
2. **Perfil** `profile/<id>` — pesado (~136 KB), só entra quando a busca não
   respondeu de jeito nenhum. Em troca, informa o gênero.

Ver [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md#2-a-consulta-à-fide-falha-em-produção)
para o problema de IP de datacenter e a variável `FIDE_PROXY`.

---

## R6. Rating por classe de tempo

**Regra.** O rating gravado é o **da classe de tempo do torneio**, não o
clássico por padrão.

**Onde.** [`lib/classifyTime.ts`](../lib/classifyTime.ts) +
`submit-inscription.ts:261-268`:

```ts
const timeClass = await classifyTime(
  Number(category.torneio.tempo_torneio_time_digitalTotempo?.time),
  Number(category.torneio.tempo_torneio_time_digitalTotempo?.plus)
)
const ratingOf = (player) => player && timeClass !== 'bullet' ? player.ratings[timeClass] : null
```

**Classificação** (sobre `time + plus`, em minutos):

| Total | Classe | Usa rating |
| --- | --- | --- |
| < 3 | `bullet` | **nenhum** — `ratingOf` devolve `null` |
| < 10 | `blitz` | `ratings.blitz` |
| < 60 | `rapid` | `ratings.rapid` |
| ≥ 60 | `standard` | `ratings.standard` |

**Atenção:** a classificação usa **sempre o tempo digital**
(`tempo_torneio_time_digitalTotempo`), mesmo que o torneio informe tempo
analógico separado. Um torneio com digital 90+0 e analógico 5+0 é classificado
como `standard`.

Existe uma **cópia local** dessa mesma função em `app/page.tsx:69-82` (síncrona,
porque a de `lib/` é `async`). Mudar os limites exige mudar as duas.

---

## R7. Comprovante de pagamento

**Regra.** O comprovante é **opcional** no envio, mas quando enviado precisa ser
**imagem** de até **20 MB**.

**Onde.** [`lib/comprovante.ts`](../lib/comprovante.ts)
(`validarComprovante`), chamada **antes** de gravar
(`submit-inscription.ts:272-279`).

**Regras finas:**

| Item | Regra |
| --- | --- |
| Tipo | aceito se o MIME começa com `image/` **ou** a extensão está na lista permitida (JPG, JPEG, JPE, JFIF, PNG, GIF, WEBP, BMP, HEIC, HEIF, AVIF, TIF, TIFF) |
| Por que o "ou" | alguns aparelhos enviam MIME vazio para fotos; recusar por isso bloquearia inscrição legítima |
| Tamanho | ≤ 20 MB (mesmo teto do `bodySizeLimit` do `next.config.ts`) |
| Validação no cliente | o `<input accept>` só filtra o seletor de arquivos; **não** é validação |

**Falha no upload.** Se o arquivo é válido mas o upload para o Supabase falha:

1. a inscrição recém-criada é **desfeita** (`db.incricao.delete`);
2. se o desfazer der certo → mensagem "sua inscrição não foi concluída";
3. se o desfazer **também** falhar → mensagem diferente, avisando que a
   inscrição ficou registrada **sem** comprovante
   (`submit-inscription.ts:302-329`).

O terceiro caso existe para o sistema não afirmar que desfez o que não desfez.

**Caminho no bucket:** `comprovantes/<id torneio>/<id usuário>/<uuid da inscrição>`,
com `upsert: true` — reenviar substitui o anterior.

---

## R8. Status da inscrição e confirmação

**Regra.** Toda inscrição nasce `Pendente`. Só o árbitro muda o status, e só há
três valores.

**Enum.** `status_inscripition` (`prisma/schema.prisma:127-131`):
`Pendente` (padrão) · `Confirmada` · `Recusada`.

**Fluxo.** A tabela de análise (`analisar-jogadores`) permite confirmar, recusar
e corrigir qualquer campo. A confirmação dispara e-mail ao jogador
(`app/api/email/confirmed-inscription/send.ts`).

**O que o status muda:**

| Status | Efeito |
| --- | --- |
| `Pendente` | inscrição editável pelo jogador; aparece na análise |
| `Confirmada` | e-mail de confirmação; é o único status exportado ao Swiss Manager |
| `Recusada` | permanece no banco para histórico |

> A exportação filtra por status: só `Confirmada` vai para o arquivo
> (`generateTXT.ts:34`). Ver R10 e [`API.md`](./API.md#7-exportação-swiss-manager-txt).

---

## R9. Cancelamento

**Regra.** O jogador **solicita** o cancelamento; o árbitro executa a remoção.
Não há reembolso automático — nem campo de reembolso.

**Onde.** Botão `app/minhas-inscricoes/buttonCancelSolicitation.tsx`, action
`app/minhas-inscricoes/action.ts`, remoção em
`app/gerenciamento/torneios/[torneio]/deletar-jogadores/action.ts`.

Não existe status `Cancelada`: ou a inscrição existe (com um dos três status de
R8), ou foi apagada. Se um dia for preciso manter histórico de cancelamento,
isso é mudança de schema — ver [`DECISIONS.md`](./DECISIONS.md).

---

## R10. Exportação para o Swiss Manager

**Regra.** O arquivo é um `.txt` com separador `;`, primeira linha de cabeçalho,
uma linha por inscrito **confirmado**, datas em `dd.mm.aaaa`.

**Onde.** `app/gerenciamento/torneios/[torneio]/analisar-jogadores/client/generateTXT.ts`
— roda no **cliente**, a partir dos dados já carregados na tela.

Formato e campo a campo em [`API.md`](./API.md#7-exportação-swiss-manager-txt).

**Propriedades que o arquivo precisa manter:**

- ordem das colunas do cabeçalho (linha 25) — o Swiss Manager importa por
  posição;
- só `status === 'Confirmada'` é exportado (linha 34);
- nome em duas colunas (`Sobrenome`, `Nome`) derivadas de `name` no formato
  `"Sobrenome, Nome"`: `split(',')[0]` é o sobrenome (linhas 37, 61-62);
- `Elonac` usa `rtg_cbx` e `FIDE` usa `rtg_fide` — cada um com o seu rating, sem
  depender do outro (linhas 40-41);
- `Sexo` = `'W'` para feminino e vazio para masculino (linha 44);
- `Cat` e `Fonte` vazios de propósito (linhas 45, 50);
- `Pts` a `Clas` zerados (linhas 51-58): o sistema não acompanha rodadas.

---

## R11. Contas e senhas

| Regra | Valor / onde |
| --- | --- |
| Senha mínima | 8 caracteres (`lib/password.ts:8`) |
| Senha máxima | 128 caracteres (`lib/password.ts:9`) |
| Senha só de espaços | recusada |
| Hash da senha | argon2 (`lib/user.ts:20,59`) |
| E-mail único | `usuario.email` é `@unique`; a comparação é **case-insensitive** (`lib/user.ts:34-43`) |
| Cadastro duplicado | bloqueado com "Este e-mail já existe" (`cadastro/form/action.ts:47-52`) |
| Conta criada pelo Google | recebe senha aleatória de 32 bytes, que ninguém conhece; login por senha só volta a funcionar depois de uma recuperação de senha (`lib/user.ts:45-72`) |
| Token de reset | 32 bytes aleatórios; **só o SHA-256 vai para o banco** (`esqueci-minha-senha/form/action.ts:48-49`) |
| Validade do link de reset | 30 minutos (`VALIDADE_MS`, `esqueci-minha-senha/form/action.ts:12`) |
| Uso do token | uma vez só — `$transaction([update senha, deleteMany token])` (`redefinir-senha/form/action.ts:67-75`) |
| Limite de solicitações de reset | 3 por e-mail a cada 10 minutos, por instância (`lib/rate-limit.ts` + `esqueci-minha-senha/form/action.ts:15-16,37-40`) |
| Resposta da solicitação de reset | **sempre a mesma**, exista ou não a conta — evita enumeração de usuários |

---

## R12. Administração de usuários

**Regra.** É preciso ser **administrador** para ver ou alterar papéis. Um
administrador pode promover e rebaixar qualquer conta, inclusive a própria —
**exceto** se for o último administrador.

**Onde.** `app/gerenciamento/usuarios/page.tsx` (`requireAdmin()`),
`app/gerenciamento/usuarios/changeFunction.ts`.

**Regras finas, todas para impedir o clube de ficar sem acesso ao painel:**

| Regra | Comportamento |
| --- | --- |
| Autorização | `requireAdmin()` a cada chamada (a action é endpoint público) |
| Valor desejado vem pronto do cliente | evita que duas abas invertam a função por engano |
| Repetir a função atual | não é erro — a operação é idempotente |
| Rebaixar quando só resta 1 admin | **recusado**: "Este é o último administrador. Promova outro usuário antes de rebaixá-lo." |
| Dois admins se rebaixando ao mesmo tempo | **não é atômico** — risco residual conhecido (pendência T43 registrada no próprio arquivo) |

**Efeito colateral.** Rebaixar uma conta remove o acesso ao painel
imediatamente, porque o banco é reconferido a cada verificação
(`lib/auth-guard.ts:54-67`).

---

## R13. Aceite dos termos de uso e da política de privacidade

**Regra.** A inscrição nova só é registrada com a caixa de aceite marcada no
formulário. Sem ela, o botão de envio nem libera na tela e a action devolve
`{ status: 'error' }` **antes** de consultar o banco.

**Onde.** `app/torneios-abertos/[torneio]/form/inscription-form.tsx` (estado
`acceptedTerms`, que entra em `canSubmit`) e `.../form/submit-inscription.ts`
(checagem de `acceptTerms === 'true'`). A caixa enviada é `name="acceptTerms"`.

**Onde os documentos vivem.** `/termos-de-uso` e `/politica-de-privacidade`
(`app/(legal)/`), páginas públicas ligadas pelo rodapé de todas as telas e pelo
próprio texto da caixa.

**O aceite não é gravado em coluna própria.** Não existe campo no schema para
isso; a cópia datada do aceite é o e-mail "Inscrição solicitada"
(`app/api/email-elements/requested-inscription.tsx`), enviado ao jogador ao fim
do envio. Guardar data e versão dos termos exigiria mudança de schema — ver
[`DECISIONS.md`](./DECISIONS.md#f-dívidas-que-ainda-não-têm-decisão-registrada).

**Escopo.** A edição de uma inscrição existente (`/minhas-inscricoes`) **não**
pede o aceite de novo: o aceite é da inscrição, não de cada alteração.
