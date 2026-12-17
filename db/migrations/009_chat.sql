-- ---------------------------------------------------------------------------
-- 009 — chat assíncrono militante ↔ secretaria (Trilha F4)
-- ---------------------------------------------------------------------------
-- Cada militante tem **um** canal com a secretaria (`chat_threads`, UNIQUE em
-- member_id — a conversa é contínua, não um ticket novo a cada dúvida). O
-- status controla encerramento (a organização pode fechar um assunto resolvido;
-- reabrir é apenas voltar o status). As mensagens guardam **snapshot** de quem
-- enviou (nome + papel), mesma decisão da 001/008: o histórico sobrevive à
-- remoção do remetente.
--
-- Notificações (gerador da F5, tipo `chat`): mensagem do militante avisa a
-- organização (admin/coordenador); resposta da organização avisa o militante.
CREATE TABLE IF NOT EXISTS chat_threads (
  id         text PRIMARY KEY,
  member_id  text NOT NULL UNIQUE REFERENCES members(id) ON DELETE CASCADE,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id          text PRIMARY KEY,
  thread_id   text NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
  sender_id   text REFERENCES members(id) ON DELETE SET NULL,
  sender_name text NOT NULL,
  sender_role text NOT NULL CHECK (sender_role IN ('militante', 'coordenador', 'admin')),
  content     text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 1000),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- A caixa de entrada da organização lista as conversas pela atividade recente.
CREATE INDEX IF NOT EXISTS chat_messages_thread_idx
  ON chat_messages (thread_id, created_at);
