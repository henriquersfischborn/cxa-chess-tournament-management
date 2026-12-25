# Frontend

> Interface, componentes, navegação, estado e estilos. Para as entradas e saídas
> do servidor que estas telas consomem, ver [`API.md`](./API.md). Para as regras
> que as telas refletem, ver [`BUSINESS_RULES.md`](./BUSINESS_RULES.md).

## 1. Inventário de rotas

Todas as telas usam o App Router. Não existe `loading.tsx`, `global-error.tsx`
nem `template.tsx` no projeto; existe `app/error.tsx` desde 24/12/2026 (§2,
*tela de erro*). O grupo
`app/(auth)/` **não tem layout próprio**: as telas de autenticação herdam o
layout raiz e, portanto, exibem header e footer.

| URL | Arquivo principal | Tipo | O que carrega |
| --- | --- | --- | --- |
| `/` | [`app/page.tsx`](../app/page.tsx) | Server (async) | `headers()` (user-agent), `auth()`, `db.torneio.findMany`, Supabase Storage; conteúdo institucional estático |
| 404 | [`app/not-found.tsx`](../app/not-found.tsx) | Server | — |
| erro | [`app/error.tsx`](../app/error.tsx) | **Client** | — (só desenha; recebe `error` e `reset` do Next) |
| `/cadastro` | [`app/(auth)/cadastro/page.tsx`](../app/(auth)/cadastro/page.tsx) | Server | renderiza `GoogleSignIn` + `RegisterForm` |
| `/entrar` | [`app/(auth)/entrar/page.tsx`](../app/(auth)/entrar/page.tsx) | Server (async) | `searchParams` → `urlBack` |
| `/esqueci-minha-senha` | [`app/(auth)/esqueci-minha-senha/page.tsx`](../app/(auth)/esqueci-minha-senha/page.tsx) | Server | o form lê `?email=` via `useSearchParams` |
| `/redefinir-senha` | [`app/(auth)/redefinir-senha/page.tsx`](../app/(auth)/redefinir-senha/page.tsx) | Server | o form lê `?email=` e `?token=` |
| `/termos-de-uso` | [`app/(legal)/termos-de-uso/page.tsx`](../app/(legal)/termos-de-uso/page.tsx) | Server | — (texto estático; a moldura vem do layout do grupo `(legal)`) |
| `/politica-de-privacidade` | [`app/(legal)/politica-de-privacidade/page.tsx`](../app/(legal)/politica-de-privacidade/page.tsx) | Server | — (idem) |
| `/minhas-inscricoes` | [`app/minhas-inscricoes/page.tsx`](../app/minhas-inscricoes/page.tsx) | Server (async) | `auth()` + `db.incricao.findMany` + Storage |
| `/minhas-inscricoes/[inscricao]/editar-informacoes` | `.../editar-informacoes/layout.tsx` + `page.tsx` | Server + Server | `requireUserPage()`, inscrição por `uuid` + `id_usuario`, Supabase `getPublicUrl`, `TournamentProvider` |
| `/torneios-abertos` | [`app/torneios-abertos/page.tsx`](../app/torneios-abertos/page.tsx) | Server (async) | Prisma + Storage em paralelo; monta lista serializável |
| `/torneios-abertos/[torneio]` | `.../[torneio]/layout.tsx` + `page.tsx` | Server + Server | `findUnique` por título (com categorias e divisões), 3 listagens do Storage em paralelo, `classifyTime`; `page.tsx` declara `maxDuration = 60` |
| `/gerenciamento/*` | [`app/gerenciamento/layout.tsx`](../app/gerenciamento/layout.tsx) | **Client** | nenhum dado; sidebar + `{children}` |
| `/gerenciamento/torneios` | [`app/gerenciamento/torneios/page.tsx`](../app/gerenciamento/torneios/page.tsx) | Server (async) | `requireAdminPage()`, todos os torneios, Storage |
| `/gerenciamento/torneios/adicionar-torneio` | `.../adicionar-torneio/page.tsx` | Server (async) | `requireAdminPage()`, `getTimes()` |
| `/gerenciamento/torneios/[torneio]/editar` | `.../[torneio]/editar/page.tsx` | Server (async) | `requireAdminPage()`, torneio + divisões + e-mails + categorias |
| `/gerenciamento/torneios/[torneio]/analisar-jogadores` | `.../analisar-jogadores/page.tsx` | Server (async) | `requireAdminPage()`, Storage (pasta, regulamento, comprovantes), dados das inscrições |
| `/gerenciamento/usuarios` | [`app/gerenciamento/usuarios/page.tsx`](../app/gerenciamento/usuarios/page.tsx) | Server (async) | `requireAdminPage()`, `usuario.findMany` com `select: { email, admin }` |

