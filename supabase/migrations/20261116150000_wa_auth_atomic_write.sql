CREATE OR REPLACE FUNCTION public.wa_write_session_batch(
  p_session_id TEXT,
  p_upserts JSONB,
  p_delete_ids TEXT[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  invalid_row BOOLEAN;
BEGIN
  IF p_session_id IS NULL OR p_session_id = '' THEN
    RAISE EXCEPTION 'session_id is required';
  END IF;
  IF p_upserts IS NULL OR jsonb_typeof(p_upserts) <> 'array' THEN
    RAISE EXCEPTION 'upserts must be a JSON array';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_upserts) AS row_data(id TEXT, session_id TEXT)
    WHERE row_data.session_id <> p_session_id
       OR row_data.id NOT LIKE p_session_id || ':%'
  ) INTO invalid_row;
  IF invalid_row THEN
    RAISE EXCEPTION 'upsert row is outside the requested session';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(COALESCE(p_delete_ids, ARRAY[]::TEXT[])) AS delete_id
    WHERE delete_id NOT LIKE p_session_id || ':%'
  ) THEN
    RAISE EXCEPTION 'delete id is outside the requested session';
  END IF;

  INSERT INTO public.whatsapp_sessions (id, session_id, data, updated_at)
  SELECT row_data.id, row_data.session_id, row_data.data, row_data.updated_at
  FROM jsonb_to_recordset(p_upserts) AS row_data(
    id TEXT,
    session_id TEXT,
    data JSONB,
    updated_at TIMESTAMPTZ
  )
  ON CONFLICT (id) DO UPDATE
    SET session_id = EXCLUDED.session_id,
        data = EXCLUDED.data,
        updated_at = EXCLUDED.updated_at;

  DELETE FROM public.whatsapp_sessions
  WHERE session_id = p_session_id
    AND id = ANY(COALESCE(p_delete_ids, ARRAY[]::TEXT[]));
END;
$$;

CREATE OR REPLACE FUNCTION public.wa_clear_session_auth(p_session_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_session_id IS NULL OR p_session_id = '' THEN
    RAISE EXCEPTION 'session_id is required';
  END IF;

  DELETE FROM public.whatsapp_sessions
  WHERE session_id = p_session_id
    AND id <> (p_session_id || ':tickets');

  IF to_regclass('public.wa_auth') IS NOT NULL THEN
    EXECUTE 'DELETE FROM public.wa_auth WHERE substr(key, 1, length($1)) = $1'
      USING p_session_id || ':';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.wa_write_session_batch(TEXT, JSONB, TEXT[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wa_clear_session_auth(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wa_write_session_batch(TEXT, JSONB, TEXT[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.wa_clear_session_auth(TEXT) TO service_role;
