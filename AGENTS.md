<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

---

# CXA — instruções para agentes de IA

Sistema de gerenciamento de inscrições em torneios de xadrez do Clube de Xadrez
de Araranguá. Next.js 16.5.3 (App Router) · React 19 · TypeScript · Prisma 7 ·
PostgreSQL/Supabase · Auth.js v5 · Resend.

**A documentação completa está em [`docs/`](./docs/README.md).** Este arquivo é
o ponto de entrada: diz o que ler conforme a tarefa. Não duplique conteúdo dele.

> Os dois blocos acima (`nextjs-agent-rules` e `nextjs-agent-upgrade`) são
> reescritos automaticamente por `next dev`. **Não os remova** de um diff:
> voltam como alteração não commitada. Commite-os junto com o seu trabalho.

## 1. Antes de tocar em qualquer arquivo

1. **Leia o documento da área** (tabela da §3).
2. **Não invente comportamento de framework.** O Next.js aqui é 16.5.3:
   `middleware.ts` virou **`proxy.ts`**, `params` é uma `Promise`, e há outras
   diferenças. Consulte `node_modules/next/dist/docs/` antes de afirmar como uma
   API funciona. Resumo do que muda:
   [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md#9-nextjs-16-o-que-é-diferente).
3. **Procure a segunda cópia.** Este projeto tem duplicações reais: dois cálculos
   de categoria, dois formulários de torneio quase idênticos, duas cópias de
   `verifydates.ts`/`catArea.tsx`, `classifyTime` duplicado em `app/page.tsx`.
   Corrigir em um lugar só é o erro mais comum. Lista:
   [`docs/KNOWN_ISSUES.md`](./docs/KNOWN_ISSUES.md#k25-cópias-quase-literais-de-arquivos).
4. **Autorização:** toda página/ação sensível precisa de `requireUser()` ou
   `requireAdmin()` de `lib/auth-guard.ts` — em **página**, use os equivalentes
   de `lib/auth-page.ts` (`requireAdminPage()`/`requireUserPage()`), que desviam
   para `/` em vez de lançar. O layout de `/gerenciamento` **não
   protege** as páginas filhas. Ver
   [`docs/SECURITY.md`](./docs/SECURITY.md#2-a-fronteira-de-autorização).

## 2. Regras curtas que evitam a maioria dos erros

| Regra | Por quê |
| --- | --- |
| Página nova em `/gerenciamento` **começa** com `await requireAdminPage()` | o layout é Client Component e não checa nada; `requireAdmin()` direto estoura a tela de erro do Next |
| Server Action público = endpoint público. Autorize na primeira linha | `'use server'` expõe cada export |
| `import 'server-only'` em tudo que toca `db`, `service_role` ou segredo | o build falha se um Client Component importar |
| **Nunca** `'use server'` em módulo de `lib/` | transformaria funções internas em endpoints |
| Revalide no servidor todo dado manipulável (preço, categoria, status, papel) | o cliente pode ser burlado |
| Não devolva senha/token/hash no estado de formulário | o estado é serializado para o navegador |
| Use `slugToTitle` para ler `[torneio]` | `params` chegam percent-encoded |
| Datas de `data_nasc` formatam com `timeZone: 'UTC'` | a coluna é `Date` sem hora |
| Não renomeie `app/not-found-page.css` nem `--ligthblue`/`--ligthgray` | quebra silenciosa |
| Não implemente regra só no cliente | toda regra tem validação de servidor |

## 3. O que ler, por tipo de tarefa

| Tarefa | Leia |
| --- | --- |
| Regra de inscrição, categoria, divisão, rating | [`docs/BUSINESS_RULES.md`](./docs/BUSINESS_RULES.md) |
| Tela, formulário, estilo, responsividade | [`docs/FRONTEND.md`](./docs/FRONTEND.md) |
| Server Action, validação, integração | [`docs/BACKEND.md`](./docs/BACKEND.md) · [`docs/API.md`](./docs/API.md) |
| Banco, coluna, relação, Prisma | [`docs/DATABASE.md`](./docs/DATABASE.md) |
| Autenticação, permissão, dados sensíveis | [`docs/SECURITY.md`](./docs/SECURITY.md) |
| Rodar, instalar, variáveis de ambiente, scripts | [`docs/DEVELOPMENT.md`](./docs/DEVELOPMENT.md) |
| Teste | [`docs/TESTING.md`](./docs/TESTING.md) |
| Deploy, Vercel, proxy da FIDE | [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) |
| Algo está quebrado | [`docs/TROUBLESHOOTING.md`](./docs/TROUBLESHOOTING.md) |
| Defeitos e dívida conhecidos | [`docs/KNOWN_ISSUES.md`](./docs/KNOWN_ISSUES.md) |
| Fluxo ponta a ponta | [`docs/WORKFLOWS.md`](./docs/WORKFLOWS.md) |
| "Por que está assim?" | [`docs/DECISIONS.md`](./docs/DECISIONS.md) |
| Padrões de código | [`docs/CONVENTIONS.md`](./docs/CONVENTIONS.md) |
| Comparar com o TCC | [`docs/REFERENCIA-ARTIGO.md`](./docs/REFERENCIA-ARTIGO.md) |
| Procedimento completo de trabalho | [`docs/AGENT-PROTOCOL.md`](./docs/AGENT-PROTOCOL.md) |

O índice geral está em [`docs/README.md`](./docs/README.md).

## 4. Validar antes de entregar

```bash
npx tsc --noEmit                       # precisa passar — é o único portão confiável hoje
npx eslint <arquivos que você alterou>  # não adicione erro novo
```

Estado atual das ferramentas — **saiba disso antes de culpar sua mudança**:

| Comando | Estado |
| --- | --- |
| `npx tsc --noEmit` | passa limpo |
| `npm run lint` | **já falha** (61 erros, 102 avisos) |
| `npm test` | **já falha** (23/23 arquivos, falta config do Vitest) |

Como o `npm test` não roda, **teste manualmente** o fluxo que você alterou. O
roteiro está em
[`docs/DEVELOPMENT.md`](./docs/DEVELOPMENT.md#8-teste-manual-mínimo-por-área).

## 5. Pare e pergunte antes de

- alterar `prisma/schema.prisma`, rodar `prisma db push`/`db pull` ou qualquer DDL
- rodar `scripts/reset-data.js` (apaga banco e Storage inteiros)
- rotacionar `AUTH_SECRET` (invalida todas as sessões)
- alterar `lib/auth-guard.ts`, `proxy.ts` ou a política do bucket `publics`
- reverter decisão marcada como deliberada em [`docs/DECISIONS.md`](./docs/DECISIONS.md)
- trocar dependência, publicar em produção, mover/renomear arquivo de rota

Lista completa e justificada em
[`docs/AGENT-PROTOCOL.md`](./docs/AGENT-PROTOCOL.md#10-quando-uma-decisão-exige-autorização-humana).

## 6. Commits

- Mensagem em **português**, descrevendo o defeito ou o comportamento.
- **Não adicionar** linha `Co-Authored-By` de IA.
- Trabalhe em branch; `main` é a única linha ativa.
- Não use `--no-verify`, não pule hooks.

## 7. Ao terminar, relate

1. o que mudou (arquivos + comportamento);
2. o que foi validado e com qual comando;
3. o que **não** foi validado e por quê;
4. o que ficou pendente;
5. quais documentos você atualizou.

Não afirme que algo funciona sem ter verificado. Não esconda falha de teste ou
lint. Não invente resultado de build, teste ou consulta externa.
