// Diagnóstico do replay: roda o motor no caso Tupanciretã e compara com a referência do estudo.
// Uso: node scripts/replay/diagnostico.mjs
import { readFileSync } from 'node:fs';
import { abrirConjunto } from '../../src/core/dados.js';
import { novoRastreador, passoMotor } from '../../src/core/motor.js';
import { aproximacao } from '../../src/core/eta.js';
import { distKm } from '../../src/core/geo.js';

const conj = abrirConjunto(JSON.parse(readFileSync('web/data/replay/tupancireta-20261120.json', 'utf8')));
const ref = JSON.parse(readFileSync('data/caso-tupancireta-20261120-glm.json', 'utf8'));
const DIA = Date.UTC(2026, 10, 20) / 1000, TUPA = [-29.0858, -53.8445], IMPACTO = DIA + 6 * 3600 + 19 * 60;
const brt = s => new Date((s - 3 * 3600) * 1000).toISOString().slice(11, 16);

const est = novoRastreador(); const retratos = [];
for (let t = DIA + 3600; t <= DIA + 7 * 3600; t += 60) retratos.push(passoMotor(est, conj, t));

// trilha que passa mais perto de Tupanciretã no impacto
const r = retratos.find(x => x.t === IMPACTO);
const alvo = r.celulas.map(c => ({ c, d: distKm(c.lat, c.lon, ...TUPA) })).sort((a, b) => a.d - b.d)[0];
console.log(`célula no impacto: #${alvo.c.id} a ${alvo.d.toFixed(1)} km, nasceu ${brt(IMPACTO - alvo.c.idadeMin * 60)} BRT`);
console.log('jumps:', alvo.c.jumps.map(brt).join(' '));

// comparar trilha com a referência
const id = alvo.c.id; const tr = alvo.c.trilha;
let se = 0, n = 0;
for (const [ts, la, lo] of ref.track) {
  const q = tr.find(p => Math.abs(p[0] - (DIA + ts)) < 31); if (!q) continue;
  se += distKm(la, lo, q[1], q[2]) ** 2; n++;
}
console.log(`trilha: ${n}/${ref.track.length} pontos da referência cobertos, erro RMS ${Math.sqrt(se / n).toFixed(1)} km`);

// c20 comparado
const taxa = new Map(); for (const x of retratos) { const c = x.celulas.find(c => c.id === id); if (c) for (const [tm, v] of c.taxa) taxa.set(tm, v); }
const pares = ref.c20.map((v, i) => [v, taxa.get(DIA + ref.start_utc_s + 60 * (i + 1))]).filter(p => p[1] !== undefined);
const mx = pares.reduce((a, p) => a + p[0], 0) / pares.length, my = pares.reduce((a, p) => a + p[1], 0) / pares.length;
const cor = pares.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / Math.sqrt(pares.reduce((a, p) => a + (p[0] - mx) ** 2, 0) * pares.reduce((a, p) => a + (p[1] - my) ** 2, 0));
console.log(`c20: ${pares.length} min comparados, média ref ${mx.toFixed(1)} vs motor ${my.toFixed(1)}, correlação ${cor.toFixed(3)}`);

console.log('\nhora  dist  km/h rumo  ETA   erro passa  FR  sev');
for (const x of retratos) {
  if ((x.t - DIA) % 600 && !(x.t >= DIA + 4 * 3600 + 20 * 60 && x.t <= DIA + 4 * 3600 + 40 * 60)) continue;
  const c = x.celulas.find(c => c.id === id); if (!c || !c.ajuste) continue;
  const a = aproximacao(c.ajuste, ...TUPA);
  const eta = x.t + a.tcMin * 60;
  console.log(`${brt(x.t)} ${a.dist.toFixed(0).padStart(4)} ${c.ajuste.kmh.toFixed(0).padStart(4)} ${c.ajuste.rumo.toFixed(0).padStart(4)}  ${brt(eta)} ${((eta - IMPACTO) / 60).toFixed(0).padStart(4)} ${a.passaKm.toFixed(1).padStart(5)} ${String(c.fr).padStart(4)} ${c.severidade}`);
}
const semDados = retratos.filter(x => !x.ok).map(x => brt(x.t));
console.log('\nminutos SEM DADOS:', semDados.length ? semDados.join(' ') : 'nenhum');
