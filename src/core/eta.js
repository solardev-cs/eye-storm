// Ajuste linear da trajetória, aproximação máxima de um alvo (ETA) e cone de incerteza.
import { kmLon, KM_LAT, deltaKm, rumo, desloca } from './geo.js';

export const PARAM_ETA = {
  janelaS: 1800,     // ajuste com os últimos 30 min de trajetória
  robusta: true,     // inclinação Theil-Sen em vez de mínimos quadrados
  minPontos: 8,      // pontos mínimos no ajuste
  minSpanS: 600,     // e cobrindo ao menos 10 min
  horizonteMin: 180, // não projeta além disso
  coneMinGraus: 10, coneMaxGraus: 40, coneBaseKm: 6,
};

const mediana = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Regressão y = a + b (x - mx). Inclinação robusta (Theil-Sen: mediana das inclinações entre pares),
// para que saltos do centroide (fusão/divisão de células) não distorçam a velocidade.
// Devolve b, a, mx, o erro padrão de b e o desvio dos resíduos.
function regressao(xs, ys, robusta = PARAM_ETA.robusta) {
  const n = xs.length; let mx = 0, my = 0;
  for (let i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
  mx /= n; my /= n;
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
  let b = sxy / sxx;
  if (robusta) {
    const incl = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (xs[j] !== xs[i]) incl.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
    b = mediana(incl);
    my = mediana(ys.map((y, i) => y - b * (xs[i] - mx)));
  }
  let sr = 0;
  for (let i = 0; i < n; i++) sr += (ys[i] - (my + b * (xs[i] - mx))) ** 2;
  const s2 = n > 2 ? sr / (n - 2) : 0;
  return { b, a: my, mx, se: Math.sqrt(s2 / sxx), sres: Math.sqrt(s2) };
}

// trilha: [[t_centroide, lat, lon, n20], ...]. Ajusta os pontos dos últimos janelaS antes de `agora`.
// Retorna posição estimada em `agora`, velocidade (km/s leste/norte), rumo, km/h e incertezas.
export function ajustarTrilha(trilha, agora, p = PARAM_ETA) {
  const pts = trilha.filter(q => q[0] >= agora - p.janelaS - 150 && q[0] <= agora);
  if (pts.length < p.minPontos || pts[pts.length - 1][0] - pts[0][0] < p.minSpanS) return null;
  const lat0 = pts[pts.length - 1][1], kx = kmLon(lat0);
  const ts = pts.map(q => q[0]);
  const rx = regressao(ts, pts.map(q => q[2] * kx));
  const ry = regressao(ts, pts.map(q => q[1] * KM_LAT));
  const vx = rx.b, vy = ry.b, v = Math.hypot(vx, vy);
  const xA = rx.a + vx * (agora - rx.mx), yA = ry.a + vy * (agora - ry.mx);
  // incerteza do rumo: erro padrão da velocidade perpendicular ao movimento
  const ux = v > 0 ? vx / v : 0, uy = v > 0 ? vy / v : 0;
  const sePerp = Math.hypot(rx.se * uy, ry.se * ux);
  const sigRumo = v > 0 ? Math.atan2(sePerp, v) * 180 / Math.PI : 180;
  return {
    lat: yA / KM_LAT, lon: xA / kx, vx, vy, kmh: v * 3600, rumo: rumo(vx, vy), sigRumo,
    residuoKm: Math.hypot(rx.sres, ry.sres), n: pts.length,
  };
}

// Aproximação de um alvo. Retorna distância atual, tempo até a menor distância (min), menor distância (km)
// e o instante em que a célula entra no raio `raioKm` (se entrar).
export function aproximacao(aj, alvoLat, alvoLon, raioKm = 20) {
  const [px, py] = deltaKm(alvoLat, alvoLon, aj.lat, aj.lon); // célula relativa ao alvo
  const dist = Math.hypot(px, py), vv = aj.vx ** 2 + aj.vy ** 2;
  if (vv < 1e-9) return { dist, tcMin: null, passaKm: dist, entraMin: dist <= raioKm ? 0 : null };
  const tc = -(px * aj.vx + py * aj.vy) / vv; // s
  const passaKm = Math.hypot(px + aj.vx * tc, py + aj.vy * tc);
  let entraMin = null;
  if (dist <= raioKm) entraMin = 0;
  else if (passaKm <= raioKm && tc > 0) entraMin = (tc - Math.sqrt(raioKm ** 2 - passaKm ** 2) / Math.sqrt(vv)) / 60;
  return { dist, tcMin: tc / 60, passaKm, entraMin };
}

export function semiAberturaCone(aj, p = PARAM_ETA) {
  return Math.min(p.coneMaxGraus, Math.max(p.coneMinGraus, 2 * aj.sigRumo + 5));
}

// Polígono do cone (GeoJSON [lon, lat]) da posição atual até `minutos` à frente.
export function cone(aj, minutos = 60, p = PARAM_ETA) {
  const alfa = semiAberturaCone(aj, p) * Math.PI / 180, L = aj.kmh * minutos / 60;
  const ux = aj.vx / Math.hypot(aj.vx, aj.vy), uy = aj.vy / Math.hypot(aj.vx, aj.vy);
  const b = Math.max(p.coneBaseKm, aj.residuoKm);
  const pt = (dx, dy) => { const [la, lo] = desloca(aj.lat, aj.lon, dx, dy); return [lo, la]; };
  // s = -1 (lado direito do movimento) ... +1 (lado esquerdo); perpendicular esquerda = (-uy, ux)
  const anel = [pt(uy * b, -ux * b)];
  for (let k = -8; k <= 8; k++) {
    const s = k / 8, a = s * alfa, c = Math.cos(a), sn = Math.sin(a);
    const dx = ux * c - uy * sn, dy = ux * sn + uy * c; // direção girada (anti-horário = esquerda)
    anel.push(pt(dx * L - uy * s * b, dy * L + ux * s * b));
  }
  anel.push(pt(-uy * b, ux * b));
  anel.push(anel[0]);
  return anel;
}

// Posição projetada daqui a `min` minutos.
export const projetar = (aj, min) => desloca(aj.lat, aj.lon, aj.vx * min * 60, aj.vy * min * 60);
