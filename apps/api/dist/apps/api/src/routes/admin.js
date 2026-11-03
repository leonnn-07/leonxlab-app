"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminRoutes = void 0;
const express_1 = __importStar(require("express"));
const zod_1 = require("zod");
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const config_js_1 = require("../config.js");
const auth_js_1 = require("../middleware/auth.js");
const paymentPollingService_js_1 = require("../services/paymentPollingService.js");
const pakasirService_js_1 = require("../services/pakasirService.js");
const keepAliveService_js_1 = require("../services/keepAliveService.js");
const firebaseTokenService_js_1 = require("../services/firebaseTokenService.js");
const storageService_js_1 = require("../services/storageService.js");
const qrService_js_1 = require("../services/qrService.js");
const orderService_js_1 = require("../services/orderService.js");
const entitlementService_js_1 = require("../services/entitlementService.js");
const appDownloadService_js_1 = require("../services/appDownloadService.js");
exports.adminRoutes = (0, express_1.Router)();
function hasPaymentConfigSecret(header) {
    if (!config_js_1.config.paymentConfigSecret || typeof header !== 'string')
        return false;
    const a = Buffer.from(header);
    const b = Buffer.from(config_js_1.config.paymentConfigSecret);
    return a.length === b.length && (0, node_crypto_1.timingSafeEqual)(a, b);
}
// Owner updates GoPay tokens over WhatsApp → bot → this endpoint (shared secret, not a session).
exports.adminRoutes.put('/payment-integration/internal', (0, auth_js_1.asyncRoute)(async (req, res) => {
    if (!hasPaymentConfigSecret(req.headers['x-payment-config-secret'])) {
        return res.status(403).json({ ok: false, message: 'Internal payment configuration access denied' });
    }
    const body = req.body || {};
    await (0, paymentPollingService_js_1.savePaymentSettings)({
        merchantId: typeof body.merchantId === 'string' ? body.merchantId : undefined,
        bearerToken: typeof body.bearerToken === 'string' ? body.bearerToken : undefined,
        refreshCookie: typeof body.refreshCookie === 'string' ? body.refreshCookie : undefined,
        browserId: typeof body.browserId === 'string' ? body.browserId : undefined,
    });
    return res.json({ ok: true, message: 'Payment credentials updated securely.' });
}));
exports.adminRoutes.get('/payment-integration/internal', (req, res) => {
    if (!hasPaymentConfigSecret(req.headers['x-payment-config-secret'])) {
        return res.status(403).json({ ok: false, message: 'Internal payment configuration access denied' });
    }
    return res.json({ ok: true, ...(0, paymentPollingService_js_1.getPaymentIntegrationStatus)() });
});
exports.adminRoutes.use(auth_js_1.requireAdmin);
exports.adminRoutes.get('/payment-integration', (_req, res) => {
    return res.json({
        ok: true,
        ...(0, paymentPollingService_js_1.getPaymentIntegrationStatus)(),
        pakasir: { configured: (0, pakasirService_js_1.isPakasirConfigured)(), slug: config_js_1.config.pakasirSlug || null, webhookSecretConfigured: Boolean(config_js_1.config.pakasirWebhookSecret), webhookUrl: `${config_js_1.config.appUrl.replace(/\/$/, '')}/api/payments/pakasir/webhook` },
    });
});
exports.adminRoutes.put('/payment-integration', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const body = req.body || {};
    for (const key of ['merchantId', 'bearerToken', 'refreshCookie', 'browserId']) {
        if (body[key] !== undefined && typeof body[key] !== 'string')
            return res.status(400).json({ ok: false, message: `${key} invalid` });
    }
    await (0, paymentPollingService_js_1.savePaymentSettings)({
        merchantId: body.merchantId,
        bearerToken: body.bearerToken,
        refreshCookie: body.refreshCookie,
        browserId: body.browserId,
        amountScale: body.amountScale === undefined ? undefined : Number(body.amountScale),
    });
    return res.json({ ok: true, message: 'Payment integration updated. Tokens are stored server-side.' });
}));
exports.adminRoutes.get('/system', (0, auth_js_1.asyncRoute)(async (_req, res) => {
    const db = (0, connection_1.getDb)();
    return res.json({
        ok: true,
        database: db.dialect === 'postgres' ? 'supabase-postgres' : 'sqlite',
        storage: (0, storageService_js_1.isSupabaseStorageConfigured)() ? 'supabase-storage' : 'local-disk',
        realtime: (0, firebaseTokenService_js_1.isFirebaseConfigured)() ? 'firebase' : 'not-configured',
        pakasir: (0, pakasirService_js_1.isPakasirConfigured)(),
        keepAlive: (0, keepAliveService_js_1.getKeepAliveStatus)(),
    });
}));
exports.adminRoutes.post('/keepalive', (0, auth_js_1.asyncRoute)(async (_req, res) => {
    return res.json({ ok: true, ...(await (0, keepAliveService_js_1.runKeepAlive)('admin-manual')) });
}));
/** WhatsApp pairing QR — admin only (whoever scans it controls the bot number). */
exports.adminRoutes.get('/bot/qr', (0, auth_js_1.asyncRoute)(async (_req, res) => {
    try {
        const response = await fetch(`${config_js_1.config.botBaseUrl}/bot/qr`, { headers: { 'X-Internal-Secret': config_js_1.config.internalApiSecret }, signal: AbortSignal.timeout(5000) });
        if (response.status === 204)
            return res.status(204).end();
        const body = await response.json();
        return res.status(response.status).json({ ...body, image: body.qr ? await (0, qrService_js_1.qrDataUrl)(body.qr) : null });
    }
    catch {
        return res.status(503).json({ ok: false, message: 'Bot tidak merespons' });
    }
}));
exports.adminRoutes.get('/overview', (0, auth_js_1.asyncRoute)(async (_req, res) => {
    const db = (0, connection_1.getDb)();
    const count = async (sql, params = []) => Number((await db.get(sql, params))?.count || 0);
    const revenue = await db.get("SELECT COALESCE(SUM(total), 0) AS total FROM orders WHERE status = 'PAID'");
    res.json({
        totalCustomers: await count('SELECT COUNT(*) AS count FROM customers'),
        totalOrders: await count('SELECT COUNT(*) AS count FROM orders'),
        totalProducts: await count('SELECT COUNT(*) AS count FROM products'),
        activeLicenses: await count("SELECT COUNT(*) AS count FROM licenses WHERE status = 'active'"),
        revokedLicenses: await count("SELECT COUNT(*) AS count FROM licenses WHERE status = 'revoked'"),
        pendingPayments: await count("SELECT COUNT(*) AS count FROM orders WHERE status IN ('WAITING_PAYMENT', 'PAYMENT_SUBMITTED')"),
        paidOrders: await count("SELECT COUNT(*) AS count FROM orders WHERE status = 'PAID' AND grantedBy IS NULL"),
        lmAccounts: await count('SELECT COUNT(*) AS count FROM lm_accounts'),
        rhProjects: await count('SELECT COUNT(*) AS count FROM rh_projects'),
        appDownloads: await count('SELECT COUNT(*) AS count FROM download_logs'),
        revenue: Number(revenue?.total || 0),
        recentOrders: await db.all(`SELECT o.id, o.dx3Code, o.status, o.title, o.total, o.waNumber, o.createdAt, o.grantedBy, p.name AS productName
       FROM orders o LEFT JOIN products p ON p.id = o.productId ORDER BY o.createdAt DESC LIMIT 8`),
    });
}));
// ── User App License: everything every user owns, and admin assignment ─────────
exports.adminRoutes.get('/entitlements', (0, auth_js_1.asyncRoute)(async (_req, res) => {
    return res.json(await entitlementService_js_1.entitlementService.all());
}));
exports.adminRoutes.post('/grants', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        phone: zod_1.z.string().min(8).max(20),
        name: zod_1.z.string().trim().max(120).optional(),
        productId: zod_1.z.string().min(1).max(80),
        quantity: zod_1.z.number().int().min(1).max(20).default(1),
        days: zod_1.z.number().int().min(1).max(36_500).default(30),
        title: zod_1.z.string().trim().max(160).optional(),
        organizer: zod_1.z.string().trim().max(160).optional(),
        notify: zod_1.z.boolean().default(false),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || 'Data tidak valid' });
    const result = await orderService_js_1.orderService.grant({ ...parsed.data, actor: `admin:${req.user?.sub}` });
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.status(201).json(result);
}));
exports.adminRoutes.post('/entitlements/action', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({ id: zod_1.z.string().min(3).max(120), action: zod_1.z.enum(['revoke', 'activate', 'extend']), days: zod_1.z.number().int().min(1).max(36_500).optional() }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Data tidak valid' });
    const done = await entitlementService_js_1.entitlementService.adminUpdate(parsed.data.id, parsed.data.action, parsed.data.days);
    if (!done)
        return res.status(404).json({ ok: false, error: 'Tidak ditemukan' });
    await (0, connection_1.getDb)().run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)', [(0, node_crypto_1.randomUUID)(), `admin:${req.user?.sub}`, `ENTITLEMENT_${parsed.data.action.toUpperCase()}`, 'entitlement', parsed.data.id, new Date().toISOString(), JSON.stringify({ days: parsed.data.days ?? null })]);
    return res.json({ ok: true });
}));
exports.adminRoutes.delete('/app-grants/:id', (0, auth_js_1.asyncRoute)(async (req, res) => {
    await (0, connection_1.getDb)().run('UPDATE app_grants SET revokedAt = ? WHERE id = ? AND revokedAt IS NULL', [new Date().toISOString(), String(req.params.id)]);
    return res.json({ ok: true });
}));
// ── Protected app files (installers) ──────────────────────────────────────────
function downloadFail(res, error) {
    if (error instanceof appDownloadService_js_1.DownloadError)
        return res.status(error.status).json({ ok: false, error: error.message });
    throw error;
}
exports.adminRoutes.get('/apps/:productId', (0, auth_js_1.asyncRoute)(async (req, res) => {
    return res.json({ ok: true, download: await appDownloadService_js_1.appDownloadService.adminView(String(req.params.productId)) });
}));
exports.adminRoutes.patch('/apps/:productId', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        version: zod_1.z.string().trim().max(40).optional(),
        access: zod_1.z.enum(['login', 'granted']).optional(),
        password: zod_1.z.string().max(100).nullable().optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Data tidak valid' });
    if (parsed.data.password && parsed.data.password.length < 4)
        return res.status(400).json({ ok: false, error: 'Password minimal 4 karakter' });
    return res.json({ ok: true, download: await appDownloadService_js_1.appDownloadService.updateSettings(String(req.params.productId), parsed.data) });
}));
exports.adminRoutes.post('/apps/:productId/upload-url', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : '';
    try {
        const prepared = await appDownloadService_js_1.appDownloadService.prepareUpload(String(req.params.productId), fileName);
        return res.json({ ok: true, ...prepared });
    }
    catch (error) {
        return downloadFail(res, error);
    }
}));
exports.adminRoutes.post('/apps/:productId/complete', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({ objectPath: zod_1.z.string().min(3).max(300), fileName: zod_1.z.string().min(3).max(160), version: zod_1.z.string().max(40).optional(), sha256: zod_1.z.string().max(64).optional() }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Data tidak valid' });
    try {
        return res.json({ ok: true, download: await appDownloadService_js_1.appDownloadService.completeUpload(String(req.params.productId), parsed.data) });
    }
    catch (error) {
        return downloadFail(res, error);
    }
}));
// Direct upload through the API (local development; production uses the signed upload URL).
exports.adminRoutes.put('/apps/:productId/file', express_1.default.raw({ type: () => true, limit: 95 * 1024 * 1024 }), (0, auth_js_1.asyncRoute)(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length)
        return res.status(400).json({ ok: false, error: 'Body file kosong' });
    try {
        const version = typeof req.query.version === 'string' ? req.query.version : undefined;
        return res.json({ ok: true, download: await appDownloadService_js_1.appDownloadService.uploadDirect(String(req.params.productId), String(req.query.fileName || ''), req.body, version) });
    }
    catch (error) {
        return downloadFail(res, error);
    }
}));
exports.adminRoutes.post('/apps/:productId/source-url', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({ url: zod_1.z.string().url().max(800), fileName: zod_1.z.string().max(160).optional(), version: zod_1.z.string().max(40).optional() }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'URL tidak valid' });
    try {
        return res.json({ ok: true, download: await appDownloadService_js_1.appDownloadService.setSourceUrl(String(req.params.productId), parsed.data) });
    }
    catch (error) {
        return downloadFail(res, error);
    }
}));
exports.adminRoutes.delete('/apps/:productId/file', (0, auth_js_1.asyncRoute)(async (req, res) => {
    await appDownloadService_js_1.appDownloadService.removeFile(String(req.params.productId));
    return res.json({ ok: true });
}));
