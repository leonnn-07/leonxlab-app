import { describe, expect, it } from 'vitest';
import { openSqlite, toPostgresPlaceholders } from './connection.js';
describe('database adapter', () => {
    it('converts ? placeholders for Postgres without touching quoted text', () => {
        expect(toPostgresPlaceholders("SELECT * FROM t WHERE a = ? AND b = '?' AND c = ?")).toBe("SELECT * FROM t WHERE a = $1 AND b = '?' AND c = $2");
        expect(toPostgresPlaceholders("SELECT 'it''s ?' , ?")).toBe("SELECT 'it''s ?' , $1");
    });
    it('keeps statements issued outside a transaction out of it', async () => {
        const db = openSqlite(':memory:');
        await db.exec('CREATE TABLE n (v INTEGER)');
        let release;
        const gate = new Promise((resolve) => { release = resolve; });
        const txDone = db.tx(async (tx) => {
            await tx.run('INSERT INTO n (v) VALUES (1)');
            await gate;
            throw new Error('rollback');
        }).catch(() => 'rolled-back');
        const outside = db.run('INSERT INTO n (v) VALUES (2)');
        release();
        expect(await txDone).toBe('rolled-back');
        await outside;
        const rows = await db.all('SELECT v FROM n ORDER BY v');
        expect(rows).toEqual([{ v: 2 }]);
    });
});
