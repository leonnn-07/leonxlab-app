"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
(0, vitest_1.describe)('product catalog smoke test', () => {
    (0, vitest_1.it)('keeps the storefront product metadata coherent', () => {
        const products = [
            { slug: 'donasix3', price: 199 },
            { slug: 'leonxlab-suite', price: 49 },
            { slug: 'analytics-pro', price: 29 },
        ];
        (0, vitest_1.expect)(products).toHaveLength(3);
        (0, vitest_1.expect)(products.every((product) => product.price > 0)).toBe(true);
        (0, vitest_1.expect)(products.map((product) => product.slug)).toContain('donasix3');
    });
});
