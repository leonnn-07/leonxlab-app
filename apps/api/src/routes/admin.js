import express, { Router } from 'express';
import { z } from 'zod';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { getDb } from '@database/connection';
import { config } from '../config.js';
import { asyncRoute, requireAdmin } from '../middleware/auth.js';
import { getPaymentIntegrationStatus, savePaymentSettings } from '../services/paymentPollingService.js';
import { isPakasirConfigured } from '../services/pakasirService.js';
import { getKeepAliveStatus, runKeepAlive } from '../services/keepAliveService.js';
import { isFirebaseConfigured } from '../services/firebaseTokenService.js';
import { isSupabaseStorageConfigured } from '../services/storageService.js';
import { qrDataUrl } from '../services/qrService.js';
import { orderService } from '../services/orderService.js';
import { entitlementService } from '../services/entitlementService.js';
import { DownloadError, appDownloadService } from '../services/appDownloadService.js';
export const adminRoutes = Router();
function hasPaymentConfigSecret(header) {
    if (!config.paymentConfigSecret || typeof header !== 'string')
        return false;
    const a = Buffer.from(header);
    const b = Buffer.from(config.paymentConfigSecret);
    return a.length === b.length && timingSafeEqual(a, b);
}
// Owner updates GoPay tokens over WhatsApp → bot → this endpoint (shared secret, not a session).
adminRoutes.put('/payment-integration/internal', asyncRoute(async (req, res) => {
    if (!hasPaymentConfigSecret(req.headers['x-payment-config-secret'])) {
        return res.status(403).json({ ok: false, message: 'Internal payment configuration access denied' });
    }
    const body = req.body || {};
    await savePaymentSettings({
        merchantId: typeof body.merchantId === 'string' ? body.merchantId : undefined,
        bearerToken: typeof body.bearerToken === 'string' ? body.bearerToken : undefined,
        refreshCookie: typeof body.refreshCookie === 'string' ? body.refreshCookie : undefined,
        browserId: typeof body.browserId === 'string' ? body.browserId : undefined,
    });
    return res.json({ ok: true, message: 'Payment credentials updated securely.' });
}));
adminRoutes.get('/payment-integration/internal', (req, res) => {
    if (!hasPaymentConfigSecret(req.headers['x-payment-config-secret'])) {
        return res.status(403).json({ ok: false, message: 'Internal payment configuration access denied' });
    }
    return res.json({ ok: true, ...getPaymentIntegrationStatus() });
});
adminRoutes.use(requireAdmin);
adminRoutes.get('/payment-integration', (_req, res) => {
    return res.json({
        ok: true,
        ...getPaymentIntegrationStatus(),
        pakasir: { configured: isPakasirConfigured(), slug: config.pakasirSlug || null, webhookSecretConfigured: Boolean(config.pakasirWebhookSecret), webhookUrl: `${config.appUrl.replace(/\/$/, '')}/api/payments/pakasir/webhook` },
    });
});
adminRoutes.put('/payment-integration', asyncRoute(async (req, res) => {
    const body = req.body || {};
    for (const key of ['merchantId', 'bearerToken', 'refreshCookie', 'browserId']) {
        if (body[key] !== undefined && typeof body[key] !== 'string')
            return res.status(400).json({ ok: false, message: `${key} invalid` });
    }
    await savePaymentSettings({
        merchantId: body.merchantId,
        bearerToken: body.bearerToken,
        refreshCookie: body.refreshCookie,
        browserId: body.browserId,
        amountScale: body.amountScale === undefined ? undefined : Number(body.amountScale),
    });
    return res.json({ ok: true, message: 'Payment integration updated. Tokens are stored server-side.' });
}));
adminRoutes.get('/system', asyncRoute(async (_req, res) => {
    const db = getDb();
    return res.json({
        ok: true,
        database: db.dialect === 'postgres' ? 'supabase-postgres' : 'sqlite',
        storage: isSupabaseStorageConfigured() ? 'supabase-storage' : 'local-disk',
        realtime: isFirebaseConfigured() ? 'firebase' : 'not-configured',
        pakasir: isPakasirConfigured(),
        keepAlive: getKeepAliveStatus(),
    });
}));
adminRoutes.post('/keepalive', asyncRoute(async (_req, res) => {
    return res.json({ ok: true, ...(await runKeepAlive('admin-manual')) });
}));
/** WhatsApp pairing QR — admin only (whoever scans it controls the bot number). */
adminRoutes.get('/bot/qr', asyncRoute(async (_req, res) => {
    try {
        const response = await fetch(`${config.botBaseUrl}/bot/qr`, { headers: { 'X-Internal-Secret': config.internalApiSecret }, signal: AbortSignal.timeout(5000) });
        if (response.status === 204)
            return res.status(204).end();
        const body = await response.json();
        return res.status(response.status).json({ ...body, image: body.qr ? await qrDataUrl(body.qr) : null });
    }
    catch {
        return res.status(503).json({ ok: false, message: 'Bot tidak merespons' });
    }
}));
adminRoutes.get('/overview', asyncRoute(async (_req, res) => {
    const db = getDb();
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
adminRoutes.get('/entitlements', asyncRoute(async (_req, res) => {
    return res.json(await entitlementService.all());
}));
adminRoutes.post('/grants', asyncRoute(async (req, res) => {
    const parsed = z.object({
        phone: z.string().min(8).max(20),
        name: z.string().trim().max(120).optional(),
        productId: z.string().min(1).max(80),
        quantity: z.number().int().min(1).max(20).default(1),
        days: z.number().int().min(1).max(36_500).default(30),
        title: z.string().trim().max(160).optional(),
        organizer: z.string().trim().max(160).optional(),
        notify: z.boolean().default(false),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || 'Data tidak valid' });
    const result = await orderService.grant({ ...parsed.data, actor: `admin:${req.user?.sub}` });
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.status(201).json(result);
}));
adminRoutes.post('/entitlements/action', asyncRoute(async (req, res) => {
    const parsed = z.object({ id: z.string().min(3).max(120), action: z.enum(['revoke', 'activate', 'extend']), days: z.number().int().min(1).max(36_500).optional() }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Data tidak valid' });
    const done = await entitlementService.adminUpdate(parsed.data.id, parsed.data.action, parsed.data.days);
    if (!done)
        return res.status(404).json({ ok: false, error: 'Tidak ditemukan' });
    await getDb().run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)', [randomUUID(), `admin:${req.user?.sub}`, `ENTITLEMENT_${parsed.data.action.toUpperCase()}`, 'entitlement', parsed.data.id, new Date().toISOString(), JSON.stringify({ days: parsed.data.days ?? null })]);
    return res.json({ ok: true });
}));
adminRoutes.delete('/app-grants/:id', asyncRoute(async (req, res) => {
    await getDb().run('UPDATE app_grants SET revokedAt = ? WHERE id = ? AND revokedAt IS NULL', [new Date().toISOString(), String(req.params.id)]);
    return res.json({ ok: true });
}));
// ── Protected app files (installers) ──────────────────────────────────────────
function downloadFail(res, error) {
    if (error instanceof DownloadError)
        return res.status(error.status).json({ ok: false, error: error.message });
    throw error;
}
adminRoutes.get('/apps/:productId', asyncRoute(async (req, res) => {
    return res.json({ ok: true, download: await appDownloadService.adminView(String(req.params.productId)) });
}));
adminRoutes.patch('/apps/:productId', asyncRoute(async (req, res) => {
    const parsed = z.object({
        version: z.string().trim().max(40).optional(),
        access: z.enum(['login', 'granted']).optional(),
        password: z.string().max(100).nullable().optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Data tidak valid' });
    if (parsed.data.password && parsed.data.password.length < 4)
        return res.status(400).json({ ok: false, error: 'Password minimal 4 karakter' });
    return res.json({ ok: true, download: await appDownloadService.updateSettings(String(req.params.productId), parsed.data) });
}));
adminRoutes.post('/apps/:productId/upload-url', asyncRoute(async (req, res) => {
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : '';
    try {
        const prepared = await appDownloadService.prepareUpload(String(req.params.productId), fileName);
        return res.json({ ok: true, ...prepared });
    }
    catch (error) {
        return downloadFail(res, error);
    }
}));
adminRoutes.post('/apps/:productId/complete', asyncRoute(async (req, res) => {
    const parsed = z.object({ objectPath: z.string().min(3).max(300), fileName: z.string().min(3).max(160), version: z.string().max(40).optional(), sha256: z.string().max(64).optional() }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Data tidak valid' });
    try {
        return res.json({ ok: true, download: await appDownloadService.completeUpload(String(req.params.productId), parsed.data) });
    }
    catch (error) {
        return downloadFail(res, error);
    }
}));
// Direct upload through the API (local development; production uses the signed upload URL).
adminRoutes.put('/apps/:productId/file', express.raw({ type: () => true, limit: 95 * 1024 * 1024 }), asyncRoute(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length)
        return res.status(400).json({ ok: false, error: 'Body file kosong' });
    try {
        const version = typeof req.query.version === 'string' ? req.query.version : undefined;
        return res.json({ ok: true, download: await appDownloadService.uploadDirect(String(req.params.productId), String(req.query.fileName || ''), req.body, version) });
    }
    catch (error) {
        return downloadFail(res, error);
    }
}));
adminRoutes.post('/apps/:productId/source-url', asyncRoute(async (req, res) => {
    const parsed = z.object({ url: z.string().url().max(800), fileName: z.string().max(160).optional(), version: z.string().max(40).optional() }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'URL tidak valid' });
    try {
        return res.json({ ok: true, download: await appDownloadService.setSourceUrl(String(req.params.productId), parsed.data) });
    }
    catch (error) {
        return downloadFail(res, error);
    }
}));
adminRoutes.delete('/apps/:productId/file', asyncRoute(async (req, res) => {
    await appDownloadService.removeFile(String(req.params.productId));
    return res.json({ ok: true });
}));
