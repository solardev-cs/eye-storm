// Resume o CPU por invocação a partir da saída de `wrangler tail --format json`.
// Uso: node analisa-tail.cjs tail.jsonl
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
const g = {};
const after = process.argv[3] ? Date.parse(process.argv[3]) : 0; // opcional: só eventos após este instante ISO
for (const o of objs) {
  if (o.eventTimestamp < after) continue;
  let k;
  if (o.event && o.event.cron !== undefined) {
    const l = (o.logs || []).map(x => x.message.join(' ')).join(' ');
    k = l.includes('fanout') ? 'cron fanout (só lista+despacha)' : 'cron (3 arquivos recentes)';
  } else if (new URL(o.event.request.url).host === 'self') k = 'fanout: parse de 1 arquivo';
  else {
    const u = new URL(o.event.request.url);
    if (u.searchParams.get('lean') === '1') { k = `fetch mode=${u.searchParams.get('mode')} n=${u.searchParams.get('n') || 1} LEAN`; (g[k] = g[k] || []).push(o); continue; }
    const m = u.searchParams.get('mode') || 'parse';
    k = `fetch mode=${m}` + (u.searchParams.get('key') ? ' key=TEMPESTADE' : ` n=${u.searchParams.get('n') || 1}`);
  }
  (g[k] = g[k] || []).push(o);
}
const q = (a, p) => { a = a.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.ceil(p * a.length) - 1)]; };
for (const [k, a] of Object.entries(g)) {
  const c = a.map(o => o.cpuTime), w = a.map(o => o.wallTime), bad = a.filter(o => o.outcome !== 'ok').map(o => o.outcome);
  console.log(`${k.padEnd(34)} n=${String(a.length).padStart(3)}  CPU ms: mediana ${q(c, .5)}  p95 ${q(c, .95)}  máx ${Math.max(...c)}  | wall mediana ${q(w, .5)} ms | falhas: ${bad.length ? bad.join(',') : '0'}`);
}
for (const o of g['cron (3 arquivos recentes)'] || []) {
  const l = o.logs.map(x => x.message.join(' ')).join(' ');
  let info = '';
  try { const m = JSON.parse(l.slice(l.indexOf('{'))); info = 'flashes ' + m.files.map(f => f.flashes).join('/') + ' bytes ' + m.files.map(f => f.bytes).join('/'); } catch { info = l.slice(0, 120); }
  console.log('  cron', new Date(o.eventTimestamp).toISOString().slice(11, 19), 'cpu', o.cpuTime, 'wall', o.wallTime, o.outcome, info);
}
