-- ============================================================================
-- Migração 001_init — schema inicial do Postgres gerenciado (Neon)
-- Projeto: Militância Conectada (PWA React + Vite + Vercel Functions)
-- Contrato: openapi/openapi.json (OpenAPI 3.1.0, info.version 1.1.0)
--
-- Decisões de modelagem (pt-BR):
--   * Identificadores em `text` (PK): o front e os seeds já usam ids como
--     `m1`, `p1`, `e1`, `c1`; trocar para uuid quebraria os dados semeados
--     e o contrato (todos os ids do OpenAPI são `string`).
--   * "Enums" como `text` + `CHECK (col IN (...))`: evita tipos ENUM do
--     Postgres, que exigem ALTER TYPE para cada valor novo (migrações
--     dolorosas). Os valores são exatamente os do front (src/core/types).
--   * Datas em `timestamptz` com `DEFAULT now()`: o front grava ISO-8601
--     (`2026-11-01T12:00:00.000Z`), que é o mesmo instante em UTC.
--   * Tokens (reset de senha, verificação de e-mail, refresh) são gravados
--     apenas como `token_hash` (SHA-256): o token em claro nunca vai ao banco.
--   * `post_images` normaliza o array `Post.imageUrls` e `events.recurrence`
--     fica em `jsonb` (consulta e filtro flexíveis). `audit_log.details` é
--     TEXTO porque o contrato define `AuditEntry.details: string`.
--   * Localização (`lat`, `lng`) é dado pessoal (LGPD): a mascaragem por
--     `map_precision` é responsabilidade do servidor, nunca do cliente.
--     As coordenadas podem ser NULL (sem localização) e o mapa/diretório
--     excluem esses membros. Exceção documentada: a projeção de
--     `AdminSummary.topMilitants[].member` devolve o membro com a mesma
--     mascaragem por `map_precision` — a API aplica `locationPrivacy` também
--     na visão administrativa.
--   * `state` (sigla da UF) é gravada em maiúsculas: o front já normaliza
--     (`input.state.toUpperCase()`) e o CHECK abaixo recusa entrada em
--     minúsculas, evitando grupos duplicados no diretório/facetas.
--   * `posts.likes_count` / `posts.reports_count` e `members.engagement_points`
--     são totais materializados: devem ser atualizados na mesma transação
--     que insere/remove a linha de origem (`post_likes`, `content_reports`,
--     `engagement_events`).
--   * Retenção (LGPD): `login_attempts`, `refresh_sessions` e os tokens de
--     recuperação/verificação guardam dados pessoais (e-mail, IP, user-agent)
--     e precisam de rotina de limpeza. Os índices `*_expires_at_idx` e
--     `login_attempts_created_at_idx` existem para isso. Prazos sugeridos:
--     tentativas de login 90 dias; sessões e tokens expirados, no dia
--     seguinte à expiração.
--   * Identificadores referenciados pelo contrato (`authorId`, `actorId`,
--     `reporterId`) são exigidos como `string` mesmo quando o titular é
--     removido: por isso as colunas `*_snapshot` guardam a cópia do id no
--     momento da escrita, e a FK correspondente usa ON DELETE SET NULL.
--
-- Aplicação: este arquivo é idempotente (`IF NOT EXISTS`) e deve ser aplicado
-- em uma transação pelo runner de migrações, registrando a versão em
-- `schema_migrations`.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- schema_migrations — controle de versão das migrações aplicadas
-- ---------------------------------------------------------------------------
-- Uma linha por migração aplicada. `checksum` permite detectar alteração
-- de arquivo já executado (drift) no pipeline de deploy.
CREATE TABLE IF NOT EXISTS schema_migrations (
  version     text PRIMARY KEY,
  checksum    text,
  applied_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Helper: manter `updated_at` sempre coerente com o relógio do servidor
-- ---------------------------------------------------------------------------
-- O backend normalmente grava `updated_at` explicitamente; o trigger só
-- completa o valor quando a coluna não foi alterada na mesma instrução
-- (rede de segurança contra alteração de dados com data desatualizada).
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
    NEW.updated_at = now();
  END IF;
  RETURN NEW;
END;
$$;

-- ============================================================================
-- Identidade e dados do militante
-- ============================================================================

-- ---------------------------------------------------------------------------
-- members — militantes cadastrados (diretório, mapa, feed, admin)
-- ---------------------------------------------------------------------------
-- LGPD / privacidade:
--   * `lat`/`lng` são dados pessoais e só podem ser expostos conforme
--     `map_precision` (`exact` = ponto real; `approx` = deslocamento de ~1 km;
--     `district` = centro da cidade/UF com deslocamento mínimo). A
--     mascaragem é aplicada no servidor antes de serializar a resposta
--     (ver src/core/services/locationPrivacy.ts): nunca envie a coordenada
--     exata fora do modo `exact`.
--   * `email`, `contact` e `password_hash` são dados sensíveis: nunca entram
--     nas projeções públicas (`MemberSummary` / `MemberProfile`).
--   * `deleted_at` permite a exclusão de conta como *soft delete* (anonimização
--     do titular preservando o histórico de moderação); o backend deve
--     anonimizar `email`/`name`/`contact` e remover a localização (lat/lng
--     passam a NULL) ao usá-lo.
--   * `email` é sempre gravado em minúsculas (CHECK abaixo) para que o
--     login e o reset de senha não dependam de comparação case-sensitive.
--     Na anonimização o e-mail é substituído pelo sentinela
--     `deleted+<id>@anon.invalid` (passa no CHECK e mantém o UNIQUE).
CREATE TABLE IF NOT EXISTS members (
  id                  text PRIMARY KEY,
  name                text NOT NULL CHECK (char_length(btrim(name)) >= 3),
  email               text NOT NULL UNIQUE
                        CHECK (email = lower(btrim(email)) AND position('@' in email) > 1),
  role                text NOT NULL DEFAULT 'militante'
                        CHECK (role IN ('militante', 'coordenador', 'admin')),
  city                text NOT NULL DEFAULT '' CHECK (city = btrim(city)),
  state               text NOT NULL DEFAULT 'SP' CHECK (state ~ '^[A-Z]{2}$'),
  -- Endereço informado no onboarding (`OnboardingInput.addressLabel`).
  address_label       text
                        CHECK (address_label IS NULL OR char_length(btrim(address_label)) <= 120),
  avatar_url          text,
  -- A localização é OPCIONAL: quem não informou endereço fica sem coordenada.
  -- O contrato exige `lat`/`lng` numéricos, então a API serializa NULL como 0
  -- e EXCLUI esses membros dos resultados de mapa/diretório (`lat IS NOT NULL`).
  lat                 double precision
                        CHECK (lat IS NULL OR lat BETWEEN -90 AND 90),
  lng                 double precision
                        CHECK (lng IS NULL OR lng BETWEEN -180 AND 180),
  map_precision       text NOT NULL DEFAULT 'district'
                        CHECK (map_precision IN ('exact', 'approx', 'district')),
  engagement_points   integer NOT NULL DEFAULT 0 CHECK (engagement_points >= 0),
  bio                 text CHECK (bio IS NULL OR char_length(bio) <= 280),
  contact             text,
  -- `joined_at` é a data de entrada na campanha (usada em
  -- `AdminMetrics.memberGrowth`); `created_at` é quando a linha foi criada.
  joined_at           timestamptz NOT NULL DEFAULT now(),
  onboarding_completed boolean NOT NULL DEFAULT false,
  -- Consentimento explícito do cadastro (`RegisterInput.consent`, LGPD).
  consent_given_at    timestamptz,
  consent_version     text,
  -- Autenticação (sprint B2/B3). `password_hash` é o hash (argon2/bcrypt/scrypt);
  -- a senha em claro nunca é gravada.
  password_hash       text,
  email_verified_at   timestamptz,
  deleted_at          timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  -- Coordenada e longitude sempre juntas: ou as duas existem, ou nenhuma.
  CHECK ((lat IS NULL) = (lng IS NULL))
);

DROP TRIGGER IF EXISTS members_set_updated_at ON members;
CREATE TRIGGER members_set_updated_at
  BEFORE UPDATE ON members
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE members IS
  'Militantes. LGPD: lat/lng só podem ser expostos conforme map_precision (exact|approx|district); a mascaragem é aplicada no servidor antes de responder. lat/lng podem ser NULL (sem localização) e o mapa/diretório excluem esses membros. email é sempre gravado em minúsculas e, na anonimização, vira deleted+<id>@anon.invalid.';

-- ---------------------------------------------------------------------------
-- notification_preferences — preferências de notificação (1:1 com o titular)
-- ---------------------------------------------------------------------------
-- OLGPD permite desligar o push; a preferência é opt-in e default desligado.
CREATE TABLE IF NOT EXISTS notification_preferences (
  member_id      text PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  push_enabled   boolean NOT NULL DEFAULT false,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS notification_preferences_set_updated_at ON notification_preferences;
CREATE TRIGGER notification_preferences_set_updated_at
  BEFORE UPDATE ON notification_preferences
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- password_reset_tokens — tokens de recuperação de senha
-- ---------------------------------------------------------------------------
-- O token em claro é enviado por e-mail e nunca gravado: o banco guarda só
-- o `token_hash` (SHA-256 do token). `used_at` marca o uso único.
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id          text PRIMARY KEY,
  member_id   text NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  token_hash  text NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);

-- ---------------------------------------------------------------------------
-- email_verification_tokens — tokens de confirmação de e-mail
-- ---------------------------------------------------------------------------
-- Mesma política do reset de senha: apenas hash, uso único e expiração.
CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id          text PRIMARY KEY,
  member_id   text NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  token_hash  text NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);

