import fs from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';
import { createWriteQueue } from './writeQueue.js';

/**
 * Persistent storage for the WhatsApp session (Baileys creds + signal keys) and the ticket store.
 *
 * Production keeps everything in Supabase (table whatsapp_sessions) so pairing survives Heroku
 * deploys and daily dyno restarts. Development can use the local session folder.
 *
 * Both backends are a small key/value store holding JSON strings:
 *   getMany(keys) -> Map<key, string>, setMany([[key, string | null]]) (null deletes),
 *   clearAuth() removes the session but keeps the ticket store.
 */

export const SESSION_TABLE = 'whatsapp_sessions';
export const TICKETS_KEY = 'tickets';
const CREDS_KEY = 'creds';
const LEGACY_TABLE = 'wa_auth';

function assertNoSupabaseError(error, operation) {
  if (error) throw new Error(`[bot] Supabase ${operation} failed: ${error.message || error.code || 'unknown error'}`);
}

/** Supabase REST backend. Auth state keys are isolated by session_id and namespaced row id. */
export function createSupabaseKv(supabase, sessionId = 'owner') {
  if (!sessionId || !/^[a-zA-Z0-9_-]+$/.test(sessionId)) {
    throw new Error('WA_SESSION_NAME must contain only letters, numbers, "_" or "-".');
  }
  const idFor = (key) => `${sessionId}:${key}`;
  const prefix = `${sessionId}:`;
  const writeQueue = createWriteQueue();
  const kv = {
    kind: 'supabase',
    client: supabase,
    sessionId,
    async init() {
      const { data: existing, error: existingError } = await supabase
        .from(SESSION_TABLE)
        .select('id')
        .eq('session_id', sessionId)
        .eq('id', idFor(CREDS_KEY))
        .limit(1);
      assertNoSupabaseError(existingError, `read ${SESSION_TABLE}`);
      if (existing?.length) return;

      // Copy the previous Postgres-backed session once, without deleting its backup rows.
      const { data: legacy, error: legacyError } = await supabase
        .from(LEGACY_TABLE)
        .select('key,value')
        .like('key', `${prefix}%`);
      if (legacyError) {
        if (legacyError.code === 'PGRST205' || legacyError.code === '42P01') return;
        assertNoSupabaseError(legacyError, `read legacy ${LEGACY_TABLE}`);
      }
      if (legacy?.length) {
        await kv.setMany(legacy
          .filter((row) => row.key.startsWith(prefix))
          .map((row) => [row.key.slice(prefix.length), row.value]));
      }
    },
    async getMany(keys) {
      const found = new Map();
      if (!keys.length) return found;
      const { data, error } = await supabase
        .from(SESSION_TABLE)
        .select('id,data')
        .eq('session_id', sessionId)
        .in('id', keys.map(idFor));
      assertNoSupabaseError(error, `read ${SESSION_TABLE}`);
      for (const row of data || []) {
        const key = row.id.slice(prefix.length);
        found.set(key, JSON.stringify(row.data));
      }
      return found;
    },
    async writeMany(entries) {
      const writes = [];
      const deletes = [];
      for (const [key, value] of entries) {
        if (value === null || value === undefined) {
          deletes.push(idFor(key));
          continue;
        }
        let data;
        try {
          data = JSON.parse(value);
        } catch (error) {
          throw new Error(`[bot] Cannot persist non-JSON session key "${key}": ${error.message}`);
        }
        writes.push({ id: idFor(key), session_id: sessionId, data, updated_at: new Date().toISOString() });
      }
      if (writes.length || deletes.length) {
        const { error } = await supabase.rpc('wa_write_session_batch', {
          p_session_id: sessionId,
          p_upserts: writes,
          p_delete_ids: deletes,
        });
        assertNoSupabaseError(error, `write ${SESSION_TABLE} batch`);
      }
    },
    async clearAuthNow() {
      const { error } = await supabase.rpc('wa_clear_session_auth', { p_session_id: sessionId });
      assertNoSupabaseError(error, `clear ${SESSION_TABLE}`);
    },
  };
  kv.setMany = (entries) => writeQueue.enqueue(() => kv.writeMany(entries));
  kv.setManyWithRetry = (entries) => writeQueue.enqueueWithRetry(() => kv.writeMany(entries));
  kv.flushWrites = () => writeQueue.flush();
  kv.clearAuth = () => writeQueue.enqueue(() => kv.clearAuthNow());
  return kv;
}

/** Baileys AuthenticationState backed by the Supabase session table. */
export async function useSupabaseAuthState(supabase, sessionId = 'owner') {
  const kv = createSupabaseKv(supabase, sessionId);
  await kv.init();
  return useKvAuthState(kv);
}

