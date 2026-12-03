// Web Worker do replay: roda o motor minuto a minuto sobre o caso e devolve os retratos.
// É o mesmo núcleo (core/) validado pelos testes de regressão.
import { abrirConjunto } from '../core/dados.js';
import { novoRastreador, passoMotor } from '../core/motor.js';

const MAX_TRILHA_S = 120 * 60;

// Reduz o retrato para exibição (trilhas dos últimos 120 min, linhagem a cada 5 min).
function enxugar(r) {
  for (const c of r.celulas) {
    c.trilha = c.trilha.filter(q => q[0] >= r.t - MAX_TRILHA_S);
    c.linhagem = c.linhagem.filter((q, i) => i % 5 === 0 && q[0] >= r.t - 4 * 3600);
  }
  return r;
}

self.onmessage = ({ data }) => {
  const { dados, ini, fim } = data;
  const conj = abrirConjunto(dados);
  const est = novoRastreador();
  const retratos = [];
  const total = (fim - ini) / 60 + 1;
  for (let t = ini; t <= fim; t += 60) {
    retratos.push(enxugar(passoMotor(est, conj, t)));
    if (retratos.length % 30 === 0) self.postMessage({ tipo: 'progresso', feito: retratos.length, total });
  }
  self.postMessage({ tipo: 'pronto', retratos });
};