-- ---------------------------------------------------------------------------
-- login_attempts — trilha de tentativas de login (rate limit / brute force)
-- ---------------------------------------------------------------------------
-- Regra do produto (P1-07): MAX_LOGIN_ATTEMPTS = 5 falhas em
-- MAX_LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000 bloqueiam a conta.
-- O backend consulta as falhas (`success = false`) do e-mail na janela e
-- responde 429 quando o limite é atingido. `success = true` registra a
-- entrada bem-sucedida (o mock apagava o contador).
CREATE TABLE IF NOT EXISTS login_attempts (
  id          text PRIMARY KEY,
  email       text NOT NULL
                CHECK (email = lower(btrim(email)) AND char_length(btrim(email)) >= 3),
  ip          inet,
  success     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- refresh_sessions — sessões com refresh token rotativo (cookie httpOnly)
-- ---------------------------------------------------------------------------
-- O refresh token chega em cookie `httpOnly`/`Secure`; o banco guarda apenas
-- o `token_hash` (SHA-256 em hexadecimal). Na rotação, a sessão antiga recebe
-- `revoked_at` e uma nova linha é criada (rotação com detecção de reuso).
--
-- `family_id` identifica a cadeia de rotação: ao detectar o reuso de um token
-- já revogado, TODA a família é revogada. `replaced_by_id` liga a sessão antiga
-- à sessão que a substituiu.
CREATE TABLE IF NOT EXISTS refresh_sessions (
  id           text PRIMARY KEY,
  member_id    text NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  family_id    text NOT NULL,
  replaced_by_id text REFERENCES refresh_sessions(id) ON DELETE SET NULL,
  token_hash   text NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  last_used_at timestamptz,
  user_agent   text,
  ip           inet,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at)
);

