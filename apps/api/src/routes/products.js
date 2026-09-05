import { Router } from 'express';
import { z } from 'zod';
import { getDatabase } from '@database/connection';
import { slugify } from '@shared/utils';
import { randomUUID } from 'node:crypto';
import { seedDefaultData } from '../seed.js';
export const productRoutes = Router();
productRoutes.get('/', (_req, res) => {
    const db = getDatabase();
    let rows = db.prepare("SELECT * FROM products WHERE status != 'archived' ORDER BY createdAt DESC").all();
    if (!rows.length) {
        try {
            seedDefaultData();
            rows = db.prepare("SELECT * FROM products WHERE status != 'archived' ORDER BY createdAt DESC").all();
        }
        catch (error) {
            console.error('[products] Failed to self-heal product seed:', error);
        }
    }
    return res.json(rows);
});
productRoutes.get('/:slug', (req, res) => {
    const db = getDatabase();
    const product = db.prepare('SELECT * FROM products WHERE slug = ?').get(req.params.slug);
    if (!product)
        return res.status(404).json({ error: 'Product not found' });
    return res.json(product);
});
productRoutes.post('/', (req, res) => {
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
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid product payload' });
    }
    const db = getDatabase();
    const productId = randomUUID();
    const slug = slugify(parsed.data.name);
    db.prepare(`
    INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(productId, slug, parsed.data.name, parsed.data.description, parsed.data.category, parsed.data.platform, parsed.data.version, parsed.data.price, parsed.data.currency, parsed.data.status, JSON.stringify(parsed.data.features), JSON.stringify(parsed.data.screenshots), new Date().toISOString(), new Date().toISOString());
    return res.status(201).json({ ok: true, productId });
});
productRoutes.patch('/:id', (req, res) => {
    const parsed = z.object({ screenshots: z.array(z.string().url()) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid screenshots' });
    const db = getDatabase();
    const result = db.prepare("UPDATE products SET screenshots = ?, updatedAt = ? WHERE id = ?").run(JSON.stringify(parsed.data.screenshots), new Date().toISOString(), req.params.id);
    if (!result.changes)
        return res.status(404).json({ error: 'Product not found' });
    return res.json({ ok: true });
});
