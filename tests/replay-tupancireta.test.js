// Regressão do primeiro marco: o motor reproduz o caso Tupanciretã (20/11/2026) de docs/CONTEXTO.md.
// Roda com: npm test   (usa web/data/replay/tupancireta-20261120.json, extraído dos arquivos GLM reais)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { abrirConjunto } from '../src/core/dados.js';
import { novoRastreador, passoMotor, periodosFR } from '../src/core/motor.js';
import { aproximacao } from '../src/core/eta.js';
import { avaliarMunicipio } from '../src/core/alerta.js';
import { distKm, deltaKm, rumo } from '../src/core/geo.js';

const DIA = Date.UTC(2026, 10, 20) / 1000;          // 20/11/2026 00:00 UTC
const brt = (h, m) => DIA + (h + 3) * 3600 + m * 60; // hora BRT (h pode ser negativa = dia anterior)
const fmt = s => new Date((s - 3 * 3600) * 1000).toISOString().slice(11, 16);
const TUPA = { nome: 'Tupanciretã', lat: -29.0858, lon: -53.8445 };
const IMPACTO = brt(3, 19);

const conj = abrirConjunto(JSON.parse(readFileSync('web/data/replay/tupancireta-20261120.json', 'utf8')));
const ref = JSON.parse(readFileSync('data/caso-tupancireta-20261120-glm.json', 'utf8'));
const est = novoRastreador();
const retratos = new Map();
for (let t = brt(-2, 0); t <= brt(4, 0); t += 60) retratos.set(t, passoMotor(est, conj, t));

// célula responsável: a mais próxima da cidade 10 min antes do impacto
const r0 = retratos.get(IMPACTO - 600);
const alvo = r0.celulas.map(c => [c, distKm(c.lat, c.lon, TUPA.lat, TUPA.lon)]).sort((a, b) => a[1] - b[1])[0][0];
const daCelula = t => retratos.get(t)?.celulas.find(c => c.id === alvo.id);

test('lightning jump 2σ idêntico ao script de referência (c20 da referência)', () => {
  const tr = { contagem: ref.c20.map((v, i) => [DIA + ref.start_utc_s + 60 * (i + 1), v]) };
  const js = [];
  for (let t = DIA + ref.start_utc_s + 14 * 60; t <= DIA + ref.start_utc_s + ref.c20.length * 60; t += 120) {
    const fr = periodosFR(tr, t, 7), d = [];
    for (let i = 1; i < 7; i++) d.push((fr[i] - fr[i - 1]) / 2);
    const h = d.slice(0, 5), m = h.reduce((a, b) => a + b, 0) / 5, s = Math.sqrt(h.reduce((a, b) => a + (b - m) ** 2, 0) / 5);
    if (fr[6] >= 10 && s > 0 && d[5] > 2 * s) js.push(fmt(t));
  }
  // saída de scripts/referencia/lightning_jump.py (c20)
  assert.deepEqual(js, ['01:00', '01:02', '01:06', '01:28', '01:34', '01:48', '02:06', '02:56', '03:02', '03:34']);
});

test('célula rastreada desde ~00:20 BRT e passa sobre Tupanciretã', () => {
  // A referência segue a célula desde 23:57, mas entre 00:07 e 00:17 ela cai a ~5 flashes/5 min e o
  // rastreio troca de vizinho; a linhagem contínua do motor começa às 00:20 (3 h antes do impacto).
  assert.ok(alvo.desde <= brt(0, 30), `rastreada desde ${fmt(alvo.desde)}`);
  const menor = Math.min(...[...retratos.values()].map(r => r.celulas.find(c => c.id === alvo.id)).filter(Boolean)
    .map(c => distKm(c.lat, c.lon, TUPA.lat, TUPA.lon)));
  assert.ok(menor <= 15, `menor distância ${menor.toFixed(1)} km`);
});

test('trajetória próxima da referência e c20 correlacionado', () => {
  let se = 0, n = 0;
  for (const [ts, la, lo] of ref.track) {
    const q = alvo.trilha.find(p => Math.abs(p[0] - (DIA + ts)) < 31); if (!q) continue;
    se += distKm(la, lo, q[1], q[2]) ** 2; n++;
  }
  assert.ok(n >= 30, `${n} pontos comparados`);
  assert.ok(Math.sqrt(se / n) <= 5, `erro RMS ${Math.sqrt(se / n).toFixed(1)} km`);
  const taxa = new Map();
  for (const r of retratos.values()) { const c = r.celulas.find(c => c.id === alvo.id); if (c) for (const [tm, v] of c.taxa) taxa.set(tm, v); }
  const p = ref.c20.map((v, i) => [v, taxa.get(DIA + ref.start_utc_s + 60 * (i + 1))]).filter(x => x[1] !== undefined);
  const mx = p.reduce((a, x) => a + x[0], 0) / p.length, my = p.reduce((a, x) => a + x[1], 0) / p.length;
  const cor = p.reduce((a, x) => a + (x[0] - mx) * (x[1] - my), 0) / Math.sqrt(p.reduce((a, x) => a + (x[0] - mx) ** 2, 0) * p.reduce((a, x) => a + (x[1] - my) ** 2, 0));
  assert.ok(cor >= 0.9, `correlação c20 ${cor.toFixed(3)}`);
});

