// Leitor mínimo de arquivos GLM-L2-LCFA (GOES-19), netCDF4/HDF5.
// Validado em 03/12/2026 num navegador com arquivos reais de 20/11/2026.
// Suporta só o que os arquivos GLM usam: superbloco v2, object headers v2 (OHDR/OCHK),
// layout chunked v3 com índice B-tree v1, filtros shuffle (2) + deflate (1), float32.
// Encontra as variáveis pelos atributos long_name (não pelos nomes), porque os links
// do grupo raiz ficam num fractal heap que este leitor não implementa.
// Roda em navegador e em Cloudflare Workers (usa DecompressionStream nativo).

const u64 = (B, o) => { let v = 0; for (let i = 7; i >= 0; i--) v = v * 256 + B[o + i]; return v; };
const uN = (B, o, n) => { let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + B[o + i]; return v; };
const str = (B, o, n) => { let s = ''; for (let i = 0; i < n; i++) { if (!B[o + i]) break; s += String.fromCharCode(B[o + i]); } return s; };

function msgsFromBlock(B, o, end, fl, out) {
  while (o + 4 <= end) {
    const t = B[o], sz = B[o + 1] | (B[o + 2] << 8); o += 4;
    if (fl & 4) o += 2; // creation order
    if (o + sz > end) break;
    out.push({ t, sz, o });
    if (t === 0x10) { (out.cont = out.cont || []).push([u64(B, o), u64(B, o + 8)]); }
    o += sz;
  }
}

export function ohdr(B, a) {
  if (str(B, a, 4) !== 'OHDR') return null;
  const fl = B[a + 5]; let o = a + 6;
  if (fl & 32) o += 16; if (fl & 16) o += 4;
  const n = [1, 2, 4, 8][fl & 3]; const c0 = uN(B, o, n); o += n;
  const out = []; msgsFromBlock(B, o, o + c0, fl, out);
  let seen = 0;
  while (out.cont && seen < out.cont.length) {
    const [ca, cl] = out.cont[seen++];
    if (str(B, ca, 4) === 'OCHK') msgsFromBlock(B, ca + 4, ca + cl - 4, fl, out);
  }
  return out;
}

export function attr(B, m) {
  const o = m.o, v = B[o]; let p;
  if (v !== 2 && v !== 3) return { name: '?v' + v };
  const nameSz = B[o + 2] | (B[o + 3] << 8), dtSz = B[o + 4] | (B[o + 5] << 8), dsSz = B[o + 6] | (B[o + 7] << 8);
  p = v === 3 ? o + 9 : o + 8;
  const name = str(B, p, nameSz); p += nameSz; const dt = p; p += dtSz; p += dsSz;
  const cls = B[dt] & 15, size = uN(B, dt + 4, 4); let val = null;
  if (cls === 3) val = str(B, p, Math.min(size, 200));
  else if (cls === 1 && size === 4) val = new DataView(B.buffer, B.byteOffset + p, 4).getFloat32(0, true);
  else if (cls === 1 && size === 8) val = new DataView(B.buffer, B.byteOffset + p, 8).getFloat64(0, true);
  else if (cls === 0) val = uN(B, p, Math.min(size, 4));
  return { name, cls, size, val };
}

async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

function unshuffle(b, es) {
  const n = (b.length / es) | 0, o = new Uint8Array(b.length);
  for (let j = 0; j < es; j++) for (let i = 0; i < n; i++) o[i * es + j] = b[j * n + i];
  return o;
}

function chunksFromBtree(B, addr, ndim, acc) {
  if (str(B, addr, 4) !== 'TREE') throw new Error('B-tree esperado em ' + addr);
  const level = B[addr + 5], n = B[addr + 6] | (B[addr + 7] << 8);
  let p = addr + 24; const keySz = 8 + ndim * 8;
  for (let i = 0; i < n; i++) {
    const size = uN(B, p, 4), mask = uN(B, p + 4, 4), off0 = u64(B, p + 8); p += keySz;
    const child = u64(B, p); p += 8;
    if (level === 0) acc.push({ size, mask, off0, child }); else chunksFromBtree(B, child, ndim, acc);
  }
  return acc;
}

// Lê uma variável float32 1-D cujo object header começa em `a`.
export async function readFloat32Var(B, a) {
  const ms = ohdr(B, a); let n = 0, layout = null; const filt = [];
  for (const m of ms) {
    if (m.t === 1) n = u64(B, m.o + 4); // dataspace v2, rank 1
    if (m.t === 8) layout = m;
    if (m.t === 11) { // filter pipeline v2
      const nf = B[m.o + 1]; let p = m.o + 2;
      for (let k = 0; k < nf; k++) {
        const id = B[p] | (B[p + 1] << 8); let q = p + 2;
        if (id >= 256) { const nl = B[q] | (B[q + 1] << 8); q += 2 + nl; }
        q += 2; const np = B[q] | (B[q + 1] << 8); q += 2 + np * 4;
        filt.push(id); p = q;
      }
    }
  }
  const lo = layout.o;
  if (B[lo] !== 3 || B[lo + 1] !== 2) throw new Error('layout não suportado');
  const nd = B[lo + 2], bt = u64(B, lo + 3);
  const out = new Float32Array(n); if (n === 0) return out;
  for (const c of chunksFromBtree(B, bt, nd, [])) {
    let d = B.slice(c.child, c.child + c.size);
    if (filt.includes(1) && !(c.mask & 2)) d = await inflate(d);
    if (filt.includes(2) && !(c.mask & 1)) d = unshuffle(d, 4);
    const f = new Float32Array(d.buffer, d.byteOffset, (d.length / 4) | 0);
    for (let i = 0; i < f.length && c.off0 + i < n; i++) out[c.off0 + i] = f[i];
  }
  return out;
}

function findFlashVars(B) {
  const r = {};
  for (let i = 0; i < B.length - 4; i++) {
    if (B[i] !== 0x4f || B[i + 1] !== 0x48 || B[i + 2] !== 0x44 || B[i + 3] !== 0x52) continue;
    let ms; try { ms = ohdr(B, i); } catch { continue; }
    if (!ms) continue;
    const ln = ms.filter(m => m.t === 12).map(m => attr(B, m)).find(x => x.name === 'long_name');
    if (!ln || typeof ln.val !== 'string' || !ln.val.includes('flash centroid')) continue;
    if (ln.val.includes('latitude coordi')) r.lat = i; else if (ln.val.includes('longitude coord')) r.lon = i;
    if (r.lat && r.lon) break;
  }
  if (!r.lat || !r.lon) throw new Error('variáveis flash_lat/flash_lon não encontradas');
  return r;
}

// Entrada: bytes de um arquivo OR_GLM-L2-LCFA_*.nc. Saída: centroides dos flashes.
export async function parseGlmFlashes(bytes) {
  const B = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const v = findFlashVars(B);
  return { lat: await readFloat32Var(B, v.lat), lon: await readFloat32Var(B, v.lon) };
}

// Hora de início do arquivo (UTC) a partir do nome: ..._sYYYYDDDHHMMSSt_...
export function glmStartTime(key) {
  const m = key.match(/_s(\d{4})(\d{3})(\d{2})(\d{2})(\d{2})(\d)_/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], 0, 1, +m[3], +m[4], +m[5], +m[6] * 100));
  d.setUTCDate(+m[2]);
  return d;
}

// Lista arquivos de uma hora: https://noaa-goes19.s3.amazonaws.com/?list-type=2&prefix=GLM-L2-LCFA/YYYY/DDD/HH/
export const GLM_BUCKET = 'https://noaa-goes19.s3.amazonaws.com/';
