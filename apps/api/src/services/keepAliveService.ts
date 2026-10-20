import { getDb } from '@database/connection';
import { config } from '../config.js';

/**
 * Supabase pauses free projects after a period without activity. Once a day (and whenever the
 * public keep-alive endpoint is hit by the GitHub Actions schedule) we touch both the database
 * and the Supabase REST gateway, and record the result.
 */

let timer: NodeJS.Timeout | null = null;
let lastRun: { at: string; database: boolean; rest: boolean | null; error?: string } | null = null;

export async function runKeepAlive(reason: string) {
  const at = new Date().toISOString();
  let database = false;
  let rest: boolean | null = null;
  let error: string | undefined;
  try {
    const db = getDb();
    await db.get('SELECT 1 AS ok');
    await db.run(
      'INSERT INTO system_heartbeats (id, lastAt, detail) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET lastAt = excluded.lastAt, detail = excluded.detail',
      ['supabase-keepalive', at, JSON.stringify({ reason })],
    );
    database = true;
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  if (config.supabaseUrl) {
    try {
      const key = config.supabaseServiceRoleKey || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
      const response = await fetch(`${config.supabaseUrl}/rest/v1/`, {
        headers: key ? { apikey: key, Authorization: `Bearer ${key}` } : {},
        signal: AbortSignal.timeout(15_000),
      });
      rest = response.status < 500;
    } catch (err) {
      rest = false;
      error = error || (err instanceof Error ? err.message : String(err));
    }
  }
  lastRun = { at, database, rest, ...(error ? { error } : {}) };
  console.log(`[keepalive] ${reason}: database=${database} rest=${rest}${error ? ` error=${error}` : ''}`);
  return lastRun;
}

export function startKeepAlive() {
  if (timer) return;
  timer = setInterval(() => void runKeepAlive('daily-timer'), config.keepAliveIntervalMs);
  timer.unref();
  // First ping shortly after boot so a fresh deploy also counts as activity.
  setTimeout(() => void runKeepAlive('startup'), 30_000).unref();
}

export function getKeepAliveStatus() {
  return lastRun;
}
