import { describe, expect, it } from 'vitest';
import { getDatabase } from '../../../../packages/database/src/connection.js';
import { runMigrations } from '../../../../packages/database/src/migrations.js';
import { seedDefaultData } from '../seed.js';

describe('product catalog smoke test', () => {
  it('seeds a real multi-product catalog for the storefront', () => {
    runMigrations();
    seedDefaultData();

    const db = getDatabase();
    const rows = db.prepare('SELECT slug, name, price, status FROM products ORDER BY createdAt ASC').all() as Array<{ slug: string; name: string; price: number; status: string }>;

    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows.some((product) => product.slug === 'donasix3')).toBe(true);
    expect(rows.some((product) => product.slug === 'leonxlab-suite')).toBe(true);
    expect(rows.some((product) => product.slug === 'license-manager')).toBe(true);
    expect(rows.every((product) => product.price > 0 && product.status === 'published')).toBe(true);
  });
});
