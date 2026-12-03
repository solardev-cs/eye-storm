// Conjunto de flashes compacto (replay e, depois, o histórico servido pela API).
// Formato: { t0, dt, arquivos: [s desde t0], t: [s desde t0], lat: [graus*1000], lon: [graus*1000] }
// Os flashes ficam ordenados por tempo.

// Caixa do RS com folga para células que entram vindas da Argentina/Uruguai/SC.
export const CAIXA_RS = { latMin: -34.8, latMax: -26.0, lonMin: -59.0, lonMax: -48.0 };

export function abrirConjunto(d) {
  const t = Int32Array.from(d.t), lat = Float32Array.from(d.lat, v => v / 1000), lon = Float32Array.from(d.lon, v => v / 1000);
  const arq = Int32Array.from(d.arquivos);
  const primeiro = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; } return lo; };
  return {
    t0: d.t0, dt: d.dt ?? 20,
    inicio: d.t0 + (arq[0] ?? 0), fim: d.t0 + (arq[arq.length - 1] ?? 0) + (d.dt ?? 20),
    // flashes com tempo em [ini, fim) (epoch s)
    janela(ini, fim) {
      const a = primeiro(t, ini - d.t0), b = primeiro(t, fim - d.t0);
      return { lat: lat.subarray(a, b), lon: lon.subarray(a, b), t: t.subarray(a, b), t0: d.t0 };
    },
    // fração dos arquivos de 20 s presentes em [ini, fim)
    cobertura(ini, fim) {
      const n = primeiro(arq, fim - d.t0) - primeiro(arq, ini - d.t0);
      return n / Math.max(1, Math.round((fim - ini) / (d.dt ?? 20)));
    },
  };
}
