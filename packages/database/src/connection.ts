import Database from 'better-sqlite3';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

export type Params = unknown[];
export type Dialect = 'sqlite' | 'postgres';

export interface RunResult {
  changes: number;
}

/**
 * Async database facade shared by SQLite (local dev / tests) and Postgres (Supabase, production).
 * SQL is written once with `?` placeholders and unquoted camelCase identifiers.
 */
export interface Db {
  readonly dialect: Dialect;
  get<T = any>(sql: string, params?: Params): Promise<T | undefined>;
  all<T = any>(sql: string, params?: Params): Promise<T[]>;
  run(sql: string, params?: Params): Promise<RunResult>;
  exec(sql: string): Promise<void>;
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

// Postgres folds unquoted identifiers to lower case. Every camelCase identifier that appears in
// executed SQL (schema or query) is remembered so result rows can be returned in camelCase again.
const identifierRegistry = new Map<string, string>();
const CAMEL_IDENTIFIER = /\b[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*\b/g;

function registerIdentifiers(sql: string) {
  for (const match of sql.match(CAMEL_IDENTIFIER) || []) {
    identifierRegistry.set(match.toLowerCase(), match);
  }
}

/** The camelCase spelling remembered for a lower-cased Postgres column name (tests / diagnostics). */
export function knownIdentifier(lowerCase: string) {
  return identifierRegistry.get(lowerCase.toLowerCase());
}

function camelizeRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    out[identifierRegistry.get(key) || key] = value;
  }
  return out as T;
}

/** Converts `?` placeholders to `$1..$n`, skipping quoted strings and identifiers. */
export function toPostgresPlaceholders(sql: string) {
  let out = '';
  let index = 0;
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    if (quote) {
      out += char;
      if (char === quote) {
        if (sql[i + 1] === quote) {
          out += sql[i + 1];
          i += 1;
        } else {
          quote = null;
        }
      }
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      out += char;
      continue;
    }
    if (char === '?') {
      index += 1;
      out += `$${index}`;
      continue;
    }
    out += char;
  }
  return out;
}

function normalizeParams(params: Params = []) {
  return params.map((value) => (typeof value === 'boolean' ? (value ? 1 : 0) : value === undefined ? null : value));
}

function createSqliteDb(filePath: string): Db {
  const resolved = filePath === ':memory:' ? filePath : path.isAbsolute(filePath) ? filePath : path.resolve(process.cwd(), filePath);
  if (resolved !== ':memory:') fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const sqlite = new Database(resolved);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = OFF');
  sqlite.pragma('busy_timeout = 5000');

  // better-sqlite3 is a single synchronous connection. While an async transaction is open,
  // statements issued outside of it wait so they are not silently folded into the transaction.
  let txTail: Promise<void> = Promise.resolve();
  let txActive = false;

  const runner = (inTx: boolean): Db => {
    const gate = async () => {
      if (!inTx && txActive) await txTail;
    };
    const handle: Db = {
      dialect: 'sqlite',
      async get(sql, params) {
        await gate();
        return sqlite.prepare(sql).get(...normalizeParams(params)) as any;
      },
      async all(sql, params) {
        await gate();
        return sqlite.prepare(sql).all(...normalizeParams(params)) as any[];
      },
      async run(sql, params) {
        await gate();
        const stmt = sqlite.prepare(sql);
        if (stmt.reader) {
          const rows = stmt.all(...normalizeParams(params));
          return { changes: rows.length };
        }
        return { changes: stmt.run(...normalizeParams(params)).changes };
      },
      async exec(sql) {
        await gate();
        sqlite.exec(sql);
      },
      async tx(fn) {
        if (inTx) return fn(handle);
        while (txActive) await txTail;
        let release!: () => void;
        txActive = true;
        txTail = new Promise<void>((resolve) => { release = resolve; });
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(runner(true));
          sqlite.exec('COMMIT');
          return result;
        } catch (error) {
          sqlite.exec('ROLLBACK');
          throw error;
        } finally {
          txActive = false;
          release();
        }
      },
      async close() {
        sqlite.close();
      },
    };
    return handle;
  };

  return runner(false);
}

function createPostgresDb(connectionString: string): Db {
  pg.types.setTypeParser(20, (value: string) => Number(value)); // int8 (COUNT/SUM) -> number
  pg.types.setTypeParser(1700, (value: string) => Number(value)); // numeric -> number

  const ssl = process.env.SUPABASE_DB_CA
    ? { ca: process.env.SUPABASE_DB_CA.replace(/\\n/g, '\n') }
    : /localhost|127\.0\.0\.1/.test(connectionString) ? undefined : { rejectUnauthorized: false };

  const pool = new pg.Pool({
    connectionString,
    ssl,
    max: Number(process.env.DB_POOL_MAX || 5),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  pool.on('error', (error) => console.error('[database] idle client error:', error.message));

  const fromQueryable = (q: pg.Pool | pg.PoolClient, inTx: boolean): Db => {
    const query = async (sql: string, params?: Params) => {
      registerIdentifiers(sql);
      const result = await q.query(toPostgresPlaceholders(sql), normalizeParams(params));
      return result;
    };
    const handle: Db = {
      dialect: 'postgres',
      async get(sql, params) {
        const result = await query(sql, params);
        return result.rows[0] ? camelizeRow(result.rows[0]) : undefined;
      },
      async all(sql, params) {
        const result = await query(sql, params);
        return result.rows.map((row) => camelizeRow(row));
      },
      async run(sql, params) {
        const result = await query(sql, params);
        return { changes: result.rowCount ?? 0 };
      },
      async exec(sql) {
        registerIdentifiers(sql);
        await q.query(sql);
      },
      async tx(fn) {
        if (inTx) return fn(handle);
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn(fromQueryable(client, true));
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
      },
      async close() {
        if (!inTx) await pool.end();
      },
    };
    return handle;
  };

  return fromQueryable(pool, false);
}

function resolveTarget(): { dialect: Dialect; url: string } {
  const postgresUrl = [process.env.SUPABASE_DB_URL, process.env.DATABASE_URL].find((value) => value && /^(postgres|postgresql):\/\//i.test(value));
  if (postgresUrl && process.env.NODE_ENV !== 'test') return { dialect: 'postgres', url: postgresUrl };
  const sqliteUrl = process.env.SQLITE_DATABASE_URL
    || (process.env.DATABASE_URL && !/^(postgres|postgresql):\/\//i.test(process.env.DATABASE_URL) ? process.env.DATABASE_URL : '')
    || './data/leonxlab.db';
  return { dialect: 'sqlite', url: process.env.NODE_ENV === 'test' && !process.env.SQLITE_DATABASE_URL ? ':memory:' : sqliteUrl };
}

let instance: Db | null = null;

export function getDb(): Db {
  if (!instance) {
    const target = resolveTarget();
    instance = target.dialect === 'postgres' ? createPostgresDb(target.url) : createSqliteDb(target.url);
    console.log(`[database] using ${target.dialect}${target.dialect === 'sqlite' ? ` (${target.url})` : ' (Supabase)'}`);
  }
  return instance;
}

/** Test/maintenance hook: point the singleton at a specific database. */
export function setDb(db: Db | null) {
  instance = db;
}

export function openSqlite(filePath: string) {
  return createSqliteDb(filePath);
}

export function openPostgres(url: string) {
  return createPostgresDb(url);
}

export async function closeDatabase() {
  if (instance) await instance.close();
  instance = null;
}

export { registerIdentifiers };
