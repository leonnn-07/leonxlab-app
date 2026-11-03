"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.licenseRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const licenseService_js_1 = require("../services/licenseService.js");
exports.licenseRoutes = (0, express_1.Router)();
exports.licenseRoutes.get('/activate/:referenceCode', async (req, res) => {
    const ref = req.params.referenceCode;
    const row = licenseService_js_1.licenseService.getLicenseByReference(ref);
    if (!row)
        return res.status(404).json({ error: 'License reference not found' });
    const result = await licenseService_js_1.licenseService.activateLicense(ref);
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
exports.licenseRoutes.post('/', async (req, res) => {
    const schema = zod_1.z.object({
        productId: zod_1.z.string(),
        customerId: zod_1.z.string().optional().nullable(),
        licenseType: zod_1.z.string(),
        environment: zod_1.z.enum(['production', 'development']),
        operatingDate: zod_1.z.string(),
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
        environment: parsed.data.environment,
        licenseType: parsed.data.licenseType,
        issuedAt: new Date().toISOString(),
        operatingDate: parsed.data.operatingDate,
        expiresAt: parsed.data.expiresAt || null,
        maxActivations: parsed.data.maxActivations,
        features: parsed.data.features,
    };
    const signed = await licenseService_js_1.licenseService.signLicense(payload);
    const result = licenseService_js_1.licenseService.createLicense({ ...payload, referenceCode });
    return res.status(201).json({ ok: true, license: result, referenceCode, signature: signed.signature, keyId: signed.keyId });
});
