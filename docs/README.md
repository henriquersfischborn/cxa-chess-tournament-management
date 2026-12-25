# Documentação do CXA

Sistema de gerenciamento de inscrições em torneios de xadrez do **Clube de Xadrez
de Araranguá**.

```
Sistema publicado: https://www.cxararangua.com.br/
Stack:             Next.js 16.5.3 · React 19 · TypeScript 6.0
                   PostgreSQL (Supabase) · Prisma 7 · Auth.js v5
```

Esta pasta é a documentação técnica. Foi escrita para que **um agente ou
desenvolvedor sem contexto prévio** consiga entender o sistema, achar o código e
executar uma tarefa com segurança.

---

## Por onde começar

| Você é / quer | Leia nesta ordem |
| --- | --- |
| **Agente de IA recebendo uma tarefa** | [`AGENT-PROTOCOL.md`](./AGENT-PROTOCOL.md) → documento da área (§ abaixo) |
| **Desenvolvedor novo no projeto** | [`OVERVIEW.md`](./OVERVIEW.md) → [`ARCHITECTURE.md`](./ARCHITECTURE.md) → [`DEVELOPMENT.md`](./DEVELOPMENT.md) |
| **Vai mexer em regra de negócio** | [`BUSINESS_RULES.md`](./BUSINESS_RULES.md) |
| **Vai mexer no banco** | [`DATABASE.md`](./DATABASE.md) |
| **Vai corrigir um defeito** | [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) + [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md) |

Ponto de entrada na raiz do repositório:
[`AGENTS.md`](../AGENTS.md) (qualquer agente) e [`CLAUDE.md`](../CLAUDE.md)
(Claude Code).

---

## Documentos

### Contexto

| Documento | Conteúdo |
| --- | --- |
| [`OVERVIEW.md`](./OVERVIEW.md) | O que o sistema é, problema que resolve, papéis, requisitos do TCC e **situação real** de cada um, limites de escopo, glossário |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Estilo arquitetural, camadas, stack, diagramas de leitura e escrita, integrações, o que muda no Next.js 16 |
| [`PROJECT_STRUCTURE.md`](./PROJECT_STRUCTURE.md) | Mapa de diretórios e arquivos, responsabilidade de cada um, índice "onde está o quê" por tarefa |

### Comportamento

| Documento | Conteúdo |
| --- | --- |
| [`BUSINESS_RULES.md`](./BUSINESS_RULES.md) | R1 a R12: quem se inscreve, prazo, categoria e divisão, duplicidade, dados oficiais, rating, comprovante, status, cancelamento, exportação, contas |
| [`WORKFLOWS.md`](./WORKFLOWS.md) | Fluxos ponta a ponta (inscrição, análise pelo árbitro, edição, cancelamento, recuperação de senha) com arquivos e funções |
| [`BACKEND.md`](./BACKEND.md) | Server Actions, validações, ordem de execução, tratamento de erro, integrações |
| [`API.md`](./API.md) | Cada action e rota: assinatura, autorização, validação, escrita, retorno. Inclui o formato do TXT do Swiss Manager |
| [`FRONTEND.md`](./FRONTEND.md) | Rotas e telas, componentes, estado, formulários, estilos, acessibilidade |
| [`DATABASE.md`](./DATABASE.md) | Modelos, colunas, relações, enums, migrations (estado real), RLS, Storage |

### Operação

| Documento | Conteúdo |
| --- | --- |
| [`DEVELOPMENT.md`](./DEVELOPMENT.md) | Requisitos, variáveis de ambiente, instalação, comandos, scripts, roteiro de teste manual |
| [`TESTING.md`](./TESTING.md) | Suíte Vitest: como rodar, o que cobre, o que não cobre, como escrever teste novo |
| [`DEPLOYMENT.md`](./DEPLOYMENT.md) | Ambientes, build, Vercel, proxy da FIDE, banco em produção, checklist de publicação |
| [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md) | Sintoma → causa → solução, com índice por sintoma |
| [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) | Defeitos e dívida técnica verificados, por severidade, com evidência e encaminhamento |

