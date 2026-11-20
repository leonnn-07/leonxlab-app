import { describe, expect, it, vi } from 'vitest';
describe('migrations on an existing database', () => {
    it('still learns the camelCase columns of migrations applied on an earlier boot', async () => {
        // Fresh module state = a new server process whose identifier registry is empty.
        vi.resetModules();
        const { openSqlite, knownIdentifier } = await import('./connection.js');
        const { runMigrations } = await import('./migrations.js');
        const db = openSqlite(':memory:');
        await db.exec('CREATE TABLE schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, appliedAt TEXT NOT NULL)');
        for (let id = 1; id <= 50; id += 1)
            await db.run('INSERT INTO schema_migrations (id, name, appliedAt) VALUES (?, ?, ?)', [id, 'done', new Date().toISOString()]);
        expect(knownIdentifier('apikey')).toBeUndefined();
        await runMigrations(db);
        // Columns that only exist in later migrations (ReleaseHub, app downloads, admin grants).
        for (const name of ['apiKey', 'webhookSecret', 'projectId', 'passwordHash', 'sourceType', 'grantDays', 'rhProjectId', 'organizationId', 'tokenHash']) {
            expect(knownIdentifier(name.toLowerCase())).toBe(name);
        }
        // Nothing was executed against the database itself.
        expect(await db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'rh_projects'")).toEqual([]);
    });
});
