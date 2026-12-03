// Lê os arquivos GLM brutos (data/raw/, baixados por baixar-glm.mjs) com o leitor src/glm/hdf5-mini.js
// e grava os flashes na caixa do RS em formato compacto para o replay.
// Uso: node scripts/replay/extrair-flashes.mjs <ini UTC> <fim UTC> <saida.json>
// Formato de saída:
//   { t0: epoch s, arquivos: [início de cada arquivo, s desde t0], dt: 20,
//     t: [s desde t0 (meio do arquivo)], lat: [lat*1000], lon: [lon*1000] }
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { parseGlmFlashes, glmStartTime } from '../../src/glm/hdf5-mini.js';
import { CAIXA_RS } from '../../src/core/dados.js';

const [a, b, saida] = process.argv.slice(2);
const ini = new Date(a), fim = new Date(b);
if (isNaN(ini) || isNaN(fim) || !saida) { console.error('uso: extrair-flashes.mjs <ini> <fim> <saida.json>'); process.exit(1); }

async function* arquivos(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* arquivos(p); else if (e.name.endsWith('.nc')) yield p;
  }
}
const lista = [];
for await (const p of arquivos('data/raw/GLM-L2-LCFA')) {
  const t = glmStartTime(p.replace(/\\/g, '/')); if (t >= ini && t < fim) lista.push([t, p]);
}
lista.sort((x, y) => x[0] - y[0]);
const t0 = Math.floor(ini.getTime() / 1000);
const out = { t0, dt: 20, arquivos: [], t: [], lat: [], lon: [] };
let total = 0;
for (const [t, p] of lista) {
  const { lat, lon } = await parseGlmFlashes(new Uint8Array(await readFile(p)));
  const ts = Math.round(t.getTime() / 1000) - t0;
  out.arquivos.push(ts); total += lat.length;
  for (let i = 0; i < lat.length; i++) {
    if (lat[i] < CAIXA_RS.latMin || lat[i] > CAIXA_RS.latMax || lon[i] < CAIXA_RS.lonMin || lon[i] > CAIXA_RS.lonMax) continue;
    out.t.push(ts + 10); out.lat.push(Math.round(lat[i] * 1000)); out.lon.push(Math.round(lon[i] * 1000));
  }
}
await mkdir(dirname(saida), { recursive: true });
await writeFile(saida, JSON.stringify(out));
console.log(`${lista.length} arquivos, ${total} flashes no disco, ${out.t.length} na caixa do RS -> ${saida}`);
