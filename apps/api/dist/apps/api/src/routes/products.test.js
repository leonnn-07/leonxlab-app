"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const connection_js_1 = require("../../../../packages/database/src/connection.js");
const migrations_js_1 = require("../../../../packages/database/src/migrations.js");
const seed_js_1 = require("../seed.js");
(0, vitest_1.describe)('product catalog smoke test', () => {
    (0, vitest_1.it)('seeds a real multi-product catalog for the storefront', () => {
        (0, migrations_js_1.runMigrations)();
        (0, seed_js_1.seedDefaultData)();
        const db = (0, connection_js_1.getDatabase)();
        const rows = db.prepare('SELECT slug, name, price, status FROM products ORDER BY createdAt ASC').all();
        (0, vitest_1.expect)(rows.length).toBeGreaterThanOrEqual(3);
        (0, vitest_1.expect)(rows.some((product) => product.slug === 'donasix3')).toBe(true);
        (0, vitest_1.expect)(rows.some((product) => product.slug === 'leonxlab-suite')).toBe(true);
        (0, vitest_1.expect)(rows.some((product) => product.slug === 'license-manager')).toBe(true);
        (0, vitest_1.expect)(rows.every((product) => product.price > 0 && product.status === 'published')).toBe(true);
    });
});
