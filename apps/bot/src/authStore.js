import fs from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';

/**
 * Persistent storage for the WhatsApp session (Baileys creds + signal keys) and the ticket store.
 *
 * Production keeps everything in Postgres (table wa_auth, created by migration 6 in
 * packages/database) so pairing survives Heroku deploys and daily dyno restarts. Development
 * falls back to the local session folder, using the same file names as useMultiFileAuthState.
 *
 * Both backends are a small key/value store holding JSON strings:
 *   getMany(keys) -> Map<key, string>, setMany([[key, string | null]]) (null deletes),
 *   clearAuth() removes the session but keeps the ticket store.
 */

export const AUTH_TABLE_DDL = 'CREATE TABLE IF NOT EXISTS wa_auth (key TEXT PRIMARY KEY, value TEXT NOT NULL, updatedAt TEXT NOT NULL)';
export const TICKETS_KEY = 'tickets';
const CREDS_KEY = 'creds';

/** Postgres backend. `pool` only needs `query(text, values)`; keys are namespaced per session. */
export function createPostgresKv(pool, namespace = 'owner') {
  const prefix = `${namespace}:`;
  return {
    kind: 'postgres',
    async init() {
      // The API runs the same DDL as a migration; the bot may start first, so it is idempotent here too.
      await pool.query(AUTH_TABLE_DDL);
    },
    async getMany(keys) {
      const found = new Map();
      if (!keys.length) return found;
      const result = await pool.query('SELECT key, value FROM wa_auth WHERE key = ANY($1::text[])', [keys.map((key) => prefix + key)]);
      for (const row of result.rows) found.set(row.key.slice(prefix.length), row.value);
      return found;
    },
    async setMany(entries) {
      const now = new Date().toISOString();
      const upserts = entries.filter(([, value]) => value !== null && value !== undefined);
      const deletes = entries.filter(([, value]) => value === null || value === undefined).map(([key]) => prefix + key);
      if (upserts.length) {
        await pool.query(
          `INSERT INTO wa_auth (key, value, updatedAt)
           SELECT * FROM unnest($1::text[], $2::text[], $3::text[])
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updatedAt = EXCLUDED.updatedAt`,
          [upserts.map(([key]) => prefix + key), upserts.map(([, value]) => value), upserts.map(() => now)],
        );
      }
      if (deletes.length) await pool.query('DELETE FROM wa_auth WHERE key = ANY($1::text[])', [deletes]);
    },
    async clearAuth() {
      await pool.query('DELETE FROM wa_auth WHERE substr(key, 1, length($1::text)) = $1::text AND key <> $2::text', [prefix, prefix + TICKETS_KEY]);
    },
  };
}

/** File backend: one `<key>.json` per entry, compatible with useMultiFileAuthState folders. */
export function createFileKv(dir) {
  const fileOf = (key) => join(dir, `${key.replace(/\//g, '__').replace(/:/g, '-')}.json`);
  const locks = new Map();
  // Serialise operations per file so concurrent writes cannot interleave.
  const withLock = (file, fn) => {
    const next = (locks.get(file) || Promise.resolve()).then(fn, fn);
    locks.set(file, next.catch(() => undefined));
    return next;
  };
  return {
    kind: 'file',
    async init() {
      await fs.mkdir(dir, { recursive: true });
    },
    async getMany(keys) {
      const found = new Map();
      await Promise.all(keys.map((key) => withLock(fileOf(key), async () => {
        try {
          found.set(key, await fs.readFile(fileOf(key), 'utf8'));
        } catch {
          // missing entry
        }
      })));
      return found;
    },
    async setMany(entries) {
      await fs.mkdir(dir, { recursive: true });
      await Promise.all(entries.map(([key, value]) => withLock(fileOf(key), () => (
        value === null || value === undefined ? fs.unlink(fileOf(key)).catch(() => undefined) : fs.writeFile(fileOf(key), value)
      ))));
    },
    async clearAuth() {
      const files = await fs.readdir(dir).catch(() => []);
      await Promise.all(files.filter((name) => name !== `${TICKETS_KEY}.json`).map((name) => fs.rm(join(dir, name), { recursive: true, force: true })));
    },
  };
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
    saveCreds: () => kv.setMany([[CREDS_KEY, JSON.stringify(creds, BufferJSON.replacer)]]),
  };
}

export function postgresUrlFrom(env) {
  return [env.SUPABASE_DB_URL, env.DATABASE_URL].find((value) => value && /^(postgres|postgresql):\/\//i.test(value)) || '';
}

/**
 * Picks the backend. Postgres is used in production when a database URL is configured; locally the
 * .ENV may point at the production database, and a dev bot sharing the production session would
 * knock the live bot offline, so development uses the folder unless WA_AUTH_STORE=postgres.
 */
export function chooseAuthStore(env) {
  const url = postgresUrlFrom(env);
  const requested = String(env.WA_AUTH_STORE || '').toLowerCase();
  if (requested === 'file' || !url) return { kind: 'file', url: '' };
  if (requested === 'postgres' || env.NODE_ENV === 'production') return { kind: 'postgres', url };
  return { kind: 'file', url: '' };
}

export function createAuthKv(env, dir) {
  const choice = chooseAuthStore(env);
  if (choice.kind === 'file') return createFileKv(dir);
  const ssl = env.SUPABASE_DB_CA
    ? { ca: env.SUPABASE_DB_CA.replace(/\\n/g, '\n') }
    : /localhost|127\.0\.0\.1/.test(choice.url) ? undefined : { rejectUnauthorized: false };
  const pool = new pg.Pool({ connectionString: choice.url, ssl, max: 2, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
  pool.on('error', (error) => console.error('[bot] auth store idle client error:', error.message));
  return createPostgresKv(pool, env.WA_SESSION_NAME || 'owner');
}
