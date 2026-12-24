# Fluxos de funcionamento

> Roteiros ponta a ponta, do clique do usuário até o banco e o arquivo. Cada
> passo aponta o arquivo e a função. O detalhe de contrato de cada action está em
> [`API.md`](./API.md); a regra de negócio em [`BUSINESS_RULES.md`](./BUSINESS_RULES.md).

## Índice

| Fluxo | Papel | Arquivo-chave |
| --- | --- | --- |
| [F1 Cadastro e login](#f1-cadastro-e-login) | visitante | `app/(auth)/` |
| [F2 Recuperação de senha](#f2-recuperação-de-senha) | jogador | `app/(auth)/esqueci-minha-senha/` |
| [F3 Inscrição em torneio](#f3-inscrição-em-torneio) | jogador | `app/torneios-abertos/[torneio]/` |
| [F4 Análise e confirmação](#f4-análise-e-confirmação-pelo-árbitro) | árbitro | `.../analisar-jogadores/` |
| [F5 Exportação para o Swiss Manager](#f5-exportação-para-o-swiss-manager) | árbitro | `client/generateTXT.ts` |
| [F6 Edição da própria inscrição](#f6-edição-da-própria-inscrição) | jogador | `.../editar-informacoes/` |
| [F7 Solicitação de cancelamento](#f7-solicitação-de-cancelamento) | jogador | `app/minhas-inscricoes/action.ts` |
| [F8 Criação de torneio](#f8-criação-de-torneio) | árbitro | `adicionar-torneio/` |
| [F9 Edição de torneio e categorias](#f9-edição-de-torneio-e-categorias) | árbitro | `[torneio]/editar/` |
| [F10 Abertura e encerramento das inscrições](#f10-abertura-e-encerramento-das-inscrições) | árbitro | `editOpenInscri.ts` |
| [F11 Exclusão de torneio](#f11-exclusão-de-torneio) | árbitro | `deletar-jogadores/action.ts` |
| [F12 Gestão de administradores](#f12-gestão-de-administradores) | árbitro | `usuarios/changeFunction.ts` |

---

## F1. Cadastro e login

```mermaid
sequenceDiagram
    participant U as Usuário
    participant P as page.tsx (/cadastro)
    participant A as registerAction
    participant DB as usuario
    participant N as Auth.js

    U->>P: preenche e-mail e senha
    P->>A: useActionState → POST
    A->>A: verifyTypes + verifyEmail + campos vazios
    A->>DB: findUserByEmail (case-insensitive)
    alt e-mail já existe
        A-->>U: "Este e-mail já existe"
    else novo
        A->>A: argon2.hash
        A->>DB: usuario.create
        A->>N: signIn('credentials', redirect:false)
        A-->>U: "Sucesso" → redireciona
    end
```

- Página: [`app/(auth)/cadastro/page.tsx`](../app/(auth)/cadastro/page.tsx)
- Formulário: `app/(auth)/cadastro/form/form.tsx`
- Action: `app/(auth)/cadastro/form/action.ts`
- Login existente: `app/(auth)/entrar/form/action.ts` (`loginAction`)
- **Login com Google**: `loginWithGoogle` em `app/(auth)/actions.ts` →
  `signIn('google', { redirectTo })`; o `urlBack` é validado para não virar
  redirect aberto. O botão só aparece se `googleEnabled` (`auth.ts:10-12`).

**Logout.** `Menu` → `logout()` (só `signOut({ redirect: false })`) →
`window.location.replace('/')` no cliente. A navegação completa é obrigatória
para a home vir com CSS (`components/header/menuList.tsx:16-20`).

**Regras:** [`BUSINESS_RULES.md`](./BUSINESS_RULES.md#r11-contas-e-senhas).

---

## F2. Recuperação de senha

```mermaid
sequenceDiagram
    participant U as Usuário
    participant A as sendEmailAction
    participant DB as passwordresettoken
    participant R as Resend
    participant P as resetPasswordAction

    U->>A: /esqueci-minha-senha (e-mail)
    A->>A: verifyEmail + allowAttempt(3/10min)
    A->>DB: upsert(token = SHA-256, expiresat = +30min)
    A->>R: e-mail com o token CRU
    A-->>U: sempre "confira seu e-mail"

    U->>P: /redefinir-senha?token=…&email=…
    P->>DB: findUnique(token = SHA-256)
    alt inexistente ou expirado
        P-->>U: link inválido / expirado
    else válido
        P->>DB: $transaction(update senha, deleteMany token)
        P-->>U: "Sucesso"
    end
```

- Action 1: [`app/(auth)/esqueci-minha-senha/form/action.ts`](../app/(auth)/esqueci-minha-senha/form/action.ts)
- E-mail: `app/api/email/reset-password/send.ts` + template
  `app/api/email-elements/reset-password.tsx`
- Action 2: [`app/(auth)/redefinir-senha/form/action.ts`](../app/(auth)/redefinir-senha/form/action.ts)

**Ponto de atenção:** a resposta é **sempre** a mesma, exista ou não a conta.
Ver [`SECURITY.md`](./SECURITY.md#recuperação-de-senha).

---

## F3. Inscrição em torneio

O fluxo mais longo do sistema. Ele atravessa cliente, duas integrações externas,
banco e Storage.

```mermaid
sequenceDiagram
    participant U as Jogador
    participant L as layout ([torneio])
    participant F as InscriptionForm (client)
    participant V as verify-player
    participant S as submitInscription
    participant DB as incricao
    participant ST as Supabase Storage
    participant E as after()

    U->>L: GET /torneios-abertos/<slug>
    L->>L: redirectTournment(slug) → torneio
    L->>L: lista folders/qrCodes no Storage
    L-->>F: TournamentContext (id, pixKey, qrCodeUrl, categories, divisions)

    U->>F: informa data de nascimento
    F->>F: selectCategory() → categoria sugerida (cliente)

    U->>F: informa ID FIDE / CBX
    F->>V: verifyFideId / verifyCbxId (com teto de 20 s no navegador)
    V-->>F: LookupResult
    F->>F: confirma nome/data com o jogador

    U->>F: escolhe divisão, anexa comprovante, envia
    F->>S: submitInscription
    S->>S: auth() + validarTorneioAberto
    S->>DB: buscarInscricaoDuplicada
    S->>V: FIDE e CBX em paralelo (3 s cada)
    S->>S: validarCategoria + validarDivisao + classifyTime
    S->>S: validarComprovante
    S->>DB: incricao.create (status Pendente)
    S->>ST: upload comprovantes/…
    S->>E: retentativa FIDE/CBX + 2 e-mails
    S-->>U: { status: 'success' }
```

### Passo a passo com arquivos

| # | Passo | Onde |
| --- | --- | --- |
| 1 | Resolver o slug em torneio; se não existir, voltar para a lista | `app/torneios-abertos/[torneio]/redirect.ts` (`slugToTitle`) |
| 2 | Carregar torneio, categorias, divisões, pasta do cartaz, QR Code, chave PIX | `app/torneios-abertos/[torneio]/layout.tsx` |
| 3 | Publicar o `TournamentContext` | `components/TournmentProvider.tsx` |
| 4 | Formulário é renderizado **sem** checar prazo/encerramento (ver K31) | `page.tsx` + `layout.tsx` |
| 5 | Sugerir categoria no cliente | `form/select-category.ts` |
| 6 | Consultar FIDE/CBX com teto de tempo no navegador | `form/utils.ts` (`consultarComPrazo`, 20 s) |
| 7 | Confirmar dados com o jogador | `form/confirmacao-cbx.ts` |
| 8 | Validar tudo e gravar | `form/submit-inscription.ts` |
| 9 | Upload do comprovante; falha desfaz a inscrição | idem, `:104-123,302-329` |
| 10 | E-mails (organizadores + jogador) e retentativa dos ratings | idem, `:365-421` (em `after()`) |

### Caminhos de saída (o que o jogador vê)

| Situação | Retorno |
| --- | --- |
| Sucesso | `{ status: 'success' }` → `router.replace('/minhas-inscricoes')` |
| Já inscrito (mesmo ID) | `{ status: 'duplicate' }` |
| Prazo encerrado / torneio fechado | `error` com o motivo |
| Categoria não corresponde à idade | `error` com o motivo |
| Categoria/divisão não é do gênero | `error` com o motivo |
| Comprovante inválido (PDF, > 20 MB) | `error` com o motivo |
| Upload falhou | `error` **e a inscrição é desfeita** |
| Upload falhou e o desfazer também | `error` avisando que a inscrição ficou sem comprovante |
| Sessão expirou | `error` pedindo para entrar de novo |

**Regras:** [`BUSINESS_RULES.md`](./BUSINESS_RULES.md#r2-prazo-e-encerramento-das-inscrições)
até [R7](./BUSINESS_RULES.md#r7-comprovante-de-pagamento).

---

## F4. Análise e confirmação (pelo árbitro)

```mermaid
sequenceDiagram
    participant A as Árbitro
    participant P as analisar-jogadores/page.tsx
    participant C as client.tsx
    participant H as updateDataBase
    participant DB as incricao
    participant R as Resend

    A->>P: GET /gerenciamento/torneios/<slug>/analisar-jogadores
    P->>P: requireAdmin()
    P->>DB: getplayers / getCategories / getDivisons
    P->>P: Storage: folders, regulamentos, comprovantes por usuário
    P-->>C: players, categories, divisions, comprovantes

    A->>C: edita uma célula
    C->>C: nowInscri ≠ defaultInscri → destaca a linha
    A->>C: salva
    C->>H: defaultInscri + nowInscri (JSON)
    H->>H: requireAdmin + montarDados (CAMPOS_EDITAVEIS)
    H->>H: $transaction: validarVinculos + update por uuid
    H->>H: se mudou status → relê do banco
    H->>R: e-mail Confirmada / Recusada
    H-->>C: { message: 'Alterações salvas' }
```

| # | Passo | Onde |
| --- | --- | --- |
| 1 | Guarda de admin **antes** de qualquer consulta | `page.tsx:16` |
| 2 | Resolver torneio pelo slug | `redirectTournment` |
| 3 | Carregar inscrições (ordenadas por nome), categorias, divisões | `getInformations.ts` (todas com `requireAdmin`) |
| 4 | Descobrir quais comprovantes existem de verdade | `page.tsx:94-115` (`Map` por usuário) |
| 5 | Renderizar tabela editável | `client/client.tsx` |
| 6 | Validar e gravar em transação | `client/updateDataBase.ts` |
| 7 | Enviar e-mail só para quem mudou de status | idem, `:555-568` |

**Detalhes que costumam surpreender:**

- O payload leva **as duas cópias** do estado; a action grava **só o que mudou**.
- `montarDados` é lista de permissão: 14 campos. `uuid`, `id_usuario` e
  `id_torneio` não são editáveis.
- Categoria/divisão de outro torneio é recusada dentro da transação.
- Se qualquer inscrição falhar na validação, **nenhuma** é gravada.
- O e-mail é montado relendo o banco, nunca do payload.

**Regras:** [`BUSINESS_RULES.md`](./BUSINESS_RULES.md#r8-status-da-inscrição-e-confirmação).

---

## F5. Exportação para o Swiss Manager

```mermaid
flowchart LR
    A["Árbitro clica<br/>'Swiss Manager (.txt)'"] --> B["client.tsx<br/>routeGenerateTXT(defaultInscri)"]
    B --> C["generateTXT(players)"]
    C --> D["string com ; e \\n"]
    D --> E["Blob + URL.createObjectURL"]
    E --> F["&lt;a download='Exp.TXT'&gt;"]
    F --> G["Importação manual<br/>no Swiss Manager"]
```

| Passo | Onde |
| --- | --- |
| Clique no botão | `analisar-jogadores/client/client.tsx:185` |
| Geração do conteúdo | `client/generateTXT.ts` |
| Download | `client/client.tsx:19-30` |

**Não é endpoint.** Nada é enviado ao servidor: o texto é montado a partir dos
dados já presentes na tela.

**Só entram os confirmados.** `generateTXT` filtra `status === 'Confirmada'`:
inscrições pendentes e recusadas não vão para o arquivo.

**Atenção:** a fonte é `defaultInscri` (estado carregado do banco). Alterações
não salvas **não** entram no arquivo.

Formato coluna a coluna em [`API.md`](./API.md#7-exportação-swiss-manager-txt).
Defeitos conhecidos: filtro de status desativado (K3) e condição errada no rating
FIDE (K4).

---

## F6. Edição da própria inscrição

```mermaid
sequenceDiagram
    participant U as Jogador
    participant L as layout (editar-informacoes)
    participant A as actionInscriIndividual
    participant DB as incricao
    participant V as verify-player

    U->>L: GET /minhas-inscricoes/<uuid>/editar-informacoes
    L->>L: requireUser() + findFirst({uuid, id_usuario})
    L-->>U: TournamentProvider com a inscrição
    U->>A: envia o formulário
    A->>A: requireUser() + relê a inscrição (posse no where)
    A->>A: categoria é do MESMO torneio? (T15)
    A->>A: buscarInscricaoDuplicada(ignorarUuid)
    A->>V: FIDE e CBX (para rating/nome oficiais)
    A->>A: validarCategoria + validarDivisao
    A->>DB: updateMany({uuid, id_usuario}) + status volta a Pendente
    A->>A: upload opcional do comprovante
    A->>A: sendUpdateInscriptionEmail
    A-->>U: ['Sucesso', '/minhas-inscricoes/']
```

| # | Passo | Onde |
| --- | --- | --- |
| 1 | Carregar a inscrição **do usuário** | `editar-informacoes/layout.tsx` + `redirect.ts` |
| 2 | Sugerir categoria (servidor) | `form/search-cat.ts` |
| 3 | Validar e gravar | `form/action.ts` |

**Diferenças em relação à inscrição nova** (todas intencionais ou dívida):

| Item | Inscrição (F3) | Edição (F6) |
| --- | --- | --- |
| Prazo do torneio | **conferido** | **não conferido** (deliberado) |
| Rating quando o site cai | limpo (fica vazio) | **preserva o valor do banco** |
| Status final | `Pendente` | **volta para `Pendente`** |
| `id_torneio` | definido na criação | **nunca escrito** |
| Cálculo de categoria | cliente | servidor |
| Aviso de site indisponível | exibido | descartado (K20) |
| Regra de ID CBX | 8 dígitos | 4–6 dígitos (K14) |

---

## F7. Solicitação de cancelamento

```mermaid
sequenceDiagram
    participant U as Jogador
    participant B as buttonCancelSolicitation
    participant A as requestCancellation
    participant DB as incricao
    participant R as Resend

    U->>B: confirma (window.confirm)
    B->>A: requestCancellation(uuid)
    A->>A: requireUser()
    A->>DB: findFirst({uuid, id_usuario})  ← posse na consulta
    alt não é sua
        A-->>U: "Inscrição não encontrada."
    else
        A->>A: allowAttempt(3 / 10min)
        A->>R: e-mail aos organizadores do torneio
        A-->>U: { ok: true }
    end
```

- Botão: `app/minhas-inscricoes/buttonCancelSolicitation.tsx`
- Action: [`app/minhas-inscricoes/action.ts`](../app/minhas-inscricoes/action.ts)
- E-mail: `app/api/email/cancel-solicitation/send.ts` (destinatários da tabela
  `emails` do torneio)

**O status não muda.** O cancelamento efetivo é o árbitro que faz, removendo a
inscrição na tabela de análise (F4, botão de excluir). Ver
[`BUSINESS_RULES.md`](./BUSINESS_RULES.md#r9-cancelamento).

---

## F8. Criação de torneio

```mermaid
sequenceDiagram
    participant A as Árbitro
    participant P as page.tsx (adicionar-torneio)
    participant F as form.tsx (client)
    participant S as addTournmentForm
    participant DB as torneio
    participant ST as Supabase Storage

    A->>P: GET /gerenciamento/torneios/adicionar-torneio
    P->>P: requireAdmin() + getTimes()
    P-->>F: lista de ritmos da tabela tempo
    A->>F: preenche torneio, divisões, categorias, e-mails, arquivos
    F->>F: verifyCategorieDates() a cada categoria adicionada
    F->>S: FormData (+ divisions e emails em JSON hidden)
    S->>S: requireAdmin()
    S->>DB: tempo.findFirst (digital e analógico)
    S->>DB: torneio.create
    S->>ST: upload folders/, regulamentos/, qrCodes/
    S->>DB: emails.create (um por e-mail)
    S->>DB: divisoes.create + categoria.create (aninhados)
    S-->>F: { message: 'Sucesso' }
```

| # | Passo | Onde |
| --- | --- | --- |
| 1 | Listar ritmos disponíveis | `adicionar-torneio/getTimes.ts` |
| 2 | Montar divisões/categorias no cliente | `form/categories/catArea.tsx` |
| 3 | Validar sobreposição de faixas | `form/categories/verifydates.ts` |
| 4 | Gravar tudo | `form/action.ts` |

**Dois detalhes de contrato que quebram fácil:**

1. Os dois `InputDate` usam `name="borndate"` e os dois `InputHour` usam
   `name="hour"` **de propósito**. O servidor lê
   `formData.getAll('borndate')[0..1]`, e **a ordem no DOM é o índice**:
   `0` = data/hora do evento, `1` = encerramento das inscrições.
2. O gênero da divisão chega como `'Masculino/Feminino' | 'Masculino' |
   'Feminino'` e vira `ambos | masculino | feminino`.

**Não é transação:** se a criação das categorias falhar no meio, o torneio já
existe, parcial. Ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k201-uploads-de-arquivo-do-torneio-ignoram-o-erro)
para o caso análogo dos uploads.

---

## F9. Edição de torneio e categorias

Este é o fluxo com maior risco de perda de dados, e o código tem comentários
extensos sobre isso.

```mermaid
sequenceDiagram
    participant A as Árbitro
    participant S as addTournmentForm (editar)
    participant TX as $transaction
    participant SC as sincronizarCategorias
    participant DB as torneio

    A->>S: envia formulário (difference = 'true' se mexeu em categorias)
    S->>S: requireAdmin()
    S->>S: parse defaultTournment (id obrigatório)
    S->>S: upload de folder / regulamento / QR (nomeados pelo id)
    S->>TX: abre transação
    alt difference
        TX->>SC: sincronizarCategorias(tx, id, divisões)
        SC->>SC: valida categoria/divisão com inscrição
        alt alguma com inscrição foi removida
            SC-->>TX: { ok: false, motivo }
            TX-->>S: rollback
            S-->>A: message com o motivo
        end
    end
    TX->>DB: torneio.update
    TX->>DB: emails.deleteMany + createMany
    TX-->>S: commit
    S-->>A: { message: 'Sucesso' }
```

**O que a sincronização garante** (`sincronizar-categorias.ts`):

| Garantia | Como |
| --- | --- |
| Inscrições não são apagadas | categoria atualizada **pelo `uuid`** (que é o que `incricao.uuid_cat` referencia) |
| Divisão não é recriada | identificada pelo **nome**, atualizada pelo `id` (que é o que `incricao.id_division` referencia) |
| Nada é apagado sem certeza | validação **antes** de escrever; só apaga o que tem 0 inscrições |
| Recusa é atômica | roda dentro da transação; `ok: false` reverte tudo, inclusive torneio e e-mails |

> **Contexto histórico.** Antes, esta action fazia `deleteMany` nas categorias e
> recriava. Por causa de `incricao.uuid_cat → onDelete: Cascade`, editar
> categorias **apagava todas as inscrições do torneio**. Ver
> [`DECISIONS.md`](./DECISIONS.md) e `sincronizar-categorias.ts:1-27`.

**Limitação conhecida:** renomear categoria/divisão que já tem inscrições é
indistinguível de excluir e criar. A operação é **recusada**.

---

## F10. Abertura e encerramento das inscrições

Fluxo curto, mas com uma regra de negócio importante.

| Ação | Página | Guarda | Efeito |
| --- | --- | --- | --- |
| Encerrar | `gerenciamento/torneios/page.tsx` | `closeInscri` → `requireAdmin()` | `inscri_closed_by_arbiter = true` |
| Abrir | idem | `openInscri` → `requireAdmin()` | `inscri_closed_by_arbiter = false` |

**Regra:** não é possível **reabrir** um torneio cuja `date_inscri` já passou. O
botão avisa:

> "A data de encerramento das inscrições deste torneio já expirou. Para reabrir
> as inscrições, altere a data de encerramento em 'Editar informações'."
> — `buttonsOpenClose.tsx:20-24`

A checagem é **no cliente** (`date_inscri < dateNow`). A action `openInscri` não
a repete — quem chamar o endpoint direto contorna a regra. Depois de qualquer
ação, a tela faz `window.location.reload()`.

---

## F11. Exclusão de torneio

```mermaid
flowchart TD
    A["deletar-jogadores/button.tsx<br/>confirm()"] --> B["deleteTournment(id)"]
    B --> C["requireAdmin()"]
    C --> D["para cada pasta:<br/>regulamentos, qrCodes, folders, comprovantes"]
    D --> E["remove recursivamente<br/>os arquivos do id"]
    E --> F["$transaction"]
    F --> G["incricao.deleteMany({ id_torneio })"]
    F --> H["torneio.delete({ id })"]
```

- Botão: `.../[torneio]/deletar-jogadores/button.tsx`
- Action: `.../[torneio]/deletar-jogadores/action.ts`

Ordem deliberada: **Storage primeiro**, banco depois. As inscrições são apagadas
explicitamente **antes** do torneio, em vez de depender do `cascade`, porque a FK
de `incricao.uuid_cat` está prevista para deixar de ser `Cascade`.

**É irreversível.** O `confirm()` avisa que "todas as informações e todos os
jogadores inscritos serão permanentemente excluídos".

---

## F12. Gestão de administradores

```mermaid
sequenceDiagram
    participant A as Admin
    participant T as usersTable.tsx
    participant C as changeFunction
    participant DB as usuario

    A->>T: clica em promover/rebaixar
    T->>C: changeFunction(email, admin)
    C->>C: requireAdmin()
    C->>DB: findUserByEmail (case-insensitive)
    alt já tem a função
        C-->>T: { ok: true } (idempotente)
    else rebaixando
        C->>DB: count({ admin: true })
        alt é o último
            C-->>T: "Este é o último administrador…"
        end
    end
    C->>DB: usuario.update({ admin })
    C-->>T: { ok: true }
```

- Tela: `app/gerenciamento/usuarios/page.tsx` (`select: { email, admin }` — o hash
  de senha nunca sai)
- Tabela: `app/gerenciamento/usuarios/usersTable.tsx`
- Action: `app/gerenciamento/usuarios/changeFunction.ts`

**Efeito imediato:** a flag `admin` do JWT não é a fonte de verdade, então um
usuário rebaixado perde o acesso na requisição seguinte
([`SECURITY.md`](./SECURITY.md#2-a-fronteira-de-autorização)).

---

## Fluxos de suporte

### Diagnóstico da consulta à FIDE

```
GET /api/diagnostico-fide?id=<ID FIDE>[&cbx=<ID CBX>][&proxy=0]
```

Ver [`API.md`](./API.md#22-get-apidiagnostico-fide).

### Semeando um ambiente de teste

1. `node scripts/seed-times.js` — popula a tabela `tempo` (17 ritmos).
2. `node scripts/seed-tournament.js` — cria `"Torneio Teste"` com divisões e
   categorias coerentes.
3. `node scripts/seed-famous-players.js` — inscreve jogadores de demonstração
   (depende de acesso à FIDE).

Ordem e pré-requisitos em [`DEVELOPMENT.md`](./DEVELOPMENT.md#5-scripts).
