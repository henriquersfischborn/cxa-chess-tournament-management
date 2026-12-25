import type { Metadata } from 'next'

export const metadata: Metadata = {
    title: 'Termos de uso - CXA',
    description:
        'Condições para usar o sistema de inscrições do Clube de Xadrez Araranguá.',
}

/**
 * Termos de uso do CXA.
 *
 * Página pública e estática: não lê sessão nem banco. O texto descreve o que o
 * sistema faz hoje — antes de mudar qualquer promessa daqui, confira
 * `docs/BUSINESS_RULES.md` (inscrição, pagamento, status) e `docs/OVERVIEW.md`
 * (limites de escopo). O aceite é exigido na página de inscrição
 * (`app/torneios-abertos/[torneio]/form/inscription-form.tsx`) e reconferido no
 * servidor em `form/submit-inscription.ts`; não há registro do aceite no banco,
 * então o texto não promete histórico de aceite.
 *
 * Mantida propositalmente como texto puro: sem tabelas, destaques ou botões.
 */
export default function TermosDeUsoPage() {
    return (
        <>
            <h1>Termos de uso</h1>
            <p id='legal-updated'>Última atualização: 25 de dezembro de 2026.</p>

            <p>
                Estes termos valem para o uso do sistema de inscrições do Clube de Xadrez
                Araranguá. Ao criar uma conta, se inscrever em um torneio ou usar o sistema, você
                concorda com o que está aqui e com a{' '}
                <a href='/politica-de-privacidade'>política de privacidade</a>. O aceite é pedido
                na página de inscrição, antes de enviar o pedido, e é conferido também no
                servidor.
            </p>

            <h2>1. O que o sistema faz</h2>
            <p>
                O sistema organiza as inscrições nos torneios do clube: o jogador cria uma conta,
                escolhe o torneio, informa os dados do jogador, anexa o comprovante do pagamento
                e acompanha o pedido; o árbitro confere os dados, confirma ou recusa a inscrição e
                monta a lista de jogadores. O pagamento é combinado diretamente com o clube — o
                sistema não processa pagamento, não guarda dado de cartão, não emite documento
                fiscal e não faz o emparceiramento das rodadas.
            </p>

            <h2>2. Conta e acesso</h2>
            <p>
                Para se inscrever é preciso ter uma conta com e-mail e senha. Os dados de cadastro
                devem ser verdadeiros e mantidos atualizados, e a senha é de uso pessoal: quem tem
                acesso à conta responde pelas ações feitas nela. Não compartilhe a senha e, se
                desconfiar de acesso indevido, troque-a em Esqueci minha senha e avise o clube. O
                clube não pede sua senha por e-mail, telefone ou mensagem. Uma mesma conta pode
                inscrever mais de um jogador.
            </p>

            <h2>3. Inscrição de outras pessoas e de menores</h2>
            <p>
                Ao inscrever outra pessoa, você declara ter autorização dela para informar os
                dados. Se o jogador for menor de 18 anos, a conta e a inscrição devem ser feitas
                pelo pai, mãe ou responsável legal, que assume a responsabilidade pelas
                informações e pelo pagamento. Informar dado de outra pessoa sem autorização, ou
                inscrever alguém que não concordou, pode levar à recusa da inscrição e à suspensão
                da conta.
            </p>

            <h2>4. Inscrição, confirmação, recusa e desclassificação</h2>
            <p>
                A inscrição é um pedido, não uma vaga garantida: ela fica pendente até que o
                árbitro confira os dados e o comprovante de pagamento, e o resultado aparece em
                Minhas inscrições e por e-mail. Nome, cidade, clube, data de nascimento e gênero
                são usados para enquadrar o jogador na categoria e na divisão corretas; os IDs
                informados são conferidos nos cadastros oficiais e, quando eles não respondem, a
                conferência é concluída pelo árbitro. Informação incorreta ou comprovante que não
                corresponde ao valor pode levar à recusa da inscrição; dado falso ou adulterado
                pode levar à recusa, ao cancelamento da inscrição e à desclassificação no torneio,
                sem prejuízo das regras esportivas aplicáveis.
            </p>
            <p>
                As regras esportivas — data, local, horário, tempo de jogo, categorias, número de
                vagas, valores e prazos — estão na página do torneio e no regulamento publicado
                ali, e prevalecem sobre o que o sistema mostra. A inscrição só é concluída dentro
                do prazo do torneio.
            </p>

            <h2>5. Pagamento e conferência do comprovante</h2>
            <p>
                O valor da inscrição, a chave PIX e o QR Code aparecem na página do torneio. O
                pagamento é feito diretamente ao clube, fora do sistema, e o comprovante deve ser
                anexado na inscrição; sem ele, o pedido fica pendente de conferência. A imagem
                enviada serve apenas para comprovar o pagamento — evite anexar documento com
                informação além do necessário.
            </p>

            <h2>6. Cancelamento, adiamento e mudanças no torneio</h2>
            <p>
                O cancelamento da inscrição é solicitado em Minhas inscrições e analisado pelo
                clube; o sistema registra o pedido e avisa os organizadores, e a situação da
                inscrição só muda depois da análise. O clube pode alterar data, horário, local,
                formato ou regulamento do torneio, e pode adiá-lo ou cancelá-lo, comunicando a
                mudança pelos canais de contato e pela página do torneio. Se o torneio for
                cancelado pelo clube, a inscrição paga é devolvida integralmente.
            </p>

            <h2>7. Devolução do valor pago</h2>
            <p>
                O sistema não faz estorno: a devolução é tratada diretamente com o clube, pelo
                mesmo meio usado no pagamento, com a forma e o prazo informados no atendimento.
                São devidos: o valor integral, quando a inscrição for recusada depois do
                pagamento ou quando o torneio for cancelado pelo clube; o valor excedente, quando
                houver pagamento em duplicidade ou valor pago a maior. Na desistência antes do
                torneio, vale o que estiver no regulamento publicado.
            </p>
            <p>
                Como a inscrição é contratada fora do estabelecimento, você também pode desistir
                em até 7 dias corridos contados do pagamento, com devolução integral, nos termos
                do art. 49 do Código de Defesa do Consumidor. Nenhuma regra do regulamento reduz
                esse direito nem os demais direitos do consumidor.
            </p>

            <h2>8. O que não é permitido e suspensão da conta</h2>
            <p>
                Não é permitido informar dados falsos ou de outra pessoa sem autorização,
                inscrever o mesmo jogador duas vezes no mesmo torneio, enviar comprovante
                adulterado, acessar contas ou áreas restritas, tentar burlar as validações do
                sistema, sobrecarregá-lo de propósito ou usá-lo para fim diferente das inscrições
                do clube. Quem descumprir pode ter a inscrição recusada ou cancelada e a conta
                suspensa, sem prejuízo das medidas cabíveis. Se você encontrar uma falha, avise o
                clube em vez de explorá-la.
            </p>

            <h2>9. Disponibilidade, falhas e limites</h2>
            <p>
                O sistema pode ficar indisponível para manutenção, atualização ou por falha de
                terceiros, e não há garantia de funcionamento contínuo. A inscrição depende dos
                prazos do torneio: se uma falha do sistema impedir o envio dentro do prazo,
                procure o clube pelos canais de contato antes do encerramento. O comprovante de
                envio do pedido é o e-mail de inscrição solicitada, quando ele é gerado; guarde-o
                até a confirmação.
            </p>

            <h2>10. Mudanças nestes termos</h2>
            <p>
                Estes termos podem ser atualizados. A versão em vigor é a publicada nesta página,
                com a data de atualização no topo, e é essa versão que vale para o aceite feito em
                cada inscrição. Mudança relevante aparece com nova data de atualização; se ela
                afetar uma inscrição ainda pendente, vale a versão do momento do aceite, sem
                prejuízo dos direitos já adquiridos.
            </p>

            <h2>11. Privacidade</h2>
            <p>
                O tratamento dos dados pessoais está descrito na{' '}
                <a href='/politica-de-privacidade'>política de privacidade</a>, que faz parte
                destes termos. Ao marcar a caixa de aceite na inscrição, você declara que leu e
                concorda com os dois documentos — e, se estiver inscrevendo um menor ou outra
                pessoa, declara também que tem autorização para isso.
            </p>

            <h2>12. Legislação e foro</h2>
            <p>
                Estes termos são regidos pelas leis brasileiras, em especial a Lei nº 13.709/2018
                (LGPD) e, nas relações de consumo, o Código de Defesa do Consumidor. Fica eleito o
                foro da comarca de Araranguá, Santa Catarina, ressalvado o direito do consumidor
                de demandar no foro do seu domicílio.
            </p>
        </>
    )
}
