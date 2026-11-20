import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
process.env.NODE_ENV = 'test';
const { getDb } = await import('@database/connection');
const { runMigrations } = await import('@database/migrations');
// @ts-expect-error Vitest query keeps this production JavaScript module unredirected.
const { releaseHubRoutes } = await import('./releaseHub.js?runtime');
// @ts-expect-error Vitest query keeps this production JavaScript module unredirected.
const { parseNotes } = await import('../services/rhService.js?runtime');
let server;
let base = '';
beforeAll(async () => {
    await runMigrations();
    const projectId = 'rh_abcdef012345';
    const now = new Date().toISOString();
    await getDb().run(`INSERT INTO rh_projects (id, projectId, name, customerId, waNumber, apiKey, webhookUrl, webhookSecret, status, expiresAt, lastOrderId, createdAt, updatedAt)
     VALUES (?, ?, ?, NULL, ?, ?, NULL, ?, 'active', ?, NULL, ?, ?)`, ['runtime-project', projectId, 'Runtime smoke test', '6281212345678', 'rhk_live_runtime_test_key', 'rhs_runtime_test_secret', new Date(Date.now() + 86_400_000).toISOString(), now, now]);
    await getDb().run(`INSERT INTO rh_versions (id, projectId, version, channel, notes, mandatory, status, fileName, filePath, fileUrl, fileSize, sha256, silentArgs, publishedAt, createdAt, updatedAt)
     VALUES (?, ?, ?, 'stable', '[]', 0, 'draft', ?, NULL, ?, 1, ?, '', NULL, ?, ?)`, ['runtime-version', projectId, '2.1.0', 'runtime.exe', 'https://files.example.com/runtime.exe', 'ab'.repeat(32), now, now]);
    const app = express();
    app.use(express.json());
    app.use('/api/rh', releaseHubRoutes);
    server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string')
        throw new Error('Express test server did not bind to a TCP port');
    base = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
    await new Promise((resolve) => server.close(() => resolve()));
});
async function api(path, init = {}) {
    const response = await fetch(`${base}/api/rh${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer rhk_live_runtime_test_key', ...(init.headers || {}) },
    });
    const text = await response.text();
    try {
        return { status: response.status, body: JSON.parse(text) };
    }
    catch {
        throw new Error(`Expected JSON from ${response.url}; received HTTP ${response.status}: ${text.slice(0, 200)}`);
    }
}
describe('ReleaseHub production JavaScript runtime', () => {
    it('normalizes database-decoded JSON notes', () => {
        const notes = [{ type: 'fixed', text: 'Catatan dari database JSON' }];
        expect(parseNotes(notes)).toEqual(notes);
        expect(parseNotes(JSON.stringify(notes))).toEqual(notes);
    });
    it('saves draft notes before publishing and returns them from updater latest after republishing', async () => {
        const notes = [{ type: 'fixed', text: 'Catatan dari aplikasi web' }];
        const emptyPublish = await api('/v1/project/versions/2.1.0/publish', { method: 'POST', body: '{}' });
        expect(emptyPublish.status).toBe(400);
        expect(emptyPublish.body.error).toBe('notes_required');
        const saved = await api('/v1/project/versions/2.1.0', { method: 'PATCH', body: JSON.stringify({ notes }) });
        expect(saved.body.version.notes).toEqual(notes);
        const published = await api('/v1/project/versions/2.1.0/publish', { method: 'POST', body: JSON.stringify({ notes }) });
        expect(published.status).toBe(200);
        expect(published.body.version.notes).toEqual(notes);
        const latest = await api('/v1/projects/rh_abcdef012345/latest?current=2.0.1');
        expect(latest.body.latest.notes).toEqual(notes);
        expect(latest.body.changes[0].notes).toEqual(notes);
        await api('/v1/project/versions/2.1.0/unpublish', { method: 'POST' });
        const republished = await api('/v1/project/versions/2.1.0/publish', { method: 'POST', body: '{}' });
        expect(republished.body.version.notes).toEqual(notes);
    });
});
