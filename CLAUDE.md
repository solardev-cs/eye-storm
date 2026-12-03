# Eye of the Storm: nowcasting de tempestades severas por município (RS)

Leia docs/CONTEXTO.md antes de qualquer tarefa: tem as decisões, o estudo de caso e o status das fontes de dados.

## Objetivo da versão 1
Plataforma web de consulta, 100% em planos gratuitos. Com dados abertos, detecta e segue células de tempestade
em todo o RS pelos raios do GOES-19 (GLM), calcula severidade (taxa de raios, lightning jump 2σ) e hora prevista
de chegada. O usuário escolhe um município (fica salvo no navegador) e a plataforma mostra os alertas para ele:
nível, célula responsável, ETA, distância, tendência, além de um mapa do estado com células, trajetórias e cones.
É apoio à decisão, não alerta oficial. SEM envio externo (Telegram/WhatsApp/e-mail) nesta versão.

## Arquitetura
- Preferida: Cloudflare Worker FREE + Cron Trigger (1 min) processando os arquivos GLM novos -> D1 -> API JSON;
  front-end estático no Cloudflare Pages (MapLibre ou Leaflet).
- Plano B, se o limite de CPU do Workers Free (~10 ms) não comportar o parse: processar no navegador do usuário
  (Web Worker), site 100% estático. O bucket da NOAA tem CORS aberto e o leitor JS já funciona no navegador.
- A escolha entre as duas sai de uma MEDIÇÃO real de CPU no Worker (primeiro passo do projeto).
- Deploy pelo GitHub. Calibração/backtest em scripts locais ou GitHub Actions.

## Regras
- Tudo gratuito. Nunca ativar plano pago, cartão ou serviço pago. Respeitar cotas grátis (não usar KV para
  escrita por minuto: limite de 1.000 escritas/dia).
- Textos da interface em português do Brasil. Horários exibidos em BRT (UTC-3); internamente UTC.
- Leitor GLM: reutilizar src/glm/hdf5-mini.js (validado com dados reais). Não trocar por libs netCDF.
- Primeiro marco obrigatório: modo REPLAY do caso Tupanciretã 20/11/2026 reproduzindo os números de
  docs/CONTEXTO.md (rumo ~55°, ~75 km/h, jumps 01:00–01:34 e 02:56–03:02 BRT, ETA estável desde ~01:27).
  Só depois partir para tempo real.
- Falha de dados = estado "SEM DADOS" visível, nunca "sem risco".
- Nunca commitar segredos.
