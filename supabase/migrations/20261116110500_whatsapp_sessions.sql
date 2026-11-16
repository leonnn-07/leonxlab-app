CREATE TABLE IF NOT EXISTS public.whatsapp_sessions (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS whatsapp_sessions_session_id_idx
  ON public.whatsapp_sessions (session_id);

ALTER TABLE public.whatsapp_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_sessions FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.whatsapp_sessions TO service_role;
