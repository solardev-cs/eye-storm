// Gera os assets estáticos de municípios do RS para o front-end.
// Fontes (baixe antes para uma pasta e passe o caminho):
//   malha.json : https://servicodados.ibge.gov.br/api/v3/malhas/estados/43?intrarregiao=municipio&qualidade=minima&formato=application/vnd.geo%2Bjson
//   mun.json   : https://servicodados.ibge.gov.br/api/v1/localidades/estados/43/municipios
//   sedes.csv  : https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/csv/municipios.csv (coordenadas das sedes, MIT)
// Uso: node scripts/dados/gerar-municipios.mjs <pasta-das-fontes>
// Saída: web/data/rs-municipios.geojson (polígonos com id/nome) e web/data/rs-municipios.json (id, nome, sede).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const src = process.argv[2];
const malha = JSON.parse(readFileSync(join(src, 'malha.json'), 'utf8'));
const nomes = new Map(JSON.parse(readFileSync(join(src, 'mun.json'), 'utf8')).map(m => [String(m.id), m.nome]));
const sedes = new Map();
for (const l of readFileSync(join(src, 'sedes.csv'), 'utf8').split(/\r?\n/).slice(1)) {
  const c = l.split(','); if (c[0]?.startsWith('43')) sedes.set(c[0], [+c[2], +c[3]]);
}
const r4 = x => Math.round(x * 1e4) / 1e4;
const roundGeom = g => {
  const ring = r => r.map(([x, y]) => [r4(x), r4(y)]);
  if (g.type === 'Polygon') return { type: g.type, coordinates: g.coordinates.map(ring) };
  return { type: g.type, coordinates: g.coordinates.map(p => p.map(ring)) };
};
const lista = [];
const features = malha.features.map(f => {
  const id = String(f.properties.codarea), nome = nomes.get(id), sede = sedes.get(id);
  if (!nome || !sede) throw new Error('faltou nome/sede para ' + id);
  lista.push({ id, nome, lat: sede[0], lon: sede[1] });
  return { type: 'Feature', id: +id, properties: { id, nome }, geometry: roundGeom(f.geometry) };
});
lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
mkdirSync('web/data', { recursive: true });
writeFileSync('web/data/rs-municipios.geojson', JSON.stringify({ type: 'FeatureCollection', features }));
writeFileSync('web/data/rs-municipios.json', JSON.stringify(lista));
console.log(`${features.length} municípios`);
