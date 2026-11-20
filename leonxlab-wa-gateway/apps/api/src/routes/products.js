import { Router } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { getDb } from '@database/connection';
import { slugify } from '@shared/utils';
import { seedDefaultData } from '../seed.js';
import { asyncRoute, isAdminSession, readSession, requireAdmin } from '../middleware/auth.js';
import { plansForProduct } from '../services/orderService.js';
import { deletePublicFile, savePublicFile } from '../services/storageService.js';
import { appDownloadService } from '../services/appDownloadService.js';
export const productRoutes = Router();
const MediaUrl = z.string().max(600).refine((v) => /^https:\/\//.test(v) || v.startsWith('/api/media/') || /^\/products\/[\w.-]+\.png$/.test(v), 'URL gambar tidak valid');
const IMAGE = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/;
productRoutes.get('/', asyncRoute(async (req, res) => {
    const db = getDb();
    // ?all=1 (admin only) also returns archived and organization-only products.
    const adminView = isAdminSession(readSession(req));
    const includeArchived = req.query.all === '1' && adminView;
    const filter = includeArchived ? '' : ` WHERE status != 'archived'${adminView ? '' : ' AND storeVisible = 1'}`;
    let rows = await db.all(`SELECT * FROM products${filter} ORDER BY sortOrder ASC, createdAt ASC`);
    if (!rows.length) {
        try {
            await seedDefaultData();
            rows = await db.all(`SELECT * FROM products${filter} ORDER BY sortOrder ASC, createdAt ASC`);
        }
        catch (error) {
            console.error('[products] Failed to self-heal product seed:', error);
        }
    }
    const downloads = await appDownloadService.infoMap();
    return res.json(rows.map((row) => ({ ...row, download: downloads.get(row.id) || null })));
}));
productRoutes.get('/:slug', asyncRoute(async (req, res) => {
    const product = await getDb().get('SELECT * FROM products WHERE slug = ?', [req.params.slug]);
    if (!product || (!isAdminSession(readSession(req)) && Number(product.storeVisible) !== 1)) {
        return res.status(404).json({ error: 'Product not found' });
    }
    const downloads = await appDownloadService.infoMap();
    return res.json({ ...product, plans: plansForProduct(product), download: downloads.get(product.id) || null });
}));
productRoutes.post('/', requireAdmin, asyncRoute(async (req, res) => {
    const schema = z.object({
        name: z.string().min(2),
        description: z.string().min(10),
        category: z.enum(['Desktop Software', 'SaaS', 'Utilities', 'Event Software', 'Other']),
        platform: z.string().min(1),
        version: z.string().min(1),
        price: z.number().nonnegative(),
        currency: z.string().default('IDR'),
        status: z.enum(['draft', 'published', 'archived']).default('published'),
        features: z.array(z.string()).default([]),
        screenshots: z.array(z.string().url()).default([]),
        testModeEnabled: z.boolean().default(false),
        storeVisible: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid product payload' });
    const productId = randomUUID();
    const now = new Date().toISOString();
    await getDb().run(`INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, testModeEnabled, storeVisible, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [productId, slugify(parsed.data.name), parsed.data.name, parsed.data.description, parsed.data.category, parsed.data.platform, parsed.data.version,
        parsed.data.price, parsed.data.currency, parsed.data.status, JSON.stringify(parsed.data.features), JSON.stringify(parsed.data.screenshots),
        parsed.data.testModeEnabled ? 1 : 0, parsed.data.storeVisible ? 1 : 0, now, now]);
    return res.status(201).json({ ok: true, productId });
}));
productRoutes.patch('/:id', requireAdmin, asyncRoute(async (req, res) => {
    const parsed = z.object({
        name: z.string().min(2).optional(),
        description: z.string().min(10).optional(),
        price: z.number().nonnegative().optional(),
        status: z.enum(['draft', 'published', 'archived']).optional(),
        features: z.array(z.string()).optional(),
        screenshots: z.array(MediaUrl).max(12).optional(),
        testModeEnabled: z.boolean().optional(),
        storeVisible: z.boolean().optional(),
        tagline: z.string().max(120).optional(),
        publisher: z.string().max(80).optional(),
        category: z.enum(['Desktop Software', 'SaaS', 'Utilities', 'Event Software', 'Other']).optional(),
        version: z.string().max(40).optional(),
        platform: z.string().max(60).optional(),
        sortOrder: z.number().int().min(0).max(1000).optional(),
        icon: MediaUrl.nullable().optional(),
    }).safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0)
        return res.status(400).json({ error: 'Invalid product update' });
    const fields = [];
    const values = [];
    for (const [field, value] of Object.entries(parsed.data)) {
        fields.push(`${field} = ?`);
        values.push(['features', 'screenshots'].includes(field) ? JSON.stringify(value) : ['testModeEnabled', 'storeVisible'].includes(field) ? (value ? 1 : 0) : value);
    }
    fields.push('updatedAt = ?');
    values.push(new Date().toISOString(), req.params.id);
    const result = await getDb().run(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`, values);
    if (!result.changes)
        return res.status(404).json({ error: 'Product not found' });
    return res.json({ ok: true });
}));
/** Admin: upload a product icon or a screenshot (PNG/JPG/WEBP, max 5 MB). */
productRoutes.post('/:id/media', requireAdmin, asyncRoute(async (req, res) => {
    const parsed = z.object({ kind: z.enum(['icon', 'screenshot']), data: z.string().max(8_000_000) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Data gambar tidak valid' });
    const match = parsed.data.data.match(IMAGE);
    if (!match)
        return res.status(400).json({ error: 'Format harus PNG, JPG atau WEBP' });
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 5 * 1024 * 1024)
        return res.status(413).json({ error: 'Ukuran gambar maksimal 5 MB' });
    const db = getDb();
    const product = await db.get('SELECT id, slug, screenshots, icon FROM products WHERE id = ?', [String(req.params.id)]);
    if (!product)
        return res.status(404).json({ error: 'Product not found' });
    const ext = match[1] === 'jpeg' || match[1] === 'jpg' ? 'jpg' : match[1];
    const url = await savePublicFile('product-media', `${product.slug}/${parsed.data.kind}-${randomUUID().slice(0, 8)}.${ext}`, `image/${ext === 'jpg' ? 'jpeg' : ext}`, buffer);
    if (parsed.data.kind === 'icon') {
        await db.run('UPDATE products SET icon = ?, updatedAt = ? WHERE id = ?', [url, new Date().toISOString(), product.id]);
        const previous = String(product.icon || '').split('/product-media/')[1];
        if (previous)
            await deletePublicFile('product-media', previous);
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
productRoutes.delete('/:id/screenshots', requireAdmin, asyncRoute(async (req, res) => {
    const url = typeof req.body?.url === 'string' ? req.body.url : '';
    const db = getDb();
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
        await deletePublicFile('product-media', objectPath);
    return res.json({ ok: true });
}));