-- ============================================================================
-- Feed: publicações, imagens, curtidas e comentários
-- ============================================================================

-- ---------------------------------------------------------------------------
-- posts — publicações do feed
-- ---------------------------------------------------------------------------
-- `status` implementa a moderação: conteúdo removido permanece no banco
-- (para trilha de moderação) e some do feed. `likes_count` e
-- `reports_count` são contadores desnormalizados, mantidos na MESMA
-- transação que altera `post_likes`/`content_reports` (evita N+1 no feed).
--
-- O conteúdo publicado é ANONIMIZADO, não apagado (ver `DELETE /members/me`):
-- `author_id` vira NULL na exclusão do titular e `author_id_snapshot`
-- preserva o id exibido no feed (o contrato exige `authorId` sempre presente).
CREATE TABLE IF NOT EXISTS posts (
  id            text PRIMARY KEY,
  author_id     text REFERENCES members(id) ON DELETE SET NULL,
  author_id_snapshot text NOT NULL,
  content       text NOT NULL DEFAULT '' CHECK (char_length(content) <= 1000),
  status        text NOT NULL DEFAULT 'published'
                  CHECK (status IN ('published', 'removed')),
  likes_count   integer NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  reports_count integer NOT NULL DEFAULT 0 CHECK (reports_count >= 0),
  edited_at     timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (updated_at >= created_at)
);

DROP TRIGGER IF EXISTS posts_set_updated_at ON posts;
CREATE TRIGGER posts_set_updated_at
  BEFORE UPDATE ON posts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- post_images — fotos da publicação (normaliza `Post.imageUrls`)
