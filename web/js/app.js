// Eye of the Storm: modo TEMPO REAL (padrão, lê a API do Worker) e modo REPLAY do caso Tupanciretã.
import { abrirConjunto } from '../core/dados.js';
import { avaliarMunicipio, SEM_DADOS } from '../core/alerta.js';
import { criarMapa, destacarMunicipio, centralizar, atualizarMapa } from './mapa.js';
import { renderCartao, renderGrafico, renderOutras, hhmm } from './painel.js';
import { API } from './config.js';

const CASO = {
  arquivo: 'data/replay/tupancireta-20261120.json',
  ini: Date.UTC(2026, 10, 20, 1, 0) / 1000,   // 22:00 BRT de 19/11
  fim: Date.UTC(2026, 10, 20, 7, 0) / 1000,   // 04:00 BRT de 20/11
  inicioPadrao: Date.UTC(2026, 10, 20, 3, 0) / 1000, // 00:00 BRT
  marcos: [['00:00', 'início'], ['01:00', '1º jump'], ['01:27', 'ETA estável'], ['02:20', 'alerta severo'], ['02:56', 'novo jump'], ['03:19', 'impacto']],
};
const TR = { intervaloMs: 30_000, maxAtrasoS: 6 * 60 }; // tempo real: consulta a cada 30 s; dado mais velho que 6 min = SEM DADOS
const CHAVE_MUN = 'eos.municipio';
const $ = id => document.getElementById(id);
const guardar = {
  ler() { try { return localStorage.getItem(CHAVE_MUN); } catch { return null; } },
  gravar(v) { try { localStorage.setItem(CHAVE_MUN, v); } catch { /* sem armazenamento: segue sem salvar */ } },
};
const params = new URLSearchParams(location.search);
const MODO = params.get('modo') === 'replay' || params.has('t') ? 'replay' : 'tr';

const estado = { porId: new Map(), porNome: new Map(), mun: null, atual: null };
const vis = criarMapa($('mapa'), { aoClicarMunicipio: id => escolher(estado.porId.get(id), true) });

// ---------- comum ----------

function escolher(mun, centrar = false) {
  if (!mun) return;
  estado.mun = mun; guardar.gravar(mun.id);
  $('busca').value = mun.nome;
  vis.pronto.then(() => { destacarMunicipio(vis, mun); if (centrar) centralizar(vis, mun); });
  redesenhar();
}

// atual = { retrato, flashes, semDados?: bool } ; retrato pode ser null (sem dados)
function desenhar(atual) {
  estado.atual = atual;
  const r = atual.retrato;
  let av;
  if (!estado.mun) av = { nivel: { cor: '' }, ameacas: [] };
  else if (atual.semDados || !r) av = { nivel: SEM_DADOS, semDados: true, ameacas: [] };
  else av = avaliarMunicipio(r, estado.mun);
  renderCartao($('cartao'), estado.mun, av, r ?? { cobertura: 0 });
  renderGrafico($('grafico'), $('graf-cel'), av.principal?.celula ?? null, r?.t ?? 0);
  renderOutras($('outras'), av, r?.t ?? 0);
  document.title = estado.mun && av.nivel.nome ? `${av.nivel.nome} · ${estado.mun.nome} · Eye of the Storm` : 'Eye of the Storm · RS';
  if (r) vis.pronto.then(() => atualizarMapa(vis, r, atual.flashes, av.principal ?? null));
}
const redesenhar = () => { if (estado.atual) desenhar(estado.atual); };

async function carregarMunicipios() {
  const lista = await fetch('data/rs-municipios.json').then(r => r.json());
  for (const m of lista) { estado.porId.set(m.id, m); estado.porNome.set(m.nome.toLocaleLowerCase('pt-BR'), m); }
  $('lista-mun').innerHTML = lista.map(m => `<option value="${m.nome}">`).join('');
  const salvo = estado.porId.get(guardar.ler() ?? '');
  if (salvo) escolher(salvo); else renderCartao($('cartao'), null, { nivel: {} }, null);
}

$('busca').addEventListener('change', e => {
  const m = estado.porNome.get(e.target.value.trim().toLocaleLowerCase('pt-BR'));
  if (m) escolher(m, true);
});
$('btn-tupa').addEventListener('click', () => escolher(estado.porNome.get('tupanciretã'), true));
$(MODO === 'tr' ? 'modo-tr' : 'modo-replay').setAttribute('aria-current', 'page');

// ---------- tempo real ----------

