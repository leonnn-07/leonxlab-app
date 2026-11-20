import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { getDb } from '@database/connection';
import { effectiveStatus, licenseService, payloadFromRow, signLicensePayload } from '../services/licenseService.js';
import { asyncRoute, readSession, requireAdmin } from '../middleware/auth.js';
export const licenseRoutes = Router();
// Code guessing protection for the public endpoints.
const publicLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Terlalu banyak percobaan, coba lagi sebentar lagi.' } });
const DeviceSchema = z.object({
    deviceId: z.string().min(8).max(128),
    deviceName: z.string().max(120).optional(),
    appVersion: z.string().max(40).optional(),
});
licenseRoutes.get('/lookup/:code', publicLimiter, asyncRoute(async (req, res) => {
    const license = await licenseService.findByAnyCode(String(req.params.code));
    if (!license)
        return res.status(404).json({ ok: false, error: 'Kode lisensi tidak ditemukan' });
    return res.json({ ok: true, referenceCode: license.referenceCode, compactCode: license.compactCode, status: effectiveStatus(license) });
}));
/** Device activation used by DonasiX3 ≥ 1.1. */
licenseRoutes.post('/activate', publicLimiter, asyncRoute(async (req, res) => {
    const parsed = DeviceSchema.extend({ code: z.string().min(4).max(4000) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Permintaan aktivasi tidak valid' });
    const result = await licenseService.activate(parsed.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
licenseRoutes.post('/validate', publicLimiter, asyncRoute(async (req, res) => {
    const parsed = z.object({ licenseId: z.string().min(3), deviceId: z.string().min(8), activationSecret: z.string().min(16) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Invalid validation request' });
    const result = await licenseService.validate(parsed.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error, licenseStatus: result.licenseStatus });
    return res.json(result);
}));
licenseRoutes.post('/deactivate', publicLimiter, asyncRoute(async (req, res) => {
    const parsed = z.object({ licenseId: z.string().min(3), deviceId: z.string().min(8), activationSecret: z.string().min(16) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Invalid request' });
    const result = await licenseService.deactivate(parsed.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json({ ok: true });
}));
/** Legacy activation (DonasiX3 1.0): returns the signed payload without device binding. */
licenseRoutes.get('/activate/:referenceCode', publicLimiter, asyncRoute(async (req, res) => {
    const row = await licenseService.findByAnyCode(String(req.params.referenceCode));
    if (!row)
        return res.status(404).json({ error: 'License reference not found' });
    const status = effectiveStatus(row);
    if (status !== 'active')
        return res.status(403).json({ ok: false, error: status === 'revoked' ? 'License has been revoked' : 'License expired' });
    const payload = payloadFromRow(row);
    const signed = signLicensePayload(payload);
    return res.json({ payload, signature: signed.signature, keyId: signed.keyId, licenseSchemaVersion: 1 });
}));
// ── Admin ────────────────────────────────────────────────────────────────────
licenseRoutes.get('/', requireAdmin, asyncRoute(async (_req, res) => {
    const rows = await licenseService.list();
    return res.json(rows.map((row) => ({ ...row, effectiveStatus: effectiveStatus(row) })));
}));
/** A customer's own licenses (or any customer's for admins). */
licenseRoutes.get('/customer/:customerId', asyncRoute(async (req, res) => {
    const session = readSession(req);
    if (!session)
        return res.status(401).json({ ok: false, message: 'Authentication required' });
    const isAdmin = session.role === 'admin' || session.role === 'owner';
    const db = getDb();
    if (!isAdmin) {
        // Customers are linked to WhatsApp numbers; a user may only read the customers sharing their phone.
        const phoneDigits = String(session.phone || '').replace(/\D/g, '');
        const rows = await db.all(`SELECT l.* FROM licenses l JOIN customers c ON c.id = l.customerId WHERE c.phone = ? ORDER BY l.createdAt DESC`, [phoneDigits]);
        return res.json(rows);
    }
    return res.json(await licenseService.list({ customerId: String(req.params.customerId) }));
}));
licenseRoutes.get('/:id/activations', requireAdmin, asyncRoute(async (req, res) => {
    return res.json(await licenseService.activations(String(req.params.id)));
}));
licenseRoutes.patch('/:id', requireAdmin, asyncRoute(async (req, res) => {
    const parsed = z.object({
        title: z.string().optional(),
        organizer: z.string().optional(),
        year: z.number().int().positive().optional(),
        expiresAt: z.string().nullable().optional(),
        licenseType: z.string().optional(),
        environment: z.enum(['production', 'development']).optional(),
        status: z.enum(['active', 'expired', 'revoked']).optional(),
        maxActivations: z.number().int().positive().max(1000).optional(),
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid license update payload' });
    const updated = await licenseService.update(String(req.params.id), parsed.data);
    if (!updated)
        return res.status(404).json({ error: 'License not found' });
    await licenseService.audit(String(req.user?.sub || 'admin'), 'LICENSE_UPDATED', String(req.params.id), parsed.data);
    return res.json({ ok: true, license: updated });
}));
licenseRoutes.delete('/:id', requireAdmin, asyncRoute(async (req, res) => {
    const removed = await licenseService.remove(String(req.params.id));
    if (!removed)
        return res.status(404).json({ error: 'License not found' });
    await licenseService.audit(String(req.user?.sub || 'admin'), 'LICENSE_DELETED', String(req.params.id));
    return res.json({ ok: true, message: 'License deleted' });
}));
licenseRoutes.post('/', requireAdmin, asyncRoute(async (req, res) => {
    const parsed = z.object({
        productId: z.string(),
        customerId: z.string().optional().nullable(),
        title: z.string().optional(),
        organizer: z.string().optional(),
        year: z.number().int().positive().optional(),
        licenseType: z.string(),
        environment: z.enum(['production', 'development']),
        expiresAt: z.string().nullable().optional(),
        maxActivations: z.number().int().positive(),
        features: z.array(z.string()).default(['*']),
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid license creation payload' });
    const product = await getDb().get('SELECT id FROM products WHERE id = ? OR slug = ?', [parsed.data.productId, parsed.data.productId]);
    if (!product)
        return res.status(404).json({ error: 'Product not found' });
    const license = await licenseService.createLicense({ ...parsed.data, productId: product.id });
    await licenseService.audit(String(req.user?.sub || 'admin'), 'LICENSE_CREATED', license.id);
    return res.status(201).json({
        ok: true,
        license: { ...license, payload: undefined },
        compactCode: license.compactCode,
        referenceCode: license.referenceCode,
        offlineLicenseCode: license.offlineLicenseCode,
        signature: license.signature,
        keyId: license.keyId,
    });
}));
