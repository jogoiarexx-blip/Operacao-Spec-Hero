# Operação Spec Hero
## Especificação funcional e técnica do jogo

**Versão 1.0 para revisão · 30 de novembro de 2026**  
**Base de design:** GDD Operação Spec Hero v0.2  
**Público:** desenvolvimento, design de jogo e QA.

Grupos de amigos entram por convite em um FPS de heróis para navegador desktop. O anfitrião escolhe equipes de dois ou três jogadores e um objetivo. O jogo precisa dar a todos o mesmo resultado de partida, inclusive quando há atraso de rede, queda de um participante ou duas ações decisivas no mesmo instante.

**Versão jogável 0.4.1.** A arena já oferece Ruptura, Controle de Setor e Extração em 2v2 ou 3v3, com Duna, Risco e Íris. O treino solo usa bots. A tabela abaixo registra os marcos originais do projeto. A comporta interativa já funciona em Ruptura. Duna pode usar X para formar um corredor de cobertura. Os demais operadores e as outras ultimates seguem no planejamento da alfa.

### 1. Escopo por entrega

| Entrega | O que o grupo poderá jogar | Critério de saída |
|---|---|---|
| Protótipo | Ruptura 2v2, Estação Maré Alta em blocos, três heróis, armas, duas habilidades por herói e marcações de equipe. | Quatro jogadores completam dez partidas pela rede e concordam sobre o resultado de cada uma. |
| Alfa | 3v3 como formato principal e 2v2 selecionável. Os três modos e os seis heróis ficam disponíveis nos dois formatos. Entram as ultimates e a comporta de Ruptura. | Uma partida completa em cada combinação de modo e formato, além dos cenários de aceite da seção 9. |

A sala é privada e usa teclado e mouse. Ranqueadas, fila pública, voz, bots, progressão paga e dispositivos móveis ficam fora desta entrega. Um teste técnico entre dois navegadores pode validar o transporte antes da primeira partida 2v2.

### 2. Sala e ciclo da partida

1. O anfitrião cria uma sala, escolhe o formato e o modo, e copia o convite. Ao abrir o link, o convidado vê modo, vagas por equipe e latência até o anfitrião.
2. Cada jogador ocupa uma vaga de equipe e confirma prontidão. O início exige dois times completos e todos prontos. Uma tentativa simultânea de ocupar a última vaga tem apenas um vencedor. Quem chegar depois recebe o estado atualizado da sala.
3. Ao iniciar, a configuração é travada. Há 15 s de preparação para escolher heróis, com barreiras fechadas. Cada herói pode aparecer uma vez por equipe. Os adversários podem escolher o mesmo herói. Em uma disputa pela mesma escolha, vale a primeira reserva confirmada pelo host. Ao expirar o prazo, o host conserva a escolha anterior disponível ou atribui um herói livre.
4. A abertura das bases inicia o relógio de ação. O host publica a fase, o objetivo, o placar e os prazos. Durante a ação, a seleção de herói fica travada. Em Ruptura ela reabre a cada preparação. Nos modos contínuos o herói permanece até o fim da partida.
5. O resumo mostra placar, motivo do encerramento, ações de objetivo e assistências. O grupo pode voltar à sala para outra partida. Cada nova partida recebe um identificador próprio e começa com placar zerado.

**Decisão proposta para o lobby.** O criador é o host. Alterar a configuração ou mudar de equipe cancela a prontidão dos afetados. Alterar modo ou formato cancela a prontidão de todos. Uma redução de capacidade só pode ocorrer quando ambas as equipes já cabem no novo limite. A partida aceita reconexão de vagas reservadas. Novos participantes entram na sala após o término.

### 3. Contrato dos modos

| Modo | Objetivo e vitória | Eliminação | Placar no limite |
|---|---|---|---|
| Ruptura | Alternar ataque e defesa. Vence quem conquistar quatro rodadas. | Uma vida por rodada. | Até seis rodadas, troca de lados após a terceira. 3 a 3 encerra em empate. |
| Controle de Setor | Ocupar a zona ativa. Vence ao atingir 120 pontos ou liderar ao fim de 5 min. | Retorno à própria base após 5 s. | Empate se os pontos forem iguais. |
| Extração | Transportar a cápsula até a própria base. Vence ao fazer três entregas ou liderar ao fim de 5 min. | Retorno à própria base após 5 s. | Empate se as entregas forem iguais. |

