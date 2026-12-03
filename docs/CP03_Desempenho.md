# V0.5 CP03 — Desempenho e carregamento

Base de comparação: CP02, commit `d265947`.

## O que mudou

- Os lotes grandes de geometria estática foram divididos em setores com limites próprios para descarte fora do campo de visão. As sombras estáticas do piso foram agrupadas em uma única geometria. Baixo e Médio amostram uma textura de ruído pré-calculada para o desgaste e a água. Alto e Ultra continuam com os shaders procedurais.
- O renderizador ajusta a resolução pelo tempo de quadro observado, com transição mais rápida em caso de atraso. A posição e a colisão permanecem no passo da simulação de 60 Hz. A pose de operadores distantes é atualizada a 15 Hz, com uma faixa de 25 Hz nos perfis Baixo e Médio.
- A simulação reutiliza a lista de colisões da estação quando não há escudos. A busca do nó de navegação considera os nós da vizinhança. Três simulações completas de bots terminaram nos mesmos ticks e placares da referência.
- A rotina de saída da arena libera os alvos de ambiente e sombra. Um erro de compatibilidade com a versão embarcada do Three.js interrompia a liberação dos efeitos de Ruptura. A correção foi testada abrindo, fechando e reabrindo a partida.

## Íris

A versão de jogo é glTF com malha binária e três mapas WebP de **2048 × 2048**. Os dados de geometria, pesos e poses de referência são idênticos aos do original. Os mapas normal e metal/rugosidade usam WebP sem perdas. O mapa de cor usa qualidade 94, com cerca de 37,4 dB de PSNR na comparação com os pixels originais. O rig e os 20 clipes foram conferidos no navegador. O GLB original segue disponível como fallback da versão web.

Meshopt e Draco foram considerados para a malha, que representa cerca de 0,96 MB. A compactação dos mapas trouxe ganho maior sem incluir um decodificador novo. KTX2 fica como opção para reduzir uso de memória de textura na GPU, um ganho que o teste atual com WebP não mede.

| Medida | CP02 | CP03 |
|---|---:|---:|
| Arquivos do modelo, sem o GLB separado de animação | 14,37 MB | 7,81 MB |
| Carregamento a 3 MB/s e 35 ms de latência simulada | 5,22 s | 2,88 s |
| HTML de treino offline | 25,81 MB | 20,53 MB |

## Desempenho observado

O Chromium 149 usou WebGL com SwiftShader, no preset Baixo e em 960 × 540. A mesma cena em Ruptura 3v3 foi reproduzida com trajetória de câmera e movimento dos operadores definidos pelo ensaio. A resolução foi fixada durante a comparação. Cada amostra foi coletada por cerca de 10 s após 5 s de aquecimento. As amostras tiveram 65 e 83 quadros.

| Medida | CP02 | CP03 |
|---|---:|---:|
| FPS médio | 6,47 | 8,29 |
| 1% low | 3,16 FPS | 4,28 FPS |
| Tempo de quadro médio | 154,61 ms | 120,68 ms |
| Tempo de quadro p99 | 316,70 ms | 233,40 ms |
| Chamadas de desenho por quadro | 264,4 | 247,5 |
| Heap JavaScript em uma leitura | 11,1 MiB | 17,1 MiB |
| Mediana para simular Ruptura, Controle e Extração completos | 1.518 ms | 1.427 ms |

A simulação foi medida no Node.js em seis pares alternados, sem renderização. O valor do heap é uma leitura do navegador em cada rodada. Inclui objetos ainda sujeitos à coleta de lixo e não comprova tendência de crescimento. A comparação em software tampouco mede FPS ou VRAM numa GTX 1050 ou numa GPU integrada. Os alvos de 60 FPS em 1080p no Médio e 30 FPS em 720p no Baixo continuam pendentes.

## Verificações e continuidade

- Passaram 148 testes da suíte principal, dez testes de salas e transporte e os 34 percursos do validador.
- Ruptura no Baixo, Controle de Setor no Médio e Extração no Alto abriram no Chromium. O carregamento compacto e o fallback do GLB foram exercitados. O treino offline carregou os 20 clipes e abriu a partida.
- Nota editorial estimada de desempenho: **6,7 → 7,5/10**. Média simples das áreas: **6,9/10** ao atualizar só a nota de desempenho. O próximo checkpoint é CP04, inteligência dos bots V4.
