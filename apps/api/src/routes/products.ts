import { Router } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { getDb } from '@database/connection';
import { slugify } from '@shared/utils';
import { seedDefaultData } from '../seed.js';
import { asyncRoute, requireAdmin } from '../middleware/auth.js';
import { plansForProduct } from '../services/orderService.js';

export const productRoutes = Router();

productRoutes.get('/', asyncRoute(async (_req, res) => {
  const db = getDb();
  let rows = await db.all("SELECT * FROM products WHERE status != 'archived' ORDER BY createdAt DESC");
  if (!rows.length) {
    try {
      await seedDefaultData();
      rows = await db.all("SELECT * FROM products WHERE status != 'archived' ORDER BY createdAt DESC");
    } catch (error) {
      console.error('[products] Failed to self-heal product seed:', error);
    }
  }
  return res.json(rows);
}));

productRoutes.get('/:slug', asyncRoute(async (req, res) => {
  const product = await getDb().get('SELECT * FROM products WHERE slug = ?', [req.params.slug]);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  return res.json({ ...product, plans: plansForProduct(product) });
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
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid product payload' });

  const productId = randomUUID();
  const now = new Date().toISOString();
  await getDb().run(
    `INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, testModeEnabled, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [productId, slugify(parsed.data.name), parsed.data.name, parsed.data.description, parsed.data.category, parsed.data.platform, parsed.data.version,
      parsed.data.price, parsed.data.currency, parsed.data.status, JSON.stringify(parsed.data.features), JSON.stringify(parsed.data.screenshots),
      parsed.data.testModeEnabled ? 1 : 0, now, now],
  );
  return res.status(201).json({ ok: true, productId });
}));

productRoutes.patch('/:id', requireAdmin, asyncRoute(async (req, res) => {
  const parsed = z.object({
    name: z.string().min(2).optional(),
    description: z.string().min(10).optional(),
    price: z.number().nonnegative().optional(),
    status: z.enum(['draft', 'published', 'archived']).optional(),
    features: z.array(z.string()).optional(),
    screenshots: z.array(z.string().url()).optional(),
    testModeEnabled: z.boolean().optional(),
  }).safeParse(req.body);
  if (!parsed.success || Object.keys(parsed.data).length === 0) return res.status(400).json({ error: 'Invalid product update' });
  const fields: string[] = [];
  const values: unknown[] = [];
  for (const [field, value] of Object.entries(parsed.data)) {
    fields.push(`${field} = ?`);
    values.push(['features', 'screenshots'].includes(field) ? JSON.stringify(value) : field === 'testModeEnabled' ? (value ? 1 : 0) : value);
  }
  fields.push('updatedAt = ?');
  values.push(new Date().toISOString(), req.params.id);
  const result = await getDb().run(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`, values);
  if (!result.changes) return res.status(404).json({ error: 'Product not found' });
  return res.json({ ok: true });
}));