Rotas de API (não são telas): `app/api/auth/[...nextauth]/route.ts` e
`app/api/diagnostico-fide/route.ts`. Ver [`API.md`](./API.md).

### Proteção de rota

[`proxy.ts`](../proxy.ts) — no Next.js 16 o arquivo `middleware.ts` foi
renomeado para `proxy.ts` (confirmado em
`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md:11`).
O matcher (`proxy.ts:5-16`) cobre `/gerenciamento`, `/api`, `/entrar`,
`/cadastro`, `/esqueci-minha-senha`, `/redefinir-senha`, `/minhas-inscricoes` e
`/torneios-abertos`.

Regras aplicadas, em ordem (`proxy.ts:18-60`):

1. Sessão existente em qualquer rota de autenticação → redireciona para `/`.
2. `/minhas-inscricoes` sem sessão → redireciona para `/`.
3. `/gerenciamento` sem sessão **ou** sem `token.user.admin` → redireciona para `/`.
4. `/torneios-abertos` sem sessão → `/entrar?urlBack=<caminho>`.

> `/termos-de-uso` e `/politica-de-privacidade` **não** estão no matcher: são
> páginas públicas de propósito, porque o link delas é aberto de dentro do
> formulário de inscrição (inclusive antes do login existir na aba).

> **`proxy.ts` não é a fronteira de autorização.** Ele protege navegação por
> caminho, mas Server Actions são endpoints POST públicos. Toda página
> administrativa chama `requireAdminPage()` por conta própria — ver
> [`SECURITY.md`](./SECURITY.md#2-a-fronteira-de-autorização).

## 2. Hierarquia de componentes

```mermaid
flowchart TD
    RL["RootLayout<br/>app/layout.tsx (Server)"] --> H["Header (Client)"]
    RL --> A["&lt;article&gt; children"]
    RL --> F["Footer (Server)"]
    H --> M1["Menu (Client) — desktop"]
    H --> M2["Menu (Client) — mobile"]
    F --> M3["Menu (Client) — desktop"]
    F --> M4["Menu (Client) — mobile"]
    A --> G["Gerenciamento layout (Client)<br/>sidebar + children"]
    A --> TP["TournamentProvider<br/>(lib/context.ts)"]
```

### Layout raiz

[`app/layout.tsx`](../app/layout.tsx) chama `auth()` (L30) e repassa **booleanos**
`user`/`admin` para `Header` e `Footer` (L38, L44). Consequência arquitetural:
como `auth()` lê cookies, **todas as rotas ficam dinâmicas**. Isso é o que
permite usar `useSearchParams` sem `<Suspense>` nas telas de login
(`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/use-search-params.md`)
— é uma dependência implícita, não uma escolha explícita. Se algum dia o layout
raiz deixar de ler a sessão, essas telas passam a exigir `Suspense` no build.

### `Menu` montado quatro vezes

[`components/header/menuList.tsx`](../components/header/menuList.tsx) é o mesmo
Client Component renderizado em quatro lugares por página (header desktop,
header mobile, footer desktop, footer mobile). Cada instância roda
`usePathname()` e `useTransition()`. A variação por seção é decidida em L27-43:

- `Início` → `/`
- `Torneios abertos` → `/torneios-abertos`
- se `user`: `Minhas inscrições`; senão: `Entrar`
- se `user && admin`: `Gerenciamento` → `/gerenciamento/torneios`
- se `legal` (só o rodapé passa a prop): `Termos de uso` e `Política de privacidade`, entre o último item de navegação e o botão `Sair` — no header eles não aparecem
- se `user`: botão `Sair`

**Defeito conhecido:** o item "Gerenciamento" testa
`pathname == '/gerenciamento'` (L38), mas o link aponta para
`/gerenciamento/torneios`. O item nunca fica marcado como selecionado.

O logout (`menuList.tsx:12-22`) chama a action e depois
`window.location.replace('/')` **de propósito**: um redirecionamento suave a
partir do Server Action deixa a home sem o CSS dela. O comentário em
`app/(auth)/(logout)/action.ts:5-12` explica o mesmo problema pelo lado do
servidor.

### Layout administrativo

[`app/gerenciamento/layout.tsx`](../app/gerenciamento/layout.tsx) é um **Client
Component** (precisa do estado `open` do menu mobile) e **não faz nenhuma
checagem de acesso**. Cada página abaixo dele chama `requireAdminPage()` por
conta própria. Se você criar uma página nova em `/gerenciamento`, ela nasce
**desprotegida** — copie o `requireAdminPage()` da página vizinha.

O menu lateral ([`app/gerenciamento/menu.tsx`](../app/gerenciamento/menu.tsx))
tem só duas entradas ativas: *Torneios* e *Usuários*. *Tempos* e *Histórico de
eventos* estão comentados (L15-17, L21-23) e as rotas não existem.

### Tela de erro

[`app/error.tsx`](../app/error.tsx) é o único *error boundary* do projeto. Ele
cobre exceções de qualquer Server Component **abaixo do layout raiz** — banco
fora do ar, variável de ambiente ausente, guarda de autorização. Sem ele, o Next
mostra a tela de erro padrão (em inglês, sem header/footer e sem caminho de
volta): foi o que apareceu em `/gerenciamento/torneios` em 24/12/2026, quando a
conta perdeu `admin` e a guarda estourou no render (ver
[`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md#11-ninguém-consegue-entrar-no-gerenciamento)).

Ele é **Client Component** (o Next exige, para receber `reset()`) e reaproveita
o CSS de `app/not-found-page.css`, então a moldura é a mesma do 404. Duas
saídas: *Tentar de novo* (`reset`) e *Voltar para a página inicial* (link
comum, que força recarga completa — o roteador do cliente pode estar em estado
quebrado justamente quando o boundary aparece).

Duas lacunas conhecidas: erro no **layout raiz** não passa por aqui (precisaria
de `global-error.tsx`) e não há `loading.tsx` em nenhum segmento.

### `TournamentContext`

[`lib/context.ts`](../lib/context.ts) define o contexto consumido pelos
formulários de inscrição e edição.

Dois produtores, com conteúdos **diferentes**:

| Produtor | Fornece |
| --- | --- |
| [`app/torneios-abertos/[torneio]/layout.tsx`](../app/torneios-abertos/[torneio]/layout.tsx) | `id`, `pixKey`, `qrCodeUrl`, `categories`, `divisions` |
| [`app/minhas-inscricoes/[inscricao]/editar-informacoes/layout.tsx`](../app/minhas-inscricoes/[inscricao]/editar-informacoes/layout.tsx) | `inscricao`, `id` — **sem** `categories`/`divisions` |

Consumidores: `inscription-form.tsx`, `form/individual.tsx`, `form/fields.tsx`.
A assimetria é a raiz da divergência descrita na §3.

O provider concreto é
[`components/TournmentProvider.tsx`](../components/TournmentProvider.tsx)
(grafia "Tournment" sem "a" — mantenha ao procurar).

### Componentes de UI

| Arquivo | Papel |
| --- | --- |
| [`components/ui/input-date.tsx`](../components/ui/input-date.tsx) | Máscara `dd/mm/aaaa` artesanal: agrupa dígitos, reposiciona o cursor, trata Backspace sobre a barra, valida data real e faixa de 100 anos, limpa data inexistente no `blur`. Com `now`, impede data passada. Exporta `normalizeDateInput`. Sempre `name="borndate"` e `id="input-date"` (o `id` fica vazio quando `multiple='sim'`). |
| [`components/ui/input-hour.tsx`](../components/ui/input-hour.tsx) | Máscara `hh:mm`, gêmea da do campo de data: agrupa dígitos, reposiciona o cursor, trata Backspace sobre os dois-pontos, limita hora ≤ 23 e minuto ≤ 59. **Começa vazio** (`defaultValue` só quando a tela já tem valor). Com `now` (uma função: "a data que acompanha este campo é hoje?"), horário já passado vira o horário atual no `blur`. Exporta `normalizeHourInput`. Sempre `name="hour"`. |
| [`components/ui/logo.tsx`](../components/ui/logo.tsx) | Link com `/logo.png`, largura configurável. |
| [`components/ui/switch/switch.tsx`](../components/ui/switch/switch.tsx) | **Código morto** — só aparece em blocos comentados. |
| [`components/auth/google-signin.tsx`](../components/auth/google-signin.tsx) | Renderiza `null` quando `googleEnabled` é falso (`auth.ts:10-12`). |

`imask` está declarado em `package.json` mas **não é importado em lugar nenhum**;
as máscaras são implementadas à mão.

## 3. Formulários, estado e validação

### Padrão dominante

`useActionState` + `<Form>` de `next/form`. Nenhum formulário usa
`react-hook-form` ou `useForm`. Há campos controlados e não controlados
(`defaultValue`) no mesmo formulário.

Três contratos de retorno coexistem — não invente um quarto:

| Contrato | Onde | Convenção de sucesso |
| --- | --- | --- |
| `FormState` (`lib/types.ts:5-9`): `{ message?: string[], emptyFields?: string[], values?: Record<string,string>[] }` | telas de autenticação e edição de inscrição | `message[0] === 'Sucesso'` |
| `InscriptionState` (união discriminada, `app/torneios-abertos/[torneio]/form/types.ts:50-54`): `idle \| duplicate \| error \| success` | inscrição nova | `status === 'success'` |
| `{ message: string }` com comparação de string exata | tabela de análise (`analisar-jogadores/client/client.tsx:170`) | `state.message == 'Alterações salvas'` |

### Pós-sucesso

- Cadastro, login e redefinição de senha: `useEffect` + `window.location.href`
  (navegação completa).
- Inscrição nova: `router.replace('/minhas-inscricoes')`
  (`inscription-form.tsx`).
- Logout: `window.location.replace('/')`.

Há um caso em que `window.location.href` é executado **durante o render**, fora
de qualquer efeito: `individual.tsx:98-100`. É um antipadrão que funciona por
acidente; ao tocar nesse arquivo, mova para `useEffect`. O formulário de
adicionar torneio já foi movido, e continua sendo navegação "dura" de propósito
(§ acima).

### Exibição de erro

`<p className="error">` inline, derivado ora de `state.emptyFields`, ora de
busca de substring em `state.message`. Não há `aria-live`, `role="alert"` nem
`aria-describedby` — a única exceção é o aviso de envio em andamento da
inscrição nova ("Solicitando inscrição...", `inscription-form.tsx`), que usa
`role="status"` para o leitor de tela anunciar a espera. Ver §5.

### Divergência central: categoria

Existem **duas implementações** da escolha de categoria, com fontes de dados
diferentes. Qualquer mudança de regra precisa das duas — ou de uma decisão de
unificar.

| Aspecto | Inscrição nova | Edição |
| --- | --- | --- |
| Arquivo | [`app/torneios-abertos/[torneio]/form/select-category.ts`](../app/torneios-abertos/[torneio]/form/select-category.ts) | [`app/minhas-inscricoes/[inscricao]/editar-informacoes/form/search-cat.ts`](../app/minhas-inscricoes/[inscricao]/editar-informacoes/form/search-cat.ts) |
| Onde roda | **cliente**, função pura | **servidor**, Server Action com acesso ao banco |
| Fonte | `categories`/`divisions` do `TournamentContext` | `db.categoria.findMany` (3 consultas em cascata) |
| Tipagem | `TournamentCategory`/`TournamentDivision` (`lib/types.ts:87-102`) | `any` (`selectCategorie.tsx:26`) |
| Entrada de data/gênero | props React | **raspagem do DOM** (`document.getElementById('input-date')`, `document.querySelectorAll('.radio-genre')`) |
| Desempate dentro da faixa | intervalo mais estreito vence | ordem do banco |
| Filtro de gênero | antes da cascata | depois da cascata |

A divergência está reconhecida em [`lib/regras-inscricao.ts`](../lib/regras-inscricao.ts:1-17),
que é a **validação de servidor compartilhada** pelos dois fluxos e valida por
*propriedade* justamente para aceitar os dois desempates. Ver
[`BUSINESS_RULES.md`](./BUSINESS_RULES.md#r3-escolha-de-categoria-e-divisão).

### Outras divergências entre inscrição e edição

| Item | Inscrição (`torneios-abertos`) | Edição (`minhas-inscricoes`) |
| --- | --- | --- |
| ID FIDE / CBX | `maxLength={8}` (impede digitar mais de 8 dígitos) | FIDE exige 7 ou 8 dígitos; CBX exige 4 a 6 |
| Aviso de site oficial indisponível | exibido ao jogador | **não exibido, de propósito**: o código decide que "o jogador não tem o que fazer com isso, e a conferência segue pela CBX" (`individual.tsx:252-259`). O estado só desabilita o formulário. |
| Bloqueio durante consulta | `idsBlocked` | expressão booleana repetida em dois lugares |
| `hasFide` | controlado (`checked`) | semi-controlado (`defaultChecked`) |

### Aceite dos termos de uso

A inscrição nova exige marcar a caixa `acceptTerms` (`inscription-form.tsx`). O
botão de envio mora em `#final-button`, que recebe `disableDiv` (opacidade +
`pointer-events: none`) enquanto `canSubmit` for falso; a caixa de aceite fica
**fora** desse bloco, senão ela mesma ficaria não clicável. Os dois links
(`/termos-de-uso` e `/politica-de-privacidade`) abrem em outra aba para o jogador
não perder o formulário preenchido.

O servidor reconfere (`submit-inscription.ts`): sem `acceptTerms === 'true'`, a
action devolve `{ status: 'error' }` antes de consultar o banco. O aceite **não**
é gravado em coluna própria — a cópia datada que fica registrada é o e-mail
"Inscrição solicitada" (`app/api/email-elements/requested-inscription.tsx`).

### Formulários de torneio (admin)

[`app/gerenciamento/torneios/adicionar-torneio/form/form.tsx`](../app/gerenciamento/torneios/adicionar-torneio/form/form.tsx)
(568 linhas) e
[`app/gerenciamento/torneios/[torneio]/editar/form/form.tsx`](../app/gerenciamento/torneios/[torneio]/editar/form/form.tsx)
(601 linhas) são **cópias quase idênticas**; o diff é essencialmente
`defaultValue`/`defaultChecked` e textos. Ao corrigir um defeito em um, procure
o mesmo defeito no outro.

Ambos enviam estruturas complexas como **JSON em input `hidden`** (`divisions`,
`emails`). Os dois `InputDate` usam `name="borndate"` e os dois `InputHour` usam
`name="hour"` **de propósito**: o servidor lê `formData.getAll('borndate')[0..1]`
e `getAll('hour')[0..1]`, então **a ordem no DOM é semântica** (índice 0 = evento,
índice 1 = encerramento das inscrições).

Constantes fixas desses formulários: `ABSOLUTE_VALUE = 19`, `MIN_YEAR = 1900`,
geração de categorias `Sub N` de 4 a 18 (`catArea.tsx:58-69` e `:283-287`).

### Tabela de análise

[`app/gerenciamento/torneios/[torneio]/analisar-jogadores/client/client.tsx`](../app/gerenciamento/torneios/[torneio]/analisar-jogadores/client/client.tsx)
mantém duas cópias do estado (`defaultInscri` / `nowInscri`), destaca as linhas
alteradas e envia **as duas** em inputs `hidden`; a action decide o que é
editável. Datas inválidas desabilitam o botão de salvar via `invalidDates`.

## 4. Estilos

### Mecanismo real

**CSS global escrito à mão.** Não existe nenhum `*.module.css` no projeto.
Todos os `import './unique.css'` são imports de CSS **global**, e é por isso que
os seletores são por `#id` (`#herobar`, `#login-content`, `#qr-div`) — CSS
Modules não estão em uso, apesar de `global.d.ts:2` declarar o módulo.

**Tailwind 4 está configurado e praticamente não é usado:**
`app/globals.css:73` faz `@import "tailwindcss";` e
`postcss.config.mjs` carrega `@tailwindcss/postcss`. A única utility presente em
todo o projeto é `antialiased` (`app/layout.tsx:35`). Consequência: o Tailwind
entra no bundle de CSS sem retorno. Ao escrever tela nova, siga o CSS por `#id`
e classes globais — não introduza utilities pela metade.

### Convenção `unique.css` + `responsive.css`

Cada rota tem um par de arquivos, importados pela própria página ou componente:

| Par | Escopo |
| --- | --- |
| `app/globals.css` + `app/responsive.css` | layout raiz (importados em `app/layout.tsx`) |
| `app/unique.css` + `app/responsive-unique.css` | home, importados pela **página** |
| `<rota>/unique.css` + `<rota>/responsive.css` | estilos exclusivos da rota |
| `components/header/*`, `components/footer/*` | idem, importados de dentro do componente |

`unique.css` tem os estilos de desktop; `responsive.css` tem **um único**
`@media (max-width: 768px)`. Não há variáveis de breakpoint nem abordagem
mobile-first.

### Tokens e classes globais

Cores em `app/globals.css:76-81` (dentro de `:root`, L75):

```
--mainblue #046d9e   --ligthblue   --mainred #f61717
--mainblack          --ligthgray   --darkgray
```

> Atenção à grafia **`--ligthblue`** / **`--ligthgray`** (com "ligth"): é o nome
> real no projeto. Renomear quebra todos os usos.

Botões: classe `.button` + cor (`red`/`blue`/`black`/`gray`/`yellow`) + tamanho
(`big`), em `app/globals.css:153-221`.

### Armadilhas de CSS

1. **`div { display: flex; overflow: hidden }`** em `app/globals.css:88-91`:
   toda `<div>` nasce flex e o projeto ajusta `flexDirection` inline. Uma `<div>`
   nova herda esse comportamento — não presuma `display: block`.
2. **`app/not-found-page.css` não pode ser renomeado** para `not-found.css`: o
   Turbopack gera um chunk com o mesmo nome e as regras desaparecem. O motivo
   está registrado no próprio arquivo (L1-4).
3. **IDs duplicados entre arquivos globais**: `#img` e `#p-content` existem em
   `app/unique.css` (seção "história" da home) e em `app/(auth)/entrar/unique.css`.
   Não colidem hoje porque as rotas não compartilham carga de CSS; qualquer
   import cruzado muda o layout.
4. **CSS duplicado**: `esqueci-minha-senha/unique.css` e `redefinir-senha/unique.css`
   são idênticos; `entrar/unique.css` e `cadastro/unique.css` diferem em 4 linhas.

### Fontes

Dois sistemas simultâneos:

- `Geist`/`Geist_Mono` via `next/font/google` (`app/layout.tsx:9-17`), expostos
  como `--font-geist-sans`/`--font-geist-mono` — **nenhum CSS os consome**.
- **Poppins**, a fonte real: 9 `@font-face` apontando para
  `public/fonts/Poppins-*.ttf` (`app/globals.css:1-71`), aplicada em `body`.

## 5. Acessibilidade, i18n e usabilidade

### i18n

Não existe. Todas as strings são literais em pt-BR; `<html lang="pt-br">`.
Formatação sempre pt-BR: `toLocaleDateString('pt-BR')`,
`toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })`,
`Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.

O helper dedicado de moeda é `formatCurrency` em
`app/torneios-abertos/[torneio]/form/utils.ts:3-8`; nas outras telas o
`Intl.NumberFormat` é repetido inline. Ao criar tela nova, use `formatCurrency`.

**Datas `data_nasc`** (coluna `Date`, sem hora) devem ser formatadas com
`timeZone: 'UTC'`, senão o dia volta um. Isso já é feito em
`analisar-jogadores/client/client.tsx` e `selectCategorie.tsx`.

### Interações deliberadas

- **Enter não envia**: `handleEnterBlur` (`form/utils.ts:11-16`) e `onKeyDown`
  nos `<form>` de inscrição e de cadastro de torneio. Enter apenas tira o foco
  do campo.
- **Confirmações destrutivas** com `window.confirm` + `window.location.reload()`.
- **Erros e avisos** com `alert()` em várias telas administrativas.

### Dívidas de acessibilidade

Registradas para não serem reintroduzidas; não é necessário corrigi-las agora.

- Labels apontando para `id` inexistente: `htmlFor="division-for"` em
  `adicionar-torneio/form/form.tsx`, `catArea.tsx`, `individual.tsx`;
  `htmlFor="borndate"` em `player-fields.tsx` quando o input tem
  `id="input-date"`.
- **Radios de gênero** são `<div>` + `<h3>` com `cursor: pointer` e **sem
  `<label>`/`onClick`**: clicar no texto não marca a opção.
- `id="input-date"` repetido em **cada linha** da tabela de análise — ids
  duplicados no documento.
- `alt` genéricos (`alt="f"`, `alt="img2"`); imagem usada como botão sem
  `role="button"`.
- Tabela de análise sem `<label>`/`aria-label` nos inputs e `<th>` sem `scope`.
- `app/not-found.tsx` usa `height='auto'` como atributo HTML (inválido).

## 6. Como adicionar uma tela

1. Crie a pasta com `page.tsx`, `unique.css` e `responsive.css` (par com
   `@media (max-width: 768px)`).
2. Se estiver em `/gerenciamento`, **comece a página com
   `requireAdminPage()`** (`lib/auth-page.ts`) — o layout não protege. Não use
   `requireAdmin()` direto em página: ele lança, e a exceção no render vira a
   tela de erro padrão do Next.
3. Se estiver fora de `/gerenciamento` e exigir login, comece com
   `requireUserPage()`, e **adicione o caminho no matcher do `proxy.ts`** se a
   navegação também precisar ser bloqueada.
4. Server Component por padrão. Declare `'use client'` só se precisar de estado
   ou evento; nesse caso, deixe a busca de dados no `page.tsx` e passe props.
5. Use `useActionState` + `<Form>` para mutações; escolha um dos três contratos
   de retorno existentes (§3).
6. Formate moeda com `formatCurrency` e datas de banco com `timeZone: 'UTC'`.
7. Adicione os estilos em `unique.css`/`responsive.css` da rota; não invente
   CSS Modules nem utilities Tailwind isoladas.