#### Ruptura

**Fases.** Preparação de 15 s → ataque de até 105 s → Núcleo ativo por até 35 s, se instalado → resultado por 7 s. O encerramento de uma rodada concede exatamente um ponto. Na rodada seguinte, o host restaura posição, vida, munição, recargas, Núcleo e comporta.

- Um único Núcleo nasce na base atacante. Um atacante o recolhe com E. Na eliminação ou queda do portador, o Núcleo cai na posição válida mais próxima. Se estiver fora da área jogável, volta à base atacante. Apenas o ataque recebe o marcador de transporte ou queda.
- O portador segura E por 3 s a até 2 m de A ou B para instalar. Um defensor segura E por 5 s a até 2 m do Núcleo ativo para neutralizar. Uma interação aceita um jogador por vez. Soltar E, sair do alcance, atirar, usar habilidade ou morrer zera o progresso. Receber dano permite continuar enquanto o jogador estiver vivo e ao alcance.
- Antes da instalação, a defesa vence com a expiração do tempo ou a eliminação de todos os atacantes. Mesmo com todos os defensores eliminados, o ataque precisa cumprir o objetivo. Após a instalação, a defesa vence ao neutralizar e o ataque vence se o Núcleo completar os 35 s. Eliminações posteriores à instalação não decidem o resultado.
- Em um mesmo passo da simulação, resolvem-se mortes antes das interações. A instalação só vale se terminar antes do limite de 105 s. Uma neutralização válida concluída exatamente no prazo de 35 s vence para a defesa.
- Na alfa, interagir por 2 s no terminal da passarela dispara o alarme e inicia a abertura da comporta, que leva mais 2 s. A passagem serve aos dois times até o fim da rodada.

**Detonação do Núcleo em 0.4.1.** O aviso **DETONAÇÃO IMINENTE** aparece nos últimos 5 s. O mesmo relógio da simulação define os bipes e pulsos luminosos. Ao chegar a zero, o anfitrião registra um único evento com rodada, passo, posição, reator e intensidade por agente. O evento acompanha os snapshots da fase de encerramento e permite retomar a sequência depois de uma perda de pacote. A neutralização válida tem precedência no último passo.

- O dano atinge agentes vivos de ambas as equipes num raio de 22 m. Em espaço aberto, parte de 640 PV no centro e decai com o quadrado da distância restante até o limite. Três amostras verticais consultam os sólidos da arena, a comporta e placas ativas. Com as três bloqueadas, o dano e o impulso caem 72%. O impulso dura até 0,55 s e usa a colisão normal do agente.
- A partida registra mortes por Núcleo no feed. A equipe atacante recebe um ponto. A rodada paga 1.400 CR aos vencedores e 1.000 CR aos perdedores, respeitando o teto do saldo. O Núcleo não dá crédito de abate, assistência ou carga de ultimate. O banner **NÚCLEO DETONADO** aparece após 0,88 s de apresentação e a preparação começa ao fim da janela de 7 s.
- WebGL agrupa os sprites numa única malha instanciada. O Canvas usa os mesmos percursos e ordena os sprites com os sólidos da arena. O pool reaproveita 112 registros e os limites por quadro são 20, 45, 78 e 112 nos níveis Baixo, Médio, Alto e Ultra. O nível Médio acrescenta luz de cena em WebGL. Alto e Ultra aplicam distorção de calor no pós-processamento WebGL, respeitando movimento reduzido. A faixa de renderização é limitada e a densidade cai com a distância.
- A síntese sonora simula impacto, onda de pressão, reflexões industriais, fragmentos e crepitação. A proximidade intensifica o zumbido e o abafamento. Os efeitos seguem a opção de áudio e o estado de pausa.

#### Controle de Setor

A zona começa em A, muda para B aos 60 s e para a passarela aos 120 s, repetindo a sequência a cada mudança de minuto. O HUD anuncia o destino 10 s antes da rotação. Um time recebe um ponto por segundo de ocupação exclusiva, independentemente do número de aliados na zona. Presença dos dois times ou zona vazia pausa a pontuação.

