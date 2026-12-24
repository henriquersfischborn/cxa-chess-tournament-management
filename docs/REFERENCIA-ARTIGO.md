# Referência: o artigo do TCC

> Resumo do artigo que originou o sistema, do que ele afirma e **onde ele
> diverge do código**. Serve como fonte complementar de contexto — nunca como
> fonte de verdade sobre o comportamento atual.

## 1. Identificação

| Campo | Valor |
| --- | --- |
| Título | *Sistema para Gerenciamento de Torneios de Xadrez* |
| Autores | Franciny Bitencourt Rodrigues e Henrique da Rosa Fischborn |
| Orientador | Armando Mendes Neto |
| Coorientadora | Rosemary de Fatima de Assis Domingos |
| Instituição | Instituto Federal Catarinense — Campus Sombrio (IFC/CS) |
| Curso | Técnico em Informática para Internet (integrado ao Ensino Médio) |
| Aprovação da banca | 26/11/2026 (conforme nota de rodapé do artigo) |

O artigo **não está versionado no repositório**. O exemplar usado para esta
documentação é um PDF local. Se você precisar dele, peça ao responsável pelo
projeto.

## 2. Contexto e método (resumo)

Pesquisa tecnológica com levantamento no **Clube de Xadrez de Araranguá**:
observação do processo, conversas iniciais e **entrevista semiestruturada com o
presidente do clube** (Frank Becker, também árbitro FIDE responsável pelas
competições), em 20/07/2026. O roteiro da entrevista é o Apêndice A do artigo.

A fala que resume o problema, citada no artigo:

> "Essa parte das inscrições eu tenho que tomar bastante cuidado com elas, eu
> tomo tempo com isso mesmo porque tudo tem que estar certo, já que como árbitro
> eu sou responsável pelo torneio e posso ser penalizado caso algo dê errado."

## 3. Requisitos declarados

### Funcionais (Quadro 1)

| Código | Texto do artigo |
| --- | --- |
| RF01 | Cadastrar jogadores |
| RF02 | Visualizar torneios disponíveis |
| RF03 | Realizar inscrições individuais |
| RF04 | Integrar a verificação de dados em sites oficiais (CBX/FIDE), com preenchimento automático a partir do ID FIDE e do ID CBX |
| RF05 | Atualizar e cancelar inscrições, além de gerenciar reembolsos |
| RF06 | Criar e personalizar torneios pelo administrador |
| RF07 | Gerar automaticamente relatórios e listas de jogadores para arbitragem |
| RF08 | Validar inscrições, mantendo-as pendentes até a confirmação manual do árbitro |
| RF09 | Enviar notificações e confirmações aos usuários |

### Não funcionais (Quadro 2)

| Código | Texto do artigo |
| --- | --- |
| RNF01 | Interface intuitiva e design responsivo |
| RNF02 | Compatibilidade com os principais navegadores modernos |
| RNF03 | Segurança e integridade no armazenamento dos dados dos usuários |