-- ---------------------------------------------------------------------------
-- O contrato OpenAPI limita a 4 imagens por publicação; `position` guarda a
-- ordem de exibição (0..3) e a PK composta evita duplicidade de posição.
CREATE TABLE IF NOT EXISTS post_images (
  post_id     text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  url         text NOT NULL,
  position    integer NOT NULL CHECK (position BETWEEN 0 AND 3),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, position),
  UNIQUE (post_id, url)
);

-- ---------------------------------------------------------------------------
-- post_likes — curtidas (relacionamento N:N materializado)
-- ---------------------------------------------------------------------------
-- PK composta garante uma curtida por membro por publicação e faz o
-- "toggle like" ser um INSERT/DELETE sem verificação extra.
CREATE TABLE IF NOT EXISTS post_likes (
  post_id     text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  member_id   text NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, member_id)
);

-- ---------------------------------------------------------------------------
-- post_comments — comentários da publicação
-- ---------------------------------------------------------------------------
-- Mesma política de `posts`: o comentário é anonimizado (não apagado) quando o
-- autor é excluído, e `author_id_snapshot` preserva o id exibido.
CREATE TABLE IF NOT EXISTS post_comments (
  id          text PRIMARY KEY,
  post_id     text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id   text REFERENCES members(id) ON DELETE SET NULL,
  author_id_snapshot text NOT NULL,
  content     text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 500),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- Eventos, RSVP e lista de inscritos
-- ============================================================================

-- ---------------------------------------------------------------------------
-- events — eventos da campanha
-- ---------------------------------------------------------------------------
-- Atomicidade do RSVP (sem overbooking):
--   A checagem de capacidade (`events.capacity` vs. a contagem de RSVP
--   confirmadas do evento — `rsvps` com `status = 'confirmed'` mais os
--   `public_rsvps` do mesmo evento) será feita dentro de uma TRANSAÇÃO,
--   depois de bloquear a linha do evento com:
--       SELECT ... FROM events WHERE id = $1 FOR UPDATE;
--   O lock serializa as confirmações concorrentes: duas requisições não
--   leem a mesma contagem e, portanto, não ultrapassam `capacity`.
--   A gravação/cancelamento do RSVP (`rsvps.status`) acontece na mesma
--   transação do lock, e o evento só é liberado para gravação quando a
--   checagem passa.
--   O `rsvpCount` exposto no contrato é calculado como
--   `base_rsvp_count` + RSVP confirmados + RSVPs públicos do evento.
--   `base_rsvp_count` carrega a contagem herdada da base de demonstração
--   (mock); em produção começa em 0.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS events (
  id              text PRIMARY KEY,
  title           text NOT NULL CHECK (char_length(btrim(title)) >= 3),
  description     text NOT NULL DEFAULT '',
  address         text NOT NULL DEFAULT '',
  city            text NOT NULL DEFAULT '',
  state           text NOT NULL DEFAULT 'SP' CHECK (state ~ '^[A-Z]{2}$'),
  lat             double precision NOT NULL DEFAULT 0 CHECK (lat BETWEEN -90 AND 90),
  lng             double precision NOT NULL DEFAULT 0 CHECK (lng BETWEEN -180 AND 180),
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz,
  capacity        integer NOT NULL CHECK (capacity >= 1),
  base_rsvp_count integer NOT NULL DEFAULT 0 CHECK (base_rsvp_count >= 0),
  public_token    text NOT NULL UNIQUE CHECK (char_length(public_token) >= 8),
  check_in_code   text NOT NULL UNIQUE CHECK (char_length(check_in_code) >= 4),
  organizer_id    text REFERENCES members(id) ON DELETE SET NULL,
  category        text NOT NULL DEFAULT 'outro'
                    CHECK (category IN ('assembleia', 'panfletagem', 'formacao', 'ato', 'outro')),
  image_url       text,
  timezone        text NOT NULL DEFAULT 'America/Sao_Paulo',
  -- Recorrência (`EventRecurrence`): { "frequency": "weekly|biweekly|monthly",
  -- "until": "<ISO-8601>" }. Mantida em jsonb por simplicidade do contrato, mas
  -- com `frequency` validado contra os valores do contrato.
  -- `jsonb_exists()` é usado em vez do operador `?` para não depender do
  -- placeholder de parâmetros de algum cliente SQL.
  recurrence      jsonb CHECK (
                    recurrence IS NULL
                    OR (
                      jsonb_typeof(recurrence) = 'object'
                      AND jsonb_exists(recurrence, 'frequency')
                      AND recurrence->>'frequency' IN ('weekly', 'biweekly', 'monthly')
                    )
                  ),
  status          text NOT NULL DEFAULT 'scheduled'
                    CHECK (status IN ('scheduled', 'cancelled')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at >= starts_at),
  CHECK (updated_at >= created_at)
);

