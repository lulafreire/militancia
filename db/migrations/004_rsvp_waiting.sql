-- ---------------------------------------------------------------------------
-- 004 — rsvps: fila de espera (C2.3)
-- ---------------------------------------------------------------------------
-- `POST /events/:eventId/rsvps` com evento lotado não rejeita mais: o membro
-- entra na fila de espera (`status = 'waiting'`, FIFO por `created_at`).
-- Quando um confirmado cancela, o primeiro da fila é promovido na mesma
-- transação (lock da linha do evento) e recebe o e-mail de confirmação.
ALTER TABLE rsvps DROP CONSTRAINT rsvps_status_check;
ALTER TABLE rsvps
  ADD CONSTRAINT rsvps_status_check
  CHECK (status IN ('confirmed', 'cancelled', 'waiting'));
