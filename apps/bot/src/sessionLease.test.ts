import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JS module without type declarations
import { createSupabaseSessionLease } from './sessionLease.js';

describe('Supabase WhatsApp session lease', () => {
  it('uses atomic acquire/renew and owner-scoped release RPCs', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    const lease = createSupabaseSessionLease({
      client: { rpc },
      sessionId: 'owner',
      lockedBy: 'dyno:instance',
    });

    await expect(lease.acquireOrRenew()).resolves.toBe(true);
    await expect(lease.release()).resolves.toBe(true);
    expect(rpc).toHaveBeenNthCalledWith(1, 'wa_acquire_or_renew_lock', {
      p_session_id: 'owner',
      p_locked_by: 'dyno:instance',
      p_ttl_seconds: 30,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, 'wa_release_lock', {
      p_session_id: 'owner',
      p_locked_by: 'dyno:instance',
    });
  });

  it('reports an occupied lease without treating it as an error', async () => {
    const lease = createSupabaseSessionLease({
      client: { rpc: vi.fn().mockResolvedValue({ data: false, error: null }) },
      sessionId: 'owner',
      lockedBy: 'dyno:instance',
    });

    await expect(lease.acquireOrRenew()).resolves.toBe(false);
  });

  it('surfaces RPC failure without including request data', async () => {
    const lease = createSupabaseSessionLease({
      client: { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202' } }) },
      sessionId: 'owner',
      lockedBy: 'dyno:instance',
    });

    await expect(lease.acquireOrRenew()).rejects.toThrow('PGRST202');
  });
});
