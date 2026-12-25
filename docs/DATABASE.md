# Banco de dados

> PostgreSQL no Supabase, acessado por Prisma 7 (`@prisma/adapter-pg`). O schema
> declarado está em [`prisma/schema.prisma`](../prisma/schema.prisma) — **é a
> fonte de verdade**, porque as migrations não descrevem o banco (§4).

## 1. Visão geral

8 modelos, 3 enums. Nomes herdados da modelagem manual no Supabase: `snake_case`,
`incricao` **sem o "s"** de "inscrição", `date_inscri`, `inscri_closed_by_arbiter`.

```mermaid
erDiagram
    usuario ||--o{ incricao : "id_usuario"
    usuario ||--o| passwordresettoken : "createdby"
    torneio ||--o{ categoria : "id_torneio"
    torneio ||--o{ divisoes : "id_torneio"
    torneio ||--o{ incricao : "id_torneio"
    torneio ||--o{ emails : "id_torneio"
    torneio }o--o| tempo : "time_digital"
    torneio }o--o| tempo : "time_analog"
    divisoes ||--o{ categoria : "default_division"
    divisoes ||--o{ incricao : "id_division"
    categoria ||--o{ incricao : "uuid_cat"
```

## 2. Modelos

### `usuario` — conta de acesso

| Coluna | Tipo | Regra | Observação |
| --- | --- | --- | --- |
| `id` | `SERIAL` | PK | |
| `email` | `TEXT` | `NOT NULL`, **único** (`usuario_email_key`) | comparado **case-insensitive** no código (`lib/user.ts:34-43`) |
| `password` | `TEXT` | `NOT NULL` | hash **argon2**; nunca deve sair em `select` |
| `admin` | `BOOLEAN` | default `false` | árbitro / administrador |
| `socio` | `BOOLEAN` | default `false` | **não usado por nenhuma regra ou tela** — reservado |

Contas criadas pelo Google recebem senha aleatória de 32 bytes
(`lib/user.ts:45-72`).

### `passwordresettoken` — token de recuperação de senha

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `SERIAL` | PK (índice `token_pkey`) |
| `token` | `TEXT` | **único** (`token_token_key`) — guarda o **SHA-256**, nunca o token cru |
| `createdby` | `INTEGER` | **único** (`@unique`) — **uma linha por usuário** |
| `createdat` | `TIMESTAMPTZ(6)` | default `now()` |
| `expiresat` | `TIMESTAMPTZ(6)` | `now() + 30 min` no código |

FK `token_createdby_fkey` → `usuario.id`, **`ON DELETE NO ACTION`**: não dá para
apagar um usuário que tenha token pendente. `createdby` ser único é o que faz o
`upsert` de "esqueci minha senha" substituir o token anterior.

### `torneio`

| Coluna | Tipo | Regra | Observação |
| --- | --- | --- | --- |
| `id` | `BIGSERIAL` | PK | usado como **nome do arquivo** no Storage |
| `title` | `TEXT` | **único** (`torneio_name_key`) | é a **chave da URL** (via slug) |
| `time_analog` | `BIGINT` | FK → `tempo.id`, `NO ACTION` | |
| `time_digital` | `BIGINT` | FK → `tempo.id`, `NO ACTION`, coluna real **`"time-digital"`** (com hífen) | é este que define a classe de tempo |
| `local` | `TEXT` | `NOT NULL` | |
| `local_link` | `TEXT` | opcional | link de mapa |
| `date_event` | `TIMESTAMPTZ(6)` | `NOT NULL` | data/hora do evento |
| `date_inscri` | `TIMESTAMPTZ(6)` | `NOT NULL` | **encerramento das inscrições** |
| `chave_pix` | `TEXT` | opcional | exibida ao jogador |
| `link_chessresults` | `TEXT` | opcional | |
| `inscri_closed_by_arbiter` | `BOOLEAN` | default `false` | encerramento manual |

> A coluna `"time-digital"` tem **hífen** no banco. O Prisma mapeia por
> `@map("time-digital")`. Nunca escreva SQL manual sem citar as aspas.

### `tempo` — catálogo de ritmos

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `BIGSERIAL` | PK |
| `time` | `INTEGER` | minutos |
| `plus` | `SMALLINT` | default `0` — incremento em segundos |

O catálogo tem **14 ritmos** (`scripts/seed-times.js` recria esta lista):

`1+0` · `1+2` · `3+0` · `3+2` · `5+0` · `5+3` · `10+0` · `10+3` · `15+0` · `20+0` ·
`30+0` · `60+0` · `60+30` · `120+0`

