// Nível de alerta para um município a partir do retrato do minuto.
// Apoio à decisão: NÃO é alerta oficial. Falha de dados vira "SEM DADOS", nunca "sem ameaça".
import { aproximacao, semiAberturaCone } from './eta.js';
import { distKm } from './geo.js';

export const NIVEIS = [
  { id: 'normal', nome: 'Sem ameaça identificada', cor: '#2e7d32' },
  { id: 'observacao', nome: 'Observação', cor: '#1565c0' },
  { id: 'atencao', nome: 'Atenção', cor: '#f9a825' },
  { id: 'alerta', nome: 'Alerta', cor: '#ef6c00' },
  { id: 'severo', nome: 'Alerta severo', cor: '#c62828' },
];
export const SEM_DADOS = { id: 'sem_dados', nome: 'SEM DADOS', cor: '#616161' };

export const PARAM_ALERTA = {
  raioImpactoKm: 20,   // célula a menos disso da sede = "sobre a cidade"
  raioRotaKm: 20,      // tolerância lateral mínima para considerar a cidade "na rota"
  raioObservacaoKm: 150,
  horizonteMin: 180,
};

// Avalia uma célula contra o município. Retorna null se a célula não é relevante.
export function avaliarCelula(c, mun, p = PARAM_ALERTA) {
  const dist = distKm(c.lat, c.lon, mun.lat, mun.lon);
  let ap = null, naRota = false;
  if (c.ajuste && c.ajuste.kmh >= 10) {
    ap = aproximacao(c.ajuste, mun.lat, mun.lon, p.raioImpactoKm);
    // tolerância lateral cresce com a distância, seguindo a abertura do cone
    const tol = p.raioRotaKm + Math.max(0, dist) * Math.tan(semiAberturaCone(c.ajuste) * Math.PI / 180) * 0.5;
    naRota = ap.tcMin > 0 && ap.tcMin <= p.horizonteMin && ap.passaKm <= tol;
  }
  const sobre = dist <= p.raioImpactoKm;
  const eta = naRota ? ap.tcMin : sobre ? 0 : null;
  let nivel = 0;
  const sev = c.severidade;
  if (sobre) nivel = sev === 'severa' ? 4 : sev === 'forte' ? 3 : 2;
  else if (naRota) {
    if (sev === 'severa') nivel = eta <= 60 ? 4 : eta <= 120 ? 3 : 2;
    else if (sev === 'forte') nivel = eta <= 60 ? 3 : eta <= 120 ? 2 : 1;
    else nivel = eta <= 60 ? 2 : 1;
  } else if (dist <= 40) nivel = 2;
  else if (dist <= p.raioObservacaoKm && c.fr >= 10) nivel = 1;
  if (!nivel) return null;
  return {
    nivel, celula: c, dist, naRota, sobre, etaMin: eta,
    entraMin: ap?.entraMin ?? null, passaKm: ap?.passaKm ?? null,
  };
}

// Resultado para o município: nível, célula responsável e demais ameaças, ordenadas.
export function avaliarMunicipio(retrato, mun, p = PARAM_ALERTA) {
  if (!retrato || !retrato.ok) return { nivel: SEM_DADOS, semDados: true, ameacas: [] };
  const am = retrato.celulas.map(c => avaliarCelula(c, mun, p)).filter(Boolean)
    .sort((a, b) => b.nivel - a.nivel || (a.etaMin ?? 1e9) - (b.etaMin ?? 1e9) || a.dist - b.dist);
  const topo = am[0];
  return { nivel: NIVEIS[topo ? topo.nivel : 0], semDados: false, principal: topo ?? null, ameacas: am };
}
