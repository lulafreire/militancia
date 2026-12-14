-- ---------------------------------------------------------------------------
-- 006 — redes sociais do militante (Trilha F1)
-- ---------------------------------------------------------------------------
-- Perfis sociais públicos (Instagram, Facebook, X e LinkedIn) informados pelo
-- militante no perfil. A URL é validada pela API (https + domínio da rede) e
-- exibida como ícone clicável no perfil. Colunas separadas (e não uma tabela)
-- porque o conjunto é fixo e os ícones são específicos no front.
ALTER TABLE members
  ADD COLUMN instagram_url text,
  ADD COLUMN facebook_url text,
  ADD COLUMN x_url text,
  ADD COLUMN linkedin_url text;
