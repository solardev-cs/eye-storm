// Linha de base: CPU do parse de um arquivo GLM no Node (não é o Worker, só ordem de grandeza).
// Uso: node scripts/bench-parse-node.mjs caminho/arquivo.nc [repeticoes]
import { readFileSync } from 'node:fs';
import { parseGlmFlashes } from '../src/glm/hdf5-mini.js';
const [file, reps = '20'] = process.argv.slice(2);
const bytes = new Uint8Array(readFileSync(file));
const times = [];
for (let i = 0; i < +reps; i++) {
  const c0 = process.cpuUsage(); const t0 = performance.now();
  const r = await parseGlmFlashes(bytes);
  const c = process.cpuUsage(c0); const wall = performance.now() - t0;
  times.push({ cpu: (c.user + c.system) / 1000, wall, n: r.lat.length });
}
const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
const cpu = times.map(t => t.cpu), wall = times.map(t => t.wall);
console.log(`arquivo ${bytes.length} B, flashes ${times[0].n}`);
console.log(`1a execução (frio): cpu ${cpu[0].toFixed(2)} ms, wall ${wall[0].toFixed(2)} ms`);
console.log(`demais: cpu mediana ${q(cpu.slice(1), .5).toFixed(2)} ms, p95 ${q(cpu.slice(1), .95).toFixed(2)} ms; wall mediana ${q(wall.slice(1), .5).toFixed(2)} ms`);
