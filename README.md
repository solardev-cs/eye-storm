# Eye of the Storm

Nowcasting de tempestades severas por município no Rio Grande do Sul, com dados abertos.

**Site:** https://eye-storm.pages.dev/ · **Replay do caso Tupanciretã (20/11/2026):** https://eye-storm.pages.dev/?modo=replay

A plataforma lê os raios do satélite GOES-19 (sensor GLM, arquivos novos a cada 20 s), encontra e segue as
células de tempestade em todo o RS, mede a severidade (taxa de raios e *lightning jump* 2σ) e calcula a hora
prevista de chegada a cada município. O usuário escolhe o município (fica salvo no navegador) e vê nível de
alerta, célula responsável, ETA, distância e tendência, além do mapa com células, trajetórias e cones.

> Apoio à decisão. **Não é alerta oficial.** Em emergência, siga a Defesa Civil (199).

## Como funciona

```
bucket NOAA (GOES-19 GLM) ──► Worker Cloudflare (cron 1 min) ──► D1 ──► /api/estado ──► site (Pages)
```

- `src/glm/hdf5-mini.js`: leitor mínimo de netCDF4/HDF5 em JS puro (lê os raios dos arquivos GLM).
- `src/core/`: motor (detecção de células, rastreio, lightning jump, ETA, níveis de alerta). O mesmo código
  roda no navegador, nos testes e no Worker.
- `workers/eye-storm/`: Worker de produção (cron, ingestão de 1 arquivo por invocação, motor, API, D1).
- `web/`: site estático (MapLibre). Modo tempo real (padrão) e modo replay.
- `tests/`: testes do replay Tupanciretã (trajetória, jumps, ETA, níveis).
- `docs/CONTEXTO.md`: decisões, estudo de caso e status. `docs/MEDICAO-CPU.md`: medição de CPU no Workers Free.

Tudo roda em planos gratuitos (Cloudflare Workers Free, D1, Pages).

## Rodar localmente

Requer Node 22.

```bash
npm test        # testes do motor com o caso Tupanciretã
npm run web     # site em http://localhost:8788 (replay: ?modo=replay)
```

O modo tempo real local consome a API publicada (`web/js/config.js`).

## Contribuir

Veja [CONTRIBUTING.md](CONTRIBUTING.md).
