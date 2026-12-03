// Baixa os arquivos GLM-L2-LCFA do GOES-19 de um intervalo UTC para data/raw/ (fora do git).
// Uso: node scripts/replay/baixar-glm.mjs 2026-11-20T01:00Z 2026-11-20T07:00Z
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { GLM_BUCKET, glmStartTime } from '../../src/glm/hdf5-mini.js';

const [ini, fim] = process.argv.slice(2).map(s => new Date(s));
if (!ini || !fim || isNaN(ini) || isNaN(fim)) { console.error('uso: baixar-glm.mjs <ini UTC> <fim UTC>'); process.exit(1); }
const RAW = 'data/raw';
const pad = (n, w = 2) => String(n).padStart(w, '0');
const prefixo = d => {
  const y = d.getUTCFullYear(), doy = Math.floor((Date.UTC(y, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(y, 0, 1)) / 864e5) + 1;
  return `GLM-L2-LCFA/${y}/${pad(doy, 3)}/${pad(d.getUTCHours())}/`;
};

async function listar(prefix) {
  const keys = []; let token = '';
  do {
    const r = await fetch(`${GLM_BUCKET}?list-type=2&prefix=${prefix}${token ? '&continuation-token=' + encodeURIComponent(token) : ''}`);
    const xml = await r.text();
    for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.push(m[1]);
    token = (xml.match(/<NextContinuationToken>([^<]+)</) || [])[1] || '';
  } while (token);
  return keys;
}

const keys = [];
for (let h = new Date(ini); h < fim; h = new Date(h.getTime() + 3600e3)) {
  for (const k of await listar(prefixo(h))) { const t = glmStartTime(k); if (t >= ini && t < fim) keys.push(k); }
}
console.log(`${keys.length} arquivos no intervalo`);

let feitos = 0, bytes = 0, falhas = 0;
async function baixar(k) {
  const dest = join(RAW, k);
  try { if ((await stat(dest)).size > 0) { feitos++; return; } } catch {}
  for (let tent = 0; tent < 3; tent++) {
    try {
      const r = await fetch(GLM_BUCKET + k); if (!r.ok) throw new Error(r.status);
      const b = new Uint8Array(await r.arrayBuffer());
      await mkdir(dirname(dest), { recursive: true }); await writeFile(dest, b);
      feitos++; bytes += b.length; return;
    } catch (e) { if (tent === 2) { falhas++; console.error('falha', k, String(e)); } }
  }
}
const fila = keys.slice();
await Promise.all(Array.from({ length: 8 }, async () => { while (fila.length) { await baixar(fila.shift()); if (feitos % 100 === 0) console.log(`${feitos}/${keys.length}`); } }));
console.log(`ok: ${feitos}, falhas: ${falhas}, baixados agora: ${(bytes / 1e6).toFixed(1)} MB`);
