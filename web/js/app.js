// Eye of the Storm: modo REPLAY do caso Tupanciretã (20/11/2026).
import { abrirConjunto } from '../core/dados.js';
import { avaliarMunicipio } from '../core/alerta.js';
import { criarMapa, destacarMunicipio, centralizar, atualizarMapa } from './mapa.js';
import { renderCartao, renderGrafico, renderOutras, hhmm } from './painel.js';

const CASO = {
  arquivo: 'data/replay/tupancireta-20261120.json',
  ini: Date.UTC(2026, 10, 20, 1, 0) / 1000,   // 22:00 BRT de 19/11
  fim: Date.UTC(2026, 10, 20, 7, 0) / 1000,   // 04:00 BRT de 20/11
  inicioPadrao: Date.UTC(2026, 10, 20, 3, 0) / 1000, // 00:00 BRT
  marcos: [['00:00', 'início'], ['01:00', '1º jump'], ['01:27', 'ETA estável'], ['02:20', 'alerta severo'], ['02:56', 'novo jump'], ['03:19', 'impacto']],
};
const CHAVE_MUN = 'eos.municipio';
const $ = id => document.getElementById(id);
const guardar = {
  ler() { try { return localStorage.getItem(CHAVE_MUN); } catch { return null; } },
  gravar(v) { try { localStorage.setItem(CHAVE_MUN, v); } catch { /* sem armazenamento: segue sem salvar */ } },
};

const estado = { municipios: [], porId: new Map(), porNome: new Map(), mun: null, retratos: [], i: 0, tocando: false, conj: null };
const brtParaT = hm => { const [h, m] = hm.split(':').map(Number); return CASO.ini + (((h + 3) * 60 + m) - 60) * 60 + (h >= 22 ? -24 * 3600 : 0); };

const vis = criarMapa($('mapa'), { aoClicarMunicipio: id => escolher(estado.porId.get(id), true) });

function escolher(mun, centrar = false) {
  if (!mun) return;
  estado.mun = mun; guardar.gravar(mun.id);
  $('busca').value = mun.nome;
  vis.pronto.then(() => { destacarMunicipio(vis, mun); if (centrar) centralizar(vis, mun); });
  desenhar();
}

function desenhar() {
  const r = estado.retratos[estado.i];
  if (!r) return;
  $('hora').textContent = `${hhmm(r.t)} BRT`;
  $('tempo').value = estado.i;
  const av = estado.mun ? avaliarMunicipio(r, estado.mun) : { nivel: { cor: '' }, ameacas: [] };
  renderCartao($('cartao'), estado.mun, av, r);
  renderGrafico($('grafico'), $('graf-cel'), av.principal?.celula ?? null, r.t);
  renderOutras($('outras'), av, r.t);
  document.title = estado.mun && av.nivel.nome ? `${av.nivel.nome} · ${estado.mun.nome} · Eye of the Storm` : 'Eye of the Storm · RS';
  vis.pronto.then(() => atualizarMapa(vis, r, estado.conj.janela(r.t - 300, r.t), av.principal ?? null));
}

// reprodução
let ultimo = 0, acum = 0;
function quadro(ts) {
  if (!estado.tocando) return;
  if (ultimo) acum += (ts - ultimo) / 1000 * Number($('vel').value);
  ultimo = ts;
  if (acum >= 1) {
    estado.i = Math.min(estado.retratos.length - 1, estado.i + Math.floor(acum)); acum -= Math.floor(acum);
    desenhar();
    if (estado.i === estado.retratos.length - 1) return parar();
  }
  requestAnimationFrame(quadro);
}
function tocar() { if (estado.i >= estado.retratos.length - 1) estado.i = 0; estado.tocando = true; ultimo = 0; acum = 0; $('play').textContent = '⏸'; $('play').setAttribute('aria-label', 'Pausar'); requestAnimationFrame(quadro); }
function parar() { estado.tocando = false; $('play').textContent = '▶'; $('play').setAttribute('aria-label', 'Reproduzir'); }
const irPara = t => { estado.i = Math.max(0, Math.min(estado.retratos.length - 1, Math.round((t - CASO.ini) / 60))); desenhar(); };

async function iniciar() {
  const [lista, dados] = await Promise.all([
    fetch('data/rs-municipios.json').then(r => r.json()),
    fetch(CASO.arquivo).then(r => { if (!r.ok) throw new Error('dados do replay indisponíveis'); return r.json(); }),
  ]);
  estado.municipios = lista;
  for (const m of lista) { estado.porId.set(m.id, m); estado.porNome.set(m.nome.toLocaleLowerCase('pt-BR'), m); }
  $('lista-mun').innerHTML = lista.map(m => `<option value="${m.nome}">`).join('');
  estado.conj = abrirConjunto(dados);

  const salvo = estado.porId.get(guardar.ler() ?? '');
  if (salvo) escolher(salvo);
  else renderCartao($('cartao'), null, { nivel: {} }, null);

  // motor do replay num Web Worker (mesmo núcleo dos testes)
  const w = new Worker(new URL('./replay-worker.js', import.meta.url), { type: 'module' });
  const retratos = await new Promise((res, rej) => {
    w.onmessage = ({ data }) => {
      if (data.tipo === 'progresso') $('carregando').textContent = `Processando raios do caso… ${Math.round(data.feito / data.total * 100)}%`;
      else if (data.tipo === 'pronto') res(data.retratos);
    };
    w.onerror = e => rej(e);
    w.postMessage({ dados, ini: CASO.ini, fim: CASO.fim });
  });
  w.terminate();
  estado.retratos = retratos;
  $('tempo').max = retratos.length - 1;
  $('carregando').hidden = true;

  const q = new URLSearchParams(location.search).get('t');
  irPara(q && /^\d{2}:\d{2}$/.test(q) ? brtParaT(q) : CASO.inicioPadrao);
}

$('busca').addEventListener('change', e => {
  const m = estado.porNome.get(e.target.value.trim().toLocaleLowerCase('pt-BR'));
  if (m) escolher(m, true);
});
$('btn-tupa').addEventListener('click', () => escolher(estado.porNome.get('tupanciretã'), true));
$('play').addEventListener('click', () => (estado.tocando ? parar() : tocar()));
$('tempo').addEventListener('input', e => { estado.i = +e.target.value; desenhar(); });
$('marcos').innerHTML = CASO.marcos.map(([h, n]) => `<button type="button" class="btn-sec" data-h="${h}">${h} · ${n}</button>`).join('');
$('marcos').addEventListener('click', e => { const h = e.target.closest('button')?.dataset.h; if (h) { parar(); irPara(brtParaT(h)); } });

iniciar().catch(err => {
  console.error(err);
  $('carregando').textContent = 'SEM DADOS: não foi possível carregar os raios do caso.';
  renderCartao($('cartao'), estado.mun ?? { nome: '—' }, { nivel: { nome: 'SEM DADOS', cor: '#616161' }, semDados: true }, null);
});
