import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { asyncRoute } from '../middleware/auth.js';
import { LmError, lmService } from '../services/lmService.js';
/** Public License Manager API v1 — documented at /docs/license-manager. */
export const licenseManagerRoutes = Router();
const clientLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited' } });
const managementLimiter = rateLimit({ windowMs: 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited' } });
function fail(res, error) {
    if (error instanceof LmError)
        return res.status(error.status).json({ ok: false, error: error.code, message: error.message });
    throw error;
}
const ClientBody = z.object({
    accountId: z.string().regex(/^lm_[0-9a-f]{12}$/),
    licenseKey: z.string().min(16).max(40),
    deviceId: z.string().min(4).max(128),
    deviceName: z.string().max(120).optional(),
});
// ── client (inside the customer's app, no secret) ───────────────────────────
for (const action of ['activate', 'validate', 'deactivate']) {
    licenseManagerRoutes.post(`/v1/${action}`, clientLimiter, asyncRoute(async (req, res) => {
        const parsed = ClientBody.safeParse(req.body);
        if (!parsed.success)
            return res.status(400).json({ ok: false, error: 'invalid_request', message: 'accountId, licenseKey dan deviceId wajib diisi' });
        try {
            const result = await lmService[action](parsed.data);
            return res.json({ ok: true, ...result });
        }
        catch (error) {
            return fail(res, error);
        }
    }));
}
// ── management (server-side, Authorization: Bearer lmk_live_...) ─────────────
licenseManagerRoutes.use('/v1/licenses', managementLimiter);
licenseManagerRoutes.get('/v1/account', managementLimiter, asyncRoute(async (req, res) => {
    try {
        const account = await lmService.authenticate(req.headers.authorization);
        return res.json({ ok: true, accountId: account.accountId, expiresAt: account.expiresAt, publicKey: account.publicKey });
    }
    catch (error) {
        return fail(res, error);
    }
}));
licenseManagerRoutes.post('/v1/licenses', asyncRoute(async (req, res) => {
    const parsed = z.object({
        product: z.string().trim().max(60).regex(/^[\w .-]+$/).optional(),
        customerRef: z.string().trim().max(120).optional(),
        maxActivations: z.number().int().min(1).max(10_000).optional(),
        expiresAt: z.string().datetime().nullable().optional(),
        metadata: z.record(z.unknown()).optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const account = await lmService.authenticate(req.headers.authorization);
        return res.status(201).json({ ok: true, license: await lmService.createLicense(account, parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
licenseManagerRoutes.get('/v1/licenses', asyncRoute(async (req, res) => {
    try {
        const account = await lmService.authenticate(req.headers.authorization);
        const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
        const offset = Math.max(0, Number(req.query.offset) || 0);
        const licenses = await lmService.listLicenses(account, {
            product: typeof req.query.product === 'string' ? req.query.product : undefined,
            status: typeof req.query.status === 'string' ? req.query.status : undefined,
            limit,
            offset,
        });
        return res.json({ ok: true, licenses, limit, offset });
    }
    catch (error) {
        return fail(res, error);
    }
}));
licenseManagerRoutes.patch('/v1/licenses/:licenseKey', asyncRoute(async (req, res) => {
    const parsed = z.object({
        status: z.enum(['active', 'revoked']).optional(),
        maxActivations: z.number().int().min(1).max(10_000).optional(),
        expiresAt: z.string().datetime().nullable().optional(),
        customerRef: z.string().trim().max(120).optional(),
        metadata: z.record(z.unknown()).optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const account = await lmService.authenticate(req.headers.authorization);
        return res.json({ ok: true, license: await lmService.updateLicense(account, String(req.params.licenseKey), parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
licenseManagerRoutes.post('/v1/account/rotate-key', managementLimiter, asyncRoute(async (req, res) => {
    try {
        const account = await lmService.authenticate(req.headers.authorization);
        return res.json({ ok: true, apiKey: await lmService.rotateKey(account) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
