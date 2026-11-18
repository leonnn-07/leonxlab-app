import { config } from '../config.js';
const RESPONSE_HEADERS = [
    'content-type',
    'cache-control',
    'ratelimit-limit',
    'ratelimit-remaining',
    'ratelimit-reset',
    'retry-after',
    'access-control-allow-origin',
    'access-control-allow-credentials',
    'access-control-allow-methods',
    'access-control-allow-headers',
    'access-control-max-age',
    'access-control-expose-headers',
    'vary',
];
export async function proxyOtpRequest(req, res) {
    try {
        const url = new URL(req.originalUrl, config.waGatewayUrl);
        const clientIp = req.ip || req.socket.remoteAddress;
        if (!clientIp)
            throw new Error('Cannot determine caller IP for the legacy OTP proxy.');
        const headers = { 'X-Forwarded-For': clientIp };
        for (const name of [
            'authorization',
            'cookie',
            'content-type',
            'accept',
            'origin',
            'access-control-request-method',
            'access-control-request-headers',
        ]) {
            const value = req.get(name);
            if (value)
                headers[name] = value;
        }
        const method = req.method.toUpperCase();
        const body = method === 'GET' || method === 'HEAD' || req.body === undefined
            ? undefined
            : JSON.stringify(req.body);
        const response = await fetch(url, {
            method,
            headers,
            body,
            signal: AbortSignal.timeout(30_000),
        });
        for (const name of RESPONSE_HEADERS) {
            const value = response.headers.get(name);
            if (value)
                res.setHeader(name, value);
        }
        res.setHeader('Deprecation', 'true');
        res.setHeader('Link', '<https://lma1s-wa.leonxlab.com/api/otp/v1>; rel="successor-version"');
        const payload = Buffer.from(await response.arrayBuffer());
        return res.status(response.status).send(payload);
    }
    catch (error) {
        console.error('[otp-proxy] gateway request failed', { errorName: error instanceof Error ? error.name : 'Error' });
        return res.status(503).json({
            ok: false,
            error: 'gateway_unavailable',
            message: 'Layanan OTP sedang tidak tersedia.',
        });
    }
}
