// Resume CPU por tipo de invocação do Worker eye-storm a partir de `wrangler tail --format json`.
// Uso: node analisa-tail.cjs tail.jsonl [desde ISO]
const t = require('fs').readFileSync(process.argv[2], 'utf8');
const objs = [];
let d = 0, s = 0, inStr = false, esc = false;
for (let i = 0; i < t.length; i++) {
  const ch = t[i];
  if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
  if (ch === '"' && d) inStr = true;
  else if (ch === '{') { if (!d) s = i; d++; }
  else if (ch === '}') { d--; if (!d) objs.push(JSON.parse(t.slice(s, i + 1))); }
}
const desde = process.argv[3] ? Date.parse(process.argv[3]) : 0;
const g = {};
for (const o of objs) {
  if (o.eventTimestamp < desde) continue;
  const k = o.event?.cron !== undefined ? 'cron (lista + despacha)' : new URL(o.event.request.url).pathname;
  (g[k] = g[k] || []).push(o);
}
const q = (a, p) => { a = a.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.ceil(p * a.length) - 1)]; };
for (const [k, a] of Object.entries(g)) {
  const c = a.map(o => o.cpuTime), w = a.map(o => o.wallTime), bad = a.filter(o => o.outcome !== 'ok').map(o => o.outcome);
  console.log(`${k.padEnd(26)} n=${String(a.length).padStart(4)}  CPU ms: mediana ${q(c, .5)}  p95 ${q(c, .95)}  máx ${Math.max(...c)}  | wall mediana ${q(w, .5)} ms | falhas: ${bad.length ? [...new Set(bad)].join(',') + ' x' + bad.length : '0'}`);
}
// opcional: LISTA=<caminho> lista cada invocação daquele tipo (hora, CPU, wall)
if (process.env.LISTA) for (const o of (g[process.env.LISTA] || []).sort((a, b) => a.eventTimestamp - b.eventTimestamp))
  console.log('  ', new Date(o.eventTimestamp).toISOString().slice(11, 19), 'cpu', o.cpuTime, 'wall', o.wallTime);
for (const o of (g['cron (lista + despacha)'] || []).slice(-5)) {
  const l = (o.logs || []).map(x => x.message.join(' ')).join(' ');
  console.log('  ', new Date(o.eventTimestamp).toISOString().slice(11, 19), l.slice(0, 220));
}
