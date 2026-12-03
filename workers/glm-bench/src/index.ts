// Worker de benchmark: baixa arquivos GLM recentes do bucket noaa-goes19 e roda o leitor
// src/glm/hdf5-mini.js. O CPU real de cada invocação é lido fora daqui (wrangler tail /
// Workers Logs), porque dentro do Worker o relógio só avança em I/O.
//
// GET /bench?mode=list|fetch|parse&n=1&key=<chave S3>
//   list  = só lista o bucket
//   fetch = lista + baixa (sem parse)
//   parse = lista + baixa + parse (padrão)
// Cron (1 min): mode=parse com FILES_PER_RUN arquivos mais recentes (cenário real).

import { parseGlmFlashes, glmStartTime, GLM_BUCKET } from '../../../src/glm/hdf5-mini.js';

interface Env { FILES_PER_RUN?: string; CRON_MODE?: 'full' | 'lean' | 'fanout'; SELF?: Fetcher }
type Mode = 'list' | 'fetch' | 'parse';

// Caixa aproximada do RS (com folga para células que entram no estado).
const RS = { latMin: -34.0, latMax: -26.5, lonMin: -58.5, lonMax: -48.5 };

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
function hourPrefix(d: Date): string {
  const y = d.getUTCFullYear();
  const doy = Math.floor((Date.UTC(y, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(y, 0, 1)) / 86400000) + 1;
  return `GLM-L2-LCFA/${y}/${pad(doy, 3)}/${pad(d.getUTCHours())}/`;
}

async function listKeys(prefix: string): Promise<string[]> {
  const r = await fetch(`${GLM_BUCKET}?list-type=2&prefix=${prefix}`);
  if (!r.ok) throw new Error(`listagem ${r.status}`);
  const xml = await r.text();
  const keys: string[] = [];
  const re = /<Key>([^<]+)<\/Key>/g;
  for (let m; (m = re.exec(xml)); ) keys.push(m[1]);
  return keys;
}

async function latestKeys(n: number): Promise<string[]> {
  const now = new Date();
  let keys = await listKeys(hourPrefix(now));
  if (keys.length < n) keys = (await listKeys(hourPrefix(new Date(now.getTime() - 3600_000)))).concat(keys);
  return keys.slice(-n);
}

// Listagem enxuta: start-after = nome do arquivo de ~sinceS segundos atrás, então o bucket
// devolve só os poucos arquivos novos (XML pequeno) em vez dos ~180 da hora.
function keyAt(d: Date): string {
  const y = d.getUTCFullYear();
  const doy = Math.floor((Date.UTC(y, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(y, 0, 1)) / 86400000) + 1;
  return `${hourPrefix(d)}OR_GLM-L2-LCFA_G19_s${y}${pad(doy, 3)}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}0`;
}
async function latestKeysLean(n: number, sinceS = 120): Promise<string[]> {
  const now = new Date(), from = new Date(now.getTime() - sinceS * 1000);
  const after = keyAt(from);
  const list = async (prefix: string) => {
    const r = await fetch(`${GLM_BUCKET}?list-type=2&prefix=${prefix}&start-after=${after}`);
    if (!r.ok) throw new Error(`listagem ${r.status}`);
    const xml = await r.text(); const out: string[] = []; const re = /<Key>([^<]+)<\/Key>/g;
    for (let m; (m = re.exec(xml)); ) out.push(m[1]);
    return out;
  };
  let keys = await list(hourPrefix(now));
  if (hourPrefix(from) !== hourPrefix(now)) keys = (await list(hourPrefix(from))).concat(keys);
  return keys.slice(-n);
}

async function processKey(key: string, mode: Mode) {
  const r = await fetch(GLM_BUCKET + key);
  if (!r.ok) throw new Error(`download ${r.status} ${key}`);
  const buf = await r.arrayBuffer();
  const out: Record<string, unknown> = { key: key.split('/').pop(), bytes: buf.byteLength, start: glmStartTime(key)?.toISOString() };
  if (mode !== 'parse') return out;
  const { lat, lon } = await parseGlmFlashes(buf);
  let inRS = 0;
  for (let i = 0; i < lat.length; i++) {
    if (lat[i] >= RS.latMin && lat[i] <= RS.latMax && lon[i] >= RS.lonMin && lon[i] <= RS.lonMax) inRS++;
  }
  out.flashes = lat.length;
  out.flashesRS = inRS;
  return out;
}

async function run(mode: Mode, n: number, key?: string | null, lean = false) {
  const keys = key ? [key] : lean ? await latestKeysLean(n) : await latestKeys(n);
  if (mode === 'list') return { mode, keys: keys.map(k => k.split('/').pop()) };
  const files = [];
  for (const k of keys) files.push(await processKey(k, mode)); // sequencial: 1 arquivo por vez na memória
  return { mode, files };
}

export default {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname !== '/bench') return new Response('eye-storm glm-bench: use /bench?mode=list|fetch|parse&n=1', { status: 404 });
    const mode = (url.searchParams.get('mode') ?? 'parse') as Mode;
    if (!['list', 'fetch', 'parse'].includes(mode)) return new Response('mode inválido', { status: 400 });
    const n = Math.min(Math.max(Number(url.searchParams.get('n') ?? 1), 1), 10);
    try {
      const result = await run(mode, n, url.searchParams.get('key'), url.searchParams.get('lean') === '1');
      console.log(JSON.stringify({ src: 'fetch', ...result }));
      return Response.json(result);
    } catch (e) {
      console.error(String(e));
      return Response.json({ erro: String(e) }, { status: 502 });
    }
  },

  async scheduled(_ev: ScheduledController, env: Env): Promise<void> {
    const n = Number(env.FILES_PER_RUN ?? 3);
    if (env.CRON_MODE === 'fanout' && env.SELF) {
      // Cron só lista; cada arquivo vira uma invocação própria (limite de CPU próprio).
      const keys = await latestKeysLean(n);
      const res = await Promise.all(keys.map(k =>
        env.SELF!.fetch(`https://self/bench?mode=parse&key=${encodeURIComponent(k)}`).then(async r => { await r.text(); return r.status; })));
      console.log(JSON.stringify({ src: 'cron', mode: 'fanout', keys: keys.length, status: res }));
      return;
    }
    const result = await run('parse', n, null, env.CRON_MODE === 'lean');
    console.log(JSON.stringify({ src: 'cron', ...result }));
  },
} satisfies ExportedHandler<Env>;