**Precisão proposta.** Cada equipe acumula seu próprio tempo de ocupação válida na zona. Ao somar 60 passos de simulação a 60 Hz, recebe um ponto. Uma disputa pausa o saldo fracionário. Ao trocar de zona, o host credita o último passo da zona anterior e zera as frações. Ao fim da partida, o host contabiliza o último passo válido antes de comparar o placar.

#### Extração

Uma única cápsula nasce no terminal central. Qualquer jogador vivo a recolhe com E. O portador pode correr, disparar e usar habilidades. A entrada do portador na área de entrega de sua equipe concede um ponto e consome a cápsula. Uma nova cápsula aparece no centro após 8 s se a partida continuar.

Na morte ou desconexão, a cápsula cai e fica disponível às duas equipes. Após 12 s contínuos no chão, volta ao centro. Uma queda fora da área jogável produz retorno imediato. Todos veem a marcação da cápsula livre. Durante o transporte, o HUD só revela o portador a seus aliados. O modelo do portador continua visível normalmente no mundo.

**Precisão proposta.** A coleta exige até 2 m. Em disputa simultânea, o host aceita uma coleta e publica o dono. Morte no mesmo passo da entrega derruba a cápsula antes de pontuar. A entrega válida no último passo do relógio entra no resultado. A terceira entrega encerra a partida sem agendar nova cápsula.

### 4. Combate, heróis e mapa

Movimento-base de 5,5 m/s, salto, recarga manual e armas de acerto instantâneo no protótipo. O alvo inicial de balanceamento é eliminar um herói de 210 PV em 0,8 a 1,4 s a 10 m, com todos os disparos no corpo e sem cura ou proteção. O host aplica dano, cura e recargas. Os efeitos locais dão retorno imediato de comando, e o acerto só se confirma na resposta do host.

| Herói | Vida e arma | Habilidades básicas e recarga | Ultimate da alfa |
|---|---|---|---|
| Duna · vanguarda | 320 PV, conversor de fragmentos de curto alcance | Placa inclinada cria cobertura destrutível por 4 s (12 s). Tranco avança uma curta distância (10 s). | Duas placas formam um corredor temporário. |
| Risco · ofensiva | 210 PV, carabina de rajadas | Passo vetorial dá impulso lateral (8 s). Prisma cria holograma destrutível por 3 s (14 s). | O holograma ativo repete a última rajada após aviso visível. |
| Íris · suporte | 230 PV, pistola de arco | Elo vital cura um aliado por 3 s em linha de visão (10 s). Anel de fluxo acelera aliados na área (15 s). | Três pulsos de cura em 4 s. |
| Vértice · ofensiva | 200 PV, lançador de orbes | Gancho alcança pontos sinalizados (12 s). Sonda destrutível detecta presença em linha de visão (16 s). | Marca uma área e desacelera inimigos que permanecem nela. |
| Mosaico · vanguarda | 300 PV, emissor de pulso | Marco cria cobertura baixa (14 s). Recolher consome um Marco próprio para obter proteção temporária (8 s). | Três Marcos em semicírculo. |
| Ecoa · suporte | 220 PV, projetor sônico | Pulso de presença cura aliados próximos (11 s). Véu abafa passos aliados por 3 s (15 s). | Redução de dano para aliados próximos por 4 s. |

Duna, Risco e Íris formam o elenco do protótipo. A carga da ultimate aumenta com dano e cura efetivos. Em Ruptura ela começa em 40% a cada rodada e admite um uso por rodada. Nos modos contínuos, começa em 40% na abertura da partida, permanece após a eliminação e volta a zero após cada uso. Uma ativação exige 100% de carga e alvo ou entidade válidos. Uma ativação recusada conserva a carga.

**Dados de balanceamento.** A equipe de gameplay calibra dano por disparo, cadência, munição, raio de efeitos, cura e coeficientes de carga em um catálogo compartilhado. A revisão do catálogo fica fixa durante cada partida. Esses valores são ajustáveis pelo playtest. A ordem das habilidades na tabela corresponde aos comandos Shift e Q.

