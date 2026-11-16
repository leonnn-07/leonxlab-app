export function createSupabaseSessionLease({ client, sessionId, lockedBy, ttlSeconds = 30 }) {
  if (!client || !sessionId || !lockedBy) {
    throw new Error('Supabase session lease requires a client, session id, and owner id.');
  }
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 120) {
    throw new Error('Session lease TTL must be between 1 and 120 seconds.');
  }

  return {
    async acquireOrRenew() {
      const { data, error } = await client.rpc('wa_acquire_or_renew_lock', {
        p_session_id: sessionId,
        p_locked_by: lockedBy,
        p_ttl_seconds: ttlSeconds,
      });
      if (error) {
        throw new Error(`[bot] Supabase session lease acquire/renew failed: ${error.code || 'unknown error'}`);
      }
      return data === true;
    },
    async release() {
      const { data, error } = await client.rpc('wa_release_lock', {
        p_session_id: sessionId,
        p_locked_by: lockedBy,
      });
      if (error) {
        throw new Error(`[bot] Supabase session lease release failed: ${error.code || 'unknown error'}`);
      }
      return data === true;
    },
  };
}

export function createLocalSessionLease() {
  return {
    async acquireOrRenew() {
      return true;
    },
    async release() {
      return true;
    },
  };
}
