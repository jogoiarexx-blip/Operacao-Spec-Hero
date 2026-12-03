# V0.5 CP02 — Balanceamento da Estação Maré Alta

A comparação parte do CP01 publicado em `d2fe560`. O CP02 reposiciona as coberturas do Pátio de Carga, preserva a passagem pelos dois lados da escada e acrescenta quatro painéis sólidos nos corrimãos. Os painéis protegem as rotas laterais contra o tiro de cima. A passarela ainda oferece visão pelo eixo central e tem os dois acessos do CP01.

A torre de controle foi deslocada 1,05 m para oeste. O vão entre a torre e a manutenção passou de 0,80 m para 1,85 m e agora comporta a rota dos bots a oeste da manutenção. A zona de entrega norte fica em (0, −40), um metro à frente da posição anterior. O mapa usa os mesmos volumes para colisão e os mesmos pontos de referência no WebGL, no Canvas e no minimapa. O armazém W3 e a casa de bombas L4 ganharam guias de piso, proteção visual nas entradas e canaletas aparentes.

## Tempos medidos

O validador usa o passo de 60 Hz do jogo, Risco com pistola de serviço e caminhada de 5,5 m/s. Cada percurso inclui referências fixas e consulta a malha de navegação quando o trecho direto está obstruído. A medição vai ao centro de cada destino. Combate, corrida, coleta, instalação e tempos de percepção ficam fora do cronômetro.

| Percurso | CP01 | CP02 |
|---|---:|---:|
| Ataque interno A / B | 13,17 s / 12,97 s | 13,17 s / 12,97 s |
| Ataque pela passarela A / B | 13,72 s / 14,60 s | 13,72 s / 14,02 s |
| Ataque pelo armazém W3 / casa de bombas L4 | 16,03 s / 16,52 s | 16,03 s / 16,52 s |
| Defesa até A / B | 5,82 s / 5,73 s | 5,82 s / 5,73 s |
| Rotação A ↔ B pela frente / pelo norte | 7,67 s / 11,57 s | 7,67 s / 11,57 s |
| Corredores oeste / leste ao lado da manutenção | 3,63 s com desvio / 2,02 s | 2,02 s / 2,02 s |
| Cápsula até o sul pelo percurso amostrado | 7,60 s | 7,60 s |
| Cápsula até o norte pelo corredor oeste / leste | Obstruído / 8,77 s | 8,68 s / 8,68 s |
| Controle central a partir do sul / norte | 8,97 s / 10,23 s | 8,97 s / 10,23 s |

A defesa alcança os próprios reatores antes do ataque nos percursos medidos. A diferença norte/sul de Extração e Controle de Setor ainda exige partidas humanas. Os resultados dos trajetos indicam acessibilidade e paridade local dos lados de uma rota. As partidas simuladas validam conclusão e objetivos.

## Validação

- `npm run validate:map` executa 34 percursos e nove sondagens de tiro, com inspeção das áreas de nascimento e objetivo. As duas travessias inferiores, os quatro interiores nos dois sentidos e as duas rotações com comporta fechada passaram. A e B preservaram o bloqueio direto.
- Os seis pontos de exposição lateral amostrados a partir da passarela passaram de expostos a protegidos. O teste de tiro pelo eixo central continuou acertando.
- 146 testes da suíte principal e 10 de salas e transporte passaram. Três partidas locais 3v3 de bots concluíram, uma por modo. No Chromium, Ruptura abriu em WebGL, Controle de Setor e Extração abriram em Canvas e o treino offline iniciou. O build empacotou 41 recursos.
- A comporta do terminal já oferece uma alteração interativa de rota em Ruptura. Portas móveis adicionais ou equipamentos acionáveis teriam de atualizar colisão, navegação e estado do anfitrião durante a partida. As novas coberturas do CP02 são fixas.

## Notas e próximos testes

Mapas e cenários passaram de **7,7 a 8,1/10** em avaliação editorial da geometria, dos tempos e da repetibilidade dos testes. A média das 14 áreas fica em **6,9/10** ao se atualizar só a nota de mapas. Ficam pendentes o balanceamento em partidas com pessoas e os benchmarks comparáveis em GPU física. O próximo passo é CP03, otimização e desempenho.