**Estação Maré Alta.** O cais leva ao reator A e oferece coberturas intercaladas. As turbinas levam ao reator B por combate próximo e acesso ao mezanino. O prédio de manutenção separa A e B. A rotação passa pelo corredor norte ou pela frente da manutenção, perto da passarela. O terminal continua na passarela. O mapa define áreas jogáveis, colisões, posições de nascimento por lado, A/B, três zonas de controle, ponto central da cápsula e duas áreas de entrega. Cada modo ativa os volumes que usa. O atalho da comporta fica fechado em Controle de Setor e Extração.

**Verticalidade (V0.5 CP01).** A Passarela de Carga ocupa o eixo do pátio em (0, 24,8), com tabuleiro de 3,4 × 6,8 m a 2,64 m do solo. Duas escadas de 12 degraus ligam as extremidades ao piso da estação. O vão inferior permite passagem transversal. Colisões e raios consultam a mesma geometria do tabuleiro, dos degraus e dos corrimãos. Os bots ligam os pontos de navegação das escadas à malha do solo. Núcleo, cápsula e armas caídas usam a altura do piso de queda. O minimapa indica o desnível da estrutura e a altura dos aliados. A divisória de manutenção separa os reatores A e B.

**Balanceamento (V0.5 CP02).** A torre de controle abre um corredor oeste de 1,85 m junto à manutenção. O centro da entrega norte fica em (0, −40). Os painéis nas laterais da passarela são coberturas fixas que interceptam raios, e as duas escadas permanecem abertas. O validador usa a simulação a 60 Hz e a malha dos bots para testar acessos, comparar tempos e conferir exposição. Veja [os resultados do CP02](CP02_Balanceamento.md).

### 5. Interface e acessibilidade

| Situação | Informação e ação necessárias |
|---|---|
| Jogando | Mira, vida, munição, habilidades e recargas, ultimate, relógio, placar e indicação do time. |
| Em Ruptura | Lado atual, reatores A/B, localização autorizada do Núcleo, progresso de interação e alerta de Núcleo ativo. |
| Em Controle de Setor | Zona atual, aviso da próxima, estado de ocupação ou disputa e pontos de cada equipe. |
| Em Extração | Cápsula livre, carregada ou aguardando retorno, direção da base aliada e entregas. |
| Eliminado ou reconectando | Visão de aliados vivos quando disponível, condição de retorno, indicação de reconexão e rota de volta à sala. |

WASD move, mouse mira, botão esquerdo dispara, Espaço pula e R recarrega. Shift e Q acionam habilidades, X usa a ultimate e E interage. O botão central marca uma posição para aliados. Esc abre o menu e libera o cursor. Retomar exige ação explícita do jogador. No menu, os comandos de movimento e disparo desse participante ficam neutros.

Silhuetas, ícones e rótulos auxiliam a distinguir equipes e objetivos. Oferecer remapeamento de teclas, ajuste de sensibilidade, volumes por categoria, redução de tremor e flashes e equivalentes visuais para alertas sonoros. No teste de acessibilidade, deve ser possível reconhecer o ponto em disputa e perceber o Núcleo ativo com o áudio silenciado.

### 6. Arquitetura e responsabilidades

| Componente | Responsabilidade | Interface com as outras partes |
|---|---|---|
| Cliente desktop | TypeScript, Three.js e WebGL 2. Captura comandos, renderiza o mapa e apresenta o HUD. | Entrega comandos à simulação ou ao transporte e consome a visão de estado do jogador. |
| Simulação | Passo fixo de 60 Hz, colisão, combate, objetivos, seleção e resultado. | Recebe comandos com identidade e sequência. Emite estado e eventos. As regras são as mesmas para o anfitrião e os convidados. |
| Transporte P2P | O navegador do anfitrião mantém um vínculo WebRTC com cada convidado. | São três vínculos no 2v2 e cinco no 3v3. O host valida o emissor, a sequência, a fase e a legalidade de cada comando. |
| Sala e sinalização | Serviço WSS para convites, presença, reserva de vaga e negociação de ofertas, respostas e candidatos ICE. | STUN auxilia a rota direta e TURN fornece retransmissão. O serviço de sala informa erros e recuperação de sessão. |
| Regras dos modos | Cada modo define preparação, condição de vitória, estado do objetivo e renascimento. | A simulação central aplica eventos uma vez e publica a visão permitida por equipe. |

