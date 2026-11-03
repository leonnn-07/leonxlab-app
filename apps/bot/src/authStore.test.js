import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openSqlite } from '../../../packages/database/src/connection.js';
import { resetMigrationState, runMigrations } from '../../../packages/database/src/migrations.js';
// @ts-expect-error plain JS module without type declarations
import { TICKETS_KEY, chooseAuthStore, createFileKv, createPostgresKv, useKvAuthState } from './authStore.js';
/** In-memory stand-in for pg.Pool that understands exactly the statements authStore.js issues. */
function fakePool() {
    const rows = new Map();
    const statements = [];
    return {
        rows,
        statements,
        async query(text, values = []) {
            statements.push(text);
            if (/^CREATE TABLE IF NOT EXISTS wa_auth/.test(text))
                return { rows: [] };
            if (/^SELECT key, value FROM wa_auth WHERE key = ANY\(\$1::text\[\]\)$/.test(text)) {
                return { rows: values[0].filter((key) => rows.has(key)).map((key) => ({ key, value: rows.get(key).value })) };
            }
            if (/^INSERT INTO wa_auth \(key, value, updatedAt\)\s+SELECT \* FROM unnest/.test(text) && /ON CONFLICT \(key\) DO UPDATE/.test(text)) {
                values[0].forEach((key, i) => rows.set(key, { value: values[1][i], updatedAt: values[2][i] }));
                return { rows: [] };
            }
            if (/^DELETE FROM wa_auth WHERE key = ANY\(\$1::text\[\]\)$/.test(text)) {
                for (const key of values[0])
                    rows.delete(key);
                return { rows: [] };
            }
            if (/^DELETE FROM wa_auth WHERE substr\(key, 1, length\(\$1::text\)\) = \$1::text AND key <> \$2::text$/.test(text)) {
                for (const key of [...rows.keys()])
                    if (key.startsWith(values[0]) && key !== values[1])
                        rows.delete(key);
                return { rows: [] };
            }
            throw new Error(`unexpected SQL: ${text}`);
        },
    };
}
const tempDirs = [];
afterAll(() => {
    for (const dir of tempDirs)
        fs.rmSync(dir, { recursive: true, force: true });
});
const backends = [
    ['postgres', () => createPostgresKv(fakePool(), 'owner')],
    ['file', () => {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-auth-'));
            tempDirs.push(dir);
            return createFileKv(dir);
        }],
];
describe.each(backends)('WhatsApp auth store (%s)', (_name, makeKv) => {
    it('persists creds and signal keys across a restart, Buffers included', async () => {
        const kv = makeKv();
        await kv.init();
        const first = await useKvAuthState(kv);
        expect(first.state.creds.registered).toBe(false);
        first.state.creds.me = { id: '628123:1@s.whatsapp.net', name: 'LeonXLab' };
        await first.saveCreds();
        await first.state.keys.set({
            'pre-key': { 1: { public: Buffer.from([1, 2, 3]), private: Buffer.from([4, 5, 6]) }, 2: { public: Buffer.from([7]), private: Buffer.from([8]) } },
            session: { '628123.0': Buffer.from('session-bytes') },
        });
        // A new process reads the same store.
        const second = await useKvAuthState(kv);
        expect(second.state.creds.me).toEqual({ id: '628123:1@s.whatsapp.net', name: 'LeonXLab' });
        expect(Buffer.from(second.state.creds.noiseKey.private).equals(Buffer.from(first.state.creds.noiseKey.private))).toBe(true);
        const preKeys = await second.state.keys.get('pre-key', ['1', '2', '3']);
        expect(Buffer.from(preKeys['1'].public)).toEqual(Buffer.from([1, 2, 3]));
        expect(Buffer.from(preKeys['2'].private)).toEqual(Buffer.from([8]));
        expect(preKeys['3']).toBeNull();
        const sessions = await second.state.keys.get('session', ['628123.0']);
        expect(Buffer.from(sessions['628123.0']).toString()).toBe('session-bytes');
        // null removes a key.
        await second.state.keys.set({ 'pre-key': { 1: null } });
        expect((await second.state.keys.get('pre-key', ['1']))['1']).toBeNull();
    });
    it('rebuilds app-state-sync-key values as protobuf objects', async () => {
        const kv = makeKv();
        await kv.init();
        const { state } = await useKvAuthState(kv);
        await state.keys.set({ 'app-state-sync-key': { AAAA: { keyData: Buffer.from([9, 9]), timestamp: 1700000000 } } });
        const { AAAA } = await state.keys.get('app-state-sync-key', ['AAAA']);
        expect(AAAA.constructor.name).toBe('AppStateSyncKeyData');
        expect(Buffer.from(AAAA.keyData)).toEqual(Buffer.from([9, 9]));
    });
    it('clearAuth wipes the session for re-pairing but keeps the ticket store', async () => {
        const kv = makeKv();
        await kv.init();
        const { state, saveCreds } = await useKvAuthState(kv);
        await saveCreds();
        await state.keys.set({ 'pre-key': { 5: { public: Buffer.from([1]), private: Buffer.from([2]) } } });
        await kv.setMany([[TICKETS_KEY, JSON.stringify({ tickets: { AB12: { jid: 'x@s.whatsapp.net' } }, forwarded: {} })]]);
        await kv.clearAuth();
        const found = await kv.getMany(['creds', 'pre-key-5', TICKETS_KEY]);
        expect(found.has('creds')).toBe(false);
        expect(found.has('pre-key-5')).toBe(false);
        expect(JSON.parse(found.get(TICKETS_KEY)).tickets.AB12.jid).toBe('x@s.whatsapp.net');
        const fresh = await useKvAuthState(kv);
        expect(fresh.state.creds.me).toBeUndefined();
    });
});
describe('Postgres auth store', () => {
    it('keeps sessions in separate namespaces and writes a batch in one statement', async () => {
        const pool = fakePool();
        const owner = createPostgresKv(pool, 'owner');
        const other = createPostgresKv(pool, 'staging');
        await owner.setMany([['creds', '{"a":1}'], ['pre-key-1', '{}'], ['pre-key-2', '{}']]);
        expect(pool.statements.filter((sql) => sql.startsWith('INSERT'))).toHaveLength(1);
        await other.setMany([['creds', '{"a":2}']]);
        expect([...pool.rows.keys()].sort()).toEqual(['owner:creds', 'owner:pre-key-1', 'owner:pre-key-2', 'staging:creds']);
        await owner.clearAuth();
        expect([...pool.rows.keys()]).toEqual(['staging:creds']);
        expect((await other.getMany(['creds'])).get('creds')).toBe('{"a":2}');
    });
});
describe('auth store selection', () => {
    const url = 'postgresql://user:pass@db.example.com:5432/postgres';
    it('uses Postgres in production when a database URL is configured', () => {
        expect(chooseAuthStore({ NODE_ENV: 'production', SUPABASE_DB_URL: url })).toEqual({ kind: 'postgres', url });
        expect(chooseAuthStore({ NODE_ENV: 'production', DATABASE_URL: url })).toEqual({ kind: 'postgres', url });
    });
    it('falls back to the session folder without a database URL or outside production', () => {
        expect(chooseAuthStore({ NODE_ENV: 'production' }).kind).toBe('file');
        expect(chooseAuthStore({ NODE_ENV: 'production', DATABASE_URL: './data/app.db' }).kind).toBe('file');
        expect(chooseAuthStore({ SUPABASE_DB_URL: url }).kind).toBe('file');
    });
    it('honours WA_AUTH_STORE', () => {
        expect(chooseAuthStore({ SUPABASE_DB_URL: url, WA_AUTH_STORE: 'postgres' }).kind).toBe('postgres');
        expect(chooseAuthStore({ NODE_ENV: 'production', SUPABASE_DB_URL: url, WA_AUTH_STORE: 'file' }).kind).toBe('file');
        expect(chooseAuthStore({ WA_AUTH_STORE: 'postgres' }).kind).toBe('file');
    });
});
describe('wa_auth migration', () => {
    it('creates the table', async () => {
        const db = openSqlite(':memory:');
        resetMigrationState();
        try {
            await runMigrations(db);
            await db.run('INSERT INTO wa_auth (key, value, updatedAt) VALUES (?, ?, ?)', ['owner:creds', '{}', new Date().toISOString()]);
            expect(await db.get('SELECT value FROM wa_auth WHERE key = ?', ['owner:creds'])).toEqual({ value: '{}' });
        }
        finally {
            resetMigrationState();
            await db.close();
        }
    });
});
