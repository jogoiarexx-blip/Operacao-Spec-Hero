# Operação Spec Hero

Hero shooter em primeira pessoa para navegador desktop. Na Estação Maré Alta, Duna abre caminho com cobertura, Risco usa mobilidade e engano e Íris mantém o esquadrão de pé. Escolha o formato **3×3** ou **2×2**.

## Jogar agora

Extraia o ZIP e abra **Jogar-Treino.html** no Chrome ou Edge. Esse arquivo inclui o jogo, os operadores e a arena. O treino funciona offline. Escolha modo, formato e operador, depois clique em **Iniciar treino**. Os bots ocupam as outras vagas.

| Modo | Como vencer |
| --- | --- |
| Ruptura | O ataque recolhe o Núcleo com E e segura E por 3 segundos no reator A ou B. A defesa tem 35 segundos para impedir a detonação e precisa segurar E por 5 segundos para neutralizar. Os lados invertem após a terceira rodada. Quatro vitórias encerram a partida. Um placar de 3×3 após seis rodadas encerra em empate. |
| Controle de Setor | Ocupe a zona ativa sem adversários para somar um ponto por segundo. A zona muda a cada minuto. Vence quem atingir 120 pontos ou liderar após cinco minutos. |
| Extração | Recolha a cápsula central com E e leve-a à sua base. Vence quem fizer três entregas ou liderar após cinco minutos. |

Em Controle e Extração, os eliminados voltam à base depois de cinco segundos. Se as equipes terminarem empatadas no limite de tempo, a partida termina em empate.

Em Ruptura, segure E por dois segundos no terminal da passarela. O alarme anuncia a abertura da comporta. Dois segundos depois, os dois times podem usar o atalho até o fim da rodada.

Duna começa com 40% de carga e ganha 1% por 5 PV de dano efetivo em rivais. Com 100%, X cria um corredor de duas placas destrutíveis durante seis segundos. Escolha terreno livre. Em Ruptura, a habilidade pode ser usada uma vez por rodada.

## Controles

WASD move. Use o mouse para mirar e o botão esquerdo para disparar. Espaço pula, R recarrega, Shift e Q ativam as habilidades e E interage com objetivos. O botão central marca uma posição para o time. Esc abre o menu. Clique na arena para capturar o mouse. As setas também permitem mirar.

## Abrir uma sala privada

1. Instale Node.js 22.13 ou superior no computador que hospedará o serviço de salas. No Windows, abra **Jogar-Windows.cmd**. Também é possível executar `npm start` na pasta extraída e abrir `http://localhost:8080`. As dependências já acompanham o jogo.
2. Para jogar pela internet, sirva o projeto em um endereço HTTPS que todos os participantes possam acessar. Mantenha a página e o serviço de salas no mesmo domínio. Um endereço localhost só abre no próprio computador.
3. O anfitrião escolhe modo e formato, cria a sala privada e copia o convite. Os amigos entram pelo link ou pelo código. Com os dois times completos e todos prontos, o anfitrião inicia a partida.
4. Deixe a aba do anfitrião em primeiro plano. Seu navegador simula a partida. Os convidados enviam comandos e recebem o estado por WebRTC.

A sinalização usa HTTP. O jogo inclui STUN. Em redes que precisam de retransmissão, configure no servidor `TURN_URLS` (URLs separadas por vírgula) e `TURN_SECRET` compatível com credenciais temporárias do serviço TURN. As salas da versão Node usam SQLite e expiram após duas horas de inatividade. Use `LIMIAR_DB` para escolher o arquivo da base e `PUBLIC_ORIGIN` para indicar a origem externa ao usar proxy HTTPS.

## Documentos

A pasta **docs** inclui o GDD e a especificação de design. Eles descrevem também os seis heróis e as ultimates planejados para a alfa. Esta versão oferece Duna, Risco e Íris com duas habilidades por operador.

## Verificação

Execute `npm test` para os testes de regras e rede. Execute `npm run build` para gerar a versão de hospedagem. Para gerar uma nova cópia portátil do treino, execute `node build-training.mjs Jogar-Treino.html`.
