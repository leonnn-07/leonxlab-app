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
import { createOrganization, normalizeOrganizationPhone } from '../services/organizationService.js';
import { requestWaGateway, WaGatewayError } from '../services/waGatewayClient.js';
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
        const body = await requestWaGateway('/bot/qr', { admin: true, timeoutMs: 5000 });
        return res.json({ ...body, image: body.qr ? await qrDataUrl(body.qr) : null });
    }
    catch (error) {
        const status = error instanceof WaGatewayError ? error.status || 503 : 503;
        return res.status(status).json({ ok: false, message: 'WhatsApp sedang tidak tersedia.' });
    }
}));
adminRoutes.get('/organizations', asyncRoute(async (_req, res) => {
    const db = getDb();
    const organizations = await db.all(`SELECT o.id, o.name, o.type, o.status, o.createdAt,
            (SELECT COUNT(*) FROM organization_members m WHERE m.organizationId = o.id AND m.status = 'active') AS memberCount
     FROM organizations o ORDER BY o.createdAt DESC`);
    const ids = organizations.map((organization) => organization.id);
    const products = ids.length
        ? await db.all(`SELECT op.organizationId, p.id, p.name, d.version, d.fileName, d.fileSize
       FROM organization_products op
       JOIN products p ON p.id = op.productId
       LEFT JOIN product_downloads d ON d.productId = p.id
       WHERE op.organizationId IN (${ids.map(() => '?').join(',')})
       ORDER BY p.name`, ids)
        : [];
    return res.json(organizations.map((organization) => ({
        ...organization,
        products: products.filter((product) => product.organizationId === organization.id),
    })));
}));
adminRoutes.post('/organizations', asyncRoute(async (req, res) => {
    const parsed = z.object({
        name: z.string().trim().min(2).max(120),
        type: z.enum(['group', 'institution', 'organization', 'company']).default('company'),
        managerPhone: z.string().trim().min(8).max(24).refine((value) => /^[1-9]\d{7,14}$/.test(normalizeOrganizationPhone(value)), 'Nomor pengelola tidak valid'),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || 'Data organisasi tidak valid' });
    const actor = String(req.user?.sub || 'admin');
    const id = await createOrganization(getDb(), {
        name: parsed.data.name,
        type: parsed.data.type,
        creatorUserId: actor,
        managerPhone: parsed.data.managerPhone,
    });
    return res.status(201).json({ ok: true, id });
}));
adminRoutes.put('/organizations/:organizationId/products', asyncRoute(async (req, res) => {
    const parsed = z.object({
        productIds: z.array(z.string().min(1).max(80)).max(100).refine((ids) => new Set(ids).size === ids.length),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Daftar produk tidak valid' });
    const db = getDb();
    const organizationId = String(req.params.organizationId);
    const organization = await db.get("SELECT id FROM organizations WHERE id = ? AND status = 'active'", [organizationId]);
    if (!organization)
        return res.status(404).json({ ok: false, error: 'Organisasi tidak ditemukan' });
    const productIds = parsed.data.productIds;
    const products = productIds.length
        ? await db.all(`SELECT p.id FROM products p JOIN product_downloads d ON d.productId = p.id
       WHERE p.id IN (${productIds.map(() => '?').join(',')})
         AND p.status = 'published' AND d.sourceType IS NOT NULL AND d.sourceRef IS NOT NULL`, productIds)
        : [];
    if (products.length !== productIds.length) {
        return res.status(400).json({ ok: false, error: 'Semua produk harus terbit dan memiliki file unduhan' });
    }
    const actor = String(req.user?.sub || 'admin');
    const now = new Date().toISOString();
    await db.tx(async (tx) => {
        const current = await tx.all('SELECT productId FROM organization_products WHERE organizationId = ?', [organizationId]);
        const removed = current.map((row) => row.productId).filter((id) => !productIds.includes(id));
        if (removed.length) {
            await tx.run(`UPDATE guest_download_links SET revokedAt = ?
         WHERE organizationId = ? AND revokedAt IS NULL AND productId IN (${removed.map(() => '?').join(',')})`, [now, organizationId, ...removed]);
        }
        await tx.run('DELETE FROM organization_products WHERE organizationId = ?', [organizationId]);
        for (const productId of productIds) {
            await tx.run('INSERT INTO organization_products (organizationId, productId, assignedBy, createdAt) VALUES (?, ?, ?, ?)', [organizationId, productId, actor, now]);
        }
        await tx.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)', [randomUUID(), `admin:${actor}`, 'ORGANIZATION_PRODUCTS_UPDATED', 'organization', organizationId, now, JSON.stringify({ productIds })]);
    });
    return res.json({ ok: true });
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
        const version = typeof req.body?.version === 'string' ? req.body.version : undefined;
        const prepared = await appDownloadService.prepareUpload(String(req.params.productId), fileName, version);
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
adminRoutes.delete('/apps/:productId/file', asyncRoute(async (req, res) => {
    await appDownloadService.removeFile(String(req.params.productId));
    return res.json({ ok: true });
}));
