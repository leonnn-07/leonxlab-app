"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.licenseRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const licenseService_js_1 = require("../services/licenseService.js");
exports.licenseRoutes = (0, express_1.Router)();
exports.licenseRoutes.get('/lookup/:compactCode', (req, res) => {
    const license = licenseService_js_1.licenseService.getLicenseByCompactCode(req.params.compactCode);
    if (!license)
        return res.status(404).json({ ok: false, error: 'License code not found' });
    return res.json({ ok: true, referenceCode: license.referenceCode, compactCode: license.compactCode });
});
exports.licenseRoutes.get('/activate/:referenceCode', async (req, res) => {
    const ref = req.params.referenceCode;
    const row = licenseService_js_1.licenseService.getLicenseByReference(ref) || licenseService_js_1.licenseService.getLicenseByCompactCode(ref);
    if (!row)
        return res.status(404).json({ error: 'License reference not found' });
    const result = await licenseService_js_1.licenseService.activateLicense(row.referenceCode);
    if (!result.ok || !result.payload)
        return res.status(400).json(result);
    const payload = {
        ...result.payload,
        productId: result.payload.productId,
        customerId: result.payload.customerId || null,
        appId: result.payload.appId || null,
    };
    res.json({
        payload,
        signature: result.signature,
        keyId: result.keyId,
        licenseSchemaVersion: 1,
    });
});
exports.licenseRoutes.get('/', (_req, res) => {
    const db = (0, connection_1.getDatabase)();
    const rows = db.prepare('SELECT * FROM licenses ORDER BY createdAt DESC').all();
    return res.json(rows);
});
exports.licenseRoutes.get('/customer/:customerId', (req, res) => {
    const db = (0, connection_1.getDatabase)();
    const { customerId } = req.params;
    const rows = db.prepare('SELECT * FROM licenses WHERE customerId = ? ORDER BY createdAt DESC').all(customerId);
    return res.json(rows || []);
});
function ensureLicenseFields() {
    const db = (0, connection_1.getDatabase)();
    try {
        db.exec(`ALTER TABLE licenses ADD COLUMN title TEXT`);
    }
    catch { }
    try {
        db.exec(`ALTER TABLE licenses ADD COLUMN organizer TEXT`);
    }
    catch { }
    try {
        db.exec(`ALTER TABLE licenses ADD COLUMN year INTEGER`);
    }
    catch { }
}
exports.licenseRoutes.patch('/:id', async (req, res) => {
    const schema = zod_1.z.object({
        title: zod_1.z.string().optional(),
        organizer: zod_1.z.string().optional(),
        year: zod_1.z.number().int().positive().optional(),
        expiresAt: zod_1.z.string().nullable().optional(),
        licenseType: zod_1.z.string().optional(),
        environment: zod_1.z.enum(['production', 'development']).optional(),
        status: zod_1.z.enum(['active', 'expired', 'revoked']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid license update payload' });
    }
    const updated = licenseService_js_1.licenseService.updateLicense(req.params.id, parsed.data);
    if (!updated) {
        return res.status(404).json({ error: 'License not found' });
    }
    return res.json({ ok: true, license: updated });
});
exports.licenseRoutes.delete('/:id', (req, res) => {
    const db = (0, connection_1.getDatabase)();
    const license = db.prepare('SELECT * FROM licenses WHERE id = ?').get(req.params.id);
    if (!license) {
        return res.status(404).json({ error: 'License not found' });
    }
    db.prepare('DELETE FROM licenses WHERE id = ?').run(req.params.id);
    return res.json({ ok: true, message: 'License deleted' });
});
exports.licenseRoutes.post('/', async (req, res) => {
    ensureLicenseFields();
    const schema = zod_1.z.object({
        productId: zod_1.z.string(),
        customerId: zod_1.z.string().optional().nullable(),
        title: zod_1.z.string().optional(),
        organizer: zod_1.z.string().optional(),
        year: zod_1.z.number().int().positive().optional(),
        licenseType: zod_1.z.string(),
        environment: zod_1.z.enum(['production', 'development']),
        expiresAt: zod_1.z.string().nullable().optional(),
        maxActivations: zod_1.z.number().int().positive(),
        features: zod_1.z.array(zod_1.z.string()).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid license creation payload' });
    const db = (0, connection_1.getDatabase)();
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(parsed.data.productId);
    if (!product)
        return res.status(404).json({ error: 'Product not found' });
    const licenseId = `LIC-${(0, node_crypto_1.randomUUID)().slice(0, 8).toUpperCase()}`;
    const referenceCode = licenseService_js_1.licenseService.generateReferenceCode();
    const payload = {
        licenseSchemaVersion: 1,
        licenseId,
        productId: product.id,
        appId: null,
        customerId: parsed.data.customerId || null,
        referenceCode,
        title: parsed.data.title || undefined,
        organizer: parsed.data.organizer || undefined,
        year: parsed.data.year || undefined,
        environment: parsed.data.environment,
        licenseType: parsed.data.licenseType,
        issuedAt: new Date().toISOString(),
        operatingDate: new Date().toISOString().slice(0, 10),
        expiresAt: parsed.data.expiresAt || null,
        maxActivations: parsed.data.maxActivations,
        features: parsed.data.features,
    };
    const signed = await licenseService_js_1.licenseService.signLicense(payload);
    const result = licenseService_js_1.licenseService.createLicense({ ...payload, referenceCode });
    return res.status(201).json({ ok: true, license: result, referenceCode, signature: signed.signature, keyId: signed.keyId });
});
