"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.licenseManagerRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const auth_js_1 = require("../middleware/auth.js");
const lmService_js_1 = require("../services/lmService.js");
/** Public License Manager API v1 — documented at /docs/license-manager. */
exports.licenseManagerRoutes = (0, express_1.Router)();
const clientLimiter = (0, express_rate_limit_1.default)({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited' } });
const managementLimiter = (0, express_rate_limit_1.default)({ windowMs: 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited' } });
function fail(res, error) {
    if (error instanceof lmService_js_1.LmError)
        return res.status(error.status).json({ ok: false, error: error.code, message: error.message });
    throw error;
}
const ClientBody = zod_1.z.object({
    accountId: zod_1.z.string().regex(/^lm_[0-9a-f]{12}$/),
    licenseKey: zod_1.z.string().min(16).max(40),
    deviceId: zod_1.z.string().min(4).max(128),
    deviceName: zod_1.z.string().max(120).optional(),
});
// ── client (inside the customer's app, no secret) ───────────────────────────
for (const action of ['activate', 'validate', 'deactivate']) {
    exports.licenseManagerRoutes.post(`/v1/${action}`, clientLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
        const parsed = ClientBody.safeParse(req.body);
        if (!parsed.success)
            return res.status(400).json({ ok: false, error: 'invalid_request', message: 'accountId, licenseKey dan deviceId wajib diisi' });
        try {
            const result = await lmService_js_1.lmService[action](parsed.data);
            return res.json({ ok: true, ...result });
        }
        catch (error) {
            return fail(res, error);
        }
    }));
}
// ── management (server-side, Authorization: Bearer lmk_live_...) ─────────────
exports.licenseManagerRoutes.use('/v1/licenses', managementLimiter);
exports.licenseManagerRoutes.get('/v1/account', managementLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    try {
        const account = await lmService_js_1.lmService.authenticate(req.headers.authorization);
        return res.json({ ok: true, accountId: account.accountId, expiresAt: account.expiresAt, publicKey: account.publicKey });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.licenseManagerRoutes.post('/v1/licenses', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        product: zod_1.z.string().trim().max(60).regex(/^[\w .-]+$/).optional(),
        customerRef: zod_1.z.string().trim().max(120).optional(),
        maxActivations: zod_1.z.number().int().min(1).max(10_000).optional(),
        expiresAt: zod_1.z.string().datetime().nullable().optional(),
        metadata: zod_1.z.record(zod_1.z.unknown()).optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const account = await lmService_js_1.lmService.authenticate(req.headers.authorization);
        return res.status(201).json({ ok: true, license: await lmService_js_1.lmService.createLicense(account, parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.licenseManagerRoutes.get('/v1/licenses', (0, auth_js_1.asyncRoute)(async (req, res) => {
    try {
        const account = await lmService_js_1.lmService.authenticate(req.headers.authorization);
        const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
        const offset = Math.max(0, Number(req.query.offset) || 0);
        const licenses = await lmService_js_1.lmService.listLicenses(account, {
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
exports.licenseManagerRoutes.patch('/v1/licenses/:licenseKey', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        status: zod_1.z.enum(['active', 'revoked']).optional(),
        maxActivations: zod_1.z.number().int().min(1).max(10_000).optional(),
        expiresAt: zod_1.z.string().datetime().nullable().optional(),
        customerRef: zod_1.z.string().trim().max(120).optional(),
        metadata: zod_1.z.record(zod_1.z.unknown()).optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const account = await lmService_js_1.lmService.authenticate(req.headers.authorization);
        return res.json({ ok: true, license: await lmService_js_1.lmService.updateLicense(account, String(req.params.licenseKey), parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.licenseManagerRoutes.post('/v1/account/rotate-key', managementLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    try {
        const account = await lmService_js_1.lmService.authenticate(req.headers.authorization);
        return res.json({ ok: true, apiKey: await lmService_js_1.lmService.rotateKey(account) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
