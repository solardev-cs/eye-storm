// Motor: junta detecção, rastreio e ajuste num "retrato" por minuto.
// Mesmo código no replay (navegador/Node) e, depois, no Worker em tempo real.
import { detectarCelulas } from './celulas.js';
import { novoRastreador, passoRastreio, periodosFR, PARAM_RASTREIO } from './rastreio.js';
import { ajustarTrilha, cone, semiAberturaCone } from './eta.js';

export const MIN_COBERTURA = 0.8; // abaixo disso a janela é "SEM DADOS"

// Classificação da célula pela atividade elétrica.
export function severidade(fr, jumpRecente) {
  if ((jumpRecente && fr >= 10) || fr >= 30) return 'severa';
  if (fr >= 10) return 'forte';
  return 'moderada';
}

// conj: abrirConjunto(); t: epoch s múltiplo de 60. Retorna o retrato do minuto.
export function passoMotor(est, conj, t) {
  const jan = conj.janela(t - PARAM_RASTREIO.janelaS, t);
  const cob = conj.cobertura(t - PARAM_RASTREIO.janelaS, t);
  const ok = cob >= MIN_COBERTURA;
  const cel = ok ? detectarCelulas(jan.lat, jan.lon) : [];
  const um = conj.janela(t - 60, t);
  if (ok) passoRastreio(est, t, cel, um);
  return retrato(est, t, ok, cob);
}

export function retrato(est, t, ok, cobertura) {
  const celulas = [];
  for (const tr of est.trilhas) {
    if (tr.faltas > 0 && tr.trilha.length < 3) continue;
    const aj = ajustarTrilha(tr.trilha, t);
    const cont = tr.contagem;
    const ult5 = cont.slice(-5), ant5 = cont.slice(-10, -5);
    const fr = ult5.length ? ult5.reduce((a, c) => a + c[1], 0) / ult5.length : 0;
    const frAnt = ant5.length ? ant5.reduce((a, c) => a + c[1], 0) / ant5.length : null;
    const ultimoJump = tr.jumps.length ? tr.jumps[tr.jumps.length - 1] : null;
    const jumpRecente = ultimoJump !== null && t - ultimoJump <= 30 * 60;
    let tendencia = 'estável';
    if (frAnt !== null && frAnt + fr >= 2) {
      if (fr > frAnt * 1.2 + 1) tendencia = 'intensificando'; else if (fr < frAnt * 0.8 - 1) tendencia = 'enfraquecendo';
    }
    const u = tr.trilha[tr.trilha.length - 1];
    celulas.push({
      id: tr.id, lat: aj ? aj.lat : u[1], lon: aj ? aj.lon : u[2], n20: u[3],
      fr: +fr.toFixed(1), tendencia, jumps: tr.jumps.slice(), ultimoJump, jumpRecente,
      severidade: severidade(fr, jumpRecente), idadeMin: Math.round((t - tr.nasceu) / 60),
      desde: tr.desde ?? tr.nasceu, pai: tr.pai ?? null,
      linhagem: (tr.linhagem ?? []).filter(q => q[0] < tr.trilha[0][0]),
      ajuste: aj, cone: aj && aj.kmh >= 10 ? cone(aj, 60) : null, abertura: aj ? semiAberturaCone(aj) : null,
      trilha: tr.trilha.map(q => [q[0], q[1], q[2]]),
      taxa: cont.map(c => [c[0], c[1]]),
    });
  }
  return { t, ok, cobertura: +cobertura.toFixed(2), celulas };
}

// Reduz o retrato para exibição/transmissão: trilhas dos últimos 120 min, linhagem a cada 5 min (4 h).
export function enxugarRetrato(r, maxTrilhaS = 120 * 60) {
  for (const c of r.celulas) {
    c.trilha = c.trilha.filter(q => q[0] >= r.t - maxTrilhaS);
    c.linhagem = c.linhagem.filter((q, i) => i % 5 === 0 && q[0] >= r.t - 4 * 3600);
  }
  return r;
}

export { novoRastreador, periodosFR };
