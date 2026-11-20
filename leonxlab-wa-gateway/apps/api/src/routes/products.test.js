import express from 'express';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { getDb } from '@database/connection';
import { runMigrations } from '@database/migrations';
import { seedDefaultData } from '../seed.js';
import { config } from '../config.js';
import { productRoutes } from './products.js';
import { orderService, plansForProduct } from '../services/orderService.js';
describe('product catalog smoke test', () => {
    it('seeds a real multi-product catalog for the storefront', async () => {
        await runMigrations();
        await seedDefaultData();
        const rows = await getDb().all('SELECT slug, name, price, status, storeVisible FROM products ORDER BY createdAt ASC');
        const published = rows.filter((product) => product.status === 'published');
        expect(published.map((product) => product.slug).sort()).toEqual(['donasix3', 'license-manager', 'releasehub']);
        expect(published.every((product) => product.price > 0)).toBe(true);
        expect(published.every((product) => product.storeVisible === 1)).toBe(true);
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
    it('lets admins set organization-only visibility without exposing products through public endpoints or checkout', async () => {
        await runMigrations();
        await seedDefaultData();
        const db = getDb();
        const app = express();
        app.use(express.json());
        app.use('/api/products', productRoutes);
        const server = app.listen(0);
        const address = server.address();
        if (!address || typeof address === 'string')
            throw new Error('Test server did not start');
        const base = `http://127.0.0.1:${address.port}`;
        const adminToken = jwt.sign({ sub: 'test-admin', role: 'owner' }, config.jwtSecret);
        try {
            const product = await db.get("SELECT id, slug FROM products WHERE slug = 'donasix3'");
            expect(product).toBeTruthy();
            const patch = await fetch(`${base}/api/products/${product.id}`, {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ storeVisible: false }),
            });
            expect(patch.status).toBe(200);
            const publicCatalog = await fetch(`${base}/api/products`).then((response) => response.json());
            expect(publicCatalog.some((item) => item.id === product.id)).toBe(false);
            expect((await fetch(`${base}/api/products/${product.slug}`)).status).toBe(404);
            const adminCatalog = await fetch(`${base}/api/products?all=1`, { headers: { Authorization: `Bearer ${adminToken}` } }).then((response) => response.json());
            expect(adminCatalog.some((item) => item.id === product.id)).toBe(true);
            expect(await orderService.getProductBySlug(product.slug)).toBeFalsy();
        }
        finally {
            await db.run("UPDATE products SET storeVisible = 1 WHERE slug = 'donasix3'");
            await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        }
    });
});
