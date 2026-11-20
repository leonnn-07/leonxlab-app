import { createHash, createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';
process.env.INTERNAL_API_SECRET = 'internal-test-secret';
process.env.LOCAL_PUBLIC_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rh-test-'));
const { createApp } = await import('../index.ts');
const { runMigrations } = await import('@database/migrations');
const { seedDefaultData } = await import('../seed.js');
const { compareVersions } = await import('../services/rhService.js');
const { config } = await import('../config.js');
const realFetch = globalThis.fetch;
const webhooks = [];
let base = '';
let server;
beforeAll(async () => {
    globalThis.fetch = vi.fn(async (input, init) => {
        const url = String(input);
        if (url.startsWith('https://hooks.example.com/')) {
            webhooks.push({ url, headers: init?.headers, body: String(init?.body) });
            return new Response('{}', { status: 200 });
        }
        if (url.includes('127.0.0.1:4002'))
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
        // GitHub: public repo "acme/kasir" has release v1.3.0; anything else looks private / missing.
        if (url === 'https://api.github.com/repos/acme/kasir/releases/tags/v1.3.0') {
            return new Response(JSON.stringify({ draft: false, assets: [{ id: 42, name: 'KasirPro-Setup-1.3.0.exe', size: 73400320, digest: `sha256:${'ab'.repeat(32)}` }] }), { status: 200 });
        }
        if (url === 'https://api.github.com/repos/acme/kasir/releases/assets/42')
            return new Response(Buffer.from('MZ imported from GitHub'), { status: 200 });
        if (url.startsWith('https://api.github.com/'))
            return new Response('{"message":"Not Found"}', { status: 404 });
        if (url === 'https://cdn.example.com/kasir-1.4.0.msi')
            return new Response(null, { status: 302, headers: { location: 'https://files.example.com/kasir-1.4.0.msi' } });
        if (url === 'https://files.example.com/kasir-1.4.0.msi')
            return new Response(null, { status: 200, headers: { 'content-length': '1048576' } });
        if (url === 'https://cdn.example.com/evil.exe')
            return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } });
        return realFetch(input, init);
    });
    await runMigrations();
    await seedDefaultData();
    server = createApp().listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
    globalThis.fetch = realFetch;
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(process.env.LOCAL_PUBLIC_DIR, { recursive: true, force: true });
});
async function api(p, init = {}) {
    const response = await realFetch(`${base}${p}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
        body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : {}, headers: response.headers };
}
async function buyProject(waNumber, extra = {}) {
    const order = await api('/api/orders/checkout', { method: 'POST', json: { productSlug: 'releasehub', plan: 'monthly', title: 'Kasir Pro', organizer: 'PT Contoh', waNumber, ...extra } });
    expect(order.status).toBe(201);
    await api(`/api/orders/${order.body.orderId}/approve`, { method: 'POST', headers: { 'X-Internal-Secret': 'internal-test-secret' } });
    return (await api(`/api/orders/${order.body.orderId}`)).body.releaseHub;
}
describe('ReleaseHub', () => {
    it('orders semantic versions correctly', () => {
        expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
        expect(compareVersions('2.0.0-beta.2', '2.0.0-beta.10')).toBeLessThan(0);
        expect(compareVersions('2.0.0', '2.0.0-rc.1')).toBeGreaterThan(0);
        expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    });
    it('provisions one project per purchase and serves update checks', async () => {
        const rh = await buyProject('081277770000');
        expect(rh.projectId).toMatch(/^rh_[0-9a-f]{12}$/);
        expect(rh.apiKey).toMatch(/^rhk_live_/);
        const auth = { Authorization: `Bearer ${rh.apiKey}` };
        // A second purchase from the same number is a second project; a renewal extends the first.
        const second = await buyProject('081277770000');
        expect(second.projectId).not.toBe(rh.projectId);
        const renewed = await buyProject('081277770000', { renewRef: rh.projectId });
        expect(renewed.projectId).toBe(rh.projectId);
        expect(Date.parse(renewed.expiresAt)).toBeGreaterThan(Date.parse(rh.expiresAt));
        expect((await api('/api/rh/v1/project')).status).toBe(401);
        expect((await api('/api/rh/v1/project', { method: 'PATCH', headers: auth, json: { webhookUrl: 'http://127.0.0.1/hook' } })).status).toBe(400);
        expect((await api('/api/rh/v1/project', { method: 'PATCH', headers: auth, json: { webhookUrl: 'https://hooks.example.com/rh' } })).status).toBe(200);
        expect((await api('/api/rh/v1/project/versions', { method: 'POST', headers: auth, json: { version: 'v1' } })).status).toBe(400);
        const created = await api('/api/rh/v1/project/versions', {
            method: 'POST', headers: auth,
            json: { version: '1.1.0', notes: [{ type: 'added', text: 'Ekspor PDF' }, { type: 'fixed', text: 'Crash saat cetak' }], mandatory: true, silentArgs: '/S' },
        });
        expect(created.status).toBe(201);
        expect((await api('/api/rh/v1/project/versions', { method: 'POST', headers: auth, json: { version: '1.1.0' } })).status).toBe(409);
        const savedNotes = [
            { type: 'added', text: 'Impor data pelanggan' },
            { type: 'fixed', text: 'Gagal saat ekspor laporan' },
        ];
        const saved = await api('/api/rh/v1/project/versions/1.1.0', {
            method: 'PATCH', headers: auth,
            json: { notes: savedNotes, mandatory: true, silentArgs: '/S' },
        });
        expect(saved.status).toBe(200);
        expect(saved.body.version.notes).toEqual(savedNotes);
        expect((await api('/api/rh/v1/project', { headers: auth })).body.versions.find((version) => version.version === '1.1.0').notes).toEqual(savedNotes);
        // Publishing without a file is refused; only installer file types are accepted.
        expect((await api('/api/rh/v1/project/versions/1.1.0/publish', { method: 'POST', headers: auth })).status).toBe(409);
        expect((await api('/api/rh/v1/project/versions/1.1.0/upload-url', { method: 'POST', headers: auth, json: { fileName: 'notes.txt' } })).status).toBe(400);
        const prepared = await api('/api/rh/v1/project/versions/1.1.0/upload-url', { method: 'POST', headers: auth, json: { fileName: 'KasirPro Setup 1.1.0.exe' } });
        expect(prepared.body.fileName).toBe('KasirPro_Setup_1.1.0.exe');
        const installer = Buffer.from('MZ fake silent installer');
        const uploaded = await realFetch(`${base}${prepared.body.upload.url}`, { method: 'PUT', headers: auth, body: installer });
        expect(uploaded.status).toBe(200);
        // Nothing is visible publicly before publish.
        expect((await api(`/api/rh/v1/projects/${rh.projectId}/latest?current=1.0.0`)).body.updateAvailable).toBe(false);
        const publishNotes = [{ type: 'changed', text: 'Catatan tersimpan saat publikasi' }];
        const published = await api('/api/rh/v1/project/versions/1.1.0/publish', {
            method: 'POST', headers: auth,
            json: { notes: publishNotes, mandatory: true, silentArgs: '/S' },
        });
        expect(published.body.version.notes).toEqual(publishNotes);
        expect(published.body.version.file).toMatchObject({ size: installer.length, sha256: createHash('sha256').update(installer).digest('hex'), silentArgs: '/S' });
        const check = await api(`/api/rh/v1/projects/${rh.projectId}/latest?current=1.0.0`);
        expect(check.body).toMatchObject({ ok: true, updateAvailable: true, mandatory: true, latest: { version: '1.1.0' } });
        expect(check.body.changes[0].notes).toEqual(publishNotes);
        expect((await api(`/api/rh/v1/projects/${rh.projectId}/latest?current=1.1.0`)).body.updateAvailable).toBe(false);
        const download = await realFetch(`${base}${new URL(check.body.latest.file.url).pathname}`);
        expect(Buffer.from(await download.arrayBuffer()).equals(installer)).toBe(true);
        // A signed webhook went out on publish.
        await new Promise((resolve) => setTimeout(resolve, 50));
        const hook = webhooks.find((w) => JSON.parse(w.body).event === 'version.published');
        expect(hook).toBeTruthy();
        const expected = `sha256=${createHmac('sha256', rh.webhookSecret).update(`${hook.headers['X-ReleaseHub-Timestamp']}.${hook.body}`).digest('hex')}`;
        expect(hook.headers['X-ReleaseHub-Signature']).toBe(expected);
        // Published versions cannot get a different file.
        expect((await api('/api/rh/v1/project/versions/1.1.0/upload-url', { method: 'POST', headers: auth, json: { fileName: 'other.exe' } })).status).toBe(409);
        const unpublished = await api('/api/rh/v1/project/versions/1.1.0/unpublish', { method: 'POST', headers: auth });
        expect(unpublished.body.version.notes).toEqual(publishNotes);
        expect((await api(`/api/rh/v1/projects/${rh.projectId}/latest?current=1.0.0`)).body.updateAvailable).toBe(false);
        const republished = await api('/api/rh/v1/project/versions/1.1.0/publish', { method: 'POST', headers: auth });
        expect(republished.body.version.notes).toEqual(publishNotes);
        expect((await api(`/api/rh/v1/projects/${rh.projectId}/latest?current=1.0.0`)).body.changes[0].notes).toEqual(publishNotes);
    });
    it('copies GitHub Release installers into private storage and returns a protected updater URL', async () => {
        const rh = await buyProject('081266660000');
        const auth = { Authorization: `Bearer ${rh.apiKey}` };
        await api('/api/rh/v1/project/versions', { method: 'POST', headers: auth, json: { version: '1.3.0', silentArgs: '/S' } });
        const link = (version, json) => api(`/api/rh/v1/project/versions/${version}/file-url`, { method: 'POST', headers: auth, json });
        expect((await link('1.3.0', { url: 'http://github.com/acme/kasir/releases/download/v1.3.0/KasirPro-Setup-1.3.0.exe' })).status).toBe(400);
        expect((await link('1.3.0', { url: 'https://localhost/x.exe' })).status).toBe(400);
        expect((await link('1.3.0', { url: 'https://github.com/acme/private-repo/releases/download/v1/app.exe' })).body.error).toBe('github_release_not_found');
        expect((await link('1.3.0', { url: 'https://github.com/acme/kasir/releases/download/v1.3.0/Missing.exe' })).body.error).toBe('github_asset_not_found');
        expect((await link('1.3.0', { url: 'https://github.com/acme/kasir/releases/download/v1.3.0/KasirPro-Setup-1.3.0.exe', sha256: 'cd'.repeat(32) })).body.error).toBe('checksum_mismatch');
        const linked = await link('1.3.0', { url: 'https://github.com/acme/kasir/releases/download/v1.3.0/KasirPro-Setup-1.3.0.exe' });
        expect(linked.body.version.file).toMatchObject({ source: 'r2', size: 73400320, sha256: 'ab'.repeat(32), name: 'KasirPro-Setup-1.3.0.exe' });
        await api('/api/rh/v1/project/versions/1.3.0', {
            method: 'PATCH', headers: auth, json: { notes: [{ type: 'changed', text: 'Perbaikan stabilitas.' }] },
        });
        await api('/api/rh/v1/project/versions/1.3.0/publish', { method: 'POST', headers: auth });
        const check = await api(`/api/rh/v1/projects/${rh.projectId}/latest?current=1.2.0`);
        expect(check.body.latest.file.url).toBe(`${config.appUrl}/api/rh/v1/projects/${rh.projectId}/versions/1.3.0/download`);
        const releaseDownload = await realFetch(`${base}${new URL(check.body.latest.file.url).pathname}`);
        expect(Buffer.from(await releaseDownload.arrayBuffer()).equals(Buffer.from('MZ imported from GitHub'))).toBe(true);
        // Arbitrary external URLs are no longer used as public download origins.
        await api('/api/rh/v1/project/versions', { method: 'POST', headers: auth, json: { version: '1.4.0' } });
        expect((await link('1.4.0', { url: 'https://cdn.example.com/kasir-1.4.0.msi', sha256: 'ef'.repeat(32) })).body.error).toBe('github_asset_required');
    });
    it('answers unknown API routes with JSON and lists endpoints', async () => {
        const missing = await api('/api/lm/v1/activate');
        expect(missing.status).toBe(404);
        expect(missing.body.error).toBe('not_found');
        expect((await api('/api')).body.apis.releaseHub.endpoints.length).toBeGreaterThan(3);
        expect((await api('/api/rh/v1')).body.name).toBe('ReleaseHub API v1');
    });
    it('lets only the admin upload product icons and screenshots', async () => {
        const product = (await api('/api/products/releasehub')).body;
        const png = `data:image/png;base64,${Buffer.from('fake png bytes').toString('base64')}`;
        expect((await api(`/api/products/${product.id}/media`, { method: 'POST', json: { kind: 'icon', data: png } })).status).toBe(401);
        const admin = { Authorization: `Bearer ${jwt.sign({ sub: 'admin-test', role: 'owner' }, config.jwtSecret)}` };
        expect((await api(`/api/products/${product.id}/media`, { method: 'POST', headers: admin, json: { kind: 'icon', data: 'data:text/html;base64,PGgxPg==' } })).status).toBe(400);
        const icon = await api(`/api/products/${product.id}/media`, { method: 'POST', headers: admin, json: { kind: 'icon', data: png } });
        expect(icon.body.url).toMatch(/^\/api\/media\/product-media\/releasehub\/icon-[0-9a-f]{8}\.png$/);
        const shot = await api(`/api/products/${product.id}/media`, { method: 'POST', headers: admin, json: { kind: 'screenshot', data: png } });
        const listed = (await api('/api/products/releasehub')).body;
        expect(listed.icon).toBe(icon.body.url);
        expect(JSON.parse(listed.screenshots)).toEqual([shot.body.url]);
        expect((await realFetch(`${base}${icon.body.url}`)).status).toBe(200);
        await api(`/api/products/${product.id}/screenshots`, { method: 'DELETE', headers: admin, json: { url: shot.body.url } });
        expect(JSON.parse((await api('/api/products/releasehub')).body.screenshots)).toEqual([]);
        expect((await realFetch(`${base}${shot.body.url}`)).status).toBe(404);
    });
    it('reports component status', async () => {
        const status = await api('/api/status');
        expect(status.status).toBe(200);
        expect(status.body.components.map((c) => c.id)).toEqual(expect.arrayContaining(['store', 'api', 'database', 'otp', 'support', 'payments']));
        expect(status.body.components.find((c) => c.id === 'database').state).toBe('operational');
    });
});