/** File backend: one `<key>.json` per entry, for local development only. */
export function createFileKv(dir) {
  const fileOf = (key) => join(dir, `${key.replace(/\//g, '__').replace(/:/g, '-')}.json`);
  const locks = new Map();
  const writeQueue = createWriteQueue();
  // Serialise operations per file so concurrent writes cannot interleave.
  const withLock = (file, fn) => {
    const next = (locks.get(file) || Promise.resolve()).then(fn, fn);
    locks.set(file, next.catch(() => undefined));
    return next;
  };
  const kv = {
    kind: 'file',
    async init() {
      await fs.mkdir(dir, { recursive: true });
    },
    async getMany(keys) {
      const found = new Map();
      await Promise.all(keys.map((key) => withLock(fileOf(key), async () => {
        try {
          found.set(key, await fs.readFile(fileOf(key), 'utf8'));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      })));
      return found;
    },
    async writeMany(entries) {
      await fs.mkdir(dir, { recursive: true });
      await Promise.all(entries.map(([key, value]) => withLock(fileOf(key), () => (
        value === null || value === undefined ? fs.unlink(fileOf(key)).catch((error) => {
          if (error.code !== 'ENOENT') throw error;
        }) : fs.writeFile(fileOf(key), value)
      ))));
    },
    async clearAuthNow() {
      const files = await fs.readdir(dir).catch((error) => {
        if (error.code === 'ENOENT') return [];
        throw error;
      });
      await Promise.all(files.filter((name) => name !== `${TICKETS_KEY}.json`).map((name) => fs.rm(join(dir, name), { recursive: true, force: true })));
    },
  };
  kv.setMany = (entries) => writeQueue.enqueue(() => kv.writeMany(entries));
  kv.setManyWithRetry = (entries) => writeQueue.enqueueWithRetry(() => kv.writeMany(entries));
  kv.flushWrites = () => writeQueue.flush();
  kv.clearAuth = () => writeQueue.enqueue(() => kv.clearAuthNow());
  return kv;
}

/** Baileys AuthenticationState on top of a key/value store (same contract as useMultiFileAuthState). */
export async function useKvAuthState(kv) {
  const parse = (raw) => (raw ? JSON.parse(raw, BufferJSON.reviver) : null);
  const creds = parse((await kv.getMany([CREDS_KEY])).get(CREDS_KEY)) || initAuthCreds();
  return {
    state: {
      creds,
      keys: {
        async get(type, ids) {
          const found = await kv.getMany(ids.map((id) => `${type}-${id}`));
          const data = {};
          for (const id of ids) {
            let value = parse(found.get(`${type}-${id}`));
            if (type === 'app-state-sync-key' && value) value = proto.Message.AppStateSyncKeyData.fromObject(value);
            data[id] = value;
          }
          return data;
        },
        async set(data) {
          const entries = [];
          for (const category of Object.keys(data)) {
            for (const id of Object.keys(data[category])) {
              const value = data[category][id];
              entries.push([`${category}-${id}`, value ? JSON.stringify(value, BufferJSON.replacer) : null]);
            }
          }
          if (entries.length) await kv.setMany(entries);
        },
      },
    },
    saveCreds: () => kv.setManyWithRetry
      ? kv.setManyWithRetry([[CREDS_KEY, JSON.stringify(creds, BufferJSON.replacer)]])
      : kv.setMany([[CREDS_KEY, JSON.stringify(creds, BufferJSON.replacer)]]),
  };
}

/**
 * Production must use Supabase so Heroku restarts cannot erase the paired session. Local development
 * stays file-backed unless SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and WA_AUTH_STORE=supabase are set.
 */
export function chooseAuthStore(env) {
  const requested = String(env.WA_AUTH_STORE || '').toLowerCase();
  const url = String(env.SUPABASE_URL || '').replace(/\/$/, '');
  const serviceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '');
  if (env.NODE_ENV === 'production' || requested === 'supabase') {
    if (!url || !serviceRoleKey) {
      throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for the WhatsApp session store.');
    }
    return { kind: 'supabase', url, serviceRoleKey };
  }
  return { kind: 'file', url: '', serviceRoleKey: '' };
}

export function createAuthKv(env, dir) {
  const choice = chooseAuthStore(env);
  if (choice.kind === 'file') return createFileKv(dir);
  const supabase = createClient(choice.url, choice.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return createSupabaseKv(supabase, env.WA_SESSION_NAME || 'owner');
}
