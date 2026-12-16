![Status](https://img.shields.io/badge/status-em%20produ%C3%A7%C3%A3o-success)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?logo=postgresql&logoColor=white)

# CXA — Gerenciamento de inscrições em torneios de xadrez



**Sistema web desenvolvido para o Clube de Xadrez de Araranguá para organizar inscrições em torneios de xadrez, conferir suas informações em fontes oficiais e preparar a lista de emparceiramento para a equipe de arbitragem.**

O sistema está publicado e em produção em: **[cxararangua.com.br](https://www.cxararangua.com.br/)**



<!-- ## Contextualização

--- -->
## Sobre o projeto

Torneios de xadrez dependem de dados exatos como: nome, data de nascimento, categoria, ID FIDE e ID CBX (identificadores próprios para jogadores de xadrez mantidos pela Federação Internacional de Xadrez e pela Confederação Brasileira de Xadrez, a partir deles é possível buscar dados de qualquer jogador profissional de xadrez) e ratings (pontuações que classificam e ranqueiam ojgadores de xadrez). Um único campo errado de um dos jogadores pode bagunçar o ratings de todos os inscritos naquele torneio gerando penalização ao árbitro. Por isso, todos os dados de todos os participantes deve ser cuidadosamente verificados nas fontes oficias da [FIDE](https://ratings.fide.com/) e [CBX](https://www.cbx.org.br/).

Antes, o processo de inscrição era feito por e-mail, conferência manual nos sites da FIDE e da CBX e com planilhas montadas manualmente pelo árbitro. O processo era lento, sujeito a erro e concentrado em uma pessoa.

O CXA substituiu esse fluxo: agora o jogador se inscreve pelo site e não preenche seu rating FIDE e CBX (informação com mair necessidade de precisão), o qual é automaticamente buscado em fontes oficiais e preenchido a partir de seu ID FIDE, o comprovante de pagamento é anexado à inscrição e o árbitro analisa, corrige e confirma tudo em uma única tela. Exportando a lista final já pronta para o programa de emparceiramento.

## Funcionalidades

### Para o jogador

- Cadastro e login com e-mail e senha ou conta Google.
- Lista de torneios com inscrições abertas.
- Inscrição em torneio com consulta automática dos dados do jogador nas bases da FIDE e da CBX.
- Categoria e divisão sugeridas a partir da data de nascimento e do gênero.
- Pagamento por Pix com envio do comprovante no ato da inscrição.
- Acompanhamento das inscrições com status, categoria, prazo e cartaz do evento.
- Edição dos próprios dados e solicitação de cancelamento.

### Para a administração

- Gerenciamento de torneios, categorias, divisões, valores e prazos.
- Abertura e encerramento manual das inscrições pelo árbitro.
- Análise dos inscritos em tabela editável, com visualização do comprovante.
- Confirmação, recusa e edição de qualquer dado da inscrição.
- Gestão de contas administrativas.
- Exportação da lista de confirmados para o Swiss Manager.

## Tecnologias

| Tecnologia | Função no projeto |
| --- | --- |
| Next.js 16 | Aplicação full-stack com App Router, Server Components e Server Actions |
| React 19 + TypeScript | Interface e tipagem estática |
| Tailwind CSS 4 | Estilização |
| PostgreSQL (Supabase) | Banco de dados e armazenamento de comprovantes e regulamentos |
| Prisma 7 | ORM e migrações do banco |
| Auth.js (NextAuth v5) | Autenticação por credenciais e Google |
| Cheerio | Consulta às bases oficiais da FIDE e da CBX |
| Resend + React Email | E-mails transacionais |
| Vitest | Testes automatizados |
| Vercel | Hospedagem e deploy contínuo |

## Diferenciais técnicos

- **Integração com as bases oficiais da FIDE e da CBX.** Ao informar o ID, o sistema consulta as páginas públicas e devolve nome, rating, federação e título normalizados. Os dados oficiais são reconfirmados no servidor no momento do envio, e uma fonte externa fora do ar não bloqueia a inscrição do jogador.
- **Exportação para o Swiss Manager.** A lista de confirmados é gerada em `.txt` no formato de colunas exigido pelo programa oficial de emparceiramento.
- **Autenticação e controle de permissões.** Senhas em Argon2id e autorização revalidada no banco a cada requisição — um administrador rebaixado perde o acesso imediatamente.
- **Integração com o Supabase.** Banco e arquivos com a chave privilegiada restrita ao servidor, garantida em tempo de build.
- **Regras de negócio isoladas da infraestrutura.** Categoria, divisão e duplicidade vivem em módulos puros, reaproveitados no cliente e no servidor, o que permite testá-los sem banco de dados.
- **219 casos de teste automatizados com Vitest**, concentrados nas regras de inscrição, autorização, validação de comprovante e integrações externas.

## Autor

**Henrique da Rosa Fischborn** — desenvolvedor do projeto, inicialmente como trabalho de conclusão de curso e mantido em produção.

- E-mail: [henriquersfischborn@gmail.com](mailto:henriquersfischborn@gmail.com)
- GitHub: [@henriquersfischborn](https://github.com/henriquersfischborn)
- Site: [cxararangua.com.br](https://www.cxararangua.com.br/)
- Instagram: [@cxararangua](https://instagram.com/cxararangua)

<!--
## Screenshots

Quando houver capturas de tela, adicione-as nesta seção, por exemplo:

| Lista de torneios | Inscrição | Análise de inscrições |
| --- | --- | --- |
| ![Lista de torneios](docs/torneios.png) | ![Inscrição](docs/inscricao.png) | ![Análise](docs/analise.png) |
-->
