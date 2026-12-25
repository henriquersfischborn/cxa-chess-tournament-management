import type { Metadata } from 'next'

export const metadata: Metadata = {
    title: 'Política de privacidade - CXA',
    description:
        'Quais dados o sistema de inscrições do Clube de Xadrez Araranguá coleta, por quê e como exercer seus direitos.',
}

/**
 * Política de privacidade do CXA (LGPD, Lei nº 13.709/2018).
 *
 * Página pública e estática: não lê sessão nem banco. O texto descreve apenas o
 * que o sistema faz hoje — antes de acrescentar qualquer promessa daqui,
 * confira a implementação (`prisma/schema.prisma`, `app/torneios-abertos/[torneio]/form/`,
 * `lib/`, `app/minhas-inscricoes/`) e `docs/SECURITY.md`. O que ainda depende de
 * decisão do clube aparece dito como pendente, não como se já existisse.
 *
 * Mantida propositalmente como texto puro: sem tabelas, destaques ou botões.
 */
export default function PoliticaDePrivacidadePage() {
    return (
        <>
            <h1>Política de privacidade</h1>
            <p id='legal-updated'>Última atualização: 25 de dezembro de 2026.</p>

            <p>
                Esta política explica quais dados pessoais o sistema de inscrições do Clube de
                Xadrez Araranguá coleta, para que eles são usados, com quem são compartilhados e
                como você pode exercer os seus direitos, conforme a Lei Geral de Proteção de
                Dados (Lei nº 13.709/2018, LGPD).
            </p>

            <h2>1. Quem trata os dados</h2>
            <p>
                O controlador dos dados é o Clube de Xadrez Araranguá, de Araranguá, Santa
                Catarina. O clube ainda não publica aqui o seu CNPJ e o seu endereço completo; até
                que isso seja definido, o contato para qualquer assunto desta política é o e-mail
                divulgado no rodapé do site. A indicação pública do encarregado pelo tratamento de
                dados (LGPD, art. 41) também depende de definição do clube — enquanto ela não for
                publicada, os pedidos devem ser enviados para esse mesmo e-mail.
            </p>

            <h2>2. Quais dados são coletados</h2>
            <p>
                Da conta: e-mail, senha (guardada de forma que não pode ser lida) e a marcação de
                que a conta é de administrador do clube. Da inscrição: nome completo, cidade,
                clube (quando informado), data de nascimento, gênero, ID FIDE e ID CBX (quando
                informados), categoria, divisão, situação da inscrição e o comprovante de
                pagamento anexado. A partir do ID, o sistema também guarda os dados que constam
                nos cadastros públicos da FIDE e da CBX — rating, federação e título.
            </p>
            <p>
                Registros técnicos: como qualquer site, o sistema depende de servidores que
                registram dados de acesso, como endereço IP, data, hora e endereço pedido. Esses
                registros ficam com os prestadores de serviço e não são usados pelo clube para
                identificar nem para criar perfil de quem acessa.
            </p>
            <p>
                O sistema não pede CPF, endereço, telefone, dados de cartão ou dados sensíveis.
                Informação que apareça por conta própria na imagem do comprovante, como dados
                bancários, é de responsabilidade de quem envia.
            </p>

            <h2>3. Para que os dados são usados</h2>
            <p>
                Para identificar o jogador, enquadrá-lo na categoria e na divisão corretas,
                conferir o ID nos cadastros oficiais, confirmar ou recusar a inscrição, conferir o
                pagamento, montar a lista do torneio e enviar os e-mails de inscrição,
                confirmação, cancelamento e redefinição de senha. Também para impedir inscrições
                duplicadas, limitar pedidos repetidos e proteger o acesso às informações.
            </p>
            <p>
                As bases legais são: execução do contrato e dos procedimentos de inscrição (LGPD,
                art. 7º, V) para o cadastro, a inscrição, o pagamento e os avisos por e-mail;
                legítimo interesse do clube (art. 7º, IX) para segurança, prevenção de fraude e
                registro da participação esportiva; e, no caso de criança, o consentimento e o
                melhor interesse dela (art. 14). O clube não usa os dados para publicidade.
            </p>

            <h2>4. Com quem os dados são compartilhados</h2>
            <p>
                Com os prestadores de serviço que fazem o sistema funcionar: hospedagem e banco de
                dados, envio de e-mails, autenticação e armazenamento dos arquivos enviados. Com
                os organizadores e o árbitro do torneio, que recebem por e-mail os dados da
                inscrição para conferência. Com as entidades oficiais consultadas quando você
                informa um ID FIDE ou CBX. E com autoridades, quando houver requisição legal. Os
                dados não são vendidos nem cedidos para publicidade.
            </p>
            <p>
                Alguns desses prestadores podem manter dados ou cópias de segurança fora do
                Brasil. Quando isso ocorre, a transferência segue os arts. 33 e seguintes da
                LGPD, com cláusulas contratuais e as medidas de segurança do fornecedor.
            </p>

            <h2>5. O que pode aparecer publicamente</h2>
            <p>
                O clube divulga a participação nos torneios: nome do jogador, categoria, divisão,
                clube, cidade e ratings costumam aparecer em listas de inscritos, classificações e
                resultados, que podem ser publicados fora do sistema. E-mail, senha e comprovante
                de pagamento não são divulgados.
            </p>

            <h2>6. Cookies</h2>
            <p>
                O sistema grava apenas os cookies necessários para manter você conectado e
                proteger os formulários: um identifica a sessão, um impede o envio de formulário
                por outro site e um guarda a página de retorno. Eles valem por até 30 dias, ficam
                fora do alcance de scripts da página e são enviados apenas por conexão segura.
                Não há cookies de publicidade, de análise de audiência ou de rastreamento entre
                sites; por isso o site não exibe pedido de consentimento de cookies. Se você
                apagar esses cookies no navegador, o login deixa de funcionar até entrar de novo.
            </p>

            <h2>7. Crianças e adolescentes</h2>
            <p>
                Como boa parte dos torneios é de categorias de base, é comum que os dados sejam de
                menores de idade. Eles são tratados no melhor interesse da criança e do
                adolescente (LGPD, art. 14). Quando o jogador é menor de 18 anos, a conta e a
                inscrição devem ser feitas pelo pai, mãe ou responsável legal, que declara essa
                condição no momento do aceite. Para menores de 12 anos, a LGPD exige consentimento
                específico e destacado de um dos pais ou do responsável: hoje o sistema oferece um
                único aceite, na inscrição, em que o responsável declara autorizar a participação
                e o tratamento dos dados, e o clube não faz verificação documental além disso.
            </p>
            <p>
                Também se aplica a Lei nº 15.211/2025 (ECA Digital), que reforça o melhor
                interesse e a proteção de dados de crianças e adolescentes em serviços de acesso
                provável por eles. Medidas adicionais de verificação de idade e de consentimento
                parental dependem de decisão do clube e ainda não estão implementadas.
            </p>

            <h2>8. Por quanto tempo os dados ficam guardados</h2>
            <p>
                A conta é mantida enquanto ela existir. A inscrição continua guardada depois do
                torneio, porque registra a participação esportiva do jogador. O comprovante de
                pagamento fica guardado enquanto puder ser necessário para conferir o pagamento.
                Os registros técnicos dos prestadores seguem os prazos desses fornecedores, que o
                clube não controla.
            </p>
            <p>
                Hoje o sistema não apaga dados automaticamente por prazo e não tem exclusão de
                conta pelo próprio usuário: o pedido é feito pelo e-mail do rodapé e atendido
                manualmente pelo clube, em prazo razoável, ressalvadas as hipóteses de guarda
                obrigatória do art. 16 da LGPD. Dados que o clube precise manter para estatística
                são conservados de forma anonimizada, sem possibilidade de identificar o jogador.
            </p>

            <h2>9. Seus direitos</h2>
            <p>
                Você pode pedir confirmação de que tratamos os seus dados, acesso a eles,
                correção de dado incompleto, inexato ou desatualizado, anonimização, bloqueio ou
                eliminação de dado desnecessário ou tratado em desacordo com a lei, portabilidade
                a outro fornecedor, informação sobre com quem compartilhamos, informação sobre a
                possibilidade de não consentir e revogação do consentimento (LGPD, art. 18). Parte
                dos dados da inscrição você mesmo corrige em Minhas inscrições enquanto a
                inscrição estiver aberta.
            </p>
            <p>
                Para o resto, escreva para o e-mail do clube divulgado no rodapé do site,
                identificando você (ou a pessoa que representa) e indicando o que quer. Confirmação
                e acesso são respondidos em até 15 dias contados do pedido (LGPD, art. 19, II); os
                outros pedidos são atendidos sem custo, no mesmo prazo, quando a lei permitir. Em
                alguns casos parte dos dados não pode ser eliminada de imediato, por obrigação
                legal de guarda ou por interesse esportivo legítimo — nesse caso explicamos o
                motivo. Você também pode reclamar à Autoridade Nacional de Proteção de Dados.
            </p>

            <h2>10. Segurança</h2>
            <p>
                A senha é guardada em formato que não permite descobrir o que foi digitado. A
                sessão fica em cookie fora do alcance de scripts da página e só é enviada por
                conexão segura. A lista de inscritos e os comprovantes de todos os jogadores só
                são abertos por contas de administrador do clube — o jogador vê apenas as suas
                próprias inscrições —, e essa autorização é conferida no servidor a cada pedido,
                não só na tela. A redefinição de senha usa um link aleatório, válido por 30
                minutos e de uso único, com limite de pedidos.
            </p>
            <p>
                O comprovante de pagamento fica em um diretório de arquivos do sistema que é
                aberto pelo endereço do arquivo: quem tiver esse endereço consegue vê-lo. Por isso,
                envie o comprovante sem informação além da necessária. O sistema não tem
                certificação nem auditoria externa de segurança; nenhum sistema é totalmente
                imune a falhas, e se você identificar um problema, avise o clube pelo e-mail do
                rodapé.
            </p>

            <h2>11. Incidentes de segurança</h2>
            <p>
                Se ocorrer um incidente que possa causar risco ou dano relevante às pessoas cujos
                dados estão no sistema, o clube comunica a Autoridade Nacional de Proteção de
                Dados e as pessoas afetadas, no prazo definido pela autoridade, informando os dados
                envolvidos, os riscos e as medidas adotadas (LGPD, art. 48).
            </p>

            <h2>12. Mudanças nesta política</h2>
            <p>
                Esta política pode ser atualizada. A versão em vigor é sempre a publicada nesta
                página, com a data de atualização no topo, e é ela que vale para o aceite mais
                recente. Ela faz parte dos{' '}
                <a href='/termos-de-uso'>termos de uso</a>, que descrevem as regras do sistema.
            </p>
        </>
    )
}
