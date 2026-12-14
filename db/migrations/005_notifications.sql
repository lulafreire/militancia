-- ---------------------------------------------------------------------------
-- 005 — notifications: área de notificações da plataforma (Trilha F5)
-- ---------------------------------------------------------------------------
-- Notificações persistentes por militante: comentários nas publicações,
-- curtidas, eventos na área de interesse ou nas imediações da localização
-- (200 km), chat e interações do admin. A leitura é por notificação
-- (`read_at`) ou em lote ("marcar todas").
--
-- `payload` carrega os dados de exibição e navegação (jsonb): o front
-- renderiza o texto pelo `type` e navega pelo `url` do payload.
CREATE TABLE IF NOT EXISTS notifications (
  id          text PRIMARY KEY,
  member_id   text NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  type        text NOT NULL
                CHECK (type IN ('comentario', 'curtida', 'evento_interesse',
                                'evento_proximidade', 'chat', 'interacao')),
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  url         text NOT NULL DEFAULT '/feed',
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_member_created_idx
  ON notifications (member_id, created_at DESC);

CREATE INDEX IF NOT EXISTS notifications_member_unread_idx
  ON notifications (member_id) WHERE read_at IS NULL;
