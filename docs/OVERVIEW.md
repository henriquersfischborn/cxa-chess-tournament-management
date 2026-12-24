# Visão geral do sistema

> Documento de contexto. Leia antes de qualquer alteração e depois siga para
> [`ARCHITECTURE.md`](./ARCHITECTURE.md) ou [`BUSINESS_RULES.md`](./BUSINESS_RULES.md),
> conforme a tarefa.

## 1. O que é

**CXA** é um sistema web para o **Clube de Xadrez de Araranguá** (SC) que
centraliza a inscrição de jogadores em torneios de xadrez, confere seus dados
nas bases oficiais da **FIDE** e da **CBX**, guarda o comprovante de pagamento e
entrega ao árbitro uma única tela de conferência, de onde sai o arquivo de
importação do **Swiss Manager** (programa usado para o emparceiramento).

O sistema está publicado em <https://www.cxararangua.com.br/> (ver
[`README.md`](../README.md) e [`DEPLOYMENT.md`](./DEPLOYMENT.md)).

O código foi desenvolvido como trabalho de conclusão de curso (TCC) e continua
em manutenção. Ver §5 para a diferença entre o que o artigo descreve e o que o
código faz hoje.

## 2. Problema que o sistema resolve

O fluxo anterior, descrito no artigo de referência (ver
[`REFERENCIA-ARTIGO.md`](./REFERENCIA-ARTIGO.md)):

1. o jogador enviava a inscrição **por e-mail**;
2. o árbitro conferia **manualmente** cada dado nos sites da FIDE e da CBX;
3. os inscritos eram organizados **em planilhas** montadas à mão;
4. a lista final era digitada de novo no Swiss Manager.

O ponto crítico é que um único campo errado — sobretudo `rating`, `ID FIDE`,
`ID CBX` ou data de nascimento — contamina o rating de **todos** os inscritos
daquele torneio no cálculo da federação, e o árbitro responde por isso. O
sistema existe para tirar do árbitro a digitação e a conferência repetitiva,
mantendo a decisão final (confirmar ou recusar) sob responsabilidade dele.

## 3. Público-alvo e papéis

O sistema tem três níveis de acesso, controlados por duas colunas booleanas na
tabela `usuario` (`prisma/schema.prisma:10-18`).

| Papel | Como é definido | O que pode fazer |
| --- | --- | --- |
| **Visitante** | sem sessão | Home institucional; `/torneios-abertos` (redireciona para `/entrar`) |
| **Jogador** | linha em `usuario` com `admin = false` | Tudo do visitante + inscrever-se, gerenciar as próprias inscrições, pedir cancelamento |
| **Administrador / árbitro** | `usuario.admin = true` | Todo `/gerenciamento`: criar e editar torneios, abrir/fechar inscrições, analisar/confirmar/recusar inscrições, exportar Swiss Manager, promover outros usuários |

A coluna `usuario.socio` existe no schema e é lida por
`lib/auth-guard.ts:82-87` (vai para `SessionUser.socio`), mas **nenhuma regra de
negócio ou tela a utiliza hoje**. Trate-a como reservada.

Detalhes de autorização em [`SECURITY.md`](./SECURITY.md).

## 4. Fluxos principais

```mermaid
flowchart TD
    subgraph Jogador
        A[Jogador entra ou se cadastra] --> B[Lista de torneios abertos]
        B --> C[Escolhe torneio]
        C --> D[Informa nome, cidade, clube,<br/>nascimento, gênero e IDs]
        D --> E{Sistema consulta<br/>FIDE e CBX}
        E --> F[Categoria e divisão<br/>sugeridas]
        F --> G[Valor + chave PIX<br/>+ comprovante]
        G --> H[Inscrição criada<br/>status Pendente]
        H --> I[E-mails: jogador<br/>e organizadores]
    end

    subgraph Árbitro
        J[Gerenciamento de torneios] --> K[Tela de análise<br/>de inscrições]
        K --> L[Confere dados e comprovante]
        L --> M{Decisão}
        M -->|Confirmar| N[Status Confirmada<br/>e-mail de confirmação]
        M -->|Recusar| O[Status Recusada]
        L --> P[Corrige campos à mão]
        N --> Q[Exporta TXT<br/>para Swiss Manager]
    end

    H --> K
```

