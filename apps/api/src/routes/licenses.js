import { Router } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { getDatabase } from '@database/connection';
import { licenseService } from '../services/licenseService.js';
export const licenseRoutes = Router();
licenseRoutes.get('/lookup/:compactCode', (req, res) => {
    const license = licenseService.getLicenseByCompactCode(req.params.compactCode);
    if (!license)
        return res.status(404).json({ ok: false, error: 'License code not found' });
    return res.json({ ok: true, referenceCode: license.referenceCode, compactCode: license.compactCode });
});
licenseRoutes.get('/activate/:referenceCode', async (req, res) => {
    const ref = req.params.referenceCode;
    const row = licenseService.getLicenseByReference(ref) || licenseService.getLicenseByCompactCode(ref);
    if (!row)
        return res.status(404).json({ error: 'License reference not found' });
    const result = await licenseService.activateLicense(row.referenceCode);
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
licenseRoutes.get('/', (_req, res) => {
    const db = getDatabase();
    const rows = db.prepare('SELECT * FROM licenses ORDER BY createdAt DESC').all();
    return res.json(rows);
});
licenseRoutes.get('/customer/:customerId', (req, res) => {
    const db = getDatabase();
    const { customerId } = req.params;
    const rows = db.prepare('SELECT * FROM licenses WHERE customerId = ? ORDER BY createdAt DESC').all(customerId);
    return res.json(rows || []);
});
function ensureLicenseFields() {
    const db = getDatabase();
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
licenseRoutes.patch('/:id', async (req, res) => {
    const schema = z.object({
        title: z.string().optional(),
        organizer: z.string().optional(),
        year: z.number().int().positive().optional(),
        expiresAt: z.string().nullable().optional(),
        operatingDate: z.string().optional(),
        licenseType: z.string().optional(),
        environment: z.enum(['production', 'development']).optional(),
        status: z.enum(['active', 'expired', 'revoked']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid license update payload' });
    }
    const updated = licenseService.updateLicense(req.params.id, parsed.data);
    if (!updated) {
        return res.status(404).json({ error: 'License not found' });
    }
    return res.json({ ok: true, license: updated });
});
licenseRoutes.delete('/:id', (req, res) => {
    const db = getDatabase();
    const license = db.prepare('SELECT * FROM licenses WHERE id = ?').get(req.params.id);
    if (!license) {
        return res.status(404).json({ error: 'License not found' });
    }
    db.prepare('DELETE FROM licenses WHERE id = ?').run(req.params.id);
    return res.json({ ok: true, message: 'License deleted' });
});
licenseRoutes.post('/', async (req, res) => {
    ensureLicenseFields();
    const schema = z.object({
        productId: z.string(),
        customerId: z.string().optional().nullable(),
        title: z.string().optional(),
        organizer: z.string().optional(),
        year: z.number().int().positive().optional(),
        licenseType: z.string(),
        environment: z.enum(['production', 'development']),
        operatingDate: z.string(),
        expiresAt: z.string().nullable().optional(),
        maxActivations: z.number().int().positive(),
        features: z.array(z.string()).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid license creation payload' });
    const db = getDatabase();
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(parsed.data.productId);
    if (!product)
        return res.status(404).json({ error: 'Product not found' });
    const licenseId = `LIC-${randomUUID().slice(0, 8).toUpperCase()}`;
    const referenceCode = licenseService.generateReferenceCode();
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
        operatingDate: parsed.data.operatingDate,
        expiresAt: parsed.data.expiresAt || null,
        maxActivations: parsed.data.maxActivations,
        features: parsed.data.features,
    };
    const signed = await licenseService.signLicense(payload);
    const result = licenseService.createLicense({ ...payload, referenceCode });
    return res.status(201).json({ ok: true, license: result, referenceCode, signature: signed.signature, keyId: signed.keyId });
});