O mapeamento de cada requisito para o código, com a situação real de
implementação, está em [`OVERVIEW.md`](./OVERVIEW.md#5-funcionalidades-implementado-parcial-e-planejado).

## 4. Arquitetura descrita pelo artigo

O artigo (§3.2) descreve: Next.js + TypeScript para front e back; Prisma como
ORM; Supabase como banco PostgreSQL em nuvem **e** armazenamento de arquivos;
Auth.js para autenticação e controle de acesso; Resend para e-mails; VS Code
como ambiente; **Vercel** para hospedagem; domínio registrado no **Registro.br**.

Isso corresponde ao que está no repositório — ver
[`ARCHITECTURE.md`](./ARCHITECTURE.md#3-stack-e-o-papel-de-cada-dependência).

Duas omissões do artigo em relação ao código:

1. **Cheerio** (scraping de FIDE/CBX) não é citado nominalmente, embora a
   integração seja o RF04.
2. **Tailwind CSS** não é citado. Está configurado no projeto, mas praticamente
   não é usado — ver [`FRONTEND.md`](./FRONTEND.md#4-estilos).

## 5. O que o artigo mostra em telas

| Figura | Tela |
| --- | --- |
| Figura 1 | Tela inicial, com a seção "Torneios Abertos para Inscrição" |
| Figura 2 | Tela de inscrição do jogador no torneio |
| Figura 3 | Área administrativa de cadastro de torneios |
| Figura 4 | Área administrativa de verificação e validação das inscrições |
| Figura B1/B2 | Interface completa do cadastro de torneios (Apêndice B) |
| Figura C1 | Exemplo do arquivo TXT exportado (Apêndice C) |

As capturas equivalentes no repositório estão em
[`screenshots/`](../screenshots): `home.png`, `inscri.png`, `erroInscri.png`,
`swissmanager.png`.

## 6. Validação segundo o artigo

O artigo é explícito e **conservador**:

> "A validação do sistema foi realizada exclusivamente por meio de testes
> internos conduzidos pelos integrantes da equipe, sem a participação dos
> organizadores ou a utilização da aplicação em um torneio real."
> — §3.3

> "A aplicação do sistema em um torneio real do Clube de Xadrez Araranguá não foi
> realizada até a conclusão deste trabalho."
> — §3.3

E registra o uso de ChatGPT "como apoio na organização visual dos slides, na
estruturação do conteúdo e na elaboração e revisão das fichas de apoio", com
todo o material revisado pelos autores.

**Consequência para quem mantém o sistema:** não existe registro de uso real em
evento. Os testes automatizados do repositório cobrem regras e, desde a suíte de
integração, também o fluxo de servidor ponta a ponta (criar torneio → inscrever →
analisar → exportar) — mas nada renderiza tela. Ver [`TESTING.md`](./TESTING.md).
Trate o sistema como "hospedado e funcional", não como "validado em produção".

## 7. Divergências entre o artigo e o código

Onde os dois conflitam, **vale o código**. Esta seção existe para você não
implementar algo porque "o TCC diz".

| # | Artigo diz | Código faz | Impacto |
| --- | --- | --- | --- |
| D1 | "Validado só com testes internos; uso em torneio real é etapa futura" (§3.3) | selo `status: em produção` e domínio publicado (`README.md:1`) | São compatíveis só se "em produção" = "hospedado". Não há evidência de uso em evento real. |
| D2 | RF05 inclui "gerenciar reembolsos" | **Não existe** reembolso: sem campo, sem fluxo, sem status | RF05 atendido pela metade |
| D3 | RF07: "listas de jogadores para arbitragem" | A exportação TXT **não filtra por status** (`generateTXT.ts:32`, `|| true`) | O arquivo leva pendentes e recusados junto com os confirmados; ver [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) |
| D4 | RF02 "visualizar torneios disponíveis" (implícito: público) | `/torneios-abertos` **exige login** (`proxy.ts:53-57`) | O link aparece no menu para visitantes e leva ao login |
| D5 | RF03 "inscrições individuais" | Uma conta pode inscrever **vários** jogadores no mesmo torneio | "Individual" no artigo significa "sem inscrição por equipe", não "uma por conta" |
| D6 | Apêndice C: "arquivo gerado pelo sistema" a partir dos inscritos | Uma linha por inscrição, **independentemente do status**; nomes assumidos no formato `"Sobrenome, Nome"` | Ver formato exato em [`API.md`](./API.md#7-exportação-swiss-manager-txt) |
| D7 | "Cheerio" não é citado; RF04 descrito como integração estável | O scraping depende de `FIDE_PROXY` (Cloudflare Worker) em produção, porque a FIDE bloqueia IP de nuvem — e a chave desse Worker foi perdida | A integração é o ponto mais frágil do sistema; ver [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md) |
| D8 | O artigo não menciona login social | Existe login com Google, condicional a variáveis de ambiente | Recurso a mais, não conflito |
| D9 | O artigo não menciona recuperação de senha | Fluxo completo de "esqueci/redefinir senha" com token de uso único | Recurso a mais, não conflito |
| D10 | O artigo não menciona promoção de administradores | `/gerenciamento/usuarios` permite alterar papel de qualquer conta | Recurso a mais, não conflito |

### Como proceder quando encontrar uma divergência nova

1. Confirme no código (`grep` pelo nome exato, leia a action, leia o schema).
2. Se o código está certo e o artigo errado, **atualize a tabela acima** e siga
   o código.
3. Se o código parece errado, isso é um bug, não uma divergência: registre em
   [`KNOWN_ISSUES.md`](./KNOWN_ISSUES.md) e trate como tarefa separada.
4. Nunca "corrija" o código para ficar igual ao artigo sem confirmar com o
   responsável pelo projeto.

## 8. O que o artigo acrescenta de útil

Mesmo sendo fonte secundária, ele dá contexto que o código não dá:

- **Por que** os dados precisam ser exatos: um campo errado contamina o rating
  de todos os inscritos e pode penalizar o árbitro.
- **Qual era o processo anterior**: e-mail + conferência manual + planilha +
  redigitação no Swiss Manager.
- **Que o público é o clube**, não federações nem outros clubes: não há
  multi-tenant, nem cadastro de entidades, nem permissões por clube.
- **Que o emparceiramento é do Swiss Manager**, não do CXA (Apêndice C).
- **Que a decisão final é humana**: o sistema nunca confirma uma inscrição
  sozinho (RF08).
