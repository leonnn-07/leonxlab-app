CREATE TABLE IF NOT EXISTS public.wa_lock (
  session_id TEXT PRIMARY KEY,
  locked_by TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE public.wa_lock ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wa_lock FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wa_lock TO service_role;

CREATE OR REPLACE FUNCTION public.wa_acquire_or_renew_lock(
  p_session_id TEXT,
  p_locked_by TEXT,
  p_ttl_seconds INTEGER DEFAULT 30
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  acquired BOOLEAN := FALSE;
BEGIN
  IF p_session_id IS NULL OR p_session_id = '' OR p_locked_by IS NULL OR p_locked_by = '' THEN
    RAISE EXCEPTION 'session_id and locked_by are required';
  END IF;
  IF p_ttl_seconds < 1 OR p_ttl_seconds > 120 THEN
    RAISE EXCEPTION 'ttl_seconds must be between 1 and 120';
  END IF;

  INSERT INTO public.wa_lock AS current_lock (session_id, locked_by, expires_at)
  VALUES (p_session_id, p_locked_by, NOW() + make_interval(secs => p_ttl_seconds))
  ON CONFLICT (session_id) DO UPDATE
    SET locked_by = EXCLUDED.locked_by,
        expires_at = EXCLUDED.expires_at
    WHERE current_lock.expires_at <= NOW()
       OR current_lock.locked_by = EXCLUDED.locked_by
  RETURNING TRUE INTO acquired;

  RETURN COALESCE(acquired, FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.wa_release_lock(
  p_session_id TEXT,
  p_locked_by TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  released_count INTEGER;
BEGIN
  DELETE FROM public.wa_lock
  WHERE session_id = p_session_id
    AND locked_by = p_locked_by;
  GET DIAGNOSTICS released_count = ROW_COUNT;
  RETURN released_count > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.wa_acquire_or_renew_lock(TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wa_release_lock(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wa_acquire_or_renew_lock(TEXT, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.wa_release_lock(TEXT, TEXT) TO service_role;
