# Protocolo de trabalho para agentes de IA

> Procedimento operacional. Este documento responde a "como agir" neste
> repositório; o "o que existe" está nos demais documentos, e o índice geral é
> [`README.md`](./README.md).

## 1. Regra zero: contexto antes de código

Não altere nenhum arquivo antes de conseguir responder a estas quatro perguntas:

1. **Onde mora a regra?** A lógica está em `lib/`, em uma action, em uma página
   ou em um Client Component? (Mapa rápido em
   [`PROJECT_STRUCTURE.md`](./PROJECT_STRUCTURE.md#8-onde-está-o-quê--índice-por-tarefa).)
2. **Existe uma segunda cópia?** Este projeto tem duplicações conhecidas: dois
   cálculos de categoria, dois formulários de torneio quase idênticos, duas
   cópias de `verifydates.ts` e `catArea.tsx`, duas versões de `redirect.ts`, uma
   cópia de `classifyTime` em `app/page.tsx`. Corrigir em um lugar só é o erro
   mais comum aqui.
3. **Quem valida isso no servidor?** Toda regra que vale tem uma validação de
   servidor, mesmo quando o cliente já validou. Se você mexeu na regra, mexeu nas
   duas.
4. **Isso quebra um teste ou um contrato documentado?** Ver
   [`TESTING.md`](./TESTING.md) e [`API.md`](./API.md).

Se faltar informação, **leia o código**. Não invente comportamento de framework:
este projeto usa Next.js 16.4.3, que difere do que você provavelmente aprendeu.
Consulte `node_modules/next/dist/docs/` antes de afirmar como uma API se comporta
(é o que o `AGENTS.md` da raiz determina).

## 2. Roteiro para uma tarefa nova

```mermaid
flowchart TD
    A["Receber a tarefa"] --> B["Classificar a área<br/>(ver tabela §3)"]
    B --> C["Ler os documentos listados na área"]
    C --> D["Localizar os arquivos reais<br/>(grep pelo símbolo, não pelo conceito)"]
    D --> E{"Existe duplicata<br/>da lógica?"}
    E -->|sim| F["Planejar a mudança nas duas<br/>ou justificar por que só uma"]
    E -->|não| G["Implementar a menor mudança que resolve"]
    F --> G
    G --> H["npx tsc --noEmit"]
    H --> I["npx eslint nos arquivos tocados"]
    I --> J["Teste manual do fluxo<br/>(DEVELOPMENT.md §8)"]
    J --> K["Atualizar a documentação afetada"]
    K --> L["Commit"]
```

## 3. Identificar os arquivos relevantes por tipo de tarefa

| Tipo de tarefa | Documentos a ler | Comece por |
| --- | --- | --- |
| Regra de inscrição, categoria, divisão | [`BUSINESS_RULES.md`](./BUSINESS_RULES.md) | `lib/regras-inscricao.ts` |
| Formulário de inscrição | [`FRONTEND.md`](./FRONTEND.md), [`BACKEND.md`](./BACKEND.md) | `app/torneios-abertos/[torneio]/form/` |
| Edição de inscrição pelo jogador | [`BUSINESS_RULES.md`](./BUSINESS_RULES.md), [`BACKEND.md`](./BACKEND.md) | `app/minhas-inscricoes/[inscricao]/editar-informacoes/` |
| Tela administrativa | [`SECURITY.md`](./SECURITY.md), [`FRONTEND.md`](./FRONTEND.md) | a própria `page.tsx` — **confira se ela tem `requireAdmin()`** |
| Consulta FIDE/CBX | [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md#2-a-consulta-à-fide-falha-em-produção) | `verify-player.ts` |
| Banco, coluna, relação | [`DATABASE.md`](./DATABASE.md) | `prisma/schema.prisma` |
| E-mail | [`API.md`](./API.md) | `app/api/email-elements/` (template) e `app/api/email/*/send.ts` |
| Autenticação, sessão, papel | [`SECURITY.md`](./SECURITY.md) | `auth.ts`, `lib/auth-guard.ts`, `proxy.ts` |
| Estilo / responsividade | [`FRONTEND.md`](./FRONTEND.md#4-estilos) | `<rota>/unique.css` + `responsive.css` |
| Deploy, variável de ambiente | [`DEPLOYMENT.md`](./DEPLOYMENT.md) | — |
| "Está quebrado e não sei por quê" | [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md) | — |

### Como localizar um símbolo

```bash
# pelo nome exato da função/coluna
grep -rn "validarCategoria" app lib

# pela mensagem que o usuário vê
grep -rn "Não foi possível enviar o comprovante" app lib
```

Prefira `grep` pelo **identificador exato** ao invés de buscar "por assunto".
`id_torneio` encontra tudo; `torneioId` não encontra nada.

## 4. Trabalhar com tickets e GitHub Issues

O repositório **não tem** template de issue, `CONTRIBUTING.md`, CI configurado
(não existe `.github/workflows/`) nem histórico de Pull Requests — o
desenvolvimento foi feito por commits diretos em `main`. Não invente processos
que não existem; siga o que está abaixo.

**Se receber uma issue/ticket**, extraia antes de codar:

| Extraia | Por que |
| --- | --- |
| Sintoma observável | define o "pronto" |
| Rota/URL e papel do usuário (jogador, admin, anônimo) | define qual camada olhar |
| Passos de reprodução | vira o teste manual |
| Expectativa vs. comportamento atual | evita corrigir o que é regra |

**Antes de fechar**, confirme e relate:

- o que mudou (arquivo e comportamento),
- o que **não** mudou (para não gerar expectativa),
- o que ficou pendente e por quê,
- como foi validado (comando e/ou roteiro manual).

Se a issue descreve algo que **é regra deliberada** (ex.: "jogador sem ID não é
bloqueado na duplicidade"), diga isso em vez de "corrigir". As regras deliberadas
estão marcadas em [`DECISIONS.md`](./DECISIONS.md) e
[`BUSINESS_RULES.md`](./BUSINESS_RULES.md).

## 5. Preservar funcionalidade existente

A rede de segurança é parcial:

- `npm test` executa (264 casos unitários) e `npm run test:integracao` roda 50
  casos contra um banco isolado — ver [`TESTING.md`](./TESTING.md). Mas nada
  cobre renderização de tela nem `proxy.ts`;
- `npm run lint` já falha antes de você chegar (61 erros / 102 avisos);
- não há CI: **nada roda automaticamente** em push ou PR.

Portanto:

1. **`npx tsc --noEmit` é o único portão confiável.** Ele precisa passar.
2. **Não reformate arquivo que você não precisou tocar.** O diff precisa deixar
   claro o que mudou; reformatação esconde regressão.
3. **Não "limpe" código aparentemente inútil sem verificar.** `getInformations.ts`
   tem um bloco comentado que é histórico; `components/ui/switch` parece morto
   mas pode ser recurso pendente; `classifyTime` duplicado em `app/page.tsx`
   existe porque a versão de `lib/` é `async`.
4. **Não altere regra de negócio "de passagem".** Se a sua tarefa é de UI,
   mudanças em `lib/regras-inscricao.ts` exigem justificativa própria.
5. **Mantenha os comentários que explicam armadilhas.** Eles registram defeitos
   já corrigidos (FIDE com corpo vazio, `params` percent-encoded, CSS do logout).
   Apagar o comentário convida o bug de volta.

## 6. Branches e Git Worktrees

O estado atual é uma única linha (`main`) e uma branch de backup
(`backup-antes-de-editar`, que **não** deve receber trabalho).

**Regra:** trabalhe em branch, mesmo sozinho.

```bash
git switch -c fix/duplicidade-inscricao
# ... trabalho ...
git switch main && git merge --no-ff fix/duplicidade-inscricao
```

**Quando usar Git Worktree.** Quando precisar de dois estados do repositório ao
mesmo tempo — por exemplo, comparar o comportamento antes/depois de uma correção
na consulta à FIDE, ou rodar dois agentes em tarefas independentes:

```bash
git worktree add ../cxa-fide fix/fide-proxy
cd ../cxa-fide && npm install      # cada worktree precisa das suas dependências
```

Cuidados específicos deste projeto, porque **o banco é compartilhado**:

- `generated/prisma/` **não** é versionada: cada worktree precisa do seu
  `npm install`.
- Cada worktree terá seu próprio `.env`, que você precisa criar.
- **Apontar dois ambientes para o mesmo banco de produção** e rodar
  `scripts/reset-data.js` em um deles apaga os dados do outro. Scripts
  destrutivos exigem banco descartável — ver
  [`DEPLOYMENT.md`](./DEPLOYMENT.md#1-ambientes).
- `npm run dev` usa a porta 3000; um segundo worktree precisa de
  `npm run dev -- -p 3001`.

## 7. Evitar conflito com outro agente trabalhando ao mesmo tempo

Não há coordenação automática entre agentes neste repositório. Reduza a
probabilidade de colisão:

1. **Delimite a área por arquivo, não por assunto.** "Vou mudar
   `lib/regras-inscricao.ts`" é coordenável; "vou melhorar a inscrição" não é.
2. **Trabalhe em worktree separada** quando a tarefa for ampla (§6).
3. **Faça commits pequenos e frequentes.** O outro agente vê o que já foi feito
   sem precisar perguntar.
4. **Antes de começar, verifique o estado:** `git status` e `git log --oneline -5`.
   Um `git status` com arquivos alterados que você não alterou é sinal de outro
   agente trabalhando.
5. **Não rebase nem force-push em branch compartilhada.**
6. **Arquivos de alto risco de colisão** (evite tocar sem necessidade, e avise se
   for tocar): `package.json`, `package-lock.json`, `prisma/schema.prisma`,
   `AGENTS.md` (o `next dev` o reescreve), `app/layout.tsx`,
   `lib/auth-guard.ts`.
7. **Se encontrar um arquivo já modificado por outra pessoa/agente**, não o
   reverta. Leia, entenda, e adapte o seu trabalho a ele.

## 8. Commits

- **Idioma:** português, como todo o histórico.
- **Mensagem:** descreva o **defeito corrigido** ou o **comportamento
  adicionado**, no estilo do histórico (`"Correção erros nos titulos"`,
  `"Btn google pra cima no cadastro"`). Commits pequenos, um assunto cada.
- **Não adicione coautor de IA.** A regra do projeto é explícita: nenhuma linha
  `Co-Authored-By` de IA nas mensagens de commit.
- **Não use `--no-verify`**, não pule hooks, não assine por outra pessoa.
- **Não commite** `.env`, `.env.local`, `generated/`, `.next/` — já estão no
  `.gitignore`; se aparecerem em `git status`, algo está errado.
- **`AGENTS.md` da raiz é reescrito automaticamente** por `next dev`. Se ele
  aparecer modificado, commite junto com o seu trabalho (é o que o próprio
  arquivo orienta); removê-lo do diff só recria a alteração.

## 9. Validar antes de entregar

```bash
npx tsc --noEmit                       # precisa passar, sem saída
npx eslint <arquivos que você alterou>  # não adicione erro novo
git diff                               # revise o próprio diff
```

E o roteiro manual correspondente, em
[`DEVELOPMENT.md`](./DEVELOPMENT.md#8-teste-manual-mínimo-por-área). Se não puder
testar manualmente (sem banco, sem credenciais), **diga isso explicitamente** no
relatório final — não afirme que funciona.

## 10. Quando uma decisão exige autorização humana

Pare e pergunte antes de:

| Ação | Por quê |
| --- | --- |
| Alterar `prisma/schema.prisma` | não há migration correspondente; a mudança pode exigir intervenção manual no Supabase de produção ([`DATABASE.md`](./DATABASE.md#4-migrations)) |
| Rodar `prisma db push`, `db pull` ou qualquer DDL | pode alterar/perder dados de produção |
| Rodar `scripts/reset-data.js` | **apaga todo o banco e todo o Storage** |
| Rotacionar `AUTH_SECRET` | invalida todas as sessões ativas |
| Alterar `lib/auth-guard.ts` ou `proxy.ts` | é a fronteira de autorização do sistema |
| Alterar uma regra marcada como deliberada em [`DECISIONS.md`](./DECISIONS.md) | alguém decidiu assim por um motivo registrado |
| Trocar/remover dependência de `package.json` | afeta build e deploy |
| Criar migration, baseline de migrations ou alterar `prisma.config.ts` | muda o fluxo de banco de todo mundo |
| Alterar a política de acesso ao Storage (`bucket publics` é público) | exposição de dados |
| Publicar/deployar em produção | visível a usuários reais |
| Mover/renomear arquivo de rota | quebra URLs divulgadas (o título do torneio é a URL) |
| Resolver as divergências da tabela F de [`DECISIONS.md`](./DECISIONS.md) | são decisões de produto, não técnicas |

**O que não precisa perguntar:** organização de documentação, redação de
comentários, correção de typo em texto, ajuste de formatação no arquivo que já
está alterando, escolha de nome de variável local.

## 11. Comunicar erro, limitação e tarefa incompleta

Ao terminar, o relatório precisa cobrir, nesta ordem:

1. **O que foi feito** — arquivos e comportamento.
2. **O que foi validado e como** — comando exato e resultado. Se `tsc` passa,
   diga; se não rodou nada, diga.
3. **O que não foi validado e por quê** — "sem banco configurado", "sem chave do
   Resend", "não consegui reproduzir o cenário".
4. **O que ficou pendente** — e se é bloqueio técnico ou decisão de produto.
5. **Riscos introduzidos** — inclusive os que você não conseguiu testar.
6. **Documentação atualizada** — quais documentos, ou por que nenhum.

### Não faça

- Não afirme que algo funciona sem ter verificado.
- Não esconda falha de teste ou de lint atrás de "pré-existente" sem dizer
  **qual** comando falhou e **o que** falhou.
- Não declare concluída uma tarefa cujo último passo depende de autorização
  humana.
- Não invente resultado de teste, de build ou de consulta externa.

## 12. Atualizar a documentação

Vale a tabela abaixo. "Obrigatório" significa que o PR/commit fica incompleto
sem isso.

| Você mudou | Atualize | Obrigatório? |
| --- | --- | --- |
| Uma regra de negócio | [`BUSINESS_RULES.md`](./BUSINESS_RULES.md) | sim |
| O schema/Prisma | [`DATABASE.md`](./DATABASE.md) (e [`DECISIONS.md`](./DECISIONS.md) se for decisão) | sim |
| Uma action, endpoint ou formato de retorno | [`API.md`](./API.md) | sim |
| Um arquivo/pasta de lugar, ou criou rota nova | [`PROJECT_STRUCTURE.md`](./PROJECT_STRUCTURE.md) e [`FRONTEND.md`](./FRONTEND.md) | sim |
| Uma integração ou variável de ambiente | [`DEVELOPMENT.md`](./DEVELOPMENT.md), [`DEPLOYMENT.md`](./DEPLOYMENT.md) | sim |
| Autenticação/autorização | [`SECURITY.md`](./SECURITY.md) | sim |
| Uma decisão arquitetural | [`DECISIONS.md`](./DECISIONS.md) | sim |
| Corrigiu um bug documentado | [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) (remova o item) | sim |
| Descobriu a causa de um sintoma | [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md) | recomendado |
| Adicionou teste | [`TESTING.md`](./TESTING.md) | recomendado |
| Comando novo no `package.json` | [`DEVELOPMENT.md`](./DEVELOPMENT.md#4-comandos) | recomendado |
| Apenas estilo/tela | [`FRONTEND.md`](./FRONTEND.md) só se mudou padrão/convenção | recomendado |

Regras de escrita da documentação:

- **Português**, objetividade, e **caminhos reais** (`app/…/action.ts:42`), não
  descrições vagas.
- **Referência cruzada** em vez de repetir conteúdo — documentos que se
  contradizem são piores que documentos incompletos.
- **Diferencie** o que está implementado, o que está parcial e o que é decisão
  deliberada. Nunca apresente suposição como fato: marque como **inferência**
  (como em [`DECISIONS.md`](./DECISIONS.md)).
- **Nunca** inclua valores de credenciais, tokens ou chaves.
