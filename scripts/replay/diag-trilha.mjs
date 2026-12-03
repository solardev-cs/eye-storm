// Diagnóstico: qual trilha do motor acompanha cada ponto da trilha de referência, e jumps calculados
// pelo motor sobre o c20 da referência (valida a implementação do teste 2σ).
import { readFileSync } from 'node:fs';
import { abrirConjunto } from '../../src/core/dados.js';
import { novoRastreador, passoMotor } from '../../src/core/motor.js';
import { periodosFR } from '../../src/core/rastreio.js';
import { distKm } from '../../src/core/geo.js';

const conj = abrirConjunto(JSON.parse(readFileSync('web/data/replay/tupancireta-20261120.json', 'utf8')));
const ref = JSON.parse(readFileSync('data/caso-tupancireta-20261120-glm.json', 'utf8'));
const DIA = Date.UTC(2026, 10, 20) / 1000;
const brt = s => new Date((s - 3 * 3600) * 1000).toISOString().slice(11, 16);
const est = novoRastreador(); const ret = new Map();
for (let t = DIA + 3600; t <= DIA + 7 * 3600; t += 60) ret.set(t, passoMotor(est, conj, t));

console.log('ref_hora  n5  | trilha mais próxima (id, km, n20)');
for (const [ts, la, lo, n] of ref.track) {
  const t = DIA + ts + 150; const r = ret.get(t - (t % 60)); if (!r) continue;
  const viz = r.celulas.map(c => [c.id, distKm(la, lo, c.lat, c.lon), c.n20]).sort((a, b) => a[1] - b[1]).slice(0, 2);
  console.log(brt(DIA + ts), String(n).padStart(4), ' |', viz.map(v => `#${v[0]} ${v[1].toFixed(1)}km n20=${v[2]}`).join('  ;  '));
}
// jumps sobre o c20 da referência
const tr = { contagem: ref.c20.map((v, i) => [DIA + ref.start_utc_s + 60 * (i + 1), v]) };
const js = [];
for (let t = DIA + ref.start_utc_s + 14 * 60; t <= DIA + ref.start_utc_s + ref.c20.length * 60; t += 120) {
  const fr = periodosFR(tr, t, 7); const d = []; for (let i = 1; i < 7; i++) d.push((fr[i] - fr[i - 1]) / 2);
  const h = d.slice(0, 5), m = h.reduce((a, b) => a + b, 0) / 5, s = Math.sqrt(h.reduce((a, b) => a + (b - m) ** 2, 0) / 5);
  if (fr[6] >= 10 && s > 0 && d[5] > 2 * s) js.push(brt(t));
}
console.log('\njumps do motor sobre o c20 da referência:', js.join(' '));
