-- ---------------------------------------------------------------------------
-- 003 — geocode_cache: cache compartilhado do proxy de geocodificação (C6/P2-06)
-- ---------------------------------------------------------------------------
-- O browser nunca fala com o Nominatim: `GET /geocode/search` (proxy autenticado)
-- consulta primeiro esta tabela — compartilhada entre todas as instâncias
-- serverless — e só chama o provedor em caso de falta, respeitando a política
-- de uso (User-Agent identificável, no máximo 1 req/s, resultados em cache).
--
-- A chave é a consulta normalizada (minúsculas) + limite. Resultados são
-- `jsonb` no formato do contrato (`[{label, lat, lng}]`).
CREATE TABLE IF NOT EXISTS geocode_cache (
  cache_key  text PRIMARY KEY,
  results    jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS geocode_cache_expires_at ON geocode_cache (expires_at);
