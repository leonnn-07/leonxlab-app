"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.knownIdentifier = knownIdentifier;
exports.toPostgresPlaceholders = toPostgresPlaceholders;
exports.getDb = getDb;
exports.setDb = setDb;
exports.openSqlite = openSqlite;
exports.openPostgres = openPostgres;
exports.closeDatabase = closeDatabase;
exports.registerIdentifiers = registerIdentifiers;
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const pg_1 = __importDefault(require("pg"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
// Postgres folds unquoted identifiers to lower case. Every camelCase identifier that appears in
// executed SQL (schema or query) is remembered so result rows can be returned in camelCase again.
const identifierRegistry = new Map();
const CAMEL_IDENTIFIER = /\b[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*\b/g;
function registerIdentifiers(sql) {
    for (const match of sql.match(CAMEL_IDENTIFIER) || []) {
        identifierRegistry.set(match.toLowerCase(), match);
    }
}
/** The camelCase spelling remembered for a lower-cased Postgres column name (tests / diagnostics). */
function knownIdentifier(lowerCase) {
    return identifierRegistry.get(lowerCase.toLowerCase());
}
function camelizeRow(row) {
    const out = {};
    for (const [key, value] of Object.entries(row)) {
        out[identifierRegistry.get(key) || key] = value;
    }
    return out;
}
/** Converts `?` placeholders to `$1..$n`, skipping quoted strings and identifiers. */
function toPostgresPlaceholders(sql) {
    let out = '';
    let index = 0;
    let quote = null;
    for (let i = 0; i < sql.length; i += 1) {
        const char = sql[i];
        if (quote) {
            out += char;
            if (char === quote) {
                if (sql[i + 1] === quote) {
                    out += sql[i + 1];
                    i += 1;
                }
                else {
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
function normalizeParams(params = []) {
    return params.map((value) => (typeof value === 'boolean' ? (value ? 1 : 0) : value === undefined ? null : value));
}
function createSqliteDb(filePath) {
    const resolved = filePath === ':memory:' ? filePath : node_path_1.default.isAbsolute(filePath) ? filePath : node_path_1.default.resolve(process.cwd(), filePath);
    if (resolved !== ':memory:')
        node_fs_1.default.mkdirSync(node_path_1.default.dirname(resolved), { recursive: true });
    const sqlite = new better_sqlite3_1.default(resolved);
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = OFF');
    sqlite.pragma('busy_timeout = 5000');
    // better-sqlite3 is a single synchronous connection. While an async transaction is open,
    // statements issued outside of it wait so they are not silently folded into the transaction.
    let txTail = Promise.resolve();
    let txActive = false;
    const runner = (inTx) => {
        const gate = async () => {
            if (!inTx && txActive)
                await txTail;
        };
        const handle = {
            dialect: 'sqlite',
            async get(sql, params) {
                await gate();
                return sqlite.prepare(sql).get(...normalizeParams(params));
            },
            async all(sql, params) {
                await gate();
                return sqlite.prepare(sql).all(...normalizeParams(params));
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
                if (inTx)
                    return fn(handle);
                while (txActive)
                    await txTail;
                let release;
                txActive = true;
                txTail = new Promise((resolve) => { release = resolve; });
                sqlite.exec('BEGIN IMMEDIATE');
                try {
                    const result = await fn(runner(true));
                    sqlite.exec('COMMIT');
                    return result;
                }
                catch (error) {
                    sqlite.exec('ROLLBACK');
                    throw error;
                }
                finally {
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
function createPostgresDb(connectionString) {
    pg_1.default.types.setTypeParser(20, (value) => Number(value)); // int8 (COUNT/SUM) -> number
    pg_1.default.types.setTypeParser(1700, (value) => Number(value)); // numeric -> number
    const ssl = process.env.SUPABASE_DB_CA
        ? { ca: process.env.SUPABASE_DB_CA.replace(/\\n/g, '\n') }
        : /localhost|127\.0\.0\.1/.test(connectionString) ? undefined : { rejectUnauthorized: false };
    const pool = new pg_1.default.Pool({
        connectionString,
        ssl,
        max: Number(process.env.DB_POOL_MAX || 5),
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
    });
    pool.on('error', (error) => console.error('[database] idle client error:', error.message));
    const fromQueryable = (q, inTx) => {
        const query = async (sql, params) => {
            registerIdentifiers(sql);
            const result = await q.query(toPostgresPlaceholders(sql), normalizeParams(params));
            return result;
        };
        const handle = {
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
                if (inTx)
                    return fn(handle);
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    const result = await fn(fromQueryable(client, true));
                    await client.query('COMMIT');
                    return result;
                }
                catch (error) {
                    await client.query('ROLLBACK').catch(() => undefined);
                    throw error;
                }
                finally {
                    client.release();
                }
            },
            async close() {
                if (!inTx)
                    await pool.end();
            },
        };
        return handle;
    };
    return fromQueryable(pool, false);
}
function resolveTarget() {
    const postgresUrl = [process.env.SUPABASE_DB_URL, process.env.DATABASE_URL].find((value) => value && /^(postgres|postgresql):\/\//i.test(value));
    if (postgresUrl && process.env.NODE_ENV !== 'test')
        return { dialect: 'postgres', url: postgresUrl };
    const sqliteUrl = process.env.SQLITE_DATABASE_URL
        || (process.env.DATABASE_URL && !/^(postgres|postgresql):\/\//i.test(process.env.DATABASE_URL) ? process.env.DATABASE_URL : '')
        || './data/leonxlab.db';
    return { dialect: 'sqlite', url: process.env.NODE_ENV === 'test' && !process.env.SQLITE_DATABASE_URL ? ':memory:' : sqliteUrl };
}
let instance = null;
function getDb() {
    if (!instance) {
        const target = resolveTarget();
        instance = target.dialect === 'postgres' ? createPostgresDb(target.url) : createSqliteDb(target.url);
        console.log(`[database] using ${target.dialect}${target.dialect === 'sqlite' ? ` (${target.url})` : ' (Supabase)'}`);
    }
    return instance;
}
/** Test/maintenance hook: point the singleton at a specific database. */
function setDb(db) {
    instance = db;
}
function openSqlite(filePath) {
    return createSqliteDb(filePath);
}
function openPostgres(url) {
    return createPostgresDb(url);
}
async function closeDatabase() {
    if (instance)
        await instance.close();
    instance = null;
}
