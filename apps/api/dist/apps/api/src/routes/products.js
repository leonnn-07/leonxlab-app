"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.productRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const utils_1 = require("@shared/utils");
const seed_js_1 = require("../seed.js");
const auth_js_1 = require("../middleware/auth.js");
const orderService_js_1 = require("../services/orderService.js");
const storageService_js_1 = require("../services/storageService.js");
const appDownloadService_js_1 = require("../services/appDownloadService.js");
exports.productRoutes = (0, express_1.Router)();
const MediaUrl = zod_1.z.string().max(600).refine((v) => /^https:\/\//.test(v) || v.startsWith('/api/media/') || /^\/products\/[\w.-]+\.png$/.test(v), 'URL gambar tidak valid');
const IMAGE = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/;
exports.productRoutes.get('/', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const db = (0, connection_1.getDb)();
    // ?all=1 (admin only) also returns archived products.
    const includeArchived = req.query.all === '1' && (0, auth_js_1.isAdminSession)((0, auth_js_1.readSession)(req));
    let rows = await db.all(`SELECT * FROM products${includeArchived ? '' : " WHERE status != 'archived'"} ORDER BY sortOrder ASC, createdAt ASC`);
    if (!rows.length) {
        try {
            await (0, seed_js_1.seedDefaultData)();
            rows = await db.all("SELECT * FROM products WHERE status != 'archived' ORDER BY sortOrder ASC, createdAt ASC");
        }
        catch (error) {
            console.error('[products] Failed to self-heal product seed:', error);
        }
    }
    const downloads = await appDownloadService_js_1.appDownloadService.infoMap();
    return res.json(rows.map((row) => ({ ...row, download: downloads.get(row.id) || null })));
}));
exports.productRoutes.get('/:slug', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const product = await (0, connection_1.getDb)().get('SELECT * FROM products WHERE slug = ?', [req.params.slug]);
    if (!product)
        return res.status(404).json({ error: 'Product not found' });
    const downloads = await appDownloadService_js_1.appDownloadService.infoMap();
    return res.json({ ...product, plans: (0, orderService_js_1.plansForProduct)(product), download: downloads.get(product.id) || null });
}));
exports.productRoutes.post('/', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (req, res) => {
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
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid product payload' });
    const productId = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    await (0, connection_1.getDb)().run(`INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, testModeEnabled, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [productId, (0, utils_1.slugify)(parsed.data.name), parsed.data.name, parsed.data.description, parsed.data.category, parsed.data.platform, parsed.data.version,
        parsed.data.price, parsed.data.currency, parsed.data.status, JSON.stringify(parsed.data.features), JSON.stringify(parsed.data.screenshots),
        parsed.data.testModeEnabled ? 1 : 0, now, now]);
    return res.status(201).json({ ok: true, productId });
}));
exports.productRoutes.patch('/:id', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        name: zod_1.z.string().min(2).optional(),
        description: zod_1.z.string().min(10).optional(),
        price: zod_1.z.number().nonnegative().optional(),
        status: zod_1.z.enum(['draft', 'published', 'archived']).optional(),
        features: zod_1.z.array(zod_1.z.string()).optional(),
        screenshots: zod_1.z.array(MediaUrl).max(12).optional(),
        testModeEnabled: zod_1.z.boolean().optional(),
        tagline: zod_1.z.string().max(120).optional(),
        publisher: zod_1.z.string().max(80).optional(),
        category: zod_1.z.enum(['Desktop Software', 'SaaS', 'Utilities', 'Event Software', 'Other']).optional(),
        version: zod_1.z.string().max(40).optional(),
        platform: zod_1.z.string().max(60).optional(),
        sortOrder: zod_1.z.number().int().min(0).max(1000).optional(),
        icon: MediaUrl.nullable().optional(),
    }).safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0)
        return res.status(400).json({ error: 'Invalid product update' });
    const fields = [];
    const values = [];
    for (const [field, value] of Object.entries(parsed.data)) {
        fields.push(`${field} = ?`);
        values.push(['features', 'screenshots'].includes(field) ? JSON.stringify(value) : field === 'testModeEnabled' ? (value ? 1 : 0) : value);
    }
    fields.push('updatedAt = ?');
    values.push(new Date().toISOString(), req.params.id);
    const result = await (0, connection_1.getDb)().run(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`, values);
    if (!result.changes)
        return res.status(404).json({ error: 'Product not found' });
    return res.json({ ok: true });
}));
/** Admin: upload a product icon or a screenshot (PNG/JPG/WEBP, max 5 MB). */
exports.productRoutes.post('/:id/media', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({ kind: zod_1.z.enum(['icon', 'screenshot']), data: zod_1.z.string().max(8_000_000) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Data gambar tidak valid' });
    const match = parsed.data.data.match(IMAGE);
    if (!match)
        return res.status(400).json({ error: 'Format harus PNG, JPG atau WEBP' });
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 5 * 1024 * 1024)
        return res.status(413).json({ error: 'Ukuran gambar maksimal 5 MB' });
    const db = (0, connection_1.getDb)();
    const product = await db.get('SELECT id, slug, screenshots, icon FROM products WHERE id = ?', [String(req.params.id)]);
    if (!product)
        return res.status(404).json({ error: 'Product not found' });
    const ext = match[1] === 'jpeg' || match[1] === 'jpg' ? 'jpg' : match[1];
    const url = await (0, storageService_js_1.savePublicFile)('product-media', `${product.slug}/${parsed.data.kind}-${(0, node_crypto_1.randomUUID)().slice(0, 8)}.${ext}`, `image/${ext === 'jpg' ? 'jpeg' : ext}`, buffer);
    if (parsed.data.kind === 'icon') {
        await db.run('UPDATE products SET icon = ?, updatedAt = ? WHERE id = ?', [url, new Date().toISOString(), product.id]);
        const previous = String(product.icon || '').split('/product-media/')[1];
        if (previous)
            await (0, storageService_js_1.deletePublicFile)('product-media', previous);
    }
    else {
        let shots = [];
        try {
            shots = JSON.parse(product.screenshots || '[]');
        }
        catch {
            shots = [];
        }
        if (shots.length >= 12)
            return res.status(400).json({ error: 'Maksimal 12 screenshot' });
        shots.push(url);
        await db.run('UPDATE products SET screenshots = ?, updatedAt = ? WHERE id = ?', [JSON.stringify(shots), new Date().toISOString(), product.id]);
    }
    return res.json({ ok: true, url });
}));
/** Admin: remove one screenshot (also deletes the stored file). */
exports.productRoutes.delete('/:id/screenshots', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const url = typeof req.body?.url === 'string' ? req.body.url : '';
    const db = (0, connection_1.getDb)();
    const product = await db.get('SELECT id, screenshots FROM products WHERE id = ?', [String(req.params.id)]);
    if (!product)
        return res.status(404).json({ error: 'Product not found' });
    let shots = [];
    try {
        shots = JSON.parse(product.screenshots || '[]');
    }
    catch {
        shots = [];
    }
    await db.run('UPDATE products SET screenshots = ?, updatedAt = ? WHERE id = ?', [JSON.stringify(shots.filter((s) => s !== url)), new Date().toISOString(), product.id]);
    const objectPath = url.split('/product-media/')[1];
    if (objectPath)
        await (0, storageService_js_1.deletePublicFile)('product-media', objectPath);
    return res.json({ ok: true });
}));
