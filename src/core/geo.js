// Geometria simples para o RS: projeções equiretangulares locais (erro < 1% nas distâncias de interesse).
export const KM_LAT = 110.57;
export const kmLon = lat => 111.32 * Math.cos(lat * Math.PI / 180);

// Projeção fixa do estado (usada só para agrupar flashes; ~3% de distorção nas bordas é irrelevante ali).
export const REF = { lat: -30, lon: -53.5 };
const KX = kmLon(REF.lat);
export const toXY = (lat, lon) => [(lon - REF.lon) * KX, (lat - REF.lat) * KM_LAT];
export const toLatLon = (x, y) => [REF.lat + y / KM_LAT, REF.lon + x / KX];

// Vetor (km) de A para B num plano local centrado na latitude média.
export function deltaKm(latA, lonA, latB, lonB) {
  return [(lonB - lonA) * kmLon((latA + latB) / 2), (latB - latA) * KM_LAT];
}
export const distKm = (latA, lonA, latB, lonB) => Math.hypot(...deltaKm(latA, lonA, latB, lonB));

// Rumo (graus, 0 = N, 90 = L) de um vetor [leste, norte].
export const rumo = (vx, vy) => (Math.atan2(vx, vy) * 180 / Math.PI + 360) % 360;

// Desloca um ponto por [leste, norte] km.
export const desloca = (lat, lon, dx, dy) => [lat + dy / KM_LAT, lon + dx / kmLon(lat)];
