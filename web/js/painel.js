// Painel lateral: cartão de alerta do município, gráfico de taxa de raios e outras ameaças.
import { NIVEIS } from '../core/alerta.js';
import { CORES_SEV } from './mapa.js';

export const hhmm = s => new Date((s - 3 * 3600) * 1000).toISOString().slice(11, 16); // BRT
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DIRS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
const direcao = r => DIRS[Math.round(r / 45) % 8];
const SETA = { intensificando: '↑', enfraquecendo: '↓', 'estável': '→' };
const emMin = m => m < 1 ? 'agora' : `em ${Math.round(m)} min`;
const haMin = m => m < 1 ? 'agora' : `há ${Math.round(m)} min`;

export function renderCartao(el, mun, av, retrato) {
  const cor = av.nivel.cor;
  el.style.setProperty('--cor', cor);
  if (!mun) { el.innerHTML = '<p class="vazio">Escolha um município para ver os alertas.</p>'; el.style.removeProperty('--cor'); return; }
  const cab = `<span class="nivel" style="--cor:${cor}">${esc(av.nivel.nome)}</span><h2>${esc(mun.nome)}</h2>`;
  if (av.semDados) {
    const cob = retrato ? Math.round(retrato.cobertura * 100) : 0;
    el.innerHTML = cab + `<p class="resumo">Dados de raios insuficientes nos últimos 5 min (cobertura ${cob}%).
      Não é possível avaliar o risco agora. <strong>Isto não significa ausência de risco.</strong></p>`;
    return;
  }
  const p = av.principal;
  if (!p) {
    el.innerHTML = cab + `<p class="resumo">Nenhuma célula de tempestade ameaçando o município neste momento.</p>
      <dl><dt>Dados de raios</dt><dd>ok (cobertura ${Math.round(retrato.cobertura * 100)}%)</dd>
      <dt>Células ativas no RS</dt><dd>${retrato.celulas.length}</dd></dl>`;
    return;
  }
  const c = p.celula, t = retrato.t, linhas = [];
  let resumo;
  if (p.sobre) resumo = `Célula #${c.id} (${c.severidade}) sobre o município ou a menos de 20 km da sede.`;
  else if (p.naRota) resumo = `Célula #${c.id} (${c.severidade}) a caminho. Chegada prevista às ${hhmm(t + p.etaMin * 60)} (${emMin(p.etaMin)}).`;
  else resumo = `Célula #${c.id} (${c.severidade}) a ${Math.round(p.dist)} km, fora da rota prevista.`;
  if (p.naRota && p.etaMin > 0) {
    linhas.push(['Chegada prevista (ETA)', `${hhmm(t + p.etaMin * 60)} · ${emMin(p.etaMin)}`]);
    if (p.entraMin > 0) linhas.push(['Entra a 20 km da sede', `${hhmm(t + p.entraMin * 60)} · ${emMin(p.entraMin)}`]);
    linhas.push(['Passagem prevista', `a ~${Math.round(p.passaKm)} km da sede`]);
  }
  linhas.push(['Distância atual', `${Math.round(p.dist)} km`]);
  if (c.ajuste) linhas.push(['Deslocamento', `${Math.round(c.ajuste.kmh)} km/h para ${direcao(c.ajuste.rumo)} (${Math.round(c.ajuste.rumo)}°)`]);
  linhas.push(['Taxa de raios', `${c.fr.toFixed(0)}/min · ${c.tendencia} ${SETA[c.tendencia]}`]);
  linhas.push(['Lightning jump', c.ultimoJump ? `último às ${hhmm(c.ultimoJump)} (${haMin((t - c.ultimoJump) / 60)})` : 'nenhum']);
  linhas.push(['Rastreada desde', hhmm(c.desde)]);
  el.innerHTML = cab + `<p class="resumo">${esc(resumo)}</p><dl>${linhas.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
}

// Gráfico de barras (SVG) da taxa por minuto nos últimos 90 min, com os lightning jumps marcados.
export function renderGrafico(el, rotulo, c, t) {
  if (!c) { el.innerHTML = '<p class="nada">Sem célula associada ao município.</p>'; rotulo.textContent = ''; return; }
  rotulo.textContent = `· célula #${c.id}`;
  const W = 340, H = 120, m = { e: 26, d: 6, t: 8, b: 18 }, ini = t - 90 * 60;
  const max = Math.max(20, ...c.taxa.map(q => q[1])) * 1.1;
  const x = s => m.e + (s - ini) / (90 * 60) * (W - m.e - m.d), y = v => H - m.b - v / max * (H - m.t - m.b);
  const bw = (W - m.e - m.d) / 90 - 0.6;
  const barras = c.taxa.filter(q => q[0] > ini).map(([s, v]) =>
    `<rect x="${x(s - 60).toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - m.b - y(v)).toFixed(1)}" fill="${CORES_SEV[c.severidade]}" opacity=".85"/>`).join('');
  const jumps = c.jumps.filter(s => s > ini).map(s =>
    `<line x1="${x(s)}" x2="${x(s)}" y1="${m.t}" y2="${H - m.b}" stroke="#1c2430" stroke-dasharray="2 2"/><path d="M${x(s) - 4} ${m.t} h8 l-4 6z" fill="#1c2430"><title>Lightning jump ${hhmm(s)}</title></path>`).join('');
  const eixoY = [0, 10, Math.round(max / 2 / 10) * 10 || 20].filter((v, i, a) => a.indexOf(v) === i && v < max)
    .map(v => `<line x1="${m.e}" x2="${W - m.d}" y1="${y(v)}" y2="${y(v)}" stroke="#dde3ea" ${v === 10 ? 'stroke-dasharray="3 3" stroke="#9aa5b1"' : ''}/><text x="${m.e - 4}" y="${y(v) + 3}" font-size="9" text-anchor="end" fill="#5b6675">${v}</text>`).join('');
  const eixoX = [0, 30, 60, 90].map(k => { const s = ini + k * 60; return `<text x="${x(s)}" y="${H - 4}" font-size="9" text-anchor="${k === 0 ? 'start' : k === 90 ? 'end' : 'middle'}" fill="#5b6675">${hhmm(s)}</text>`; }).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Flashes por minuto a 20 km da célula ${c.id}">${eixoY}${barras}${jumps}${eixoX}
    <text x="${m.e + 2}" y="${m.t + 8}" font-size="9" fill="#5b6675">flashes/min</text></svg>`;
}

export function renderOutras(el, av, t) {
  const resto = (av.ameacas ?? []).slice(1, 6);
  if (!resto.length) { el.innerHTML = ''; el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<h3 class="rotulo">Outras células relevantes</h3><ul class="ameacas">${resto.map(a => {
    const n = NIVEIS[a.nivel];
    const info = a.naRota && a.etaMin > 0 ? `ETA ${hhmm(t + a.etaMin * 60)}` : `${Math.round(a.dist)} km`;
    return `<li><span>#${a.celula.id} · ${esc(a.celula.severidade)} · ${esc(info)}</span><span class="etq" style="background:${n.cor}">${esc(n.nome)}</span></li>`;
  }).join('')}</ul>`;
}
