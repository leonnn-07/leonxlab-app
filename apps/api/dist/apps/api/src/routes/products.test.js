"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const connection_1 = require("@database/connection");
const migrations_1 = require("@database/migrations");
const seed_js_1 = require("../seed.js");
const orderService_js_1 = require("../services/orderService.js");
(0, vitest_1.describe)('product catalog smoke test', () => {
    (0, vitest_1.it)('seeds a real multi-product catalog for the storefront', async () => {
        await (0, migrations_1.runMigrations)();
        await (0, seed_js_1.seedDefaultData)();
        const rows = await (0, connection_1.getDb)().all('SELECT slug, name, price, status FROM products ORDER BY createdAt ASC');
        (0, vitest_1.expect)(rows.length).toBeGreaterThanOrEqual(3);
        (0, vitest_1.expect)(rows.some((product) => product.slug === 'donasix3')).toBe(true);
        (0, vitest_1.expect)(rows.some((product) => product.slug === 'leonxlab-suite')).toBe(true);
        (0, vitest_1.expect)(rows.some((product) => product.slug === 'license-manager')).toBe(true);
        (0, vitest_1.expect)(rows.every((product) => product.price > 0 && product.status === 'published')).toBe(true);
    });
    (0, vitest_1.it)('keeps an admin-set price when the seed runs again', async () => {
        await (0, migrations_1.runMigrations)();
        await (0, seed_js_1.seedDefaultData)();
        const db = (0, connection_1.getDb)();
        await db.run("UPDATE products SET price = 750000 WHERE slug = 'donasix3'");
        await (0, seed_js_1.seedDefaultData)();
        const product = await db.get("SELECT price FROM products WHERE slug = 'donasix3'");
        (0, vitest_1.expect)(product.price).toBe(750000);
    });
    (0, vitest_1.it)('prices plans on the server and only exposes the test plan when enabled', () => {
        (0, vitest_1.expect)((0, orderService_js_1.plansForProduct)({ price: 500000 }).map((p) => [p.id, p.price])).toEqual([['monthly', 500000], ['yearly', 1000000]]);
        (0, vitest_1.expect)((0, orderService_js_1.plansForProduct)({ price: 500000, testModeEnabled: 1 }).some((p) => p.id === 'trial')).toBe(true);
    });
});