### Processo e decisões

| Documento | Conteúdo |
| --- | --- |
| [`CONVENTIONS.md`](./CONVENTIONS.md) | Nomenclatura, marcadores de módulo, padrões de action, estilo, comentários, Git, estado do lint |
| [`AGENT-PROTOCOL.md`](./AGENT-PROTOCOL.md) | Como agentes devem trabalhar: contexto, tickets, branches, worktrees, conflitos, validação, autorização humana, relatório |
| [`DECISIONS.md`](./DECISIONS.md) | Decisões técnicas com contexto, consequência e onde estão registradas |
| [`SECURITY.md`](./SECURITY.md) | Duas camadas de autorização, IDOR, dados sensíveis, bucket público, RLS, superfícies de ataque, checklist |
| [`REFERENCIA-ARTIGO.md`](./REFERENCIA-ARTIGO.md) | Resumo do TCC e **todas as divergências** entre o artigo e o código |

---

## Regras de leitura

1. **O código vale mais que esta documentação.** Se houver conflito, o
   comportamento real do código é a verdade — e a documentação deve ser
   corrigida. Diga isso no seu relatório em vez de seguir o documento.
2. **Datas de validade.** O conteúdo reflete o repositório em **dezembro de
   2026** (commit mais recente: `d4f6881`). Verifique `git log` antes de assumir
   que algo descrito aqui ainda existe.
3. **Marcações usadas em toda a documentação:**

   | Marca | Significado |
   | --- | --- |
   | **Implementado** | funciona como descrito |
   | **Parcial** | existe, mas com limitação conhecida |
   | **Inferência** | dedução desta documentação, não registrada no código |
   | **Hipótese** | suspeita não reproduzida |
   | **Divergência** | artigo/TCC e código não concordam (vale o código) |
   | **Dívida** | funciona, mas deveria ser diferente |

4. **Nada de credenciais.** Nenhum documento contém valor de senha, token ou
   chave. Só nomes de variáveis.

---

## Fatos que resumem o estado do projeto

Se você só puder ler cinco linhas:

- O sistema **funciona e está publicado**, mas **não há evidência de uso em
  torneio real** (o TCC declara validação apenas interna).
- A suíte de testes **executa**: 276 casos unitários (`npm test`) e 50 de
  integração contra um banco isolado (`npm run test:integracao`). Ela não cobre
  tela nem `proxy.ts` — `npx tsc --noEmit` continua sendo a checagem mais barata.
- A consulta à FIDE depende de um Cloudflare Worker (`FIDE_PROXY`) — ativo em
  produção, mas **com a chave perdida**, o que impede rotacioná-la.
- A exportação para o Swiss Manager já foi corrigida: filtra por status e usa o
  rating de cada site (K3, K4 e K32 resolvidos). O que continua sem cobertura
  automatizada é a **tela** — nada nos testes renderiza componente.
- As migrations **não descrevem o banco**; o schema real vive no Supabase.

Ir para o detalhe: [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md).

---

## Lacunas conhecidas desta documentação

Registradas honestamente para quem for mantê-la:

| Lacuna | Motivo | Como resolver |
| --- | --- | --- |
| Sem capturas de tela por fluxo | as imagens disponíveis (`screenshots/`) cobrem só quatro telas | gerar capturas navegando no site publicado |
| Sem ER diagram gerado do banco real | não há acesso ao banco de produção a partir da documentação | rodar `prisma db pull` + `prisma-erd-generator`, ou exportar do Supabase |
| Sem lista de policies de RLS | as policies existem no banco, não no repositório | consultar `pg_policies` no Supabase |
| Sem medição de performance | nenhum dado coletado | instrumentar com Vercel Analytics |
| Texto do TCC não está no repositório | PDF local, fora do controle de versão | anexar em `docs/_arquivo/` se for útil |
| Sem cobertura de teste medida | a suíte não roda | resolver K1 e rodar com `--coverage` |
| Comportamento de `params` percent-encoded não confirmado nos docs do Next | afirmação existe só no código e no teste | reproduzir com título acentuado e registrar |
