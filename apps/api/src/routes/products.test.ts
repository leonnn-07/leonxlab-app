import { describe, expect, it } from 'vitest';
import { getDb } from '@database/connection';
import { runMigrations } from '@database/migrations';
import { seedDefaultData } from '../seed.js';
import { plansForProduct } from '../services/orderService.js';

describe('product catalog smoke test', () => {
  it('seeds a real multi-product catalog for the storefront', async () => {
    await runMigrations();
    await seedDefaultData();

    const rows = await getDb().all<{ slug: string; name: string; price: number; status: string }>('SELECT slug, name, price, status FROM products ORDER BY createdAt ASC');

    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows.some((product) => product.slug === 'donasix3')).toBe(true);
    expect(rows.some((product) => product.slug === 'leonxlab-suite')).toBe(true);
    expect(rows.some((product) => product.slug === 'license-manager')).toBe(true);
    expect(rows.every((product) => product.price > 0 && product.status === 'published')).toBe(true);
  });

  it('keeps an admin-set price when the seed runs again', async () => {
    await runMigrations();
    await seedDefaultData();
    const db = getDb();
    await db.run("UPDATE products SET price = 750000 WHERE slug = 'donasix3'");
    await seedDefaultData();
    const product = await db.get("SELECT price FROM products WHERE slug = 'donasix3'");
    expect(product.price).toBe(750000);
  });

  it('prices plans on the server and only exposes the test plan when enabled', () => {
    expect(plansForProduct({ price: 500000 }).map((p) => [p.id, p.price])).toEqual([['monthly', 500000], ['yearly', 1000000]]);
    expect(plansForProduct({ price: 500000, testModeEnabled: 1 }).some((p) => p.id === 'trial')).toBe(true);
  });
});
