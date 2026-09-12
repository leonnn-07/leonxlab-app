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
    } catch (error) {
      console.error('[products] Failed to self-heal product seed:', error);
    }
  }
  return res.json(rows);
});

productRoutes.get('/:slug', (req, res) => {
  const db = getDatabase();
  const product = db.prepare('SELECT * FROM products WHERE slug = ?').get(req.params.slug) as any;
  if (!product) return res.status(404).json({ error: 'Product not found' });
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
    testModeEnabled: z.boolean().default(false),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid product payload' });
  }

  const db = getDatabase();
  const productId = randomUUID();
  const slug = slugify(parsed.data.name);

  db.prepare(`
    INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, testModeEnabled, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    productId,
    slug,
    parsed.data.name,
    parsed.data.description,
    parsed.data.category,
    parsed.data.platform,
    parsed.data.version,
    parsed.data.price,
    parsed.data.currency,
    parsed.data.status,
    JSON.stringify(parsed.data.features),
    JSON.stringify(parsed.data.screenshots),
    parsed.data.testModeEnabled ? 1 : 0,
    new Date().toISOString(),
    new Date().toISOString(),
  );

  return res.status(201).json({ ok: true, productId });
});

productRoutes.patch('/:id', (req, res) => {
  const parsed = z.object({
    name: z.string().min(2).optional(),
    description: z.string().min(10).optional(),
    price: z.number().nonnegative().optional(),
    status: z.enum(['draft', 'published', 'archived']).optional(),
    features: z.array(z.string()).optional(),
    screenshots: z.array(z.string().url()).default([]).optional(),
    testModeEnabled: z.boolean().optional(),
  }).safeParse(req.body);
  if (!parsed.success || Object.keys(parsed.data).length === 0) return res.status(400).json({ error: 'Invalid product update' });
  const db = getDatabase();
  const fields: string[] = [];
  const values: unknown[] = [];
  for (const [field, value] of Object.entries(parsed.data)) {
    fields.push(`${field} = ?`);
    values.push(['features', 'screenshots'].includes(field) ? JSON.stringify(value) : field === 'testModeEnabled' ? (value ? 1 : 0) : value);
  }
  fields.push('updatedAt = ?');
  values.push(new Date().toISOString(), req.params.id);
  const result = db.prepare(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  if (!result.changes) return res.status(404).json({ error: 'Product not found' });
  return res.json({ ok: true });
});
