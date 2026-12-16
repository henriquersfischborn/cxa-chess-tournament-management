// Inscreve jogadores famosos em um torneio já existente, para demonstração e
// teste das telas de análise.
//
// Segue as mesmas regras do formulário de inscrição:
//
// - Uma única conta demo (`demo@exemplo.com`) assina as inscrições — o sistema
//   permite vários jogadores por conta (veja lib/inscricao-duplicada.ts).
// - A categoria é a que cobre o ano de nascimento dentro da divisão do gênero
//   do jogador (aqui, todos caem na categoria "Absoluto").
// - Nome, título, federação e rating são buscados na FIDE no momento da
//   inscrição, pelo mesmo endpoint que verify-player.ts usa. O rating gravado é
//   o do ritmo do torneio: o envio da inscrição usa o tempo DIGITAL, e
//   10 + 5 corresponde a rápido (lib/classifyTime.ts).
// - O mesmo jogador (ID FIDE) não é inscrito duas vezes no mesmo torneio.
// - status fica no padrão da tabela (Pendente) e nenhum comprovante é anexado,
//   porque não houve pagamento.
//
// Uso: node scripts/seed-famous-players.js ["Título do torneio"]
require('dotenv').config({ path: '.env' })
require('dotenv').config({ path: '.env.local' })

const argon2 = require('argon2')
const cheerio = require('cheerio')
const { Client } = require('pg')

const TITULO_PADRAO = '3° Edição Amistoso Araranguá'

const CONTA_DEMO = {
  email: 'demo@exemplo.com',
  // Mínimo de 8 caracteres, como validarSenha exige.
  senha: 'demo1234'
}

// `genero` é o mesmo valor do formulário (`masc`/`fem`) e define a divisão.
// Cidade e clube são ilustrativos: a análise do árbitro os mostra na tabela.
const JOGADORES = [
  {
    idFide: 1503014,
    genero: 'masc',
    nascimento: '1990-11-30',
    city: 'Tønsberg',
    club: 'SK 1911'
  },
  {
    idFide: 2016192,
    genero: 'masc',
    nascimento: '1987-12-09',
    city: 'Fort Lauderdale',
    club: 'Saint Louis Chess Club'
  },
  {
    idFide: 2020009,
    genero: 'masc',
    nascimento: '1992-07-30',
    city: 'Saint Louis',
    club: 'Saint Louis Chess Club'
  },
  {
    idFide: 700070,
    genero: 'fem',
    nascimento: '1976-07-23',
    city: 'Budapest',
    club: 'Budapest SE'
  },
  {
    idFide: 2101246,
    genero: 'masc',
    nascimento: '1979-10-28',
    city: 'São Paulo',
    club: 'Clube de Xadrez São Paulo'
  }
]

const GENERO_DA_DIVISAO = { masc: 'masculino', fem: 'feminino' }

// Os mesmos cabeçalhos de verify-player.ts: sem `X-Requested-With` a busca da
// FIDE responde 200 com corpo vazio.
const cabecalhosFide = (id) => ({
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
  Referer: `https://ratings.fide.com/index.phtml?search=${id}`,
  'X-Requested-With': 'XMLHttpRequest'
})

/**
 * Lê a tabela de resultados da FIDE: FIDE ID | Name | Title | Tr.T. | Fed |
 * Std. | Rpd. | Blz. | B-Year. As colunas são lidas pelo cabeçalho para uma
 * coluna nova no meio não trocar os ratings.
 */
async function buscarNaFide(id) {
  const url = `https://ratings.fide.com/incl_search_l.php?search=${encodeURIComponent(id)}&simple=1`
  const resposta = await fetch(url, { headers: cabecalhosFide(id), signal: AbortSignal.timeout(25000) })

  if (!resposta.ok) throw new Error(`FIDE respondeu HTTP ${resposta.status} para ${id}`)

  const html = await resposta.text()

  if (html.trim() === '') throw new Error(`FIDE respondeu vazio para ${id}`)

  const $ = cheerio.load(html)
  const linhas = $('#table_results tbody tr')

  if (linhas.length === 0) throw new Error(`FIDE não encontrou o ID ${id}`)

  const colunas = {}
  $('#table_results thead th').each((indice, th) => {
    colunas[$(th).text().trim().toLowerCase()] = indice
  })

  const celulas = $(linhas[0])
    .find('td')
    .map((_, td) => $(td).text().replace(/\s+/g, ' ').trim())
    .get()

  const valor = (rotulo) => {
    const indice = colunas[rotulo]
    return indice === undefined ? '' : (celulas[indice] ?? '')
  }

  const rating = (rotulo) => {
    const numero = Number(valor(rotulo))
    return Number.isFinite(numero) && numero > 0 ? numero : null
  }

  return {
    name: valor('name'),
    titulo: valor('title').toLowerCase() || null,
    federation: valor('fed').toUpperCase() || null,
    rtgStandard: rating('std.'),
    rtgRapid: rating('rpd.'),
    rtgBlitz: rating('blz.')
  }
}

/**
 * Categoria do jogador no torneio, com a mesma regra do formulário: a primeira
 * cuja faixa de anos cobre o nascimento, dentro de uma divisão que aceite o
 * gênero (a do gênero ou `ambos`).
 */
