import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../config.js', () => ({
    config: {
        waGatewayUrl: 'https://gateway.test',
        waGatewayToken: 'internal-test-token',
        waGatewayAdminToken: 'admin-test-token',
    },
}));
import { requestWaGateway } from './waGatewayClient.js';
afterEach(() => {
    vi.unstubAllGlobals();
});
describe('WhatsApp gateway client', () => {
    it('sends internal requests with the gateway bearer token', async () => {
        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);
        await expect(requestWaGateway('/bot/status')).resolves.toEqual({ ok: true });
        const [url, options] = fetchMock.mock.calls[0];
        expect(url).toBe('https://gateway.test/bot/status');
        expect(options.headers.Authorization).toBe('Bearer internal-test-token');
        expect(options.signal).toBeInstanceOf(AbortSignal);
    });
    it('does not expose gateway response bodies when a request fails', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'sensitive backend details' }), { status: 503 })));
        await expect(requestWaGateway('/bot/send', { method: 'POST', body: {} }))
            .rejects.toThrow('WhatsApp sedang tidak tersedia.');
    });
});
