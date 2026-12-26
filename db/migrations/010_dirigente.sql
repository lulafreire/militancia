-- ---------------------------------------------------------------------------
-- 010 — papel "dirigente" (renomeia "coordenador")
-- ---------------------------------------------------------------------------
-- A hierarquia passa a ser: **militante** (visão reduzida) → **dirigente**
-- (visualiza o perfil completo dos militantes: mapa, áreas, engajamento e
-- mobilização; interage no chat; mantém a gestão de eventos) → **admin**
-- (moderação, métricas, auditoria e gestão de conteúdo).
--
-- É uma renomeação de valor (não um papel novo): as contas existentes com
-- `coordenador` viram `dirigente`, e os snapshots de papel no chat são
-- atualizados junto. As CHECKs de valor são recriadas (o nome das constraints
-- inline é gerado pelo Postgres — localizado dinamicamente por tabela/coluna).
UPDATE members SET role = 'dirigente' WHERE role = 'coordenador';

ALTER TABLE members DROP CONSTRAINT IF EXISTS members_role_check;
ALTER TABLE members
  ADD CONSTRAINT members_role_check
  CHECK (role IN ('militante', 'dirigente', 'admin'));

UPDATE chat_messages SET sender_role = 'dirigente' WHERE sender_role = 'coordenador';

ALTER TABLE chat_messages DROP CONSTRAINT IF EXISTS chat_messages_sender_role_check;
ALTER TABLE chat_messages
  ADD CONSTRAINT chat_messages_sender_role_check
  CHECK (sender_role IN ('militante', 'dirigente', 'admin'));