DROP TRIGGER IF EXISTS events_set_updated_at ON events;
CREATE TRIGGER events_set_updated_at
  BEFORE UPDATE ON events
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE events IS
  'Eventos. Atomicidade do RSVP: a checagem de capacidade (events.capacity vs. contagem de rsvps confirmadas e public_rsvps) é feita dentro de uma transação, após SELECT ... FROM events WHERE id = $1 FOR UPDATE, o que serializa as confirmações concorrentes e impede overbooking. events.public_token e events.check_in_code são únicos.';

-- ---------------------------------------------------------------------------
-- rsvps — inscrição de militante em evento (1 inscrição por(evento, membro))
-- ---------------------------------------------------------------------------
-- Atomicidade do RSVP (sem overbooking):
--   A checagem de capacidade (`events.capacity` vs. a contagem de `rsvps`
--   confirmadas) é executada na MESMA transação que grava esta linha,
--   depois de `SELECT ... FROM events WHERE id = $1 FOR UPDATE`. Com o lock
--   na linha do evento, confirmações simultâneas não podem ultrapassar a
--   capacidade; a linha de `rsvps` só é gravada quando a checagem passa.
--   Cancelar é `status = 'cancelled'` + `cancelled_at` (a linha permanece
--   para preservar o histórico de participação e o registro de check-in).
--   A restrição UNIQUE (event_id, member_id) impede inscrição duplicada do
--   mesmo militante: reconfirmar atualiza a linha existente.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rsvps (
  id            text PRIMARY KEY,
  event_id      text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  member_id     text NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'confirmed'
                  CHECK (status IN ('confirmed', 'cancelled')),
  cancelled_at  timestamptz,
  checked_in_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, member_id),
  -- Coerência de estado: cancelamento e check-in não convivem.
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
  CHECK (checked_in_at IS NULL OR status = 'confirmed')
);

DROP TRIGGER IF EXISTS rsvps_set_updated_at ON rsvps;
CREATE TRIGGER rsvps_set_updated_at
  BEFORE UPDATE ON rsvps
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE rsvps IS
  'Inscrições de militantes. Atomicidade do RSVP: a checagem de capacidade (events.capacity vs. contagem de rsvps confirmadas) é feita na mesma transação que grava a linha, depois de SELECT ... FROM events WHERE id = $1 FOR UPDATE — o lock na linha do evento impede overbooking. UNIQUE (event_id, member_id) impede inscrição duplicada.';

