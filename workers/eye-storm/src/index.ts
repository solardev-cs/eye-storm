// Eye of the Storm: tempo real no Cloudflare Workers FREE.
//
// Cron (1 min)          lista só os arquivos GLM novos (start-after) e despacha, via service binding
//                        para o próprio Worker, 1 invocação por arquivo e depois 1 invocação do motor.
// /interno/ingerir       baixa 1 arquivo, roda src/glm/hdf5-mini.js, grava os flashes do RS no D1.
// /interno/passo         roda o motor (src/core) do último minuto processado até agora e grava o retrato.
// GET /api/estado        último retrato + flashes dos últimos 5 min (público, CORS aberto, cache 20 s).
// GET /api/saude         atraso dos dados e cobertura.
//
// Rotas /interno/* só respondem pelo host interno (service binding); pela internet dão 404.

import { parseGlmFlashes, glmStartTime, GLM_BUCKET } from '../../../src/glm/hdf5-mini.js';
import { CAIXA_RS, abrirConjunto } from '../../../src/core/dados.js';
import { novoRastreador, passoMotor, enxugarRetrato } from '../../../src/core/motor.js';

interface Env { DB: D1Database; SELF: Fetcher; MAX_ARQ_POR_CRON?: string }

const INTERNO = 'interno.eye-storm';
const JANELA_S = 300;          // janela de detecção do motor
const ATRASO_PASSO_S = 60;     // o motor processa o minuto anterior (arquivos chegam com ~1 min de latência)
const MAX_PASSOS = 5;          // passos do motor por invocação (recuperação após falha curta)
const REINICIA_APOS_S = 15 * 60; // lacuna maior que isso reinicia o rastreador
const GUARDA_S = 3 * 3600;     // histórico mantido no D1
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, OPTIONS' };

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
function diaJuliano(d: Date) {
  const y = d.getUTCFullYear();
  return Math.floor((Date.UTC(y, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(y, 0, 1)) / 864e5) + 1;
}
const prefixoHora = (d: Date) => `GLM-L2-LCFA/${d.getUTCFullYear()}/${pad(diaJuliano(d), 3)}/${pad(d.getUTCHours())}/`;
const chaveEm = (d: Date) => `${prefixoHora(d)}OR_GLM-L2-LCFA_G19_s${d.getUTCFullYear()}${pad(diaJuliano(d), 3)}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}0`;

// ---------- cron: lista e despacha ----------

async function listarNovos(depoisDe: string, agora: Date, max: number): Promise<string[]> {
  const chaves: string[] = [];
  const ini = glmStartTime(depoisDe + '_') ?? new Date(agora.getTime() - 600e3);
  // percorre as horas de `ini` até agora (normalmente 1, às vezes 2)
  for (let h = new Date(Math.floor(ini.getTime() / 3600e3) * 3600e3); h <= agora; h = new Date(h.getTime() + 3600e3)) {
    const r = await fetch(`${GLM_BUCKET}?list-type=2&prefix=${prefixoHora(h)}&start-after=${depoisDe}`);
    if (!r.ok) throw new Error(`listagem ${r.status}`);
    const xml = await r.text();
    for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) chaves.push(m[1]);
  }
  return chaves.slice(0, max);
}

async function cron(env: Env, agora: Date) {
  const max = Number(env.MAX_ARQ_POR_CRON ?? 12);
  const ult = await env.DB.prepare('SELECT chave FROM arquivos ORDER BY t DESC LIMIT 1').first<{ chave: string }>();
  // nunca recua mais de 10 min (evita fila longa depois de uma parada)
  const minimo = chaveEm(new Date(agora.getTime() - 600e3));
  const depoisDe = ult && ult.chave > minimo ? ult.chave : minimo;
  const novos = await listarNovos(depoisDe, agora, max);
  const st = await Promise.all(novos.map(k =>
    env.SELF.fetch(`https://${INTERNO}/interno/ingerir?chave=${encodeURIComponent(k)}`).then(async r => { await r.text(); return r.status; })));
  const passo = await env.SELF.fetch(`https://${INTERNO}/interno/passo`);
  const resPasso = await passo.text();
  console.log(JSON.stringify({ src: 'cron', novos: novos.length, ingest: st, passo: passo.status, resPasso: resPasso.slice(0, 200) }));
}

