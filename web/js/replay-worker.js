// Web Worker do replay: roda o motor minuto a minuto sobre o caso e devolve os retratos.
// É o mesmo núcleo (core/) validado pelos testes de regressão e usado pelo Worker em tempo real.
import { abrirConjunto } from '../core/dados.js';
import { novoRastreador, passoMotor, enxugarRetrato } from '../core/motor.js';

self.onmessage = ({ data }) => {
  const { dados, ini, fim } = data;
  const conj = abrirConjunto(dados);
  const est = novoRastreador();
  const retratos = [];
  const total = (fim - ini) / 60 + 1;
  for (let t = ini; t <= fim; t += 60) {
    retratos.push(enxugarRetrato(passoMotor(est, conj, t)));
    if (retratos.length % 30 === 0) self.postMessage({ tipo: 'progresso', feito: retratos.length, total });
  }
  self.postMessage({ tipo: 'pronto', retratos });
};
