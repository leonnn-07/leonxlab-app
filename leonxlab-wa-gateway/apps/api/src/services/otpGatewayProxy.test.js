import express from 'express';
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../config.js', () => ({
    config: { waGatewayUrl: 'https://gateway.test' },
}));
import { proxyOtpRequest } from './otpGatewayProxy.js';
describe('legacy LxOTP proxy', () => {
    let server;
    let base;
    const fetchMock = vi.fn();
    const nativeFetch = globalThis.fetch;
    beforeAll(async () => {
        const app = express();
        app.use(express.json());
        app.use('/api/otp', (req, res) => { void proxyOtpRequest(req, res); });
        server = app.listen(0, '127.0.0.1');
        await new Promise((resolve) => server.once('listening', resolve));
        base = `http://127.0.0.1:${server.address().port}`;
        vi.stubGlobal('fetch', fetchMock);
    });
    afterEach(() => fetchMock.mockReset());
    afterAll(async () => {
        vi.unstubAllGlobals();
        await new Promise((resolve) => server.close(() => resolve()));
    });
    it('forwards the original auth, body, and allowed-origin response headers', async () => {
        fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true }), {
            status: 201,
            headers: {
                'content-type': 'application/json',
                'access-control-allow-origin': 'https://customer.test',
                'access-control-allow-credentials': 'true',
                vary: 'Origin',
            },
        }));
        const response = await nativeFetch(`${base}/api/otp/v1/send-otp`, {
            method: 'POST',
            headers: {
                Authorization: 'Bearer test-api-key',
                Origin: 'https://customer.test',
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ serviceCode: 'wa-otp', qty: 1 }),
        });
        expect(response.status).toBe(201);
        expect(response.headers.get('deprecation')).toBe('true');
        expect(response.headers.get('access-control-allow-origin')).toBe('https://customer.test');
        const [url, options] = fetchMock.mock.calls[0];
        expect(String(url)).toBe('https://gateway.test/api/otp/v1/send-otp');
        expect(options.method).toBe('POST');
        expect(options.headers).toMatchObject({
            authorization: 'Bearer test-api-key',
            origin: 'https://customer.test',
        });
        expect(options.body).toBe(JSON.stringify({ serviceCode: 'wa-otp', qty: 1 }));
    });
});