O formulário de torneio escolhe dois destes: um para o tabuleiro digital e outro
para o analógico. A Server Action resolve o ritmo por `time` + `plus`, não pelo
`id`, então qualquer par da tabela pode ser usado pelo formulário.

### `divisoes`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `BIGSERIAL` | PK |
| `id_torneio` | `BIGINT` | FK → `torneio.id`, **`ON DELETE CASCADE`** |
| `name` | `TEXT` | ex.: "Absoluto", "Masculino", "Feminino" |
| `genre` | `genero` | default `ambos` |
| `isAbsolute` | `BOOLEAN` | default `false` |

`isAbsolute = true` marca a **divisão absoluta** do torneio (no máximo uma, na
prática — o código procura a primeira). Ver
[`BUSINESS_RULES.md`](./BUSINESS_RULES.md#r33-divisão).

### `categoria`

| Coluna | Tipo | Regra | Observação |
| --- | --- | --- | --- |
| `uuid` | `UUID` | **PK**, default `gen_random_uuid()` | referenciado por `incricao.uuid_cat` |
| `id_torneio` | `BIGINT` | FK → `torneio.id`, **CASCADE** | |
| `name` | `VARCHAR` | | |
| `value` | `DOUBLE PRECISION` | default `0` | valor da inscrição em reais |
| `min_y` / `max_y` | `INTEGER` | `NOT NULL` | faixa de **anos** de nascimento |
| `default_division` | `BIGINT` | FK → `divisoes.id`, **CASCADE** | |
| `vale_fide` | `BOOLEAN` | default `false` | **lido** em `editar/page.tsx:101`, mas **nunca escrito** — sempre `false` |
| `just_superior` | `BOOLEAN` | default `false` | **não usado em nenhum lugar** |

> A PK de `categoria` é o `uuid`, não um `id`. Isso é intencional: o `uuid` é o
> valor que a inscrição referencia, e a sincronização de categorias atualiza
> **pelo `uuid`** justamente para não quebrar o vínculo
> (`sincronizar-categorias.ts:165-206`).

### `incricao` — a inscrição

| Coluna | Tipo | Regra | Observação |
| --- | --- | --- | --- |
| `uuid` | `UUID` | **PK**, default `gen_random_uuid()` | caminho do comprovante usa este valor |
| `id_usuario` | `INTEGER` | FK → `usuario.id`, **NO ACTION** | **dono da inscrição** |
| `id_torneio` | `BIGINT` | FK → `torneio.id`, **CASCADE** | |
| `uuid_cat` | `UUID` | FK → `categoria.uuid`, **`ON DELETE RESTRICT`** | impede apagar categoria com inscrição |
| `id_division` | `BIGINT` | FK → `divisoes.id`, `NO ACTION`, **nullable** | |
| `name` | `TEXT` | `NOT NULL` | nome oficial da FIDE quando disponível |
| `city` | `VARCHAR` | `NOT NULL` | obrigatória |
| `club` | `VARCHAR` | nullable | |
| `genre` | `BOOLEAN` | default `true` | **`true` = masculino** |
| `data_nasc` | `DATE` | `NOT NULL` | **sem hora** → formatar em UTC |
| `id_fide` / `id_cbx` | `BIGINT` | nullable | chave de identidade para duplicidade |
| `rtg_fide` / `rtg_cbx` | `BIGINT` | nullable | rating **da classe de tempo do torneio** |
| `federation` | `TEXT` | default `'BRA'` | 3 letras |
| `titulo` | `TEXT` | nullable | minúsculo (`gm`, `wim`…) |
| `status` | `status_inscripition` | default `Pendente` | |

**Relações e o que cada `onDelete` protege:**

| FK | `onDelete` | Por que |
| --- | --- | --- |
| `uuid_cat` | **RESTRICT** | apagar categoria com inscrição **falha** — é a proteção contra o acidente histórico que apagava todas as inscrições |
| `id_torneio` | CASCADE | apagar torneio apaga inscrições (mas `deleteTournment` faz explicitamente) |
| `id_usuario` | NO ACTION | não dá para apagar usuário com inscrição |
| `id_division` | NO ACTION | não dá para apagar divisão com inscrição |

### `emails` — destinatários das notificações administrativas

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `BIGSERIAL` | PK |
| `id_torneio` | `BIGINT` | FK → `torneio.id`, **CASCADE** |
| `email` | `TEXT` | |

São os endereços que recebem "nova inscrição" e "solicitação de cancelamento".
**Não há índice único** — o mesmo e-mail pode ser cadastrado duas vezes no mesmo
torneio e receberá o e-mail duas vezes. A edição do torneio substitui a lista
inteira (`deleteMany` + `createMany`).

## 3. Enums

| Enum | Valores | Situação |
| --- | --- | --- |
| `status_inscripition` | `Pendente`, `Confirmada`, `Recusada` | **em uso**; `Pendente` é o default |
| `genero` | `masculino`, `feminino`, `ambos` | **em uso** em `divisoes.genre` |
| `division` | `escolar`, `superior`, `sem` | **não usado** por nenhum modelo — resquício; o conceito real é `divisoes.isAbsolute` |

## 4. Migrations

### Estado real

`prisma/migrations/` contém **uma única migration**:

```
prisma/migrations/
├── 20260129181726_init/
│   └── migration.sql        (11 linhas)
└── migration_lock.toml
```

O `migration.sql` **completo** cria apenas:

```sql
CREATE TABLE "usuario" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    CONSTRAINT "usuario_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "usuario_email_key" ON "usuario"("email");
```

**Nenhuma outra tabela.** Os outros 7 modelos, os enums, os índices, as FKs e as
políticas de RLS existem **apenas no banco do Supabase**, e `schema.prisma` foi
obtido a partir dele com `prisma db pull` (é por isso que o schema traz o
comentário gerado pelo Prisma sobre RLS em quase todo modelo).

### Consequências

| Consequência | Efeito prático |
| --- | --- |
| Não é possível reconstruir o banco a partir do repositório | um ambiente novo precisa de `db push` (que pode divergir) ou do banco real |
| Não há histórico de evolução do schema | não se sabe quando nem por quê uma coluna surgiu |
| `prisma migrate dev` é perigoso | geraria uma migration que conflita com o banco real |
| Mudança de schema exige passo manual | aplicar no Supabase **antes** de publicar o código |

### Fluxo correto hoje

```bash
# banco já existente (Supabase)
npx prisma db pull          # regera schema.prisma a partir do banco
#   → CONFIRA O DIFF antes de commitar (introspection renomeia relações)

# banco vazio (desenvolvimento local)
npx prisma db push          # cria tudo a partir do schema.prisma
```

Se você mudou o schema e quer propagar:

```bash
npx prisma db push          # aplica no banco apontado por DATABASE_URL
# em produção: faça BACKUP antes; db push pode propor perda de dados
npx prisma generate         # regenera o cliente em generated/prisma
```

**Nunca rode `prisma migrate dev` nem `migrate deploy`** neste projeto sem uma
decisão explícita de criar o *baseline* (ver
[`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k2-as-migrations-não-descrevem-o-banco)).

## 5. Row Level Security (RLS)

O Prisma gerou, em `categoria`, `divisoes`, `emails`, `incricao`,
`passwordresettoken`, `torneio` e `tempo`, o comentário:

```
/// This model contains row level security and requires additional setup for migrations.
```

Isso significa que **RLS está habilitado** nessas tabelas no Supabase.

Como isso se relaciona com o app:

| Aspecto | Situação |
| --- | --- |
| O app usa `service_role` para o Storage | **ignora RLS** |
| O Prisma conecta com a role da `DATABASE_URL` | essa role precisa de acesso às tabelas; se as policies a bloquearem, **toda** consulta falha |
| O cliente anônimo (`NEXT_PUBLIC_SUPABASE_ANON_KEY`) | **não é usado pelo código** |

**As policies não estão no repositório.** Para consultá-las:

```sql
select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
```

**Não desligue RLS nem altere policies sem autorização.** É a camada que protege
o banco contra acesso direto por terceiros que tenham a chave anônima.

## 6. Storage (fora do banco, mas parte do modelo)

Bucket **`publics`** no Supabase Storage. Ver
[`ARCHITECTURE.md`](./ARCHITECTURE.md#7-armazenamento-de-arquivos) para caminhos e
[`SECURITY.md`](./SECURITY.md#o-bucket-é-público) para o risco.

| Caminho | Vínculo lógico |
| --- | --- |
| `comprovantes/<id_torneio>/<id_usuario>/<uuid_incricao>` | `incricao.uuid` |
| `folders/<id_torneio>` | cartaz do evento |
| `regulamentos/<id_torneio>` | regulamento |
| `qrCodes/<id_torneio>` | QR Code PIX |

O comprovante **não** tem coluna no banco: a existência é inferida pela listagem
do Storage (`analisar-jogadores/page.tsx:94-115`).

## 7. Índices e constraints que existem

Conhecidos a partir do schema/migration:

| Tabela | Constraint | Tipo |
| --- | --- | --- |
| `usuario` | `usuario_pkey` (`id`), `usuario_email_key` (`email`) | PK, UNIQUE |
| `passwordresettoken` | `token_pkey` (`id`), `token_token_key` (`token`), `@unique` em `createdby` | PK, UNIQUE ×2 |
| `torneio` | `torneio_pkey` (`id`), `torneio_name_key` (`title`) | PK, UNIQUE |
| `categoria` | PK em `uuid` | PK |
| `incricao` | PK em `uuid` | PK |
| `tempo`, `divisoes`, `emails` | PK no `id` | PK |

**Não existem** índices declarados para:

- `incricao (id_torneio)` — a consulta mais frequente da tela de análise;
- `incricao (id_fide)` / `incricao (id_cbx)` — usados na checagem de duplicidade;
- `incricao (id_usuario)` — usado em "minhas inscrições";
- `divisoes (id_torneio)`, `categoria (id_torneio)`, `emails (id_torneio)`.

Com o volume atual (dezenas de inscrições por torneio) isso não dói; se o clube
crescer, esses são os primeiros candidatos. **Não há `@@unique` que impeça
inscrição duplicada** — decisão registrada em
[`DECISIONS.md`](./DECISIONS.md#c1-duplicidade-por-identidade-do-jogador-sem-restrição-de-banco).

## 8. Convenções ao mexer no banco

1. **Nunca renomeie coluna existente** sem migration + atualizar Prisma + todos os
   usos (`grep` pelo nome exato).
2. **`BigInt` não é serializável** — converta com `Number(...)` antes de mandar
   para o cliente.
3. **`data_nasc` é `DATE`** (sem hora): formate com `timeZone: 'UTC'`.
4. **`genre` é booleano** (`true` = masculino); `divisoes.genre` é enum. A
   tradução é `lib/regras-inscricao.ts:38-50`. Nunca use `Boolean(valor)` para
   converter — `Boolean('false')` é `true` (foi um bug real, documentado em
   `converter-valor.ts:1-8`).
5. **Cuidado com `categoria.uuid` como PK**: é o valor que a inscrição
   referencia; `update` preserva, `deleteMany` + `create` quebra.
6. **`incricao.uuid_cat` é `RESTRICT`**: apagar categoria com inscrição **falha**.
   Trate o erro em vez de contornar.
7. **Sempre `select` explícito** em `usuario` — `password` nunca vai para a UI.
8. **Documente a mudança** em [`DECISIONS.md`](./DECISIONS.md) se ela afetar a
   forma de uma tabela.
9. **`date_event` e `date_inscri` são hora de parede**, não instante: o valor
   guardado é a hora que o administrador digitou, sem deslocamento de fuso (a
   coluna é `timestamptz`, mas o conteúdo é "25/12 15:00" gravado como
   `15:00Z`). Grave com `lerDataEHora`, exiba com `formatarDataDoTorneio` /
   `formatarHoraDoTorneio` e **nunca compare com `new Date()`** — use
   `agoraDoTorneio()`. Tudo em
   [`lib/data-torneio.ts`](../lib/data-torneio.ts); o motivo está em
   [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k37-data-e-hora-do-torneio-dependiam-do-fuso-do-processo).

## 9. Scripts de apoio

| Script | Efeito no banco |
| --- | --- |
| [`scripts/inspect-data.js`](../scripts/inspect-data.js) | **somente leitura**: contagens, usuários, buckets |
| [`scripts/reset-data.js`](../scripts/reset-data.js) | **apaga tudo** (em transação, na ordem das FKs), mantendo um usuário que é reconfirmado como admin |
| [`scripts/seed-times.js`](../scripts/seed-times.js) | popula `tempo` (só se estiver vazia) |
| [`scripts/seed-tournament.js`](../scripts/seed-tournament.js) | cria `"Torneio Teste"` com divisões e categorias |
| [`scripts/seed-famous-players.js`](../scripts/seed-famous-players.js) | cria conta demo e inscreve jogadores (busca dados na FIDE) |

Todos usam `pg` cru (não Prisma) e carregam `.env` + `.env.local`. Pré-requisitos
e ordem em [`DEVELOPMENT.md`](./DEVELOPMENT.md#5-scripts).