A abordagem segue o GDD. Hospedar a simulação no navegador de um jogador reduz a infraestrutura dedicada a partidas privadas, com dependência da conexão e do processamento desse jogador. O servidor dedicado autoritativo fica como alternativa caso a evolução para ranqueadas exija arbitragem independente. O provedor de sinalização e TURN, a biblioteca de colisão e a codificação das mensagens ficam a critério da implementação, respeitando os contratos abaixo.

**Desempenho (V0.5 CP03).** A renderização agrupa sombras do piso e lotes espaciais do cenário. Os perfis Baixo e Médio usam uma textura procedural calculada na abertura da arena para desgaste e ondulação. A simulação mantém 60 Hz. A resolução se adapta separadamente conforme o tempo de quadro. A Íris carrega um glTF com texturas WebP e vértices, pesos e poses de referência equivalentes ao GLB original. O carregador web usa o original se a versão compacta falhar. Veja [as medições do CP03](CP03_Desempenho.md).

**Bots V4 (CP04).** O anfitrião elege um líder por equipe e distribui as funções por modo, com escolha de escolta, reforço e neutralização. Os contatos são registros temporários de posição, obtidos por visão ou som. Uma nova consulta de visibilidade antecede o disparo. A navegação evita escudos ativos, e o plano de esquadrão fica no anfitrião. [Validação da coordenação](CP04_Bots.md).

**Bots V5 (CP05).** A memória tática guarda observações de setores e resultados de tentativas em A e B durante a partida, com distinção entre os lados. Diferenças de personalidade, economia, intervalo de ultimates e resposta de apoio mudam as decisões do anfitrião. [Resultados e cenários de validação](CP05_Bots.md).

### 7. Estado e protocolo propostos

**Identidade.** A sala contém ID, host, modo, tamanho das equipes, vagas e prontidão. A partida contém ID, revisão das regras, tick do host, fase, prazo, times, jogadores, estado do objetivo e placar. Ruptura inclui número e lado da rodada. Cada jogador tem ID estável no retorno, time, herói, posição, vida, munição, recargas e estado de presença. O host deriva o emissor pelo vínculo autenticado da sessão. Reconectar exige uma credencial individual temporária distinta do convite.

| Mensagem lógica | Direção e entrega | Campos ou efeito essencial |
|---|---|---|
| Preparar, escolher e iniciar | Cliente → host, confiável e ordenada | ID da solicitação, contexto e escolha. Rejeição retorna motivo e estado atual. |
| Entrada do jogador | Cliente → host, 30 Hz, sem ordem garantida e sem retransmissão | ID da partida e rodada, sequência, movimento, mira, botões e ações recentes. Host deduplica ações e valida cadência, vida e alcance. |
| Estado de simulação | Host → cliente, 20 Hz, sem ordem garantida e sem retransmissão | Tick, última entrada confirmada, estado de entidades, fase, relógio e objetivo visível. Descartar amostra antiga. |
| Evento confirmado | Host → clientes, confiável e ordenada | ID de evento, tick, partida, rodada, tipo e mudança de placar ou fase. Reentrega conserva o resultado original. |
| Estado completo | Host → cliente, confiável na entrada ou retorno | Jogadores, fase, objetivo, placar e referência de tick e de evento. Ignorar mensagens anteriores já refletidas no estado completo. |

O cliente prevê o movimento próprio, reconcilia com a última entrada confirmada e interpola os demais jogadores. O clique local pode produzir animação e som. O host decide o acerto e pode consultar até 100 ms do histórico de jogadores e coberturas dinâmicas. Pelo critério proposto, disparos válidos de jogadores vivos no início do mesmo passo são avaliados antes da aplicação conjunta do dano. Dois tiros letais podem produzir eliminação simultânea. A arbitragem de objetivos ocorre depois das mortes. Usar um relógio de simulação para as regras e derivar o contador visual do prazo confirmado pelo host. Descartar snapshots obsoletos quando a fila de envio crescer.

