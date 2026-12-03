// Varre variantes de parâmetros do motor no caso Tupanciretã e resume ETA/passagem desde 01:27 BRT.
// Uso: node scripts/replay/varrer-param.mjs
import { readFileSync } from 'node:fs';
import { abrirConjunto } from '../../src/core/dados.js';
import { novoRastreador, passoMotor } from '../../src/core/motor.js';
import { PARAM_CELULAS } from '../../src/core/celulas.js';
import { PARAM_ETA, aproximacao } from '../../src/core/eta.js';
import { distKm } from '../../src/core/geo.js';

const conj = abrirConjunto(JSON.parse(readFileSync('web/data/replay/tupancireta-20261120.json', 'utf8')));
const DIA = Date.UTC(2026, 10, 20) / 1000, TUPA = [-29.0858, -53.8445], IMPACTO = DIA + 6 * 3600 + 19 * 60;
const base = { cel: { ...PARAM_CELULAS }, eta: { ...PARAM_ETA } };
const variantes = [
  ['base', {}, {}],
  ['raioCentro 8', { raioCentro: 8 }, {}],
  ['raioCentro 16', { raioCentro: 16 }, {}],
  ['raioCentro 20', { raioCentro: 20 }, {}],
  ['ajuste 20 min', {}, { janelaS: 1200 }],
  ['ajuste 40 min', {}, { janelaS: 2400 }],
];
for (const [nome, vc, ve] of variantes) {
  Object.assign(PARAM_CELULAS, base.cel, vc); Object.assign(PARAM_ETA, base.eta, ve);
  const est = novoRastreador(); const rs = [];
  for (let t = DIA + 3600; t <= DIA + 7 * 3600; t += 60) rs.push(passoMotor(est, conj, t));
  const fim = rs.find(r => r.t === IMPACTO - 600);
  const c0 = fim.celulas.map(c => [c, distKm(c.lat, c.lon, ...TUPA)]).sort((a, b) => a[1] - b[1])[0][0];
  let maxErro = 0, maxPassa = 0, maxRumoDesv = 0;
  for (const r of rs) {
    if (r.t < DIA + 4 * 3600 + 27 * 60 || r.t > IMPACTO - 600) continue;
    const c = r.celulas.find(x => x.id === c0.id); if (!c?.ajuste) { maxErro = 999; continue; }
    const a = aproximacao(c.ajuste, ...TUPA);
    maxErro = Math.max(maxErro, Math.abs(r.t + a.tcMin * 60 - IMPACTO) / 60);
    maxPassa = Math.max(maxPassa, a.passaKm); maxRumoDesv = Math.max(maxRumoDesv, Math.abs(c.ajuste.rumo - 55));
  }
  console.log(`${nome.padEnd(16)} célula #${c0.id}  erro ETA máx ${maxErro.toFixed(0)} min  passagem máx ${maxPassa.toFixed(1)} km  desvio de rumo máx ${maxRumoDesv.toFixed(0)}°`);
}