async function buscarCategoria(db, idTorneio, genero, anoNascimento) {
  const { rows } = await db.query(
    `select c.uuid, c.name, c.default_division, d.name as divisao
       from public.categoria c
       join public.divisoes d on d.id = c.default_division
      where c.id_torneio = $1
        and d.genre in ($2, 'ambos')
        and c.min_y <= $3
        and c.max_y >= $3
      order by (d.genre = $2) desc, (c.max_y - c.min_y) asc
      limit 1`,
    [idTorneio, GENERO_DA_DIVISAO[genero], anoNascimento]
  )

  return rows[0] ?? null
}

/** Conta demo: reaproveita a existente para o script poder rodar de novo. */
async function garantirContaDemo(db) {
  const existente = await db.query('select id from public.usuario where lower(email) = $1', [CONTA_DEMO.email])

  if (existente.rowCount === 1) {
    console.log(`Conta demo já existia: ${CONTA_DEMO.email} (#${existente.rows[0].id})`)
    return existente.rows[0].id
  }

  const hash = await argon2.hash(CONTA_DEMO.senha)
  const criada = await db.query(
    'insert into public.usuario (email, password) values ($1, $2) returning id',
    [CONTA_DEMO.email, hash]
  )

  console.log(`Conta demo criada: ${CONTA_DEMO.email} (#${criada.rows[0].id})`)
  return criada.rows[0].id
}

async function main() {
  const titulo = process.argv[2] || TITULO_PADRAO

  const db = new Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()

  try {
    const torneio = await db.query(
      'select id, title, date_inscri, inscri_closed_by_arbiter from public.torneio where title = $1',
      [titulo]
    )

    if (torneio.rowCount !== 1) {
      throw new Error(`Torneio "${titulo}" não encontrado (ou duplicado). Nada foi inscrito.`)
    }

    const { id: idTorneio, date_inscri: prazo, inscri_closed_by_arbiter: fechado } = torneio.rows[0]

    if (fechado) throw new Error(`As inscrições de "${titulo}" foram encerradas pelo árbitro. Nada foi inscrito.`)
    if (new Date(prazo).getTime() < Date.now()) {
      throw new Error(`O prazo de inscrições de "${titulo}" terminou em ${prazo}. Nada foi inscrito.`)
    }

    console.log(`Torneio: ${titulo} (id ${idTorneio}) — inscrições até ${prazo}\n`)

    // Os dados oficiais são buscados ANTES de abrir a transação: uma consulta
    // lenta (ou uma falha da FIDE) não pode segurar conexão aberta no banco.
    const oficiais = []

    for (const jogador of JOGADORES) {
      process.stdout.write(`Consultando FIDE ${jogador.idFide}... `)
      const dados = await buscarNaFide(jogador.idFide)

      if (!dados.name) throw new Error(`FIDE devolveu dados incompletos para ${jogador.idFide}`)

      console.log(`${dados.name} (${dados.titulo ?? 'sem título'}, ${dados.federation})`)
      oficiais.push({ ...jogador, ...dados })
    }

    const idUsuario = await garantirContaDemo(db)

    await db.query('begin')

    try {
      for (const jogador of oficiais) {
        const anoNascimento = Number(jogador.nascimento.slice(0, 4))

        const duplicada = await db.query(
          'select uuid from public.incricao where id_torneio = $1 and id_fide = $2',
          [idTorneio, jogador.idFide]
        )

        if (duplicada.rowCount > 0) {
          console.log(`já inscrito: ${jogador.name}`)
          continue
        }

        const categoria = await buscarCategoria(db, idTorneio, jogador.genero, anoNascimento)

        if (!categoria) {
          throw new Error(`Nenhuma categoria cobre ${anoNascimento} na divisão ${GENERO_DA_DIVISAO[jogador.genero]} (${jogador.name}).`)
        }

        await db.query(
          `insert into public.incricao
             (uuid_cat, id_usuario, city, club, data_nasc, id_division, id_fide, id_cbx,
              genre, name, id_torneio, federation, titulo, rtg_fide, rtg_cbx)
           values ($1, $2, $3, $4, $5, $6, $7, null, $8, $9, $10, $11, $12, $13, null)`,
          [
            categoria.uuid,
            idUsuario,
            jogador.city,
            jogador.club,
            jogador.nascimento,
            categoria.default_division,
            jogador.idFide,
            jogador.genero === 'masc',
            jogador.name,
            idTorneio,
            jogador.federation,
            jogador.titulo,
            // O envio da inscrição usa o tempo digital, e 10 + 5 é rápido.
            jogador.rtgRapid
          ]
        )

        console.log(`inscrito: ${jogador.name} — ${categoria.name} (${categoria.divisao})`)
      }

      await db.query('commit')
    } catch (erro) {
      await db.query('rollback')
      throw erro
    }

    const resumo = await db.query(
      `select i.name, i.titulo, i.federation, i.rtg_fide, i.id_fide, c.name as categoria, d.name as divisao, i.status
         from public.incricao i
         join public.categoria c on c.uuid = i.uuid_cat
         left join public.divisoes d on d.id = i.id_division
        where i.id_torneio = $1
        order by i.name`,
      [idTorneio]
    )

    console.log('\n--- inscrições do torneio ---')
    console.table(resumo.rows)
    console.log(`\nConta demo: ${CONTA_DEMO.email} / ${CONTA_DEMO.senha}`)
  } finally {
    await db.end()
  }
}

main().catch((e) => {
  console.error('ERRO:', e.message)
  process.exit(1)
})
