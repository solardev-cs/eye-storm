// Detecção de células de tempestade a partir dos centroides de flashes GLM de uma janela (5 min).
// Método: densidade de flashes em grade de ~5 km, picos locais, refinamento por mean-shift
// (média dos flashes num raio), fusão de picos próximos.
import { toXY, toLatLon } from './geo.js';

export const PARAM_CELULAS = {
  bin: 5,          // km, lado da grade
  raioDens: 15,    // km, raio da densidade usada para achar picos
  minFlashes: 6,   // flashes na janela dentro de raioDens para virar candidato
  raioCentro: 20,  // km, raio do mean-shift (= raio da taxa; mais estável que 8–16 km no caso Tupanciretã)
  raioFusao: 15,   // km, picos mais próximos que isso viram uma célula só
  raioConta: 20,   // km, raio da contagem n20
};

const OFF = 2048;
const chave = (bx, by) => (bx + OFF) * 4096 + (by + OFF);

// lat, lon: arrays dos flashes da janela. Retorna [{lat, lon, n12, n20}] ordenado por n20 decrescente.
export function detectarCelulas(lat, lon, p = PARAM_CELULAS) {
  const n = lat.length;
  const X = new Float64Array(n), Y = new Float64Array(n);
  const bins = new Map();
  for (let i = 0; i < n; i++) {
    const [x, y] = toXY(lat[i], lon[i]); X[i] = x; Y[i] = y;
    const k = chave(Math.floor(x / p.bin), Math.floor(y / p.bin));
    let a = bins.get(k); if (!a) bins.set(k, (a = [])); a.push(i);
  }
  // vizinhança circular em bins
  const r = Math.ceil(p.raioDens / p.bin), viz = [];
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++)
    if ((dx * dx + dy * dy) * p.bin * p.bin <= p.raioDens * p.raioDens) viz.push([dx, dy]);

  const dens = new Map();
  for (const k of bins.keys()) {
    const bx = Math.floor(k / 4096) - OFF, by = (k % 4096) - OFF; let s = 0;
    for (const [dx, dy] of viz) s += bins.get(chave(bx + dx, by + dy))?.length ?? 0;
    dens.set(k, s);
  }
  const picos = [];
  for (const [k, d] of dens) {
    if (d < p.minFlashes) continue;
    const bx = Math.floor(k / 4096) - OFF, by = (k % 4096) - OFF; let pico = true;
    for (const [dx, dy] of viz) {
      const k2 = chave(bx + dx, by + dy), d2 = dens.get(k2);
      if (d2 !== undefined && (d2 > d || (d2 === d && k2 < k))) { pico = false; break; }
    }
    if (pico) picos.push([(bx + 0.5) * p.bin, (by + 0.5) * p.bin]);
  }

  // pontos dentro de um raio, usando os bins
  const perto = (cx, cy, raio, fn) => {
    const rb = Math.ceil(raio / p.bin), bx0 = Math.floor(cx / p.bin), by0 = Math.floor(cy / p.bin), r2 = raio * raio;
    for (let dx = -rb; dx <= rb; dx++) for (let dy = -rb; dy <= rb; dy++) {
      const a = bins.get(chave(bx0 + dx, by0 + dy)); if (!a) continue;
      for (const i of a) { const ex = X[i] - cx, ey = Y[i] - cy; if (ex * ex + ey * ey <= r2) fn(i); }
    }
  };
  const cel = [];
  for (let [cx, cy] of picos) {
    for (let it = 0; it < 6; it++) {
      let sx = 0, sy = 0, c = 0;
      perto(cx, cy, p.raioCentro, i => { sx += X[i]; sy += Y[i]; c++; });
      if (!c) break;
      const nx = sx / c, ny = sy / c, mov = Math.hypot(nx - cx, ny - cy); cx = nx; cy = ny;
      if (mov < 0.2) break;
    }
    let n12 = 0, n20 = 0;
    perto(cx, cy, p.raioConta, i => { n20++; if (Math.hypot(X[i] - cx, Y[i] - cy) <= p.raioCentro) n12++; });
    cel.push({ x: cx, y: cy, n12, n20 });
  }
  cel.sort((a, b) => b.n20 - a.n20);
  const final = [];
  for (const c of cel) if (!final.some(f => Math.hypot(f.x - c.x, f.y - c.y) < p.raioFusao)) final.push(c);
  return final.filter(c => c.n20 >= p.minFlashes).map(c => {
    const [la, lo] = toLatLon(c.x, c.y);
    return { lat: la, lon: lo, n12: c.n12, n20: c.n20 };
  });
}