**Concorrência.** Um item tem no máximo um portador. Cada rodada tem no máximo um vencedor. Objetivo, fase, evento e pontuação são atualizados na mesma transição. Comandos de rodada encerrada ou partida anterior são descartados. Para duas interações igualmente válidas no mesmo tick, usar ordem de chegada ao host e ID estável como desempate. A prioridade de morte, conclusão de interação e término do tempo segue a seção 3.

### 8. Falhas e recuperação

| Falha observada | Comportamento previsto |
|---|---|
| Queda confirmada de um convidado | Retirar o personagem, soltar o item carregado e reservar a vaga por 30 s. A simulação continua com os demais jogadores. |
| Retorno dentro da reserva | Reassociar a mesma vaga e enviar estado completo. Em Ruptura, voltar a jogar na próxima preparação. Nos modos contínuos, renascer na base 5 s após reconectar. Se a partida tiver acabado, mostrar o resultado. |
| Reserva expirada | Recusar retomada da vaga durante a partida e explicar o motivo. O jogador pode voltar ao lobby para a próxima sessão. |
| Perda do vínculo com o host | Tentar restaurar a mesma simulação por até 10 s. Se o host estiver indisponível para a sala inteira e ainda não houver resultado confirmado, abortar a partida e devolver o grupo ao lobby. Uma falha isolada de convidado segue a reserva de 30 s no host. |
| Falha de rota direta | Tentar retransmissão TURN. Se ambas falharem, manter o jogador fora da partida e apresentar nova tentativa. |

**Quem confirma o fim da partida.** Propõe-se que o host calcule o resultado e o serviço de sala registre a decisão final por ID da partida. O registro aceita uma única transição de “em andamento” para “concluída” ou “abortada”. Repetir a solicitação retorna a decisão já registrada. A tela final só exibe vitória ou empate após essa confirmação. Se o host cair entre duas notificações, os demais consultam o mesmo registro. O resultado fica disponível por pelo menos 10 min. O serviço guarda o placar e o motivo de término, enquanto a simulação continua sob responsabilidade do host.

**Como identificar perda coletiva.** O host informa o último tick processado ao serviço de sala. Os convidados informam o último tick recebido do host. Um único convidado parado enquanto os demais recebem ticks dispara a recuperação individual. Se todos os convidados conectados reportarem 10 s sem avanço e o host não demonstrar um vínculo com avanço confirmado por um convidado, o serviço tenta registrar o aborto. A expiração também se aplica se o host deixou de comunicar e todos os convidados acessíveis relatam perda. Se já houver conclusão registrada, ela prevalece. Após o aborto, o convite é encerrado e qualquer integrante pode criar uma nova sala no lobby.

**Aba do anfitrião e interrupção da sinalização.** Ocultar a aba mostra um aviso ao host e permite continuar enquanto a simulação avançar. Se a aba suspender a simulação por 10 s, aplica-se a regra de aborto. Ao voltar, o host descarta ticks acumulados e consulta o estado da partida antes de retomar. Se somente o WSS cair e o P2P continuar, a ação prossegue. O fim da partida aguarda confirmação do serviço e novos convites aguardam a sinalização. Um cliente isolado exibe “Reconectando” ou “Resultado pendente” até consultar a decisão da sala.

### 9. Critérios de aceite

Executar as verificações de regra no simulador e repetir os percursos principais entre navegadores. Registrar versão, formato, modo, rota de rede, RTT, perda, máquina de referência e resultado observado. Os valores abaixo são metas de teste do produto.

