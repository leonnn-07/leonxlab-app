"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.productRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const connection_1 = require("@database/connection");
const utils_1 = require("@shared/utils");
const node_crypto_1 = require("node:crypto");
exports.productRoutes = (0, express_1.Router)();
exports.productRoutes.get('/', (_req, res) => {
    const db = (0, connection_1.getDatabase)();
    const rows = db.prepare('SELECT * FROM products ORDER BY createdAt DESC').all();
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
        currency: zod_1.z.string().default('USD'),
        status: zod_1.z.enum(['draft', 'published', 'archived']).default('published'),
        features: zod_1.z.array(zod_1.z.string()).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid product payload' });
    }
    const db = (0, connection_1.getDatabase)();
    const productId = (0, node_crypto_1.randomUUID)();
    const slug = (0, utils_1.slugify)(parsed.data.name);
    db.prepare(`
    INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(productId, slug, parsed.data.name, parsed.data.description, parsed.data.category, parsed.data.platform, parsed.data.version, parsed.data.price, parsed.data.currency, parsed.data.status, JSON.stringify(parsed.data.features), JSON.stringify([]), new Date().toISOString(), new Date().toISOString());
    return res.status(201).json({ ok: true, productId });
});
