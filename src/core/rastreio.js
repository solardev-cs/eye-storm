// Rastreio de células minuto a minuto, taxa de raios a 20 km da célula e lightning jump 2σ (Schultz).
// Estado 100% serializável em JSON (para guardar no D1 no tempo real).
import { distKm } from './geo.js';
import { ajustarTrilha, PARAM_ETA } from './eta.js';

export const PARAM_RASTREIO = {
  janelaS: 300,      // janela de detecção (centroide representa o meio dela)
  portaoKm: 20,      // distância máxima entre posição prevista e célula detectada
  maxFaltas: 6,      // passos sem detecção antes de encerrar a trilha
  minNovo: 8,        // n20 mínimo para abrir trilha nova
  raioLinhagemKm: 30, // trilha nova a menos disso de uma existente herda o caminho dela (exibição)
  raioTaxaKm: 20,    // taxa de raios contada neste raio em volta da célula
  historicoMin: 90,  // minutos de contagem guardados por trilha
  trilhaMaxS: 4 * 3600,
  // lightning jump (Schultz et al.), igual a scripts/referencia/lightning_jump.py
  jumpPeriodoS: 120, jumpNSigma: 2, jumpMinFR: 10, jumpNHist: 5,
};

export function novoRastreador() { return { proxId: 1, trilhas: [] }; }

// Posição prevista de uma trilha no instante t.
function prevista(tr, t) {
  const aj = ajustarTrilha(tr.trilha, t, { ...PARAM_ETA, minPontos: 4, minSpanS: 180, janelaS: 900 });
  if (aj) return [aj.lat, aj.lon];
  const u = tr.trilha[tr.trilha.length - 1]; return [u[1], u[2]];
}

// Taxas por período de 2 min terminando em t (flashes/min), mais antigo primeiro.
export function periodosFR(tr, t, n, p = PARAM_RASTREIO) {
  const porMin = new Map(tr.contagem.map(([tm, c]) => [tm, c]));
  const out = [];
  for (let k = n - 1; k >= 0; k--) {
    const fimP = t - k * p.jumpPeriodoS; let s = 0, m = 0;
    for (let tm = fimP - p.jumpPeriodoS + 60; tm <= fimP; tm += 60) { if (porMin.has(tm)) { s += porMin.get(tm); m++; } }
    out.push(m ? s / m : null);
  }
  return out;
}

// Teste de jump no período que termina em t. Retorna {dfrdt, sigma, fr} ou null.
function testarJump(tr, t, p) {
  const fr = periodosFR(tr, t, p.jumpNHist + 2, p);
  if (fr.some(v => v === null)) return null;
  const d = []; for (let i = 1; i < fr.length; i++) d.push((fr[i] - fr[i - 1]) / (p.jumpPeriodoS / 60));
  const ult = d[d.length - 1], hist = d.slice(0, -1);
  const media = hist.reduce((a, b) => a + b, 0) / hist.length;
  const sigma = Math.sqrt(hist.reduce((a, b) => a + (b - media) ** 2, 0) / hist.length);
  const frAt = fr[fr.length - 1];
  return { dfrdt: ult, sigma, fr: frAt, jump: frAt >= p.jumpMinFR && sigma > 0 && ult > p.jumpNSigma * sigma };
}

// Um passo do rastreador no instante t (múltiplo de 60 s).
//   celulas: saída de detectarCelulas() para a janela [t - janelaS, t)
//   ultimoMin: { lat, lon } dos flashes em [t - 60, t)
export function passoRastreio(est, t, celulas, ultimoMin, p = PARAM_RASTREIO) {
  const tc = t - p.janelaS / 2;
  // associação gulosa pela menor distância à posição prevista
  const pares = [];
  est.trilhas.forEach((tr, i) => {
    const [pl, po] = prevista(tr, tc);
    celulas.forEach((c, j) => { const d = distKm(pl, po, c.lat, c.lon); if (d <= p.portaoKm) pares.push([d, i, j]); });
  });
  pares.sort((a, b) => a[0] - b[0]);
  const usadaT = new Set(), usadaC = new Set();
  for (const [, i, j] of pares) {
    if (usadaT.has(i) || usadaC.has(j)) continue;
    usadaT.add(i); usadaC.add(j);
    const tr = est.trilhas[i], c = celulas[j];
    tr.trilha.push([tc, +c.lat.toFixed(4), +c.lon.toFixed(4), c.n20]); tr.faltas = 0; tr.visto = t;
  }
  est.trilhas.forEach((tr, i) => { if (!usadaT.has(i)) tr.faltas++; });
  est.trilhas = est.trilhas.filter(tr => tr.faltas <= p.maxFaltas);
  const antigas = est.trilhas.slice();
  celulas.forEach((c, j) => {
    if (usadaC.has(j) || c.n20 < p.minNovo) return;
    const nova = { id: est.proxId++, nasceu: t, visto: t, faltas: 0, trilha: [[tc, +c.lat.toFixed(4), +c.lon.toFixed(4), c.n20]], contagem: [], jumps: [] };
    // Linhagem: célula que nasce perto de uma trilha existente (divisão/reaquisição) herda o caminho
    // anterior só para exibição ("rastreada desde"). Não entra no ajuste de velocidade.
    let pai = null, dPai = p.raioLinhagemKm;
    for (const tr of antigas) { const [pl, po] = prevista(tr, tc); const d = distKm(pl, po, c.lat, c.lon); if (d < dPai) { dPai = d; pai = tr; } }
    if (pai) {
      nova.pai = pai.id; nova.desde = pai.desde ?? pai.nasceu;
      nova.linhagem = [...(pai.linhagem ?? []), ...pai.trilha.map(q => [q[0], q[1], q[2]])].filter(q => q[0] >= t - p.trilhaMaxS);
    }
    est.trilhas.push(nova);
  });
  // contagem do último minuto em volta da posição atual de cada trilha, e teste de jump
  for (const tr of est.trilhas) {
    const [pl, po] = prevista(tr, t - 30);
    let c = 0;
    for (let k = 0; k < ultimoMin.lat.length; k++) if (distKm(pl, po, ultimoMin.lat[k], ultimoMin.lon[k]) <= p.raioTaxaKm) c++;
    tr.contagem.push([t, c]);
    while (tr.contagem.length && tr.contagem[0][0] <= t - p.historicoMin * 60) tr.contagem.shift();
    while (tr.trilha.length && tr.trilha[0][0] < t - p.trilhaMaxS) tr.trilha.shift();
    while (tr.linhagem?.length && tr.linhagem[0][0] < t - p.trilhaMaxS) tr.linhagem.shift();
    if (t % p.jumpPeriodoS === 0) {
      const j = testarJump(tr, t, p);
      if (j?.jump) tr.jumps.push(t);
    }
  }
  return est;
}