test('rumo ~55° e ~75 km/h (01:02–03:12 BRT)', () => {
  const trilha = retratos.get(IMPACTO).celulas.find(c => c.id === alvo.id).trilha;
  const perto = t => trilha.reduce((m, q) => Math.abs(q[0] - t) < Math.abs(m[0] - t) ? q : m);
  const a = perto(brt(1, 2)), b = perto(brt(3, 12));
  assert.ok(Math.abs(a[0] - brt(1, 2)) <= 90 && Math.abs(b[0] - brt(3, 12)) <= 90, 'trilha incompleta');
  const [dx, dy] = deltaKm(a[1], a[2], b[1], b[2]);
  const kmh = Math.hypot(dx, dy) / ((b[0] - a[0]) / 3600), r = rumo(dx, dy);
  assert.ok(r >= 50 && r <= 60, `rumo ${r.toFixed(0)}°`);
  assert.ok(kmh >= 70 && kmh <= 80, `${kmh.toFixed(0)} km/h`);
});

test('lightning jumps do motor em 01:00–01:34 e 02:56–03:02 BRT', () => {
  const j = alvo.jumps;
  const em = (a, b) => j.filter(t => t >= a && t <= b).length;
  assert.ok(em(brt(0, 58), brt(1, 36)) >= 3, `jumps: ${j.map(fmt).join(' ')}`);
  assert.ok(em(brt(2, 54), brt(3, 4)) >= 1, `jumps: ${j.map(fmt).join(' ')}`);
  assert.ok(!j.some(t => t < brt(0, 58)), `jump antes da intensificação: ${j.map(fmt).join(' ')}`);
});

test('ETA estável desde ~01:27 BRT (como no script de referência)', () => {
  const erros = [], passas = [];
  for (let t = brt(1, 27); t <= IMPACTO - 600; t += 60) {
    const c = daCelula(t); assert.ok(c?.ajuste, `sem ajuste às ${fmt(t)}`);
    const a = aproximacao(c.ajuste, TUPA.lat, TUPA.lon);
    erros.push([t, (t + a.tcMin * 60 - IMPACTO) / 60]); passas.push(a.passaKm);
  }
  const dentro = erros.filter(([, e]) => Math.abs(e) <= 10).length / erros.length;
  assert.ok(dentro >= 0.8, `${(dentro * 100).toFixed(0)}% dos minutos com erro ≤ 10 min`);
  assert.ok(erros.every(([, e]) => Math.abs(e) <= 20), `erro máx ${Math.max(...erros.map(e => Math.abs(e[1]))).toFixed(0)} min`);
  // O script de referência também passa de 10 min às 01:47 (-13) e 01:52 (-12) e estabiliza às 02:02.
  const tarde = erros.filter(([t]) => t >= brt(2, 1));
  assert.ok(tarde.every(([, e]) => Math.abs(e) <= 10), `depois de 02:01: ${tarde.filter(([, e]) => Math.abs(e) > 10).map(([t, e]) => fmt(t) + ' ' + e.toFixed(0)).join(', ')}`);
  assert.ok(Math.max(...passas) <= 20, `passagem máx ${Math.max(...passas).toFixed(1)} km`);
});

test('níveis de alerta para Tupanciretã', () => {
  const nivel = t => avaliarMunicipio(retratos.get(t), TUPA).nivel.id;
  assert.equal(nivel(brt(-2, 0)), 'sem_dados'); // primeiros minutos: janela de 5 min incompleta
  assert.equal(nivel(brt(-1, 0)), 'normal');
  assert.ok(['alerta', 'severo'].includes(nivel(brt(1, 30))), `01:30 = ${nivel(brt(1, 30))}`);
  for (let t = brt(2, 20); t <= IMPACTO; t += 60) assert.equal(nivel(t), 'severo', `às ${fmt(t)}`);
  const r = avaliarMunicipio(retratos.get(brt(2, 30)), TUPA);
  assert.equal(r.principal.celula.id, alvo.id);
  assert.ok(Math.abs(brt(2, 30) + r.principal.etaMin * 60 - IMPACTO) <= 600);
});