| ID | Cenário a verificar | Resultado esperado |
|---|---|---|
| SAL-01 | Abrir sala 3v3, disputar a última vaga e tentar iniciar com cinco prontos. | Apenas seis vagas ocupadas. Partida liberada quando os seis estiverem prontos, três por equipe. Em 2v2, repetir com quatro vagas. |
| SAL-02 | Dois aliados tentam selecionar o mesmo herói. Um adversário escolhe esse herói. | Um aliado obtém a reserva. O outro recebe opções livres. A seleção do adversário é válida. |
| RUP-01 | Interromper instalação e neutralização por movimento, tiro e morte. Repetir recebendo dano sem morrer. | Progresso reinicia nas interrupções e continua sob dano isolado. Instalação em A ou B muda o contador para 35 s. |
| RUP-02 | Concluir instalação exatamente aos 105 s, neutralização exatamente aos 35 s e morte no último tick de uma neutralização. | A primeira falha, a segunda vence para a defesa e a terceira cancela a interação antes de resolver o prazo. Cada rodada concede um ponto. |
| RUP-03 | Resolver eliminação total antes e depois da instalação e simular placares 4 a 0 e 3 a 3. | Aplicar as condições da seção 3, trocar os lados após a terceira rodada e impedir rodada extra após o resultado final. |
| SET-01 | Ocupar, disputar, esvaziar e rodar a zona. Repetir com dois aliados na mesma área. | Um ponto por segundo válido. Sem multiplicador de aliados. Aviso 10 s antes da rotação e pontuação exclusiva da zona ativa. |
| EXT-01 | Tentar coleta simultânea, derrubar a cápsula, deixá-la no chão e repetir uma entrega por mensagem duplicada. | Um portador, retorno após 12 s no chão, um ponto por entrega e novo item após 8 s quando a partida continuar. |
| MOD-01 | Testar fim de tempo com liderança e empate nos modos contínuos. Eliminar um jogador em cada modo. | Maior placar vence ou há empate aos 5 min. Retorno em 5 s nos modos contínuos. Em Ruptura, aguarda-se a próxima rodada. |
| COM-01 | Disparar com munição esgotada, usar habilidade em recarga e repetir comando já processado. | O host preserva munição, vida e efeitos corretos. Duas mensagens da mesma ação produzem um único efeito. |
| NET-01 | Concluir dez partidas 2v2 com até 120 ms de RTT e 2% de perda simulada, incluindo rotas diretas e TURN. | Todos os participantes conectados recebem o mesmo placar e resultado. Registrar as duas rotas separadamente. |
| NET-02 | Derrubar e reconectar o portador, expirar uma reserva e desligar o host. | O item cai uma vez. O retorno respeita o modo e o estado atual. Expiração e perda definitiva do host seguem a seção 8. |
| NET-03 | Derrubar o host depois de o serviço confirmar o placar, antes que todos recebam a notificação. Repetir com a aba suspensa antes da confirmação e comparar com a perda de um único convidado. | No primeiro caso todos recuperam a mesma conclusão. No segundo, o aborto ocorre após perda coletiva confirmada por 10 s. A falha individual conserva a partida. |
| ALF-01 | Completar as seis combinações de tamanho e modo e exercitar os seis heróis, as ultimates e a comporta. | Seleção e HUD refletem o modo. Gatilhos, carga e recargas respeitam as regras, e o estado final coincide em todos os navegadores. |
| UX-01 | Jogar com o áudio silenciado, remapear E e abrir e fechar o menu durante a ação. | O objetivo continua identificável, a nova tecla executa a interação e o mouse volta ao jogo por ação explícita. |
| PERF-01 | Medir 2v2 e 3v3 em 1080p no preset baixo, com o host jogando e os efeitos mais pesados ativos. | Meta de 60 FPS em máquina registrada. Reportar FPS, tempos de quadro, tráfego do host, RTT e correções nos clientes. |

**Cobertura da alfa.** Distribuir os testes entre Chrome, Edge e Firefox de desktop. Cobrir ao menos uma sessão entre navegadores diferentes e uma sessão 3v3 com cinco pares conectados ao host. O orçamento de referência para snapshots de 600 bytes a 20 Hz corresponde a cerca de 0,29 Mb/s de envio em 2v2 e 0,48 Mb/s em 3v3, antes da sobrecarga de transporte. Comparar os valores medidos com essa estimativa.

### 10. Decisões para revisão

A progressão do protótipo até a alfa, os três modos e a topologia de rede vêm do GDD v0.2. Esta spec propõe como preencher os detalhes de prontidão, disputa de vagas, identificação de sessão, crédito fracionário de zona, desempate de coleta e arbitragem de disparos simultâneos. Para preservar um resultado único após quedas, propõe-se registrar a conclusão no serviço de sala e aplicar o prazo de 10 s também à suspensão do anfitrião. O time de implementação pode ajustar a representação interna dos dados e a tecnologia do serviço de sala. O time de gameplay deve registrar no catálogo os números de balanceamento usados em cada playtest para que QA possa reproduzir os resultados.