O passo a passo de cada fluxo, com arquivos e funções, está em
[`WORKFLOWS.md`](./WORKFLOWS.md). As regras aplicadas em cada passo estão em
[`BUSINESS_RULES.md`](./BUSINESS_RULES.md).

## 5. Funcionalidades: implementado, parcial e planejado

A tabela abaixo é a **fonte de verdade** sobre maturidade. O artigo de referência
e o `README.md` às vezes descrevem como pronto algo que está incompleto — a
coluna "Situação real" registra o que o código faz.

### Requisitos funcionais do artigo (Quadro 1)

| Código | Requisito (artigo) | Situação real no código |
| --- | --- | --- |
| RF01 | Cadastrar jogadores | **Implementado** — `app/(auth)/cadastro/form/action.ts`; contas criadas por e-mail/senha (argon2) ou por Google (`auth.ts:34-44`). Não há perfil de jogador: o cadastro cria só `usuario.email` + `usuario.password`. |
| RF02 | Visualizar torneios disponíveis | **Implementado, mas exige login** — `app/page.tsx:20-46` (home) e `app/torneios-abertos/page.tsx`. `proxy.ts:53-57` redireciona anônimos de `/torneios-abertos` para `/entrar?urlBack=…`, embora o link esteja no menu para todos (`components/header/menuList.tsx:28`). |
| RF03 | Realizar inscrições individuais | **Implementado** — `app/torneios-abertos/[torneio]/form/submit-inscription.ts`. Uma conta pode inscrever **vários** jogadores; "individual" no artigo significa "uma inscrição por jogador", não "uma por conta". |
| RF04 | Integrar verificação de dados em sites oficiais (FIDE/CBX), com preenchimento automático | **Implementado** — `app/torneios-abertos/[torneio]/form/verify-player.ts` faz scraping com Cheerio. A FIDE recusa IP de nuvem (Vercel), então a consulta passa por um Cloudflare Worker configurado em `FIDE_PROXY`, que **está ativo em produção**; a chave desse Worker foi perdida (ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md#k5-fide_proxy-existe-em-produção-mas-a-chave-do-worker-foi-perdida)). |
| RF05 | Atualizar e cancelar inscrições, além de gerenciar reembolsos | **Parcial** — atualizar: `app/minhas-inscricoes/[inscricao]/editar-informacoes/`; cancelar: o jogador apenas **solicita** por e-mail ao árbitro (`app/minhas-inscricoes/action.ts`) e a remoção é manual (`.../deletar-jogadores/action.ts`). **Reembolso não existe** em nenhuma forma (nem campo, nem fluxo, nem status). |
| RF06 | Criar e personalizar torneios pelo administrador | **Implementado** — `app/gerenciamento/torneios/adicionar-torneio/` e `.../[torneio]/editar/`. Cartaz, regulamento e QR Code PIX são enviados ao Supabase Storage nos caminhos `folders/<id>`, `regulamentos/<id>` e `qrCodes/<id>`. |
| RF07 | Gerar automaticamente relatórios e listas de jogadores para arbitragem | **Implementado com ressalvas** — exportação TXT em `app/gerenciamento/torneios/[torneio]/analisar-jogadores/client/generateTXT.ts`, mas o filtro de status está **desativado** (`|| true` na linha 32): exporta todos os inscritos, não só os confirmados. Ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md). |
| RF08 | Validar inscrições, mantendo-as pendentes até confirmação manual do árbitro | **Implementado** — enum `status_inscripition` (`Pendente` padrão, `Confirmada`, `Recusada`) em `prisma/schema.prisma:127-131`; a confirmação manual é a única forma de mudar o status. |
| RF09 | Enviar notificações e confirmações aos usuários | **Implementado** — 7 e-mails transacionais via Resend + React Email em `app/api/email/`. Enviados com `after()` (`next/server`), ou seja, depois da resposta ao usuário. |

### Requisitos não funcionais do artigo (Quadro 2)

