import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
function matchesApiKey(supplied, expected) {
    const actualBytes = Buffer.from(supplied);
    const expectedBytes = Buffer.from(expected);
    return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}
function ownerJidFrom(env) {
    let number = String(env.OWNER_NUMBER || '').replace(/\D/g, '');
    if (number.startsWith('0'))
        number = `62${number.slice(1)}`;
    else if (number.startsWith('8'))
        number = `62${number}`;
    return /^\d{8,15}$/.test(number) ? `${number}@s.whatsapp.net` : '';
}
export function createPingOwnerRouter({ env = process.env, botBaseUrl = config.botBaseUrl, internalSecret = config.internalApiSecret, fetchImpl = fetch, } = {}) {
    const router = Router();
    const limiter = rateLimit({ windowMs: 60 * 1000, max: 3, standardHeaders: true, legacyHeaders: false });
    router.get('/', limiter, async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        const expectedKey = String(env.API_KEY || '');
        if (!expectedKey)
            return res.status(503).json({ ok: false, error: 'ping_not_configured', message: 'API_KEY belum dikonfigurasi.' });
        const queryKey = typeof req.query.api_key === 'string' ? req.query.api_key : '';
        const suppliedKey = req.get('x-api-key') || queryKey;
        if (!suppliedKey || !matchesApiKey(suppliedKey, expectedKey)) {
            return res.status(401).json({ ok: false, error: 'unauthorized' });
        }
        const jid = ownerJidFrom(env);
        if (!jid)
            return res.status(503).json({ ok: false, error: 'owner_not_configured', message: 'OWNER_NUMBER belum dikonfigurasi dengan benar.' });
        if (!internalSecret)
            return res.status(503).json({ ok: false, error: 'gateway_not_configured' });
        try {
            const response = await fetchImpl(`${botBaseUrl}/bot/send`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${internalSecret}` },
                body: JSON.stringify({ jid, text: 'Ping! Gateway aktif & sesi terjaga.' }),
                signal: AbortSignal.timeout(10_000),
            });
            if (!response.ok) {
                console.error(`[ping-owner] WhatsApp gateway returned HTTP ${response.status}`);
                return res.status(503).json({ ok: false, error: 'gateway_unavailable' });
            }
            return res.json({ ok: true, sent: true });
        }
        catch (error) {
            console.error('[ping-owner] WhatsApp ping failed:', error);
            return res.status(503).json({ ok: false, error: 'gateway_unavailable' });
        }
    });
    return router;
}
export const pingOwnerRoutes = createPingOwnerRouter();
