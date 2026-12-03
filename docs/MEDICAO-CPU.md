# Medição de CPU do parse GLM no Cloudflare Workers Free (03/12/2026)

Worker de teste: `workers/glm-bench` (TypeScript, plano Free, leitor `src/glm/hdf5-mini.js` sem alteração).
CPU lido do campo `cpuTime` do `wrangler tail --format json` (resolução de 1 ms), resumido por
`workers/glm-bench/analisa-tail.cjs`. Janela: 13:39–14:19 UTC, dia calmo no RS (~80 flashes por arquivo
no disco todo, arquivos de ~210 KB), mais um arquivo da noite do caso Tupanciretã
(20/11/2026 05:30 UTC, 415 KB, 287 flashes, 72 no RS) baixado repetidamente.

| Cenário (por invocação) | n | CPU mediana | p95 | máx | Abortadas |
|---|---|---|---|---|---|
| Só listar o bucket (hora inteira, ~180 nomes) | 3 | 2 ms | 2 | 2 | 0 |
| Listagem enxuta (`start-after`, ~4 nomes) | 17 | 1 ms | 2 | 2 | 0 |
| Listar + baixar 1 arquivo, sem parse | 3 | 3 ms | 3 | 3 | 0 |
| Baixar arquivo da tempestade, sem parse | 25 | 1 ms | 2 | 2 | 0 |
| Listar + baixar + parse de 1 arquivo | 28 | 4 ms | 10 | 20 | 0 |
| Parse do arquivo da tempestade (415 KB) | 25 | 4 ms | 15 | 19 | 0 |
| Listar + parse de 3 arquivos (via HTTP) | 25 | 12 ms | 27 | 31 | 0 |
| **Cron 1 min, 3 arquivos numa invocação** | 21 | **14 ms** | **22** | **23** | 0 |
| **Fan-out: cron só lista e despacha** | 7 | **1 ms** | **1** | **1** | 0 |
| **Fan-out: parse de 1 arquivo por invocação** | 21 | **3 ms** | **6** | **18** | 0 |

Linha de base local (Node 22, Windows, tempo de parede): ~1,8 ms (210 KB) e ~2,6 ms (415 KB) com JIT
quente; 60–110 ms na primeira execução (frio).

## Leitura
- O parse de 1 arquivo custa 2–4 ms de CPU típicos; os picos (15–20 ms) são isolados frios.
- Processar os 3 arquivos do minuto numa só invocação fica ACIMA dos 10 ms nominais do Free
  (mediana 14 ms). A Cloudflare não abortou nenhuma (há tolerância), mas não dá para contar com isso.
- O fan-out (cron lista com `start-after` e chama o próprio Worker por service binding, 1 arquivo por
  invocação) deixa cada invocação em 1 ms (cron) e 3 ms de mediana / 6 ms de p95 (parse).
- Cuidado: no fan-out, o cron precisa consumir o corpo da resposta do filho; senão o filho é marcado
  como `canceled` no log (apesar de ter respondido 200).
- Cota: 1.440 crons + 4.320 filhos = ~5.800 requisições/dia de 100.000 grátis.

Cron desligado após a medição (`triggers.crons = []`).

## Produção: Worker `eye-storm` (03/12/2026, 15:12–15:21 UTC, dia calmo no RS)
CPU por invocação (`wrangler tail`), arquitetura fan-out aprovada (plano A):

| Invocação | n | CPU mediana | p95 | máx | Falhas |
|---|---|---|---|---|---|
| Cron (lista com start-after + despacha) | 4 | 2 ms | 3 | 3 | 0 |
| /interno/ingerir (1 arquivo: download, parse, INSERT no D1) | 44 | 4 ms | 27 | 30 | 0 |
| /interno/passo (motor + gravação do estado e do retrato) | 5 | 3 ms | 3 | 3 | 0 |
| /api/estado (retrato + flashes de 5 min) | 22 | 2 ms | 3 | 4 | 0 |

Os picos de 16–30 ms na ingestão aconteceram só no arranque (11–12 arquivos atrasados despachados
de uma vez, isolates frios em paralelo); em regime (2–4 arquivos/min) ficou em 1–7 ms.
Pior caso do motor medido em Node com a noite do caso Tupanciretã: estado do rastreador até 67 KB,
retrato até 57 KB, ~0,6 ms para JSON.parse/stringify. Ainda falta medir o motor ao vivo numa noite de
tempestade no RS.
Cotas estimadas por dia: ~5.800 invocações internas + acessos à API (de 100 mil);
D1 ~4.300 linhas de arquivos + ~2.900 de estado/retratos + limpeza horária (de 100 mil escritas).