| Código | Requisito | Situação real |
| --- | --- | --- |
| RNF01 | Interface intuitiva e design responsivo | **Parcial** — há um `responsive.css` por tela com breakpoint único de 768 px, mas as tabelas de análise e edição são largas e não há layout mobile dedicado. Ver [`FRONTEND.md`](./FRONTEND.md). |
| RNF02 | Compatibilidade com navegadores modernos | **Atendido por construção** — HTML/CSS/JS padrão, sem polyfills nem detecção de navegador (`app/page.tsx:12-16` lê o user-agent mas não usa o resultado). Não há matriz de navegadores testada. |
| RNF03 | Segurança e integridade no armazenamento | **Parcial, com dívidas** — hash argon2, token de reset com hash SHA-256, `requireAdmin()` em todas as páginas administrativas. Mas não há `@@unique` para impedir inscrição duplicada e o rate limit é em memória por instância. Ver [`SECURITY.md`](./SECURITY.md). |

### Funcionalidades presentes no código e ausentes do artigo

- Login social com Google (`auth.ts:79-82`, `components/auth/google-signin.tsx`).
- Recuperação e redefinição de senha por e-mail com token de uso único
  (`app/(auth)/esqueci-minha-senha/`, `app/(auth)/redefinir-senha/`).
- Promoção/rebaixamento de administradores (`app/gerenciamento/usuarios/changeFunction.ts`).
- Página de diagnóstico do acesso à FIDE (`app/api/diagnostico-fide/route.ts`).
- Exibição de QR Code PIX e chave PIX por torneio (`torneio.chave_pix`).

### Recursos abandonados ou pendentes (rastros no código)

- **Tela de tempos** (`/gerenciamento/tempos`) citada no menu comentado em
  `app/gerenciamento/menu.tsx:15-17`; a rota não existe. Os tempos vivem na
  tabela `tempo` e são escolhidos nos formulários de torneio.
- **Histórico de eventos** (`/gerenciamento/historico-de-eventos`,
  `/historico-de-eventos`, `/nossa-historia`): links comentados em
  `app/gerenciamento/menu.tsx:21-23` e `components/header/menuList.tsx:29-30`.
  Na home, a história do clube é conteúdo estático (`app/page.tsx:219-235`).
- **Chave de ativação de torneio** (`components/ui/switch/`): componente
  completo e nunca usado fora de blocos comentados em
  `app/gerenciamento/torneios/page.tsx:132-140,214-222`. Não há coluna de
  "ativo/inativo" no schema; a visibilidade do torneio é derivada de
  `inscri_closed_by_arbiter` + data (`app/page.tsx:36-43`).
- **Reembolso** (RF05): sem implementação.

## 6. Divergências entre o artigo e o código

