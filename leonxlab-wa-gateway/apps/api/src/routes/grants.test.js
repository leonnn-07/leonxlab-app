import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
process.env.INTERNAL_API_SECRET = 'internal-test-secret';
process.env.LOCAL_PUBLIC_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'grant-pub-'));
process.env.LOCAL_PRIVATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'grant-priv-'));
const { createApp } = await import('../index.js');
const { getDb } = await import('@database/connection');
const { runMigrations } = await import('@database/migrations');
const { seedDefaultData } = await import('../seed.js');
const { config } = await import('../config.js');
const realFetch = globalThis.fetch;
const botCalls = [];
let base = '';
let server;
const admin = { Authorization: `Bearer ${jwt.sign({ sub: 'admin-1', role: 'owner', phone: '+6285900000001' }, config.jwtSecret)}` };
const user = { Authorization: `Bearer ${jwt.sign({ sub: 'user-1', role: 'user', phone: '+6281211112222' }, config.jwtSecret)}` };
beforeAll(async () => {
    globalThis.fetch = vi.fn(async (input, init) => {
        const url = String(input);
        if (url.includes('127.0.0.1:4002')) {
            botCalls.push(url);
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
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
    for (const dir of [process.env.LOCAL_PUBLIC_DIR, process.env.LOCAL_PRIVATE_DIR])
        fs.rmSync(dir, { recursive: true, force: true });
});
async function api(p, init = {}) {
    const response = await realFetch(`${base}${p}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
        body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    });
    const text = await response.text();
    let body = {};
    try {
        body = text ? JSON.parse(text) : {};
    }
    catch {
        body = { text };
    }
    return { status: response.status, body };
}
describe('admin assignment, user licenses and protected app downloads', () => {
    it('assigns licensed products in any quantity and lists them per user', async () => {
        const projects = await api('/api/admin/grants', { method: 'POST', headers: admin, json: { phone: '085900000001', name: 'Owner', productId: 'releasehub', quantity: 2, days: 365, title: 'Kasir' } });
        expect(projects.status).toBe(201);
        expect(projects.body.issued.map((i) => i.identifier)).toHaveLength(2);
        expect(projects.body.issued.every((i) => /^rh_/.test(i.identifier))).toBe(true);
        const dx3 = await api('/api/admin/grants', { method: 'POST', headers: admin, json: { phone: '081211112222', name: 'Budi', productId: 'donasix3', quantity: 1, days: 30, title: 'Jamuan Kasih', organizer: 'Getsemane' } });
        expect(dx3.status).toBe(201);
        expect(botCalls.some((u) => u.includes('notify-license'))).toBe(false);
        expect((await api('/api/admin/grants', { method: 'POST', headers: user, json: { phone: '081211112222', productId: 'donasix3' } })).status).toBe(403);
        const mine = await api('/api/customers/me/entitlements', { headers: admin });
        const rh = mine.body.items.filter((i) => i.kind === 'releasehub');
        expect(rh.map((i) => i.title).sort()).toEqual(['Kasir 1', 'Kasir 2']);
        expect(rh.every((i) => i.source === 'admin' && i.status === 'active')).toBe(true);
        expect(Date.parse(rh[0].expiresAt) - Date.now()).toBeGreaterThan(360 * 86_400_000);
        const budi = await api('/api/customers/me/entitlements', { headers: user });
        expect(budi.body.items).toEqual([expect.objectContaining({ kind: 'license', productName: 'Fabiola', title: 'Jamuan Kasih' })]);
        expect((await api('/api/customers/internal/whatsapp/6281211112222')).status).toBe(401);
        const botSummary = await api('/api/customers/internal/whatsapp/6281211112222', {
            headers: { 'X-Internal-Secret': 'internal-test-secret' },
        });
        expect(botSummary.status).toBe(200);
        expect(botSummary.body.items).toEqual([expect.objectContaining({ productName: 'Fabiola', title: 'Jamuan Kasih' })]);
        expect(botSummary.body.consoles).toEqual(expect.objectContaining({ releaseHub: [], licenseManager: [], lxpay: [], lxotp: [] }));
        const licenses = await api('/api/licenses', { headers: admin });
        expect(licenses.body.find((l) => l.title === 'Jamuan Kasih')).toMatchObject({ productName: 'Fabiola', customerPhone: '6281211112222' });
        const all = await api('/api/admin/entitlements', { headers: admin });
        expect(all.body.length).toBeGreaterThanOrEqual(3);
    });
    it('serves free apps only through short-lived, IP-bound links with an optional install password', async () => {
        const created = await api('/api/products', { method: 'POST', headers: admin, json: {
                name: 'DSTC Agitator: Rebuilt Version', description: 'Aplikasi kontrol agitator versi rebuilt.', category: 'Desktop Software',
                platform: 'Windows', version: '2.0.0', price: 0, features: [], screenshots: [],
            } });
        expect(created.status).toBe(201);
        const productId = created.body.productId;
        const product = (await api('/api/products')).body.find((p) => p.id === productId);
        expect(product.slug).toBe('dstc-agitator-rebuilt-version');
        expect((await api(`/api/products/${product.slug}`)).body.plans).toEqual([]);
        const installer = Buffer.from('MZ fake agitator installer');
        const uploaded = await realFetch(`${base}/api/admin/apps/${productId}/file?fileName=${encodeURIComponent('DSTC Agitator Setup.exe')}&version=2.0.0`, { method: 'PUT', headers: { ...admin, 'Content-Type': 'application/octet-stream' }, body: installer });
        expect(uploaded.status).toBe(200);
        const ticket = (password) => api(`/api/downloads/apps/${product.slug}/ticket`, { method: 'POST', headers: user, json: password ? { password } : {} });
        expect((await ticket()).body.error).toBe('license_required');
        expect((await api(`/api/admin/apps/${productId}`, { method: 'PATCH', headers: admin, json: { password: 'rahasia', access: 'granted' } })).body.download).toMatchObject({ hasPassword: true, access: 'granted' });
        expect((await api(`/api/products/${product.slug}`)).body.download).toMatchObject({ requiresPassword: true, fileName: 'DSTC_Agitator_Setup.exe', fileSize: installer.length });
        expect((await api(`/api/downloads/apps/${product.slug}/ticket`, { method: 'POST', json: {} })).status).toBe(401);
        expect((await ticket('rahasia')).body.error).toBe('not_granted');
        await api('/api/admin/grants', { method: 'POST', headers: admin, json: { phone: '081211112222', productId } });
        expect((await ticket()).body.error).toBe('password_required');
        expect((await ticket('salah')).body.error).toBe('password_invalid');
        await getDb().run('UPDATE app_grants SET phone = ? WHERE productId = ? AND phone = ?', ['081211112222', productId, '6281211112222']);
        expect((await api('/api/downloads/whatsapp/ticket', {
            method: 'POST', json: { phone: '6281211112222', slug: product.slug },
        })).status).toBe(403);
        const botTicket = await api('/api/downloads/whatsapp/ticket', {
            method: 'POST',
            headers: { 'X-Internal-Secret': 'internal-test-secret' },
            json: { phone: '6281211112222', slug: product.slug, password: 'rahasia' },
        });
        expect(botTicket.status).toBe(200);
        expect(botTicket.body).toMatchObject({ ok: true, expiresIn: 60 });
        expect(botTicket.body.url).toMatch(/^\/api\/downloads\/t\/[\w-]{32}$/);
        await getDb().run('UPDATE app_grants SET phone = ? WHERE productId = ? AND phone = ?', ['6281211112222', productId, '081211112222']);
        const previousLimit = process.env.MAX_DOWNLOADS_PER_PURCHASE;
        process.env.MAX_DOWNLOADS_PER_PURCHASE = '1';
        const ok = await ticket('rahasia');
        expect(ok.body.url).toMatch(/^\/api\/downloads\/t\/[\w-]{32}$/);
        const download = await realFetch(`${base}${ok.body.url}`);
        expect(download.headers.get('content-disposition')).toContain('DSTC_Agitator_Setup.exe');
        expect(Buffer.from(await download.arrayBuffer()).equals(installer)).toBe(true);
        expect((await realFetch(`${base}${ok.body.url}`)).status).toBe(410);
        expect((await ticket('rahasia')).body.error).toBe('download_limit_reached');
        if (previousLimit === undefined)
            delete process.env.MAX_DOWNLOADS_PER_PURCHASE;
        else
            process.env.MAX_DOWNLOADS_PER_PURCHASE = previousLimit;
        // The same link opened from another device (different IP) is refused.
        const copied = await realFetch(`${base}${ok.body.url}`, { headers: { 'X-Forwarded-For': '203.0.113.9' } });
        expect(copied.status).toBe(410);
        expect((await realFetch(`${base}/api/downloads/t/not-a-ticket`)).status).toBe(410);
        const budi = await api('/api/customers/me/entitlements', { headers: user });
        expect(budi.body.downloads).toEqual([expect.objectContaining({ slug: product.slug, requiresPassword: true })]);
        expect(budi.body.items.some((i) => i.kind === 'app' && i.productName === 'DSTC Agitator: Rebuilt Version')).toBe(true);
        expect((await api(`/api/admin/apps/${productId}`, { headers: admin })).body.download.downloads).toBe(1);
    });
});