// ---------- ingestão de 1 arquivo ----------

async function ingerir(env: Env, chave: string) {
  if (!/^GLM-L2-LCFA\/\d{4}\/\d{3}\/\d{2}\/OR_GLM-L2-LCFA_G19_s\d{14}_e\d{14}_c\d{14}\.nc$/.test(chave)) return new Response('chave inválida', { status: 400 });
  const t = glmStartTime(chave)!;
  const r = await fetch(GLM_BUCKET + chave);
  if (!r.ok) return new Response(`download ${r.status}`, { status: 502 });
  const { lat, lon } = await parseGlmFlashes(await r.arrayBuffer());
  const la: number[] = [], lo: number[] = [];
  for (let i = 0; i < lat.length; i++) {
    if (lat[i] < CAIXA_RS.latMin || lat[i] > CAIXA_RS.latMax || lon[i] < CAIXA_RS.lonMin || lon[i] > CAIXA_RS.lonMax) continue;
    la.push(Math.round(lat[i] * 1000)); lo.push(Math.round(lon[i] * 1000));
  }
  await env.DB.prepare('INSERT OR IGNORE INTO arquivos (chave, t, n_total, n_rs, lat, lon) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(chave, Math.round(t.getTime() / 1000), lat.length, la.length, JSON.stringify(la), JSON.stringify(lo)).run();
  return Response.json({ chave: chave.split('/').pop(), total: lat.length, rs: la.length });
}

// ---------- motor ----------

type LinhaArq = { t: number; lat: string; lon: string };

// Monta o conjunto compacto (mesmo formato do replay) a partir das linhas do D1.
function conjuntoDe(linhas: LinhaArq[]) {
  const t0 = linhas.length ? linhas[0].t : 0;
  const d = { t0, dt: 20, arquivos: [] as number[], t: [] as number[], lat: [] as number[], lon: [] as number[] };
  for (const l of linhas) {
    d.arquivos.push(l.t - t0);
    const la: number[] = JSON.parse(l.lat), lo: number[] = JSON.parse(l.lon);
    for (let i = 0; i < la.length; i++) { d.t.push(l.t - t0 + 10); d.lat.push(la[i]); d.lon.push(lo[i]); }
  }
  return abrirConjunto(d);
}

async function passo(env: Env, agora: Date) {
  const alvo = Math.floor(agora.getTime() / 60000) * 60 - ATRASO_PASSO_S;
  const e = await env.DB.prepare('SELECT t, rastreador FROM estado WHERE id = 1').first<{ t: number; rastreador: string }>();
  let est = e && alvo - e.t <= REINICIA_APOS_S ? JSON.parse(e.rastreador) : novoRastreador();
  let ini = e && alvo - e.t <= REINICIA_APOS_S ? e.t + 60 : alvo;
  if (ini > alvo) return Response.json({ nada: true, t: e?.t });
  ini = Math.max(ini, alvo - (MAX_PASSOS - 1) * 60);

  const { results } = await env.DB.prepare('SELECT t, lat, lon FROM arquivos WHERE t >= ? AND t < ? ORDER BY t')
    .bind(ini - JANELA_S - 20, alvo).all<LinhaArq>();
  const conj = conjuntoDe(results);
  let ret: ReturnType<typeof passoMotor> | null = null;
  const lote: D1PreparedStatement[] = [];
  for (let t = ini; t <= alvo; t += 60) {
    ret = passoMotor(est, conj, t);
    lote.push(env.DB.prepare('INSERT OR REPLACE INTO retratos (t, json) VALUES (?, ?)').bind(t, JSON.stringify(enxugarRetrato(ret))));
  }
  lote.push(env.DB.prepare('INSERT OR REPLACE INTO estado (id, t, rastreador) VALUES (1, ?, ?)').bind(alvo, JSON.stringify(est)));
  if (alvo % 3600 === 0) { // limpeza horária
    lote.push(env.DB.prepare('DELETE FROM arquivos WHERE t < ?').bind(alvo - GUARDA_S));
    lote.push(env.DB.prepare('DELETE FROM retratos WHERE t < ?').bind(alvo - GUARDA_S));
  }
  await env.DB.batch(lote);
  return Response.json({ t: alvo, passos: (alvo - ini) / 60 + 1, ok: ret?.ok, celulas: ret?.celulas.length, arquivos: results.length });
}

// ---------- API pública ----------

async function apiEstado(env: Env) {
  const r = await env.DB.prepare('SELECT t, json FROM retratos ORDER BY t DESC LIMIT 1').first<{ t: number; json: string }>();
  const u = await env.DB.prepare('SELECT MAX(t) AS t FROM arquivos').first<{ t: number | null }>();
  const agora = Math.floor(Date.now() / 1000);
  let flashes = null;
  if (r) {
    const { results } = await env.DB.prepare('SELECT t, lat, lon FROM arquivos WHERE t >= ? AND t < ? ORDER BY t')
      .bind(r.t - JANELA_S - 10, r.t).all<LinhaArq>();
    const t0 = r.t - JANELA_S;
    const f = { t0, t: [] as number[], lat: [] as number[], lon: [] as number[] };
    for (const l of results) {
      const la: number[] = JSON.parse(l.lat), lo: number[] = JSON.parse(l.lon);
      for (let i = 0; i < la.length; i++) { f.t.push(l.t + 10 - t0); f.lat.push(la[i]); f.lon.push(lo[i]); }
    }
    flashes = f;
  }
  // retrato e flashes vão como texto já serializado (evita parse/stringify do retrato a cada requisição)
  const corpo = `{"agora":${agora},"ultimoArquivo":${u?.t ?? 'null'},"retrato":${r ? r.json : 'null'},"flashes":${JSON.stringify(flashes)}}`;
  return new Response(corpo, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=20', ...CORS } });
}

async function apiSaude(env: Env) {
  const agora = Math.floor(Date.now() / 1000);
  const a = await env.DB.prepare('SELECT MAX(t) AS t, COUNT(*) AS n FROM arquivos WHERE t >= ?').bind(agora - 900).first<{ t: number | null; n: number }>();
  const r = await env.DB.prepare('SELECT MAX(t) AS t FROM retratos').first<{ t: number | null }>();
  return Response.json({
    agora, ultimoArquivo: a?.t ?? null, atrasoArquivoS: a?.t ? agora - a.t : null,
    arquivos15min: a?.n ?? 0, coberturaEsperada: 45, ultimoRetrato: r?.t ?? null,
  }, { headers: { 'cache-control': 'no-store', ...CORS } });
}

async function comCache(req: Request, ctx: ExecutionContext, gerar: () => Promise<Response>) {
  const cache = caches.default;
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await gerar();
  if (res.ok) ctx.waitUntil(cache.put(req, res.clone()));
  return res;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    try {
      if (url.hostname === INTERNO) {
        if (url.pathname === '/interno/ingerir') return await ingerir(env, url.searchParams.get('chave') ?? '');
        if (url.pathname === '/interno/passo') return await passo(env, new Date());
        return new Response('não encontrado', { status: 404 });
      }
      if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
      if (req.method !== 'GET') return new Response('método não permitido', { status: 405, headers: CORS });
      if (url.pathname === '/api/estado') return await comCache(req, ctx, () => apiEstado(env));
      if (url.pathname === '/api/saude') return await apiSaude(env);
      return new Response('Eye of the Storm API: /api/estado, /api/saude', { status: 404, headers: CORS });
    } catch (e) {
      console.error(String(e));
      return Response.json({ erro: 'falha interna' }, { status: 500, headers: CORS });
    }
  },

  async scheduled(ev: ScheduledController, env: Env): Promise<void> {
    await cron(env, new Date(ev.scheduledTime));
  },
} satisfies ExportedHandler<Env>;