O artigo (`TCC - Sistema para Gerenciamento de Torneios de Xadrez.pdf`) é fonte
**complementar**. Onde ele conflita com o código, vale o código. As divergências
conhecidas estão em [`REFERENCIA-ARTIGO.md`](./REFERENCIA-ARTIGO.md#7-divergências-entre-o-artigo-e-o-código);
as três mais importantes:

1. **Status de validação.** O artigo afirma que a validação foi feita só com
   testes internos e que "a aplicação em um torneio real permanece como etapa
   futura". O `README.md:1` exibe o selo `status: em produção` e o sistema está
   publicado no domínio do clube. As duas afirmações são compatíveis apenas se
   "em produção" significar "hospedado", não "validado em evento real".
2. **Reembolso.** O artigo lista reembolso no RF05; não existe no código.
3. **Filtro da exportação.** O artigo descreve a geração do arquivo como
   "lista de confirmados"; o código exporta todos os inscritos.

## 7. Limites de escopo (o que este sistema não faz)

Não confunda o CXA com um sistema de arbitragem:

- **Não gera emparceiramento.** O cruzamento das rodadas é feito pelo Swiss
  Manager, a partir do arquivo TXT exportado.
- **Não processa pagamento.** O PIX é combinado fora do sistema; o jogador
  anexa a imagem do comprovante e o árbitro confere visualmente. Não há
  integração com banco, gateway ou conciliação automática.
- **Não calcula rating.** Os ratings são copiados da FIDE e da CBX.
- **Não controla resultados, rodadas, mesas ou classificação.** As colunas
  `Pts`, `Des1`..`Des6`, `Clas` do arquivo exportado saem zeradas de propósito
  (`generateTXT.ts:49-56`).
- **Não emite documento fiscal** nem comprovante de pagamento.

## 8. Glossário

Termos que aparecem no código, nos comentários e nos e-mails.

| Termo | Significado no contexto deste sistema |
| --- | --- |
| **FIDE** | Federação Internacional de Xadrez. Mantém o rating internacional (`ratings.fide.com`). |
| **CBX** | Confederação Brasileira de Xadrez (`cbx.org.br`). Mantém o rating nacional e o ID CBX. |
| **ID FIDE / ID CBX** | Identificadores numéricos do jogador em cada entidade. São a chave de identidade usada para detectar duplicidade (`lib/inscricao-duplicada.ts`). |
| **Rating** | Pontuação que classifica o jogador. Existe em três classes de tempo: *standard* (clássico), *rapid* (rápido) e *blitz*. |
| **Classificação de tempo** | `bullet` (< 3), `blitz` (< 10), `rapid` (< 60), `standard` (≥ 60), calculada por `lib/classifyTime.ts` sobre `time + plus` do torneio. |
| **Categoria** | Faixa de anos de nascimento dentro de um torneio (ex.: Sub 12), com valor de inscrição próprio e uma divisão padrão. Tabela `categoria`. |
| **Divisão** | Agrupamento de categorias por gênero e/ou absoluto. Tabela `divisoes`; `isAbsolute` marca a divisão absoluta. |
| **Divisão absoluta** | Divisão que aceita qualquer jogador, independentemente de sexo e idade. Quando existe, o formulário oferece ao jogador a escolha entre a divisão da categoria e a absoluta. |
| **Inscrição** (`incricao`) | Registro de um jogador em um torneio. O nome da tabela está **sem o "s"** de "inscrição" — é assim no banco, no Prisma e no código. |
| **Comprovante** | Imagem do pagamento da inscrição, enviada ao bucket `publics` do Supabase, caminho `comprovantes/<torneio>/<usuario>/<uuid da inscrição>`. |
| **Emparceiramento** | Definição de quem joga contra quem em cada rodada. Feito fora do sistema. |
| **Swiss Manager** | Software de arbitragem que recebe o arquivo TXT gerado em `generateTXT.ts`. |
| **Título** | Titulação FIDE (`gm`, `im`, `fm`, `cm`, `wgm`, `wim`, `wfm`, `wcm`), guardada em minúsculas na coluna `incricao.titulo`. |
| **Slug do torneio** | O título do torneio codificado para a URL: espaços viram `~`, o resto é percent-encoded (`lib/torneio-slug.ts`). |
| **Árbitro** | No código e na documentação, é sinônimo do usuário administrador do clube. |

## 9. Mapa da documentação

| Preciso… | Leia |
| --- | --- |
| entender como as peças se encaixam | [`ARCHITECTURE.md`](./ARCHITECTURE.md) |
| achar um arquivo | [`PROJECT_STRUCTURE.md`](./PROJECT_STRUCTURE.md) |
| implementar uma regra de inscrição/categoria | [`BUSINESS_RULES.md`](./BUSINESS_RULES.md) |
| mexer em banco/Prisma | [`DATABASE.md`](./DATABASE.md) |
| criar ou alterar endpoint/action | [`API.md`](./API.md) |
| mexer em tela | [`FRONTEND.md`](./FRONTEND.md) |
| mexer em validação de servidor | [`BACKEND.md`](./BACKEND.md) |
| rodar o projeto | [`DEVELOPMENT.md`](./DEVELOPMENT.md) |
| escrever teste | [`TESTING.md`](./TESTING.md) |
| publicar | [`DEPLOYMENT.md`](./DEPLOYMENT.md) |
| revisar segurança | [`SECURITY.md`](./SECURITY.md) |
| resolver um erro | [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md) |
| seguir o padrão de código do projeto | [`CONVENTIONS.md`](./CONVENTIONS.md) |
| seguir um fluxo ponta a ponta | [`WORKFLOWS.md`](./WORKFLOWS.md) |
| saber o que está quebrado | [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) |
| saber por que algo é assim | [`DECISIONS.md`](./DECISIONS.md) |
| comparar com o TCC | [`REFERENCIA-ARTIGO.md`](./REFERENCIA-ARTIGO.md) |
| trabalhar em equipe/agente | [`AGENT-PROTOCOL.md`](./AGENT-PROTOCOL.md) |
