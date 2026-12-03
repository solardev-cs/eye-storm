// Mapa do RS (MapLibre + OpenFreeMap, ambos gratuitos e sem chave).
/* global maplibregl */
import { projetar } from '../core/eta.js';

export const CORES_SEV = { moderada: '#f9a825', forte: '#ef6c00', severa: '#c62828' };
const corSev = ['match', ['get', 'sev'], 'severa', CORES_SEV.severa, 'forte', CORES_SEV.forte, CORES_SEV.moderada];
const VAZIO = { type: 'FeatureCollection', features: [] };
const LIMITES_RS = [[-57.8, -33.8], [-49.6, -27.0]];

export function criarMapa(el, { aoClicarMunicipio }) {
  const mapa = new maplibregl.Map({
    container: el,
    style: 'https://tiles.openfreemap.org/styles/positron',
    bounds: LIMITES_RS, fitBoundsOptions: { padding: 20 },
    attributionControl: { compact: true },
  });
  mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  const dica = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'dica-mapa', offset: 8 });

  const pronto = new Promise(res => mapa.on('load', () => {
    const fontes = ['flashes', 'celulas', 'trilhas', 'linhagem', 'cones', 'rota', 'sede'];
    mapa.addSource('municipios', { type: 'geojson', data: 'data/rs-municipios.geojson', promoteId: 'id' });
    for (const f of fontes) mapa.addSource(f, { type: 'geojson', data: VAZIO });

    mapa.addLayer({ id: 'mun-fill', type: 'fill', source: 'municipios',
      paint: { 'fill-color': '#1565c0', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.08, 0] } });
    mapa.addLayer({ id: 'mun-linha', type: 'line', source: 'municipios', paint: { 'line-color': '#7b8794', 'line-width': 0.4, 'line-opacity': 0.6 } });
    mapa.addLayer({ id: 'mun-sel-fill', type: 'fill', source: 'municipios', filter: ['==', ['get', 'id'], ''], paint: { 'fill-color': '#1565c0', 'fill-opacity': 0.12 } });
    mapa.addLayer({ id: 'mun-sel-linha', type: 'line', source: 'municipios', filter: ['==', ['get', 'id'], ''], paint: { 'line-color': '#1565c0', 'line-width': 2 } });

    mapa.addLayer({ id: 'cones', type: 'fill', source: 'cones', paint: { 'fill-color': corSev, 'fill-opacity': 0.13 } });
    mapa.addLayer({ id: 'cones-borda', type: 'line', source: 'cones', paint: { 'line-color': corSev, 'line-width': 1, 'line-dasharray': [3, 2], 'line-opacity': 0.7 } });
    mapa.addLayer({ id: 'flashes', type: 'circle', source: 'flashes',
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 1.4, 9, 3], 'circle-color': '#1e88e5',
        'circle-opacity': ['interpolate', ['linear'], ['get', 'idade'], 0, 0.95, 300, 0.25],
        'circle-stroke-color': '#0d47a1', 'circle-stroke-width': 0.3 } });
    mapa.addLayer({ id: 'linhagem', type: 'line', source: 'linhagem', paint: { 'line-color': '#5b6675', 'line-width': 1.5, 'line-dasharray': [1, 2] } });
    mapa.addLayer({ id: 'trilhas', type: 'line', source: 'trilhas', layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': corSev, 'line-width': ['case', ['get', 'principal'], 3.5, 2], 'line-opacity': 0.9 } });
    mapa.addLayer({ id: 'rota', type: 'line', source: 'rota', paint: { 'line-color': '#1c2430', 'line-width': 1.5, 'line-dasharray': [2, 2] } });
    mapa.addLayer({ id: 'celulas', type: 'circle', source: 'celulas',
      paint: { 'circle-radius': ['interpolate', ['linear'], ['get', 'fr'], 0, 5, 10, 8, 50, 15],
        'circle-color': corSev, 'circle-opacity': 0.9, 'circle-stroke-color': ['case', ['get', 'principal'], '#1c2430', '#ffffff'],
        'circle-stroke-width': ['case', ['get', 'principal'], 3, 1.5] } });
    mapa.addLayer({ id: 'celulas-rotulo', type: 'symbol', source: 'celulas',
      layout: { 'text-field': ['concat', '#', ['to-string', ['get', 'id']]], 'text-size': 11, 'text-offset': [0, 1.6], 'text-font': ['Noto Sans Bold'] },
      paint: { 'text-color': '#1c2430', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
    mapa.addLayer({ id: 'sede', type: 'circle', source: 'sede', paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': '#1565c0', 'circle-stroke-width': 3 } });
    mapa.addLayer({ id: 'sede-rotulo', type: 'symbol', source: 'sede',
      layout: { 'text-field': ['get', 'nome'], 'text-size': 13, 'text-offset': [0, -1.4], 'text-font': ['Noto Sans Bold'] },
      paint: { 'text-color': '#0d47a1', 'text-halo-color': '#fff', 'text-halo-width': 2 } });

    let hover = null;
    mapa.on('mousemove', 'mun-fill', e => {
      const f = e.features[0]; if (!f) return;
      if (hover !== null) mapa.setFeatureState({ source: 'municipios', id: hover }, { hover: false });
      hover = f.id; mapa.setFeatureState({ source: 'municipios', id: hover }, { hover: true });
      mapa.getCanvas().style.cursor = 'pointer';
      dica.setLngLat(e.lngLat).setText(f.properties.nome).addTo(mapa);
    });
    mapa.on('mouseleave', 'mun-fill', () => {
      if (hover !== null) mapa.setFeatureState({ source: 'municipios', id: hover }, { hover: false });
      hover = null; mapa.getCanvas().style.cursor = ''; dica.remove();
    });
    mapa.on('click', 'mun-fill', e => { const f = e.features[0]; if (f) aoClicarMunicipio(f.properties.id); });
    res();
  }));
  return { mapa, pronto };
}

const linha = coords => ({ type: 'LineString', coordinates: coords });
const fc = features => ({ type: 'FeatureCollection', features });

export function destacarMunicipio({ mapa }, mun) {
  const id = mun ? mun.id : '';
  mapa.setFilter('mun-sel-fill', ['==', ['get', 'id'], id]);
  mapa.setFilter('mun-sel-linha', ['==', ['get', 'id'], id]);
  mapa.getSource('sede').setData(mun ? fc([{ type: 'Feature', properties: { nome: mun.nome }, geometry: { type: 'Point', coordinates: [mun.lon, mun.lat] } }]) : VAZIO);
}

export function centralizar({ mapa }, mun) {
  if (mun) mapa.easeTo({ center: [mun.lon, mun.lat], zoom: Math.max(mapa.getZoom(), 6.2), duration: 600 });
}

// retrato: saída do motor; flashes: { lat, lon, t, t0 } da janela de 5 min; principal: ameaça principal (ou null)
export function atualizarMapa({ mapa }, retrato, flashes, principal) {
  const t = retrato.t;
  const fl = [];
  for (let i = 0; i < flashes.lat.length; i++) fl.push({ type: 'Feature', properties: { idade: t - (flashes.t0 + flashes.t[i]) }, geometry: { type: 'Point', coordinates: [flashes.lon[i], flashes.lat[i]] } });
  mapa.getSource('flashes').setData(fc(fl));

  const idP = principal?.celula.id ?? null;
  const cel = [], tri = [], lin = [], con = [];
  for (const c of retrato.celulas) {
    const props = { id: c.id, sev: c.severidade, fr: c.fr, principal: c.id === idP };
    cel.push({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } });
    if (c.trilha.length > 1) tri.push({ type: 'Feature', properties: props, geometry: linha([...c.trilha.map(q => [q[2], q[1]]), [c.lon, c.lat]]) });
    if (c.linhagem.length > 1 && (c.fr >= 10 || c.id === idP)) lin.push({ type: 'Feature', properties: props, geometry: linha([...c.linhagem.map(q => [q[2], q[1]]), [c.trilha[0][2], c.trilha[0][1]]]) });
    if (c.cone && (c.fr >= 5 || c.id === idP)) con.push({ type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [c.cone] } });
  }
  mapa.getSource('celulas').setData(fc(cel));
  mapa.getSource('trilhas').setData(fc(tri));
  mapa.getSource('linhagem').setData(fc(lin));
  mapa.getSource('cones').setData(fc(con));

  let rota = VAZIO;
  if (principal?.naRota && principal.celula.ajuste && principal.etaMin > 0) {
    const [la, lo] = projetar(principal.celula.ajuste, principal.etaMin);
    rota = fc([{ type: 'Feature', properties: {}, geometry: linha([[principal.celula.lon, principal.celula.lat], [lo, la]]) }]);
  }
  mapa.getSource('rota').setData(rota);
}
