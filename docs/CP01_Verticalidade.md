# V0.5 CP01 — Verticalidade na Estação Maré Alta

Base de comparação: `daadf714b01b6b0219e6aa05017133a84a56ed4d` (0.4.1). A versão do pacote segue em 0.4.1 durante os checkpoints da V0.5.

## Entrega

A Passarela de Carga fica no eixo do Pátio de Carga e tem duas escadas para o tabuleiro, a 2,64 m. O corredor transversal inferior segue jogável. WebGL e Canvas usam as mesmas dimensões para montar a estrutura. A versão WebGL agrupa as peças em uma malha instanciada com textura procedural. O mapa usa corrimãos, suportes metálicos, demarcação laranja, luminárias de serviço e sinalização.

A simulação considera o piso e as coberturas ao resolver movimento, saltos, disparos e itens. A malha de navegação liga os degraus ao piso do pátio. Os bots podem recolher o Núcleo no tabuleiro e retornar ao objetivo. O HUD identifica a passarela e destaca a altura dos aliados. A locomoção usa posturas de subida e descida e a câmera suaviza os degraus durante o movimento. A manutenção continua separando os reatores.

## Auditoria e verificação

- A base separa as regras e os dados do mapa (`world.js`), a simulação do anfitrião (`sim.js`), a renderização (`arena.js`) e a interface de partida (`game.js`). A navegação partia de uma malha sem altura e as coberturas elevadas existentes só participavam das consultas de tiros.
- A suíte principal passou de 134 para 144 testes aprovados. Os 10 testes novos cobrem as duas escadas, o vão inferior, o tiro contra o tabuleiro, os corrimãos, o salto no piso elevado, a cobertura da Duna, os objetivos caídos, a navegação e o minimapa. Os testes de bloqueio entre A e B e das duas rotas de contorno passaram.
- Os testes adicionais de salas e transporte passaram, 10 ao todo. O empacotamento de servidor passou com 40 recursos. O empacotamento de treino offline inclui o módulo de códigos curtos, que faltava no mapa de importações. O Chromium abriu o treino empacotado e os três modos em Canvas. Em WebGL, confirmou a posição a 2,64 m e o nome da rota no HUD.

## Desempenho observado

| Medida | Antes | CP01 |
|---|---:|---:|
| FPS médio no Chromium com SwiftShader | 8,25 | 7,19 |
| 1% low | 1,82 FPS | 2,00 FPS |
| Frametime médio | 121,3 ms | 139,0 ms |
| Frametime p99 | 550,0 ms | 499,9 ms |
| Ocupação da thread principal do renderer | 17,0% | 15,7% |
| Heap JavaScript na leitura final | 15,0 MiB | 13,2 MiB |
| Soma do RSS dos processos Chrome na leitura final | 901 MiB | 940 MiB |
| Tempo mediano da simulação de Extração 3v3 | 140 ms | 163 ms |

O ensaio gráfico usou o preset Baixo em 960 × 540, no Pátio de Carga, em Ruptura 3v3, com janelas de aproximadamente 10,5 s e renderização WebGL por software. Foram 87 e 76 quadros, respectivamente. A amostra curta e a cena em andamento limitam comparações. SwiftShader usa CPU e a soma de RSS pode incluir páginas compartilhadas. O teste da simulação usou seis rodadas de medição alternadas por revisão. As duas revisões terminaram em 3–0, com 2.676 e 2.683 ticks. A meta para GTX 1050 e gráficos integrados, a VRAM em GPU física e o crescimento de memória em partidas longas ficam para aferição no CP03.

## Notas e próximo checkpoint

Mapas e cenários: **7,0 → 7,7/10** em estimativa editorial. A nota reconhece a nova rota em altura e sua integração com os sistemas do jogo. O balanceamento de tempos, coberturas e ângulos ainda precisa de avaliação. A média simples das 14 notas estimadas do plano fica em **6,9/10**, com a revisão exclusiva da nota do mapa. O próximo checkpoint é o CP02, balanceamento dos mapas.
