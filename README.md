# CXA — Sistema para Gerenciamento de Torneios de Xadrez para o Clube de Xadrez de Araranguá

![Status](https://img.shields.io/badge/status-em%20produ%C3%A7%C3%A3o-success)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)
![Tests](https://img.shields.io/badge/testes-219%20casos-6E9F18)

Plataforma web do **Clube de Xadrez Araranguá (CXA)** para inscrição e gestão de torneios de xadrez.
Substitui o processo manual de fichas de inscrição, planilhas e mensagens por um fluxo único: o jogador
se inscreve, envia o comprovante do Pix e acompanha a confirmação; o árbitro analisa, corrige e confirma
as inscrições, e exporta a lista no formato aceito pelos programas de emparceiramento.

**Em produção:** [cxararangua.com](https://cxararangua.com)

---

## Sumário

- [Sobre o projeto](#sobre-o-projeto)
- [Funcionalidades](#funcionalidades)
- [Arquitetura](#arquitetura)
- [Stack técnica](#stack-técnica)
- [Modelo de dados](#modelo-de-dados)
- [Regras de negócio](#regras-de-negócio)
- [Segurança](#segurança)
- [Integrações externas](#integrações-externas)
- [Testes automatizados](#testes-automatizados)
- [Executando localmente](#executando-localmente)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Deploy](#deploy)
- [Estrutura de diretórios](#estrutura-de-diretórios)
- [Limitações conhecidas](#limitações-conhecidas)
- [Autor](#autor)

---

## Sobre o projeto

Torneios de xadrez amadores — e também os oficiais — dependem de dados que precisam estar corretos:
nome completo, data de nascimento, categoria de idade, divisão, ID FIDE, ID CBX, rating, federação e
título. Um único campo errado coloca o jogador na categoria errada, no emparceiramento errado ou fora
do rating oficial.

Antes deste sistema, esse controle era feito com fichas preenchidas à mão, conferência manual de IDs
nos sites da FIDE e da CBX, e planilhas montadas para o programa de emparceiramento. O trabalho era
lento, sujeito a erro e concentrado em uma pessoa.

O CXA resolve o problema em duas frentes:

1. **O jogador preenche menos e melhor.** O formulário consulta as bases oficiais da FIDE e da CBX pelo
   ID informado e traz nome, rating, federação e título já padronizados. A categoria e a divisão são
   calculadas a partir da data de nascimento e do gênero, e validadas novamente no servidor.
2. **O árbitro decide com a informação na mão.** Uma tela administrativa reúne todas as inscrições do
   torneio, mostra o comprovante de pagamento, permite corrigir qualquer campo, marcar como confirmada
   ou recusada — e exportar a lista final no formato de texto usado pelo Swiss Manager.

O sistema está no ar e é usado na rotina do clube. O projeto nasceu como trabalho de conclusão de curso
e evoluiu para software em produção, com autenticação, autorização por papel, testes automatizados e
implantação contínua.

---

## Funcionalidades

### Jogador

| Funcionalidade | Descrição |
| --- | --- |
| Cadastro e login | Conta própria com e-mail e senha, ou login com Google (opcional, ativado por configuração) |
| Recuperação de senha | Link com token de uso único, validade de 30 minutos e limite de solicitações |
| Lista de torneios abertos | Apenas eventos com prazo de inscrição vigente e não encerrados pelo árbitro |
| Inscrição em torneio | Formulário com busca automática do jogador na FIDE e na CBX pelo ID |
| Cálculo de categoria | Categoria e divisão sugeridas a partir do ano de nascimento, gênero e regulamento do evento |
| Pagamento por Pix | Chave Pix e QR Code do evento, com upload do comprovante no ato da inscrição |
| Minhas inscrições | Histórico com status (pendente, confirmada, recusada), categoria, valor, prazo e cartaz do evento |
| Edição de inscrição | Correção dos próprios dados a qualquer momento, inclusive após o prazo de inscrições |
| Cancelamento de solicitação | Pedido de cancelamento enviado por e-mail à organização, com limite de tentativas; o status é alterado pelo árbitro |

### Administração (árbitro / organização)

| Funcionalidade | Descrição |
| --- | --- |
| Autenticação por papel | Área administrativa restrita a usuários marcados como administradores |
| Gestão de torneios | Criação, edição, regulamento, folder, chave Pix, link do Chess-Results e tempo de jogo |
| Categorias e divisões | Configuração de faixas de idade, valores, divisão padrão, divisão absoluta e gênero |
| Abertura e fechamento | Encerramento manual das inscrições pelo árbitro, independente do prazo |
| Análise de jogadores | Tabela editável com todos os inscritos, alteração de status, visualização do comprovante |
| Exportação para emparceiramento | Arquivo `.txt` delimitado por ponto e vírgula, com as colunas esperadas pelo Swiss Manager |
| Exclusão de inscrições | Remoção da inscrição e do comprovante no Storage, com confirmação na tela |
| Gestão de usuários | Promoção e rebaixamento de contas administrativas |

### Notificações por e-mail

Sete fluxos transacionais, escritos como componentes React e versionados junto do app:

`novo inscrito` · `solicitação recebida` · `inscrição confirmada` · `inscrição cancelada` ·
`cancelamento solicitado` · `dados atualizados` · `redefinição de senha`

---

## Arquitetura

Aplicação **Next.js 16 (App Router)** com renderização no servidor, executada na Vercel. Não existe
API REST própria para o front-end: a comunicação é feita por **Server Actions** e **Server Components**,
o que elimina uma superfície inteira de endpoints manuais — e desloca a autorização para dentro das
próprias actions.

```
┌──────────────────────────────┐
│  Navegador                   │
│  React 19 (Client Comp.)     │
└──────────────┬───────────────┘
               │  formulários → Server Actions
               │  navegação   → RSC
┌──────────────▼───────────────────────────────────────────┐
│  Next.js 16 na Vercel                                    │
│                                                          │
│  proxy.ts ─── guarda de navegação (sessão + papel)       │
│                                                          │
│  app/          rotas, layouts, Server Actions            │
│  lib/          regras puras, acesso a dados, guardas     │
│                                                          │
│  lib/auth-guard.ts ─── fronteira real de autorização     │
└───┬───────────────┬──────────────────┬───────────────────┘
    │               │                  │
    │ Prisma 7      │ Supabase Storage │ HTTP (scraping)
    │ (adapter pg)  │ service_role     │
┌───▼───────────┐ ┌─▼────────────────┐ ┌▼────────────────────────────┐
│ PostgreSQL    │ │ Supabase Storage │ │ FIDE (via Cloudflare Worker)│
│ (Supabase)    │ │ bucket publics   │ │ CBX (direto)                │
│ + RLS         │ │ comprovantes,    │ │                             │
│               │ │ folders, PDFs    │ │                             │
└───────────────┘ └──────────────────┘ └─────────────────────────────┘
                          │
                   Resend (e-mails)
```

**Decisões estruturais relevantes**

- **Separação entre regra pura e efeito.** As regras de inscrição, validação de senha, validação de
  comprovante e classificação de tempo de jogo vivem em módulos sem banco, sem `'use server'` e sem
  `server-only`. São exatamente os módulos cobertos por teste unitário, e a mesma função roda no
  cliente (feedback imediato) e no servidor (decisão final).
- **A duplicação de validação é intencional.** Toda verificação feita na tela é repetida na Server
  Action, porque o navegador é território não confiável. O comentário em cada módulo explica essa
  divisão para quem for dar manutenção.
- **`server-only` como garantia de build.** `lib/db.ts`, `lib/user.ts` e `lib/supabase.ts` importam
  `server-only`: se algum Client Component tentar importá-los, o build falha — a chave `service_role`,
  que ignora RLS, nunca pode chegar ao navegador.
- **Guardas que lançam, em vez de retornar `null`.** `requireUser()` e `requireAdmin()` lançam
  `UnauthorizedError`. O caminho de falha fica impossível de esquecer, e o compilador ajuda a checar o
  que a action devolve.

---

## Stack técnica

| Camada | Tecnologia |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Components, Server Actions) |
| Interface | React 19, TypeScript 5.9, CSS por rota + Tailwind CSS 4 (PostCSS) |
| Autenticação | Auth.js / NextAuth v5 (Credentials + Google OAuth), sessão JWT |
| Hash de senha | Argon2id (`argon2`) |
| Banco de dados | PostgreSQL (Supabase), acesso via Prisma 7 com driver adapter `pg` |
| Armazenamento de arquivos | Supabase Storage (comprovantes, folders e regulamentos) |
| E-mail transacional | Resend + React Email |
| Coleta de dados oficiais | `cheerio` sobre as páginas públicas da FIDE e da CBX |
| Qualidade | ESLint 9 (`eslint-config-next`) e Vitest 5 |
| Deploy | Vercel; proxy de saída em Cloudflare Workers |

---

## Modelo de dados

Definido em [`prisma/schema.prisma`](prisma/schema.prisma), com migração versionada em
[`prisma/migrations`](prisma/migrations).

```
usuario ──1:N── incricao ──N:1── torneio
   │                │               │
   │                │               ├──1:N── categoria ──N:1── divisoes
   │                └──N:1── categoria        └──N:1── tempo
   └──1:1── passwordresettoken                └──1:N── emails
```

| Modelo | Papel |
| --- | --- |
| `usuario` | Conta do site. Flags `admin` e `socio`; senha em Argon2 |
| `torneio` | Evento: local, datas, chave Pix, tempo de jogo, encerramento manual das inscrições |
| `categoria` | Faixa de idade (`min_y`/`max_y`), valor da inscrição, divisão padrão, flag de categoria FIDE |
| `divisoes` | Divisão do torneio (absoluta, escolar, superior) com restrição de gênero |
| `incricao` | Inscrição: dados do jogador, IDs e ratings FIDE/CBX, categoria, divisão e status |
| `tempo` | Controle de tempo (minutos + incremento) para cada tipo de relógio |
| `emails` | Destinatários adicionais de notificação por torneio |
| `passwordresettoken` | Token de redefinição — guardado apenas em hash SHA-256 |

Enums: `status_inscripition` (`Pendente`, `Confirmada`, `Recusada`), `genero` (`masculino`,
`feminino`, `ambos`) e `division` (`escolar`, `superior`, `sem`).

---

## Regras de negócio

As regras abaixo estão implementadas em [`lib/regras-inscricao.ts`](lib/regras-inscricao.ts), um módulo
puro com 22 casos de teste dedicados.

**Escolha de categoria.** A categoria válida é a que cobre o ano de nascimento do jogador. Quando o ano
não cai em nenhuma faixa — adulto em torneio só com categorias de base, por exemplo — vale a categoria
mais próxima: primeiro a imediatamente abaixo, depois a imediatamente acima. Em qualquer caso, a divisão
da categoria precisa aceitar o gênero do jogador (`masculino`, `feminino` ou `ambos`).

**Escolha de divisão.** Só duas divisões são legítimas: a divisão padrão da categoria escolhida e a
divisão absoluta do torneio — exatamente o que o formulário oferece. Qualquer outro ID vindo do
formulário é recusado.

**Janela de inscrições.** A inscrição nova só é aceita se o prazo do torneio não venceu e se o árbitro
não encerrou as inscrições manualmente. A **edição** de uma inscrição existente não é bloqueada pelo
prazo: o jogador precisa continuar podendo corrigir dados já enviados.

**Inscrição duplicada.** A identidade do jogador é definida pelo **ID FIDE** ou pelo **ID CBX** — nunca
pelo nome nem pela conta. Uma mesma conta pode inscrever várias pessoas, inclusive no mesmo torneio
(um professor inscrevendo a turma), mas o mesmo jogador não pode aparecer duas vezes. Jogador sem
nenhum dos dois IDs nunca é bloqueado, porque comparar por nome barraria homônimos e erraria em grafias
diferentes.

**Tempo de jogo.** O controle de tempo é classificado em `bullet`, `blitz`, `rapid` ou `standard`, e o
rating usado na inscrição é o da mesma classe de tempo do torneio — não o rating standard por padrão.

**Comprovante de pagamento.** Validado no servidor: precisa ser imagem (por MIME ou por extensão, para
os aparelhos que não informam MIME) e ter no máximo 20 MB.

---

## Segurança

O sistema lida com dados pessoais de menores de idade, comprovantes de pagamento e uma área
administrativa com poder de alterar inscrições. As decisões abaixo estão documentadas no próprio código.

- **Autorização em duas camadas.** `proxy.ts` protege a *navegação* por caminho (`/gerenciamento`,
  `/minhas-inscricoes`, rotas de autenticação). Como Server Actions são endpoints POST públicos, a
  proteção real está em [`lib/auth-guard.ts`](lib/auth-guard.ts): toda action que lê ou altera dado
  privado começa por `requireUser()` ou `requireAdmin()`.
- **O banco é a fonte da verdade do papel.** A flag `admin` do JWT fica congelada por até 30 dias.
  `requireAdmin()` relê o usuário no banco a cada requisição, então um administrador rebaixado perde o
  acesso imediatamente. O resultado é memorizado por requisição com `cache()` do React, evitando
  consultas repetidas no mesmo fluxo.
- **Autorização dentro da consulta.** Na edição de inscrição, o `uuid` vem do formulário — por isso a
  checagem de propriedade participa da própria query. Sem isso, qualquer sessão autenticada poderia ler
  e editar a inscrição de outra pessoa.
- **Lista de campos editáveis.** A action administrativa de atualização aceita apenas uma allowlist
  explícita de colunas. `uuid`, `id_usuario` e `id_torneio` ficam de fora de propósito: escrevê-los
  moveria a inscrição de dono ou de torneio.
- **Senhas e tokens.** Hash Argon2id; requisitos de 8 a 128 caracteres verificados no servidor; token de
  redefinição de 32 bytes aleatórios, guardado apenas em SHA-256, com validade de 30 minutos e uso único.
- **Recuperação de senha sem vazamento de existência.** A resposta da tela é sempre a mesma — exista a
  conta, não exista, tenha estourado o limite ou tenha falhado o envio. O limite de tentativas também é
  contado para e-mails inexistentes, para que o próprio limite não vire sinal de existência.
- **Limitação de taxa.** Aplicada nas solicitações de redefinição de senha e de cancelamento de
  inscrição, para conter abuso e preservar a cota de envio de e-mail.
- **Chaves privilegiadas isoladas.** A `service_role` do Supabase existe apenas no servidor, garantido
  no build por `server-only`. A URL do proxy da FIDE carrega uma chave de API e é removida da query antes
  de ir para o log.
- **Segredos fora do repositório.** `.env*` está no `.gitignore`; nenhuma credencial é versionada.

---

## Integrações externas

### FIDE e CBX — enriquecimento dos dados do jogador

Ao informar o ID FIDE ou o ID CBX, o servidor consulta as páginas públicas dos dois sites e devolve
nome, rating por classe de tempo, federação e título já normalizados. Isso reduz digitação, evita
grafias divergentes e garante que o rating usado seja o oficial.

O dado oficial é usado como **fonte da verdade**: no envio da inscrição, o servidor ignora o JSON que o
navegador manda e consulta FIDE e CBX de novo, a partir dos IDs, para gravar nome, federação, título e
ratings. As duas consultas correm em paralelo com as leituras do banco, e o jogador espera o maior dos
caminhos, não a soma deles.

Como um site externo não pode derrubar a inscrição de ninguém, a espera é escalonada: até 3 segundos no
envio; o que não responder a tempo **não bloqueia** a inscrição — o nome digitado é usado, o jogador
recebe a confirmação e a consulta é refeita em segundo plano (`after()` do Next.js) com prazo maior,
completando o rating quando o site voltar.

Detalhe de infraestrutura que virou parte do projeto: **a FIDE não atende requisições vindas de IP de
nuvem**. No `localhost` a consulta funciona; na Vercel a conexão fica pendurada até o timeout. A solução
foi um Worker na Cloudflare que atua como saída para essa consulta específica, configurado pela variável
`FIDE_PROXY` — o código do Worker está em [`scripts/worker-fide.js`](scripts/worker-fide.js), com o
passo a passo de publicação no cabeçalho do arquivo. A rota
[`/api/diagnostico-fide`](app/api/diagnostico-fide/route.ts) existe para diagnosticar esse caminho em
produção e pode ser removida quando não for mais necessária.

### Resend — e-mail transacional

Sete templates React em [`app/api/email-elements`](app/api/email-elements), com layout compartilhado.
Podem ser inspecionados localmente com `npm run email`.

### Supabase — banco e arquivos

PostgreSQL com RLS e um bucket público (`publics`) organizado por prefixo: `comprovantes/`,
`folders/`, `regulamentos/` e `qrCodes/`. O acesso privilegiado passa sempre pelo servidor.

### Swiss Manager — exportação

O arquivo `.txt` gerado em `analisar-jogadores` usa o formato de colunas delimitadas por ponto e vírgula
esperado pelo programa de emparceiramento (número, nome, título, IDs, data de nascimento, federação,
sexo, clube, ratings e colunas de resultado em branco). É o ponto de encontro entre o sistema e a
operação do torneio no dia do evento.

---

## Testes automatizados

```bash
npm test          # Vitest, uma execução
npm run lint      # ESLint
```

**219 casos de teste em 22 arquivos.** A estratégia é concentrar a cobertura onde o erro é silencioso:

| Área | O que é verificado |
| --- | --- |
| Regras de inscrição | Categoria por faixa e por proximidade, gênero, divisão padrão e absoluta, prazo |
| Edição de inscrição | Mesmas regras aplicadas à edição, inclusive duplicidade ignorando o próprio registro |
| Duplicidade | Identificação por ID FIDE/CBX, ausência de ID, exclusão do registro em edição |
| Consulta a sites oficiais | Timeout, resposta vazia, jogador não encontrado, normalização de nome e título |
| Comprovante | MIME, extensão, tamanho, arquivos de celular sem MIME |
| Autenticação e autorização | `requireUser`/`requireAdmin`, guarda de páginas administrativas, promoção de papel |
| Senha e recuperação | Requisitos de senha, validade e uso único do token, resposta uniforme |
| Torneios | Criação, edição, sincronização de categorias, abertura e fechamento |
| Análise de jogadores | Conversão explícita de gênero, allowlist de campos, atualização em massa |

Os módulos de regra são puros justamente para permitir esse tipo de teste sem banco. O
[`vitest.config.mts`](vitest.config.mts) resolve o alias `@` do TypeScript e substitui `server-only` por
um stub, para que os módulos de servidor possam ser importados no ambiente de teste.

---

## Executando localmente

**Pré-requisitos:** Node.js 20.9+ (exigência do Next.js 16), PostgreSQL acessível (Supabase ou local) e,
opcionalmente, as chaves do Resend e do Supabase Storage.

```bash
# 1. Dependências (o postinstall já roda `prisma generate`)
npm install

# 2. Variáveis de ambiente — crie `.env.local` na raiz (veja a tabela abaixo)
#    O mínimo para subir a aplicação: DATABASE_URL, DIRECT_URL, AUTH_SECRET

# 3. Banco de dados
npx prisma migrate deploy     # aplica as migrações versionadas
# npx prisma migrate dev      # em desenvolvimento, criando novas migrações

# 4. Servidor de desenvolvimento
npm run dev                   # http://localhost:3000
```

**Scripts disponíveis**

| Script | Função |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` / `npm start` | Build de produção e execução do build |
| `npm run lint` | ESLint |
| `npm test` | Suíte Vitest |
| `npm run email` | Pré-visualização dos templates de e-mail |
| `npm run postinstall` | `prisma generate` (executado automaticamente no install) |

**Criando o primeiro administrador.** Cadastre uma conta pelo site e marque a coluna `admin` do registro
em `usuario` como `true` (SQL direto ou `npx prisma studio`). O `postinstall` também gera o client do
Prisma em `generated/prisma`, que não é versionado.

> O projeto usa **Next.js 16**, cujas convenções diferem de versões anteriores — em especial
> `proxy.ts` no lugar do antigo `middleware.ts` e `params` assíncronos nas rotas dinâmicas. A
> documentação da versão instalada está em `node_modules/next/dist/docs/`.

---

## Variáveis de ambiente

| Variável | Obrigatória | Uso |
| --- | --- | --- |
| `DATABASE_URL` | Sim | Conexão do Prisma (pooler do Supabase) |
| `DIRECT_URL` | Sim | Conexão direta, usada pelas migrações |
| `AUTH_SECRET` | Sim | Assinatura da sessão do Auth.js (`npx auth secret` gera um valor) |
| `NEXT_PUBLIC_APP_URL` | Sim | URL pública do site, usada nos links dos e-mails |
| `RESEND_API_KEY` | Sim¹ | Envio de e-mails transacionais |
| `NEXT_PUBLIC_SUPABASE_URL` | Sim¹ | URL do projeto Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim¹ | Chave privilegiada de Storage/Banco — **somente no servidor** |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sim¹ | Chave pública do Supabase |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Não | Habilita o login com Google; sem elas o botão não aparece |
| `FIDE_PROXY` | Não | Template com `{url}` para a consulta à FIDE a partir de IP de nuvem |

¹ Necessárias para as funcionalidades de e-mail e de arquivos; a aplicação sobe sem elas, mas os fluxos
correspondentes ficam indisponíveis.

Nunca versione `.env` ou `.env.local`. A chave `SUPABASE_SERVICE_ROLE_KEY` ignora as políticas de RLS e
não deve ter prefixo `NEXT_PUBLIC_`.

---

## Deploy

| Serviço | Papel |
| --- | --- |
| Vercel | Hospedagem do app Next.js, com deploy contínuo a partir do repositório |
| Supabase | PostgreSQL, RLS e Storage |
| Resend | Entrega dos e-mails (requer domínio verificado) |
| Cloudflare Workers | Saída para a consulta à FIDE (opcional, conforme a rede de origem) |

Checklist de publicação: variáveis de ambiente configuradas na Vercel → `prisma migrate deploy` aplicado
ao banco de produção → domínio apontado → `FIDE_PROXY` criado e validado por
`/api/diagnostico-fide?id=2108356` → remetente do Resend verificado.

O `postinstall` roda `prisma generate` automaticamente no build da Vercel, então o client do Prisma não
precisa ser versionado.

---

## Estrutura de diretórios

```
app/
├── (auth)/                  cadastro, entrar, esqueci-minha-senha, redefinir-senha, logout
│   └── */form/action.ts     Server Action de cada formulário
├── api/
│   ├── auth/[...nextauth]/  handlers do Auth.js
│   ├── diagnostico-fide/    diagnóstico das consultas oficiais (temporária)
│   ├── email/               envio por fluxo (send.ts)
│   └── email-elements/      templates React Email
├── gerenciamento/           área do administrador
│   ├── torneios/            lista, criação e edição de torneios
│   │   └── [torneio]/       analisar jogadores, excluir inscrições, editar
│   └── usuarios/            promoção e rebaixamento de contas
├── minhas-inscricoes/       histórico do jogador e edição de inscrição
├── torneios-abertos/        lista pública e formulário de inscrição
│   └── [torneio]/form/      consulta FIDE/CBX, seleção de categoria, envio
├── layout.tsx               cabeçalho, rodapé e metadados
└── page.tsx                 página inicial
components/                  header, footer, inputs, logo, botões
lib/
├── auth-guard.ts            fronteira de autorização (requireUser/requireAdmin)
├── regras-inscricao.ts      regras puras de elegibilidade
├── inscricao-duplicada.ts   identidade do jogador por ID FIDE/CBX
├── comprovante.ts           validação de upload
├── password.ts              requisitos de senha
├── classifyTime.ts          bullet/blitz/rapid/standard
├── rate-limit.ts            limitador em memória
├── db.ts                    Prisma com driver adapter pg
├── supabase.ts              client privilegiado (server-only)
└── user.ts                  consulta e verificação de credenciais
prisma/                      schema e migrações
scripts/                     seeds, utilitários de inspeção e o Worker da FIDE
tests/                       suíte Vitest + stub de `server-only`
```

---

## Limitações conhecidas

Pontos identificados e ainda abertos, registrados de forma explícita para quem assumir o projeto:

- **O limitador de taxa é por instância.** O mapa em memória em `lib/rate-limit.ts` reinicia quando a
  instância é reciclada e não é compartilhado entre instâncias serverless. Serve para conter abuso
  proporcional, não ataque distribuído. A evolução natural é uma tabela no banco ou um cache
  compartilhado.
- **A checagem de duplicidade não tem restrição no banco.** Como uma conta pode ter várias inscrições no
  mesmo torneio, a chave única não pode ser `[id_usuario, id_torneio]`, e a garantia fica na aplicação.
  Duas requisições simultâneas do mesmo jogador podem passar as duas pela verificação — risco residual
  conhecido, resolvido na operação pela análise do árbitro.
- **A consulta à FIDE depende do IP de origem.** Sem `FIDE_PROXY` configurado, ela não funciona em
  ambiente de nuvem. A inscrição continua concluível nesse caso: o dado oficial apenas enriquece o
  cadastro, e o árbitro completa o que faltar.
- **`/api/diagnostico-fide` é uma rota de diagnóstico**, não parte do produto, e pode ser removida.
- **A exportação para o Swiss Manager é por arquivo `.txt`.** Formatos `.csv` e `.xlsx` estão previstos no
  código, mas desativados na interface.

---

## Autor

**Henrique Fischborn**

Projeto desenvolvido para o Clube de Xadrez Araranguá, inicialmente como trabalho de conclusão de curso e
mantido em produção.

- Site: [cxararangua.com](https://cxararangua.com)
- Instagram: [@cxararangua](https://instagram.com/cxararangua)
- Contato: frankbeckerassessoria@gmail.com
