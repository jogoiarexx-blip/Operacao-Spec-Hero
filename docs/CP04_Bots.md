# V0.5 CP04 — Inteligência dos bots V4

Base de comparação: CP03, commit `6156069`.

## Coordenação e informação

Cada equipe elege um líder entre os bots disponíveis, com prioridade para Duna, Nexo, Íris e Risco. A coordenação leva em conta distância, especialidade, portador e objetivo atual. Em Ruptura, os bots distribuem coleta, escolta e flanco. Na defesa, dois contatos confirmados junto ao mesmo reator podem deslocar o reforço, com uma guarda preservada no outro reator. Um bot assume o desarme e cede a função se for eliminado ou desconectado.

Duna pode levantar cobertura perto do portador. Íris verifica se há um caminho visual até o aliado antes de tentar curá-lo. Risco pode subir a Passarela de Carga em uma abertura de flanco, e Nexo usa reconhecimento quando avista um rival ao alcance. Controle de Setor distribui o grupo entre disputa e cobertura externa. Em Extração, a escolta acompanha o portador, e a interceptação se orienta por observações próximas da entrega ou pela própria zona de entrega.

O anfitrião guarda posições observadas por até quatro segundos no quadro de contatos da equipe. A visão usa direção de mira e consulta as coberturas. Tiros e passos audíveis permitem virar para a origem registrada. Antes de disparar, o bot confirma novamente a linha de visão. Para contornar escudos temporários, a busca verifica as arestas do grafo com as colisões atuais. O cache guarda somente rotas estáticas e a navegação em alturas diferentes usa os degraus e o tabuleiro do mapa.

## Partidas simuladas

Executar `node tools/validate-bots.mjs`. São 24 partidas só com bots por versão, cruzando os três modos, 2v2 e 3v3 e as quatro dificuldades. As partidas usam os elencos e pontos de partida padrão, com execução determinística.

| Resultado | CP03 | CP04 |
|---|---:|---:|
| Partidas concluídas | 24/24 | 24/24 |
| Núcleos instalados em Ruptura | 44 | 43 |
| Núcleos neutralizados em Ruptura | 8 | 15 |
| Controle de Setor, vitórias equipe 1 / equipe 2 | 7 / 1 | 4 / 4 |
| Extração, vitórias equipe 1 / equipe 2 | 8 / 0 | 8 / 0 |
| Cápsulas entregues | 28 | 26 |
| Tempo decorrido da bateria completa no Node | 10,01 s | 9,52 s |

Ruptura terminou com quatro empates em cada versão. A equipe 1 venceu duas partidas no CP03 e zero no CP04. A equipe 2 venceu duas no CP03 e quatro no CP04. O ensaio mantém o mesmo elenco e as mesmas condições iniciais em cada revisão. Os placares indicam o comportamento desses confrontos. Jogadores humanos e distribuição de heróis diferente ainda precisam de avaliação. Extração ficou mais lenta por tick nessa execução, mesmo com a queda do tempo total da bateria. O benchmark mede tempo decorrido no Node e não mede FPS.

## Verificação

- 156 testes da suíte principal, dez testes de salas e transporte e os 34 percursos de mapa passaram. Foram acrescentados oito cenários de IA, incluindo rotação após contatos, perda de visão, portador oculto, desarme após desconexão, escudo bloqueando rota, cobertura e cura, flanco em altura e reconhecimento de Nexo.
- Os três modos locais iniciaram no Chromium com os cinco bots em movimento. O treino offline abriu.
- A nota editorial de inteligência dos bots passou de **7,2 para 8,1/10**. A média simples das áreas ficou em **7,0/10**. O próximo checkpoint é CP05, memória tática e adaptação entre rodadas.
