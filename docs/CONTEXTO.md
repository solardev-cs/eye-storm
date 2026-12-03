# Eye of the Storm: contexto do projeto (conversa de 03/12/2026)

## Origem da ideia
Christopher (engenheiro eletricista, solar/BESS, mora em Panambi-RS) quer um produto de aviso antecipado de
tempestades severas (supercélulas, tornados, micro/macroexplosões) em nível de município no RS, para vender
a prefeituras (licitação), cooperativas agrícolas, seguradoras e distribuidoras. Ideia inicial: "radar cidadão",
um radar pequeno e barato por cidade. Nome do projeto: Eye of the Storm (pasta eye-storm).

## Conclusões da análise
- Radar de golfe/marítimo não serve como sensor de alerta: alcance curto, sem Doppler (no marítimo), feixe vertical
  largo, eco de terreno. No máximo protótipo de P&D/demonstração.
- Radar Doppler banda X compacto (ex.: Furuno WR-2120, ~70 km, feixe 2,7°) serve para QUALIFICAR o evento nos
  últimos 30–50 min (rotação de mesociclone, núcleo descendente, granizo), não para dar antecedência. A 40 km o
  feixe tem ~2 km: vê mesociclone, não o vórtice do tornado. Sofre atenuação e fica cego com radome molhado.
  Melhor um radar por grupo de 3–5 municípios (consórcio) que um por cidade. Preço: pedir cotação (não achamos público).
- O estado do RS está instalando radares banda S (Porto Alegre, Alegrete, Soledade, Pelotas; R$ 207 mi, operados
  pela Climatempo). Dados NÃO são abertos. O produto deve consumir esses dados via parceria, não competir.
- Desenho escolhido, em camadas:
  1. Software com dados abertos: raios GOES-19 GLM -> rastreio de células, ETA por município, lightning jump. (ESTE PROJETO)
  2. Anel de estações próprias rápidas (amostragem em segundos), 30–80 km da cidade, solar + bateria.
  3. Radar Doppler banda X compacto por consórcio.
- Produto = apoio à decisão da Defesa Civil municipal; NÃO emite alerta oficial (Cell Broadcast é do estado).

## Estudo de caso: Tupanciretã, 20/11/2026 (horários em BRT = UTC-3)
- Supercélula atingiu a cidade ~03:19 (radar POA citado pela Defesa Civil). 3–5 mortes, ~8 mil de 8,6 mil casas
  danificadas. MetSul: macroexplosão, depois classificou como tornado (F2+).
- Estação Inmet A886 Tupanciretã (-29.0894, -53.8267), hora até 04:00: rajada 31,9 m/s (115 km/h), temp. mín
  20,6 -> 15,8 °C, pressão 951,7 -> 959,2 hPa, chuva 48,3 mm.
- Estação A889 São Vicente do Sul (~6 km da trajetória, passagem ~01:50): pressão máx 991,4 -> 995,3 hPa na hora
  até 02:00 (frente de rajada ~1h30 antes). Sem sensor de vento.
- Alerta Defesa Civil: fontes divergem (SMS vermelho 02:38 segundo Correio da Manhã; ~03:40 segundo outra). Confirmar.
- GLM (1.077 arquivos, 22:00–04:00 BRT): célula rastreada desde ~23:57 a ~250 km OSO (sul de Alegrete),
  rumo ~55°, 74–77 km/h constantes.
- Taxa de raios a até 20 km da célula: ~5/min até 00:50; jumps 2σ (Schultz) às 01:00, 01:02, 01:06, 01:28, 01:34
  (sobe a ~45/min, a 130–175 km da cidade); mantém 35–56/min; novos jumps 02:56 e 03:02 (17–23 min antes).
- ETA por extrapolação linear dos últimos 30 min: a partir de 01:27 erro <= 10 min e passagem <= ~15 km da cidade
  (~1h50 de antecedência). Antes de ~01:20 a célula era fraca e a direção errava 50+ km.
- Com radar na cidade: célula entra em 40 km às ~02:47 (32 min), 60 km ~02:31 (48 min), 70 km ~02:22 (57 min).
- Dados: data/caso-tupancireta-20261120-glm.json (contagens por minuto c20/c12 a partir de 00:00 BRT = 03:00 UTC,
  cTupa = raio 15 km fixo em Tupanciretã, track = [t_utc_s_desde_00Z, lat, lon, n_flashes_5min]).
  Scripts de referência em scripts/referencia/.
- Limitações: um caso só (sem taxa de falso alarme); paralaxe GLM de alguns km; outra linha de células ~90 km a NO
  com atividade parecida não foi avaliada.
- Relatório completo (Claude Docs): https://claude.ai/artifact/NkGWen9DES2e5yKq2Gsv22

## Fontes de dados (status testado em 03/12/2026)
| Fonte | Acesso | Status |
|---|---|---|
| GOES-19 GLM-L2-LCFA | https://noaa-goes19.s3.amazonaws.com/?list-type=2&prefix=GLM-L2-LCFA/YYYY/DDD/HH/ | Aberto, CORS liberado, arquivos de 20 s (~350 KB), ~1 min de latência |
| GOES-19 ABI (topo de nuvem) | mesmo bucket | Aberto (não testado) |
| Inmet estações | apitempo.inmet.gov.br/estacoes/T funciona; /estacao/{ini}/{fim}/{cod} devolveu 204 sem token; tabela em tempo.inmet.gov.br/TabelaEstacoes/{cod} funciona | Incerto: pode exigir token |
| Malha municipal IBGE | aberto | Não testado |
| Radares estado/DECEA | fechados / só imagem com cadastro | Fora do escopo inicial |

