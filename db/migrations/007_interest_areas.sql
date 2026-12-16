-- ---------------------------------------------------------------------------
-- 007 — áreas de interesse (Trilha F2)
-- ---------------------------------------------------------------------------
-- Catálogo fixo de áreas temáticas de interesse do militante. O militante
-- escolhe as suas (tabela `member_interests`) e o admin marca a área ao criar
-- um evento (`events.area_slug`): ao criar o evento, os militantes com
-- interesse na área — e quem mora num raio de 200 km — recebem notificação
-- (gerador da F5, tipos `evento_interesse`/`evento_proximidade`).
--
-- O catálogo é uma tabela (e não um enum) para permitir novas áreas sem
-- migration; o conjunto inicial é o pedido pelo titular. As labels canônicas
-- em pt-BR ficam aqui como referência — o front traduz via i18n (`interests.*`).
CREATE TABLE IF NOT EXISTS interest_areas (
  slug       text PRIMARY KEY,
  label      text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0
);

INSERT INTO interest_areas (slug, label, sort_order) VALUES
  ('cultura',   'Cultura',                 1),
  ('esportes',  'Esportes',                2),
  ('formacao',  'Formação',                3),
  ('mulheres',  'Movimento de mulheres',   4),
  ('negro',     'Movimento negro',         5),
  ('sindical',  'Movimento sindical',      6),
  ('juventude', 'Juventude',               7),
  ('lgbtqia',   'LGBTQIA+',                8)
ON CONFLICT (slug) DO NOTHING;

-- Interesses do militante: N:N com o catálogo. A troca é total (DELETE+INSERT)
-- a cada salvamento do perfil; PK composta evita duplicidade.
CREATE TABLE IF NOT EXISTS member_interests (
  member_id text NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  area_slug text NOT NULL REFERENCES interest_areas(slug) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, area_slug)
);

-- O disparo por área consulta por `area_slug` (o mais frequente).
CREATE INDEX IF NOT EXISTS member_interests_area_idx ON member_interests (area_slug);

-- Área temática do evento (opcional — o admin marca ao criar; nula = sem área).
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS area_slug text REFERENCES interest_areas(slug);
