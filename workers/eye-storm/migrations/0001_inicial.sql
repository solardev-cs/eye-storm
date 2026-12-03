-- Eye of the Storm: tabelas do tempo real (D1, plano gratuito).
-- Guardamos só as últimas ~3 h; a limpeza roda uma vez por hora.

-- Um registro por arquivo GLM de 20 s: flashes dentro da caixa do RS (graus * 1000, JSON).
CREATE TABLE IF NOT EXISTS arquivos (
  chave   TEXT PRIMARY KEY,
  t       INTEGER NOT NULL,  -- início do arquivo, epoch s (UTC)
  n_total INTEGER NOT NULL,  -- flashes no disco todo
  n_rs    INTEGER NOT NULL,  -- flashes na caixa do RS
  lat     TEXT NOT NULL,     -- JSON [int]
  lon     TEXT NOT NULL      -- JSON [int]
);
CREATE INDEX IF NOT EXISTS arquivos_t ON arquivos (t);

-- Estado serializado do rastreador (linha única).
CREATE TABLE IF NOT EXISTS estado (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  t          INTEGER NOT NULL,  -- último minuto processado (epoch s)
  rastreador TEXT NOT NULL
);

-- Retrato de cada minuto (células, trilhas, cones), já enxuto, pronto para a API.
CREATE TABLE IF NOT EXISTS retratos (
  t    INTEGER PRIMARY KEY,
  json TEXT NOT NULL
);
