import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
process.env.NODE_ENV = 'test';
process.env.BOT_SETUP_KEY = 'test-setup-key';
process.env.BOT_API_BASE = 'http://bot.example.invalid';
process.env.INTERNAL_API_SECRET = 'test-internal-secret';
process.env.WA_GATEWAY_ADMIN_TOKEN = 'test-admin-token';
// @ts-expect-error Exercise the JavaScript module used by the production API.
const { configRoutes } = await import('./config.js?runtime');
let server;
let base = '';
const nativeFetch = globalThis.fetch;
beforeAll(() => {
    const app = express();
    app.use(express.json());
    app.use('/api/config', configRoutes);
    server = app.listen(0);
    const address = server.address();
    if (!address || typeof address === 'string')
        throw new Error('Express test server did not bind to a TCP port');
    base = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
    vi.unstubAllGlobals();
    await new Promise((resolve) => server.close(() => resolve()));
});
describe('WhatsApp setup endpoint production JavaScript runtime', () => {
    it('supports authenticated GET polling without exposing the pairing QR publicly', async () => {
        const botFetch = vi.fn(async (input) => new Response(JSON.stringify(String(input).endsWith('/regenerate')
            ? { ok: true, regenerating: true }
            : { ready: false, qr: null, connectionState: 'connecting' }), { status: String(input).endsWith('/regenerate') ? 202 : 200, headers: { 'Content-Type': 'application/json' } }));
        vi.stubGlobal('fetch', botFetch);
        const denied = await nativeFetch(`${base}/api/config/whatsapp-setup`);
        expect(denied.status).toBe(401);
        expect(botFetch).not.toHaveBeenCalled();
        for (let attempt = 0; attempt < 31; attempt += 1) {
            const response = await nativeFetch(`${base}/api/config/whatsapp-setup`, {
                headers: { 'X-Bot-Setup-Key': 'test-setup-key' },
            });
            expect(response.status).toBe(200);
            expect(await response.json()).toMatchObject({ ok: true, ready: false, image: null });
        }
        expect(botFetch).toHaveBeenCalledTimes(31);
        expect(botFetch).toHaveBeenCalledWith('http://bot.example.invalid/bot/qr', expect.objectContaining({ headers: { Authorization: 'Bearer test-admin-token' } }));
        const deniedReset = await nativeFetch(`${base}/api/config/whatsapp-setup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'regenerate' }),
        });
        expect(deniedReset.status).toBe(401);
        expect(botFetch).toHaveBeenCalledTimes(31);
        const reset = await nativeFetch(`${base}/api/config/whatsapp-setup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: 'test-setup-key', action: 'regenerate' }),
        });
        expect(reset.status).toBe(202);
        expect(await reset.json()).toMatchObject({ ok: true, regenerating: true, image: null });
        expect(botFetch).toHaveBeenLastCalledWith('http://bot.example.invalid/bot/qr/regenerate', expect.objectContaining({
            method: 'POST',
            headers: { Authorization: 'Bearer test-admin-token', 'Content-Type': 'application/json' },
            body: '{}',
        }));
    });
});
