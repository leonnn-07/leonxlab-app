"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.productRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const connection_1 = require("@database/connection");
const utils_1 = require("@shared/utils");
const node_crypto_1 = require("node:crypto");
const seed_js_1 = require("../seed.js");
exports.productRoutes = (0, express_1.Router)();
exports.productRoutes.get('/', (_req, res) => {
    const db = (0, connection_1.getDatabase)();
    let rows = db.prepare("SELECT * FROM products WHERE status != 'archived' ORDER BY createdAt DESC").all();
    if (!rows.length) {
        try {
            (0, seed_js_1.seedDefaultData)();
            rows = db.prepare("SELECT * FROM products WHERE status != 'archived' ORDER BY createdAt DESC").all();
        }
        catch (error) {
            console.error('[products] Failed to self-heal product seed:', error);
        }
    }
    return res.json(rows);
});
exports.productRoutes.get('/:slug', (req, res) => {
    const db = (0, connection_1.getDatabase)();
    const product = db.prepare('SELECT * FROM products WHERE slug = ?').get(req.params.slug);
    if (!product)
        return res.status(404).json({ error: 'Product not found' });
    return res.json(product);
});
exports.productRoutes.post('/', (req, res) => {
    const schema = zod_1.z.object({
        name: zod_1.z.string().min(2),
        description: zod_1.z.string().min(10),
        category: zod_1.z.enum(['Desktop Software', 'SaaS', 'Utilities', 'Event Software', 'Other']),
        platform: zod_1.z.string().min(1),
        version: zod_1.z.string().min(1),
        price: zod_1.z.number().nonnegative(),
        currency: zod_1.z.string().default('IDR'),
        status: zod_1.z.enum(['draft', 'published', 'archived']).default('published'),
        features: zod_1.z.array(zod_1.z.string()).default([]),
        screenshots: zod_1.z.array(zod_1.z.string().url()).default([]),
        testModeEnabled: zod_1.z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid product payload' });
    }
    const db = (0, connection_1.getDatabase)();
    const productId = (0, node_crypto_1.randomUUID)();
    const slug = (0, utils_1.slugify)(parsed.data.name);
    db.prepare(`
    INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, testModeEnabled, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(productId, slug, parsed.data.name, parsed.data.description, parsed.data.category, parsed.data.platform, parsed.data.version, parsed.data.price, parsed.data.currency, parsed.data.status, JSON.stringify(parsed.data.features), JSON.stringify(parsed.data.screenshots), parsed.data.testModeEnabled ? 1 : 0, new Date().toISOString(), new Date().toISOString());
    return res.status(201).json({ ok: true, productId });
});
exports.productRoutes.patch('/:id', (req, res) => {
    const parsed = zod_1.z.object({
        name: zod_1.z.string().min(2).optional(),
        description: zod_1.z.string().min(10).optional(),
        price: zod_1.z.number().nonnegative().optional(),
        status: zod_1.z.enum(['draft', 'published', 'archived']).optional(),
        features: zod_1.z.array(zod_1.z.string()).optional(),
        screenshots: zod_1.z.array(zod_1.z.string().url()).default([]).optional(),
        testModeEnabled: zod_1.z.boolean().optional(),
    }).safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0)
        return res.status(400).json({ error: 'Invalid product update' });
    const db = (0, connection_1.getDatabase)();
    const fields = [];
    const values = [];
    for (const [field, value] of Object.entries(parsed.data)) {
        fields.push(`${field} = ?`);
        values.push(['features', 'screenshots'].includes(field) ? JSON.stringify(value) : field === 'testModeEnabled' ? (value ? 1 : 0) : value);
    }
    fields.push('updatedAt = ?');
    values.push(new Date().toISOString(), req.params.id);
    const result = db.prepare(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    if (!result.changes)
        return res.status(404).json({ error: 'Product not found' });
    return res.json({ ok: true });
});