-- ---------------------------------------------------------------------------
-- public_rsvps — inscrição pública (link compartilhável, sem conta)
-- ---------------------------------------------------------------------------
-- Regras do contrato e da LGPD:
--   * E-mail único por evento: garantido pelo índice/constraint UNIQUE
--     (event_id, email) abaixo — o mesmo e-mail não pode se inscrever duas
--     vezes no mesmo evento.
--   * `consent_given_at` + `consent_version` registram o consentimento
--     explícito (LGPD). A versão vigente é `2026-11-01`
--     (PUBLIC_RSVP_CONSENT_VERSION nos mocks).
--   * O e-mail é gravado em minúsculas (CHECK) para que a unicidade valha
--     independentemente de caixa.
--   * LGPD: quem se inscreve sem conta também tem direito de eliminação. A
--     linha é anonimizada (`deleted_at`) em vez de apagada, para preservar a
--     contagem histórica de inscritos do evento. O UNIQUE (event_id, email)
--     passa a ser PARCIAL (`WHERE deleted_at IS NULL`), allowing a mesma
--     pessoa a se reinscrever depois de anonimizada.
CREATE TABLE IF NOT EXISTS public_rsvps (
  id              text PRIMARY KEY,
  event_id        text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name            text NOT NULL CHECK (char_length(btrim(name)) >= 3),
  email           text NOT NULL
                    CHECK (email = lower(btrim(email)) AND position('@' in email) > 1),
  phone           text,
  consent_given_at timestamptz NOT NULL DEFAULT now(),
  consent_version text NOT NULL DEFAULT '2026-11-01',
  deleted_at      timestamptz,
  anonymized_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS public_rsvps_event_id_email_idx
  ON public_rsvps (event_id, email) WHERE deleted_at IS NULL;

COMMENT ON TABLE public_rsvps IS
  'Inscrições públicas (link sem conta). O índice UNIQUE parcial (event_id, email) WHERE deleted_at IS NULL garante a unicidade do e-mail por evento entre as inscrições ativas. LGPD: consent_given_at e consent_version registram o consentimento explícito (versão vigente 2026-11-01); a eliminação de dados anonimiza a linha (deleted_at/anonymized_at).';

-- ============================================================================
-- Engajamento, moderação e auditoria
-- ============================================================================

-- ---------------------------------------------------------------------------
-- engagement_events — histórico de engajamento (fonte dos pontos)
-- ---------------------------------------------------------------------------
-- Pontuação (src/core/services/engagementCalculator.ts):
--   check-in +10 | rsvp +5 | post +3 | interaction +1 | no-show -5
--   Teto diário de interações: +10 pontos por dia.
-- `members.engagement_points` é o total materializado, atualizado pelo
-- servidor na mesma transação do evento de engajamento.
CREATE TABLE IF NOT EXISTS engagement_events (
  id           text PRIMARY KEY,
  member_id    text NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  type         text NOT NULL
                 CHECK (type IN ('check-in', 'rsvp', 'post', 'interaction', 'no-show')),
  occurred_at  timestamptz NOT NULL DEFAULT now(),
  quantity     integer NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  -- Referência polimórfica ao objeto que originou o ponto (post, rsvp,
  -- evento...). Não há FK: a integridade é validada na aplicação.
  reference_id text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- content_reports — denúncias de conteúdo (post ou comentário)
-- ---------------------------------------------------------------------------
-- `target_type` + `target_id` é polimórfico (o mesmo vale no front), por
-- isso não há FK para o alvo: a integridade é validada na aplicação.
-- O denunciante também é anonimizado em vez de apagado: `reporter_id` vira
-- NULL e `reporter_id_snapshot` preserva o id exigido pelo contrato.
CREATE TABLE IF NOT EXISTS content_reports (
  id           text PRIMARY KEY,
  target_type  text NOT NULL CHECK (target_type IN ('post', 'comment')),
  target_id    text NOT NULL,
  reporter_id  text REFERENCES members(id) ON DELETE SET NULL,
  reporter_id_snapshot text NOT NULL,
  reason       text NOT NULL
                 CHECK (reason IN ('spam', 'violence', 'misinformation', 'privacy', 'other')),
  details      text CHECK (details IS NULL OR char_length(details) <= 500),
  status       text NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open', 'resolved', 'dismissed')),
  resolved_at  timestamptz,
  resolved_by  text REFERENCES members(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- audit_log — trilha de auditoria das ações administrativas
-- ---------------------------------------------------------------------------
-- Histórico: não pode sumir quando o membro é removido, por isso
-- `actor_id` usa ON DELETE SET NULL e `actor_name` guarda a cópia do nome
-- no momento da ação. O contrato exige `actorId` sempre presente, então
-- `actor_id_snapshot` preserva o id do autor no momento da ação.
-- `details` é TEXTO no contrato (`AuditEntry.details: string`), não jsonb.
CREATE TABLE IF NOT EXISTS audit_log (
  id          text PRIMARY KEY,
  actor_id    text REFERENCES members(id) ON DELETE SET NULL,
  actor_id_snapshot text NOT NULL,
  actor_name  text NOT NULL DEFAULT 'Sistema',
  action      text NOT NULL,
  target_type text NOT NULL,
  target_id   text NOT NULL,
  details     text,
  -- Contexto da requisição (rastreabilidade de ação sensível).
  ip          inet,
  user_agent  text,
  request_id  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- Mídia e push
-- ============================================================================

-- ---------------------------------------------------------------------------
-- media — arquivos enviados por `POST /media` (fotos do feed e avatares)
-- ---------------------------------------------------------------------------
-- A mídia é dado pessoal do titular: ao excluir a conta ela é removida
-- junto (ON DELETE CASCADE). O `url` é a referência pública devolvida pela
-- API e usada por `posts.imageUrls`/`post_images.url` e `members.avatar_url`.
CREATE TABLE IF NOT EXISTS media (
  id           text PRIMARY KEY,
  member_id    text REFERENCES members(id) ON DELETE CASCADE,
  file_name    text NOT NULL,
  content_type text NOT NULL,
  url          text NOT NULL UNIQUE,
  size_bytes   integer CHECK (size_bytes IS NULL OR size_bytes >= 0),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- push_subscriptions — assinaturas de Web Push (PWA)
-- ---------------------------------------------------------------------------
-- `endpoint` é a URL do push service (identifica a assinatura) e `p256dh` /
-- `auth` são as chaves enviadas pelo navegador (contrato PushSubscriptionInput).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id           text PRIMARY KEY,
  member_id    text NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  endpoint     text NOT NULL UNIQUE,
  p256dh       text,
  auth         text,
  user_agent   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

-- ============================================================================
-- Índices — padrões de consulta do app
-- ============================================================================

-- Feed: ordenação por data (mais recente primeiro) e filtro de moderação.
CREATE INDEX IF NOT EXISTS posts_created_at_idx ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS posts_status_created_at_idx ON posts (status, created_at DESC);
-- Publicações por autor (perfil e painel admin "postsByAuthor").
CREATE INDEX IF NOT EXISTS posts_author_id_idx ON posts (author_id, created_at DESC);

-- Imagens e curtidas do post; curtidas do membro ("curtiu" no feed).
-- Obs.: a PK `(post_id, position)` de `post_images` já cobre o índice por post.
CREATE INDEX IF NOT EXISTS post_likes_member_id_idx ON post_likes (member_id);

-- Comentários do post em ordem cronológica.
CREATE INDEX IF NOT EXISTS post_comments_post_id_idx ON post_comments (post_id, created_at);

-- Diretório de militantes: filtro por cidade/UF e listagem alfabética.
-- O índice é PARCIAL: contas anonimizadas (`deleted_at`) ficam fora.
CREATE INDEX IF NOT EXISTS members_city_state_idx
  ON members (city, state) WHERE deleted_at IS NULL;
-- Facetas de cidade do diretório (case-insensitive).
CREATE INDEX IF NOT EXISTS members_lower_city_state_idx
  ON members (lower(city), state) WHERE deleted_at IS NULL;
-- Mapa: varredura espacial por latitude/longitude (somente quem tem coordenada).
CREATE INDEX IF NOT EXISTS members_lat_lng_idx
  ON members (lat, lng) WHERE lat IS NOT NULL AND deleted_at IS NULL;
-- Filtro por papel (diretório, mapa e painel admin).
CREATE INDEX IF NOT EXISTS members_role_idx ON members (role) WHERE deleted_at IS NULL;

-- Eventos: listagem por data e por cidade (período + filtro de cidade).
CREATE INDEX IF NOT EXISTS events_starts_at_idx ON events (starts_at DESC);
CREATE INDEX IF NOT EXISTS events_city_starts_at_idx ON events (city, starts_at DESC);
-- Eventos agendados (a listagem pública só mostra esses).
CREATE INDEX IF NOT EXISTS events_scheduled_starts_at_idx
  ON events (starts_at DESC) WHERE status = 'scheduled';

-- RSVP: contagem de confirmados por evento (checagem de capacidade) e
-- histórico do militante.
CREATE INDEX IF NOT EXISTS rsvps_event_id_status_idx ON rsvps (event_id, status);
-- Índice parcial da checagem de capacidade (menor que o composto acima).
CREATE INDEX IF NOT EXISTS rsvps_event_id_confirmed_idx
  ON rsvps (event_id) WHERE status = 'confirmed';
CREATE INDEX IF NOT EXISTS rsvps_member_id_idx ON rsvps (member_id);

-- RSVPs públicos do evento (lista de inscritos).
-- Obs.: o índice UNIQUE parcial (event_id, email) já cobre esse padrão; este
-- índice é explícito para manter o padrão de acesso documentado no mesmo lugar.
CREATE INDEX IF NOT EXISTS public_rsvps_event_id_idx ON public_rsvps (event_id);

-- Engajamento: histórico do membro (mais recente primeiro) e recorte por tipo.
CREATE INDEX IF NOT EXISTS engagement_events_member_id_occurred_at_idx
  ON engagement_events (member_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS engagement_events_type_idx ON engagement_events (type);

-- Moderação: fila de denúncias abertas (mais recentes primeiro) e histórico
-- das denúncias de um mesmo alvo (post ou comentário).
CREATE INDEX IF NOT EXISTS content_reports_status_created_at_idx
  ON content_reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS content_reports_target_idx ON content_reports (target_type, target_id);
CREATE INDEX IF NOT EXISTS content_reports_reporter_id_idx ON content_reports (reporter_id);

-- Auditoria: listagem cronológica e filtro por autor.
CREATE INDEX IF NOT EXISTS audit_log_created_at_idx ON audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_actor_id_idx ON audit_log (actor_id);

-- Autenticação: busca do token pelo hash (índice único) e sessões do membro.
-- Obs.: `refresh_sessions_token_hash_idx` é UNIQUE — garante unicidade e
-- atende ao padrão de busca por hash do token de refresh.
CREATE UNIQUE INDEX IF NOT EXISTS password_reset_tokens_token_hash_idx
  ON password_reset_tokens (token_hash);
CREATE INDEX IF NOT EXISTS password_reset_tokens_member_id_idx
  ON password_reset_tokens (member_id);

CREATE UNIQUE INDEX IF NOT EXISTS email_verification_tokens_token_hash_idx
  ON email_verification_tokens (token_hash);
CREATE INDEX IF NOT EXISTS email_verification_tokens_member_id_idx
  ON email_verification_tokens (member_id);

CREATE UNIQUE INDEX IF NOT EXISTS refresh_sessions_token_hash_idx
  ON refresh_sessions (token_hash);
CREATE INDEX IF NOT EXISTS refresh_sessions_member_id_idx ON refresh_sessions (member_id);
-- Revogação em cascata da família de rotação (detecção de reuso).
CREATE INDEX IF NOT EXISTS refresh_sessions_family_id_idx ON refresh_sessions (family_id);
-- Limpeza periódica das sessões expiradas (retenção).
CREATE INDEX IF NOT EXISTS refresh_sessions_expires_at_idx ON refresh_sessions (expires_at);

-- Rate limit de login: falhas por e-mail na janela de 15 minutos.
CREATE INDEX IF NOT EXISTS login_attempts_email_created_at_idx
  ON login_attempts (email, created_at DESC);
CREATE INDEX IF NOT EXISTS login_attempts_ip_idx ON login_attempts (ip);
-- Limpeza periódica das tentativas antigas (retenção).
CREATE INDEX IF NOT EXISTS login_attempts_created_at_idx ON login_attempts (created_at);

-- Limpeza periódica dos tokens expirados (retenção).
CREATE INDEX IF NOT EXISTS password_reset_tokens_expires_at_idx
  ON password_reset_tokens (expires_at);
CREATE INDEX IF NOT EXISTS email_verification_tokens_expires_at_idx
  ON email_verification_tokens (expires_at);

-- Mídia do membro e assinaturas de push do usuário.
CREATE INDEX IF NOT EXISTS media_member_id_idx ON media (member_id);
CREATE INDEX IF NOT EXISTS push_subscriptions_member_id_idx ON push_subscriptions (member_id);

-- ============================================================================
-- Rollback (ordem inversa de criação)
-- ---------------------------------------------------------------------------
-- Para desfazer esta migração, execute o bloco abaixo em uma transação.
-- As tabelas dependentes caem primeiro para respeitar as FKs.
--
--   BEGIN;
--   DROP TABLE IF EXISTS media;
--   DROP TABLE IF EXISTS push_subscriptions;
--   DROP TABLE IF EXISTS refresh_sessions;
--   DROP TABLE IF EXISTS login_attempts;
--   DROP TABLE IF EXISTS email_verification_tokens;
--   DROP TABLE IF EXISTS password_reset_tokens;
--   DROP TABLE IF EXISTS notification_preferences;
--   DROP TABLE IF EXISTS audit_log;
--   DROP TABLE IF EXISTS content_reports;
--   DROP TABLE IF EXISTS engagement_events;
--   DROP TABLE IF EXISTS public_rsvps;
--   DROP TABLE IF EXISTS rsvps;
--   DROP TABLE IF EXISTS events;
--   DROP TABLE IF EXISTS post_comments;
--   DROP TABLE IF EXISTS post_likes;
--   DROP TABLE IF EXISTS post_images;
--   DROP TABLE IF EXISTS posts;
--   DROP TABLE IF EXISTS members;
--   DROP FUNCTION IF EXISTS set_updated_at();
--   -- Remove o registro da versão: sem isso, um re-apply seria considerado
--   -- "já aplicado" pelo runner e o banco ficaria sem as tabelas.
--   DELETE FROM schema_migrations WHERE version = '001_init';
--   -- `schema_migrations` é mantida por padrão: o runner decide se remove o
--   -- registro da versão (comportamento padrão: manter para histórico).
--   -- DROP TABLE IF EXISTS schema_migrations;
--   COMMIT;
-- ============================================================================
