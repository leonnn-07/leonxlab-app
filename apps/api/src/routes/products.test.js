import { describe, expect, it } from 'vitest';
import { getDb } from '@database/connection';
import { runMigrations } from '@database/migrations';
import { seedDefaultData } from '../seed.js';
import { plansForProduct } from '../services/orderService.js';
describe('product catalog smoke test', () => {
    it('seeds a real multi-product catalog for the storefront', async () => {
        await runMigrations();
        await seedDefaultData();
        const rows = await getDb().all('SELECT slug, name, price, status FROM products ORDER BY createdAt ASC');
        const published = rows.filter((product) => product.status === 'published');
        expect(published.map((product) => product.slug).sort()).toEqual(['donasix3', 'license-manager', 'releasehub']);
        expect(published.every((product) => product.price > 0)).toBe(true);
        expect(published.find((product) => product.slug === 'license-manager')?.price).toBe(100000);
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
        expect(plansForProduct({ price: 100000, slug: 'license-manager' }).map((p) => [p.id, p.price, p.days])).toEqual([['monthly', 100000, 30]]);
    });
});
