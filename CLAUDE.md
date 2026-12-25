# CLAUDE.md

Instruções para o Claude Code neste repositório. **O ponto de entrada comum a
todos os agentes é [`AGENTS.md`](./AGENTS.md)** — leia-o primeiro; este arquivo
só acrescenta o que é específico do Claude Code.

Contexto do projeto: sistema **CXA**, gerenciamento de inscrições em torneios de
xadrez do Clube de Xadrez de Araranguá. Next.js 16.5.3 (App Router), React 19,
TypeScript, Prisma 7, PostgreSQL/Supabase, Auth.js v5, Resend.

## 1. Leitura obrigatória por tarefa

Não carregue a documentação inteira. Leia o documento da área:

| Tarefa | Documento |
| --- | --- |
| Contexto geral, papéis, o que está implementado | [`docs/OVERVIEW.md`](./docs/OVERVIEW.md) |
| Regra de negócio (inscrição, categoria, divisão, rating, status) | [`docs/BUSINESS_RULES.md`](./docs/BUSINESS_RULES.md) |
| Server Action / rota / contrato | [`docs/API.md`](./docs/API.md) |
| Validação e fluxo de servidor | [`docs/BACKEND.md`](./docs/BACKEND.md) |
| Tela, componente, CSS | [`docs/FRONTEND.md`](./docs/FRONTEND.md) |
| Banco, schema, migration | [`docs/DATABASE.md`](./docs/DATABASE.md) |
| Autenticação/papéis | [`docs/SECURITY.md`](./docs/SECURITY.md) |
| Rodar, variáveis, scripts | [`docs/DEVELOPMENT.md`](./docs/DEVELOPMENT.md) |
| Escolher ou achar arquivo | [`docs/PROJECT_STRUCTURE.md`](./docs/PROJECT_STRUCTURE.md) |
| Sintoma de erro | [`docs/TROUBLESHOOTING.md`](./docs/TROUBLESHOOTING.md) |
| Antes de "consertar" algo estranho | [`docs/KNOWN_ISSUES.md`](./docs/KNOWN_ISSUES.md) |
| Antes de reverter um padrão | [`docs/DECISIONS.md`](./docs/DECISIONS.md) |
| Estilo de código e marcadores de módulo | [`docs/CONVENTIONS.md`](./docs/CONVENTIONS.md) |
| Como trabalhar (tickets, branches, worktrees, conflitos) | [`docs/AGENT-PROTOCOL.md`](./docs/AGENT-PROTOCOL.md) |

Índice completo: [`docs/README.md`](./docs/README.md).

## 2. Específico do Claude Code

### Ferramentas e fluxo

- Prefira `Grep`/`Glob`/`Read` a comandos de shell equivalentes.
- **Não rode `next dev` nem `next build` para "ver se funciona"** sem necessidade:
  `next dev` reescreve os blocos automáticos do `AGENTS.md` e ocupa a porta.
  Para checagem, use `npx tsc --noEmit`.
- **Rode `npm test` sempre**: 264 testes unitários, segundos, e é a checagem
  mais útil depois do `tsc`. A suíte de integração (`npm run test:integracao`)
  exige o schema Postgres isolado criado e **nunca** rode sem `CXA_TEST_SCHEMA` —
  ela apaga o banco antes de cada caso.
- `npm run lint` também já falha antes de qualquer mudança. Rode `npx eslint
  <arquivo>` só nos arquivos que você tocou.
- Não use `Read` em `generated/prisma/**` inteiro nem em `package-lock.json`:
  são grandes e derivados.

### Next.js 16

O `AGENTS.md` abre com um aviso gerado pelo próprio `next dev`: esta versão tem
mudanças em relação ao que você aprendeu. **Verifique em
`node_modules/next/dist/docs/` antes de afirmar como uma API se comporta.**
Resumo do que muda aqui:
[`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md#9-nextjs-16-o-que-é-diferente).

Os blocos `<!-- BEGIN:nextjs-agent-rules -->` e `<!-- BEGIN:nextjs-agent-upgrade -->`
do `AGENTS.md` são reescritos por `next dev`. Não os remova de um diff.

### Commits

- Mensagem em **português**, no estilo do histórico (curta, descrevendo o
  defeito ou o comportamento).
- **Não adicionar `Co-Authored-By` de IA** — é uma preferência já registrada
  deste projeto.
- Trabalhe em branch; `main` é a única linha ativa hoje
  (`backup-antes-de-editar` é backup, não recebe trabalho).
- Não faça `git push --force`, `git reset --hard` nem reescreva histórico sem
  pedido explícito.

### Memória

Este projeto mantém memória persistente em
`~/.claude/projects/C--Users-Micro-Desktop-playground-cxa/memory/` (fora do
repositório, na pasta do usuário). Consulte-a no início de tarefas longas (ela
guarda preferências como a regra acima) e atualize quando o usuário confirmar uma
decisão durável. **Não** copie para a memória o que já está nesta documentação ou
no histórico do git.

## 3. Regras que mais quebram código aqui

Repetidas de propósito, porque são as que mais causam regressão:

1. **Página nova em `/gerenciamento` nasce sem autorização.** Copie
   `await requireAdminPage()` (`lib/auth-page.ts`) da página vizinha. Não use
   `requireAdmin()` direto em página: ele **lança**, e a exceção no render vira
   a tela de erro padrão do Next.
2. **Toda Server Action é endpoint POST público.** Autorize na primeira linha e
   não devolva dado de outro usuário.
3. **Há duplicatas.** Antes de corrigir, procure a segunda cópia
   (`grep -rn` pelo identificador exato).
4. **Não faça `grep` por conceito.** `id_torneio` encontra tudo; `torneioId`
   encontra nada. Nomes do banco são `snake_case` e têm grafias herdadas
   (`incricao` sem "s", `date_inscri`).
5. **`params` de rota dinâmica chegam percent-encoded** — use `slugToTitle`.
6. **Não transforme regra de cliente em única fonte.** O servidor sempre
   revalida.
7. **Não altere schema/banco sem autorização** — não há migrations que
   descrevam o banco ([`docs/DATABASE.md`](./docs/DATABASE.md)).
8. **Não renomeie** `app/not-found-page.css`, `--ligthblue`, `--ligthgray`,
   `components/TournmentProvider.tsx` (sem o "a").

## 4. O que relatar ao finalizar

Curto e verificável:

1. o que mudou (arquivos + comportamento);
2. comando exato de validação e resultado;
3. o que **não** foi validado e por quê;
4. o que ficou pendente (bloqueio técnico ou decisão de produto);
5. documentos atualizados, ou por que nenhum.

Se um passo depende de autorização humana (lista em
[`docs/AGENT-PROTOCOL.md`](./docs/AGENT-PROTOCOL.md#10-quando-uma-decisão-exige-autorização-humana)),
diga isso em vez de executar.
