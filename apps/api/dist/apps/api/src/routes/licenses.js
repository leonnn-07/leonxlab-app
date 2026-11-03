"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.licenseRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const connection_1 = require("@database/connection");
const licenseService_js_1 = require("../services/licenseService.js");
const auth_js_1 = require("../middleware/auth.js");
exports.licenseRoutes = (0, express_1.Router)();
// Code guessing protection for the public endpoints.
const publicLimiter = (0, express_rate_limit_1.default)({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Terlalu banyak percobaan, coba lagi sebentar lagi.' } });
const DeviceSchema = zod_1.z.object({
    deviceId: zod_1.z.string().min(8).max(128),
    deviceName: zod_1.z.string().max(120).optional(),
    appVersion: zod_1.z.string().max(40).optional(),
});
exports.licenseRoutes.get('/lookup/:code', publicLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const license = await licenseService_js_1.licenseService.findByAnyCode(String(req.params.code));
    if (!license)
        return res.status(404).json({ ok: false, error: 'Kode lisensi tidak ditemukan' });
    return res.json({ ok: true, referenceCode: license.referenceCode, compactCode: license.compactCode, status: (0, licenseService_js_1.effectiveStatus)(license) });
}));
/** Device activation used by DonasiX3 ≥ 1.1. */
exports.licenseRoutes.post('/activate', publicLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = DeviceSchema.extend({ code: zod_1.z.string().min(4).max(4000) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Permintaan aktivasi tidak valid' });
    const result = await licenseService_js_1.licenseService.activate(parsed.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
exports.licenseRoutes.post('/validate', publicLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({ licenseId: zod_1.z.string().min(3), deviceId: zod_1.z.string().min(8), activationSecret: zod_1.z.string().min(16) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Invalid validation request' });
    const result = await licenseService_js_1.licenseService.validate(parsed.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error, licenseStatus: result.licenseStatus });
    return res.json(result);
}));
exports.licenseRoutes.post('/deactivate', publicLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({ licenseId: zod_1.z.string().min(3), deviceId: zod_1.z.string().min(8), activationSecret: zod_1.z.string().min(16) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Invalid request' });
    const result = await licenseService_js_1.licenseService.deactivate(parsed.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json({ ok: true });
}));
/** Legacy activation (DonasiX3 1.0): returns the signed payload without device binding. */
exports.licenseRoutes.get('/activate/:referenceCode', publicLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const row = await licenseService_js_1.licenseService.findByAnyCode(String(req.params.referenceCode));
    if (!row)
        return res.status(404).json({ error: 'License reference not found' });
    const status = (0, licenseService_js_1.effectiveStatus)(row);
    if (status !== 'active')
        return res.status(403).json({ ok: false, error: status === 'revoked' ? 'License has been revoked' : 'License expired' });
    const payload = (0, licenseService_js_1.payloadFromRow)(row);
    const signed = (0, licenseService_js_1.signLicensePayload)(payload);
    return res.json({ payload, signature: signed.signature, keyId: signed.keyId, licenseSchemaVersion: 1 });
}));
// ── Admin ────────────────────────────────────────────────────────────────────
exports.licenseRoutes.get('/', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (_req, res) => {
    const rows = await licenseService_js_1.licenseService.list();
    return res.json(rows.map((row) => ({ ...row, effectiveStatus: (0, licenseService_js_1.effectiveStatus)(row) })));
}));
/** A customer's own licenses (or any customer's for admins). */
exports.licenseRoutes.get('/customer/:customerId', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const session = (0, auth_js_1.readSession)(req);
    if (!session)
        return res.status(401).json({ ok: false, message: 'Authentication required' });
    const isAdmin = session.role === 'admin' || session.role === 'owner';
    const db = (0, connection_1.getDb)();
    if (!isAdmin) {
        // Customers are linked to WhatsApp numbers; a user may only read the customers sharing their phone.
        const phoneDigits = String(session.phone || '').replace(/\D/g, '');
        const rows = await db.all(`SELECT l.* FROM licenses l JOIN customers c ON c.id = l.customerId WHERE c.phone = ? ORDER BY l.createdAt DESC`, [phoneDigits]);
        return res.json(rows);
    }
    return res.json(await licenseService_js_1.licenseService.list({ customerId: String(req.params.customerId) }));
}));
exports.licenseRoutes.get('/:id/activations', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (req, res) => {
    return res.json(await licenseService_js_1.licenseService.activations(String(req.params.id)));
}));
exports.licenseRoutes.patch('/:id', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        title: zod_1.z.string().optional(),
        organizer: zod_1.z.string().optional(),
        year: zod_1.z.number().int().positive().optional(),
        expiresAt: zod_1.z.string().nullable().optional(),
        licenseType: zod_1.z.string().optional(),
        environment: zod_1.z.enum(['production', 'development']).optional(),
        status: zod_1.z.enum(['active', 'expired', 'revoked']).optional(),
        maxActivations: zod_1.z.number().int().positive().max(1000).optional(),
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid license update payload' });
    const updated = await licenseService_js_1.licenseService.update(String(req.params.id), parsed.data);
    if (!updated)
        return res.status(404).json({ error: 'License not found' });
    await licenseService_js_1.licenseService.audit(String(req.user?.sub || 'admin'), 'LICENSE_UPDATED', String(req.params.id), parsed.data);
    return res.json({ ok: true, license: updated });
}));
exports.licenseRoutes.delete('/:id', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const removed = await licenseService_js_1.licenseService.remove(String(req.params.id));
    if (!removed)
        return res.status(404).json({ error: 'License not found' });
    await licenseService_js_1.licenseService.audit(String(req.user?.sub || 'admin'), 'LICENSE_DELETED', String(req.params.id));
    return res.json({ ok: true, message: 'License deleted' });
}));
exports.licenseRoutes.post('/', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        productId: zod_1.z.string(),
        customerId: zod_1.z.string().optional().nullable(),
        title: zod_1.z.string().optional(),
        organizer: zod_1.z.string().optional(),
        year: zod_1.z.number().int().positive().optional(),
        licenseType: zod_1.z.string(),
        environment: zod_1.z.enum(['production', 'development']),
        expiresAt: zod_1.z.string().nullable().optional(),
        maxActivations: zod_1.z.number().int().positive(),
        features: zod_1.z.array(zod_1.z.string()).default(['*']),
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid license creation payload' });
    const product = await (0, connection_1.getDb)().get('SELECT id FROM products WHERE id = ? OR slug = ?', [parsed.data.productId, parsed.data.productId]);
    if (!product)
        return res.status(404).json({ error: 'Product not found' });
    const license = await licenseService_js_1.licenseService.createLicense({ ...parsed.data, productId: product.id });
    await licenseService_js_1.licenseService.audit(String(req.user?.sub || 'admin'), 'LICENSE_CREATED', license.id);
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