async function tempoReal() {
  $('sec-tr').hidden = false;
  $('btn-tupa').hidden = true;
  await carregarMunicipios();
  const status = (txt, atrasado) => { $('status-tr').textContent = txt; $('sec-tr').classList.toggle('atrasado', !!atrasado); };
  async function atualizar() {
    let dados = null;
    try {
      const r = await fetch(`${API}/api/estado`, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      dados = await r.json();
    } catch (e) { console.warn('API indisponível', e); }
    $('carregando').hidden = true;
    const agora = Date.now() / 1000;
    const ret = dados?.retrato ?? null;
    if (!ret) {
      status('SEM DADOS: não foi possível obter os dados de raios. Tentando de novo em 30 s.', true);
      desenhar({ retrato: estado.atual?.retrato ?? null, flashes: estado.atual?.flashes, semDados: true });
      return;
    }
    const atraso = agora - ret.t;
    const f = dados.flashes ?? { t0: ret.t, t: [], lat: [], lon: [] };
    const flashes = { t0: f.t0, t: f.t, lat: f.lat.map(v => v / 1000), lon: f.lon.map(v => v / 1000) };
    const velho = atraso > TR.maxAtrasoS;
    $('hora-tr').textContent = `${hhmm(ret.t)} BRT`;
    if (velho) status(`SEM DADOS: último processamento às ${hhmm(ret.t)} BRT (${Math.round(atraso / 60)} min de atraso).`, true);
    else if (!ret.ok) status(`SEM DADOS: arquivos GLM incompletos nos últimos 5 min (cobertura ${Math.round(ret.cobertura * 100)}%).`, true);
    else status(`Raios GOES-19 até ${hhmm(dados.ultimoArquivo + 20)} BRT · ${ret.celulas.length} célula(s) no RS · atualiza a cada 30 s.`);
    desenhar({ retrato: ret, flashes, semDados: velho || !ret.ok });
  }
  await atualizar();
  setInterval(atualizar, TR.intervaloMs);
}

// ---------- replay ----------

async function replay() {
  $('sec-replay').hidden = false;
  $('carregando').textContent = 'Carregando raios do caso…';
  const rp = { retratos: [], i: 0, tocando: false, conj: null };
  const brtParaT = hm => { const [h, m] = hm.split(':').map(Number); return CASO.ini + (((h + 3) * 60 + m) - 60) * 60 + (h >= 22 ? -24 * 3600 : 0); };
  const mostrar = () => {
    const r = rp.retratos[rp.i]; if (!r) return;
    $('hora').textContent = `${hhmm(r.t)} BRT`; $('tempo').value = rp.i;
    desenhar({ retrato: r, flashes: rp.conj.janela(r.t - 300, r.t), semDados: !r.ok });
  };
  let ultimo = 0, acum = 0;
  const quadro = ts => {
    if (!rp.tocando) return;
    if (ultimo) acum += (ts - ultimo) / 1000 * Number($('vel').value);
    ultimo = ts;
    if (acum >= 1) {
      rp.i = Math.min(rp.retratos.length - 1, rp.i + Math.floor(acum)); acum -= Math.floor(acum);
      mostrar();
      if (rp.i === rp.retratos.length - 1) return parar();
    }
    requestAnimationFrame(quadro);
  };
  const tocar = () => { if (rp.i >= rp.retratos.length - 1) rp.i = 0; rp.tocando = true; ultimo = 0; acum = 0; $('play').textContent = '⏸'; $('play').setAttribute('aria-label', 'Pausar'); requestAnimationFrame(quadro); };
  const parar = () => { rp.tocando = false; $('play').textContent = '▶'; $('play').setAttribute('aria-label', 'Reproduzir'); };
  const irPara = t => { rp.i = Math.max(0, Math.min(rp.retratos.length - 1, Math.round((t - CASO.ini) / 60))); mostrar(); };

  $('play').addEventListener('click', () => (rp.tocando ? parar() : tocar()));
  $('tempo').addEventListener('input', e => { rp.i = +e.target.value; mostrar(); });
  $('marcos').innerHTML = CASO.marcos.map(([h, n]) => `<button type="button" class="btn-sec" data-h="${h}">${h} · ${n}</button>`).join('');
  $('marcos').addEventListener('click', e => { const h = e.target.closest('button')?.dataset.h; if (h) { parar(); irPara(brtParaT(h)); } });

  const [, dados] = await Promise.all([
    carregarMunicipios(),
    fetch(CASO.arquivo).then(r => { if (!r.ok) throw new Error('dados do replay indisponíveis'); return r.json(); }),
  ]);
  rp.conj = abrirConjunto(dados);
  const w = new Worker(new URL('./replay-worker.js', import.meta.url), { type: 'module' });
  rp.retratos = await new Promise((res, rej) => {
    w.onmessage = ({ data }) => {
      if (data.tipo === 'progresso') $('carregando').textContent = `Processando raios do caso… ${Math.round(data.feito / data.total * 100)}%`;
      else if (data.tipo === 'pronto') res(data.retratos);
    };
    w.onerror = e => rej(e);
    w.postMessage({ dados, ini: CASO.ini, fim: CASO.fim });
  });
  w.terminate();
  $('tempo').max = rp.retratos.length - 1;
  $('carregando').hidden = true;
  const q = params.get('t');
  irPara(q && /^\d{2}:\d{2}$/.test(q) ? brtParaT(q) : CASO.inicioPadrao);
}

(MODO === 'tr' ? tempoReal() : replay()).catch(err => {
  console.error(err);
  $('carregando').textContent = 'SEM DADOS: falha ao carregar os dados.';
  desenhar({ retrato: null, flashes: null, semDados: true });
});
