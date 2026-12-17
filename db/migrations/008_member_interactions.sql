-- ---------------------------------------------------------------------------
-- 008 — interações do admin com militantes (Trilha F3)
-- ---------------------------------------------------------------------------
-- Registro de mobilização individualizada: ligações, encontros e reuniões que
-- a organização (admin/coordenador) tem com cada militante. O militante é
-- notificado a cada registro (gerador da F5, tipo `interacao`) e o histórico
-- fica visível na visão admin do perfil.
--
-- `admin_name` é **snapshot**: segue a decisão da 001 (identificadores
-- referenciados pelo contrato sobrevivem à remoção do titular) — o histórico
-- preserva quem registrou mesmo que o admin seja excluído (FK SET NULL).
CREATE TABLE IF NOT EXISTS member_interactions (
  id          text PRIMARY KEY,
  admin_id    text REFERENCES members(id) ON DELETE SET NULL,
  admin_name  text NOT NULL,
  member_id   text NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  type        text NOT NULL CHECK (type IN ('ligacao', 'encontro', 'reuniao')),
  notes       text,
  occurred_at timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- O histórico do militante é a consulta principal (mais recente primeiro).
CREATE INDEX IF NOT EXISTS member_interactions_member_idx
  ON member_interactions (member_id, occurred_at DESC);