Estações Inmet úteis (código, lat, lon): A886 Tupanciretã (-29.089,-53.827), A889 São Vicente do Sul (-29.702,-54.694),
A833 Santiago (-29.192,-54.886), A803 Santa Maria (-29.725,-53.721), A853/B833 Cruz Alta, A883 Ibirubá, B835 Jóia,
B852 Dilermando de Aguiar, A837 Soledade, A856 Palmeira das Missões, A805 Santo Augusto.

## Decisões de arquitetura (atualizadas 03/12/2026)
- RESTRIÇÃO: tudo no plano GRATUITO. Nada pago (Cloudflare Workers Free, Pages, D1/R2 dentro da cota grátis).
- SEM Telegram/WhatsApp/e-mail na v1. Envio de alertas externos fica para o futuro.
- v1 = plataforma web de consulta: cobre o RS inteiro; o usuário escolhe um município (salvo no navegador)
  e a plataforma mostra alertas para ele (nível, célula, ETA, distância, tendência). Notificação do navegador
  (Notification API) com a aba aberta é opcional e gratuita.
- Arquitetura preferida: Cloudflare Worker Free com Cron Trigger (1 min) processando só os ~3 arquivos GLM novos
  por minuto, gravando flashes compactos/células em D1 (ou R2); front-end em Cloudflare Pages lendo uma API do Worker.
- RISCO PRINCIPAL: limite de CPU do Workers Free (~10 ms por execução). Primeiro passo = medir o CPU real do
  parse de 1 arquivo GLM no Worker. Otimizações: varrer só o início do arquivo atrás dos OHDR (metadados ficam
  nos primeiros ~60 KB no arquivo testado), processar 1 arquivo por invocação, evitar alocações.
- PLANO B (se não couber no free): processamento no NAVEGADOR do usuário. O bucket da NOAA tem CORS aberto e o
  leitor JS já funcionou no navegador. Site 100% estático no Pages; um Web Worker baixa os arquivos GLM recentes
  (~1 MB/min) e roda rastreio/ETA localmente. Custo de servidor zero. Desvantagem: carga inicial do histórico
  (60–90 min = ~200–270 arquivos); mitigar baixando menos histórico ou amostrando.
- Cotas grátis a respeitar: KV só 1.000 escritas/dia (NÃO usar KV para dados por minuto); D1 100 mil escritas/dia;
  R2 ~1 mi operações classe A/mês. Verificar valores atuais na documentação da Cloudflare.
- Leitor GLM: src/glm/hdf5-mini.js (JS puro, DecompressionStream). Não usar libs netCDF.
- Calibração/backtest com histórico: scripts locais (Node/Python) ou GitHub Actions (grátis).
- GitHub Pages descartado para tempo real.
- Sistema deve mostrar "SEM DADOS" quando o GLM falhar, nunca "sem risco".
- Malha municipal do RS (IBGE, 497 municípios) simplificada como asset estático.

## Status (03/12/2026)
- Medição de CPU feita (docs/MEDICAO-CPU.md). APROVADO o plano A: Worker Free + D1, com fan-out
  (cron só lista com start-after e despacha 1 arquivo GLM por invocação via service binding):
  cron ~1 ms, parse 3 ms mediana / 6 ms p95. Três arquivos numa invocação só = 14 ms (estoura os 10 ms).
- Marco 1 (replay Tupanciretã) implementado: núcleo em src/core/ (JS puro, mesmo código no navegador,
  nos testes e, depois, no Worker), site estático em web/ (build: npm run build -> dist/; local: npm run web),
  testes em tests/ (npm test). Dados do replay: web/data/replay/tupancireta-20261120.json, extraídos dos
  1.077 arquivos GLM reais por scripts/replay/ (brutos em data/raw/, fora do git).
- Resultados do motor no caso: trilha com erro RMS 2,6 km vs referência; c20 com correlação 0,95; rumo
  ~55° e ~75 km/h; jumps 01:00/01:02/01:06/01:28/01:34 e 02:56/03:02 (o teste 2σ é idêntico ao script de
  referência, que também acusa 01:48, 02:06 e 03:34 no platô); ETA erro ≤ 10 min em > 80% dos minutos desde
  01:27 e sempre ≤ 10 min desde 02:01 (o script de referência também passa de 10 min às 01:47–01:52);
  passagem ≤ 17 km; aproximação máxima às 03:19. Nível "Alerta severo" para Tupanciretã desde 02:20 (~1 h antes).
- Linhagem: a célula é seguida continuamente desde 00:20 (a referência desde 23:57; entre 00:07 e 00:17
  ela cai a ~5 flashes/5 min e o rastreio troca de vizinho).
- Sede dos municípios: coordenadas do dataset aberto kelvins/municipios-brasileiros (Tupanciretã
  -29.0858, -53.8445, ~1,8 km da estação Inmet usada no estudo).
- Tempo real NO AR desde 03/12/2026 15:12 UTC: Worker `eye-storm` (workers/eye-storm) com cron 1 min,
  ingestão fan-out, motor e API em https://eye-storm.kikisauer.workers.dev (/api/estado, /api/saude), D1 `eye-storm`.
  Front-end: tempo real é o modo padrão (consulta a cada 30 s; atraso > 6 min ou falha = SEM DADOS);
  replay em ?modo=replay. Raios em azul no mapa.
- Worker de teste `eye-storm-glm-bench` segue publicado, sem cron (pode ser apagado).
- Próximo: ligar o Cloudflare Pages ao GitHub (build `node scripts/build-web.mjs`, saída `dist`) e medir o
  motor ao vivo numa noite de tempestade.
