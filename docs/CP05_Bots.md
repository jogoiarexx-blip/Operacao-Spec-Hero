# V0.5 CP05 — Bots V5

Base de comparação: CP04, commit `c7042ab`.

## Memória e decisões

- Cada equipe guarda no anfitrião um histórico dos setores em que seus bots viram inimigos. Um inimigo parado no mesmo setor gera uma observação por rodada. O peso cai com o tempo. Os registros de ataque e defesa ficam separados quando os lados trocam. A derrota em um reator pode elevar o custo de voltar ao mesmo objetivo em outra rodada.
- As personalidades ajustam o recuo e a posição de apoio. Íris procura ficar atrás do aliado ferido, Duna pode cobrir a aproximação da ameaça observada e Risco tem maior tolerância a permanecer em confronto. Os quatro níveis variam o peso da memória, o limiar de ajuda, o preparo de munição e o intervalo entre ultimates, além dos parâmetros de mira já existentes.
- Uma marcação humana próxima mobiliza um bot elegível. Portadores, coletores e responsáveis pelo desarme mantêm a tarefa. Guardas e ocupantes só aceitam desvios perto do posto. Os bots alternam arma e recarga pelo carregador, pelas observações próximas e pela urgência do objetivo.
- As compras usam preferências por agente e modo. Em Ruptura, a reserva de créditos adia melhorias caras até rodadas decisivas. Uma ultimate concluída abre um intervalo para outras ultimates de bots da mesma equipe. A Íris pode usar a cura durante o intervalo em emergência.

## Simulação

`node tools/validate-bots.mjs` executa 24 cenários por versão. O conjunto combina três modos, 2v2 e 3v3, e as quatro dificuldades. Os elencos de cada cenário são fixos para a comparação.

| Resultado | CP04 | CP05 |
|---|---:|---:|
| Partidas concluídas | 24/24 | 24/24 |
| Instalações em Ruptura | 43 | 42 |
| Desarmes em Ruptura | 15 | 20 |
| Ruptura, vitórias equipe 1 / equipe 2 / empates | 0 / 4 / 4 | 0 / 2 / 6 |
| Controle de Setor, vitórias equipe 1 / equipe 2 | 4 / 4 | 4 / 4 |
| Extração, vitórias equipe 1 / equipe 2 | 8 / 0 | 8 / 0 |
| Cápsulas entregues | 26 | 27 |

Nenhuma partida simulada chegou ao limite de execução do validador. A equipe 1 continuou vencendo toda a amostra de Extração. Os placares de Ruptura também indicam viés entre os elencos fixos. Os resultados ainda precisam de partidas humanas e cenários com elencos espelhados.

## Validação

- 163 testes da suíte principal, dez testes de salas e transporte e 34 percursos do mapa passaram.
- Testes específicos comprovaram a troca de reator após falhas repetidas, a reserva de créditos, o intervalo entre ultimates, a exceção de cura urgente, o atendimento de marcação sem perda da escolta, o preparo de munição por dificuldade e o posicionamento de suporte da Íris.
- Ruptura, Controle de Setor e Extração iniciaram no Chromium com cinco bots em movimento. O treino offline abriu a arena.
- A nota editorial dos bots passa de **8,1 para 8,6/10**. O próximo checkpoint é CP06, armas e combate.
