"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedDefaultData = seedDefaultData;
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const utils_1 = require("@shared/utils");
function seedDefaultData() {
    const db = (0, connection_1.getDatabase)();
    db.prepare("UPDATE products SET status = 'archived' WHERE slug != 'donasix3'").run();
    const legacyAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get('admin@leonxlab.app');
    if (legacyAdmin) {
        db.prepare('DELETE FROM users WHERE email = ?').run('admin@leonxlab.app');
    }
    const catalog = [
        {
            slug: 'donasix3',
            name: 'DonasiX3',
            description: 'Professional event donation management and live display system.',
            category: 'Event Software',
            platform: 'Windows',
            version: '1.0.0',
            price: 500000,
            features: [
                'Donation Input',
                'Donation Queue',
                'Popup Display',
                'Running Text',
                'Donation List',
                'Target Tracking',
                'Scenes / Presets',
                'Analytics',
                'Sessions',
                'Google Sheets integration',
                'Public WebSocket Overlay',
                'Multi-event isolation',
                'License protection',
            ],
            license: { name: 'Event License', durationDays: 365, maxActivations: 3 },
        },
        {
            slug: 'leonxlab-suite',
            name: 'LeonXLab Suite',
            description: 'Operational dashboard for products, customers, licenses, and payment workflows.',
            category: 'SaaS',
            platform: 'Web',
            version: '1.0.0',
            price: 490000,
            features: ['Customer portal', 'Order tracking', 'Billing dashboard', 'Audit logs', 'Licensing workflow'],
            license: { name: 'Business License', durationDays: 365, maxActivations: 5 },
        },
        {
            slug: 'license-manager',
            name: 'License Manager',
            description: 'Secure licensing, activation controls, and product access management for software teams.',
            category: 'Utilities',
            platform: 'Web',
            version: '1.0.0',
            price: 290000,
            features: ['License generation', 'Activation tracking', 'Environment validation', 'Reference codes'],
            license: { name: 'Utility License', durationDays: 365, maxActivations: 3 },
        },
    ];
    for (const item of catalog) {
        const existingProduct = db.prepare('SELECT id FROM products WHERE slug = ?').get(item.slug);
        if (existingProduct) {
            db.prepare("UPDATE products SET name = ?, description = ?, category = ?, platform = ?, version = ?, price = ?, currency = 'IDR', status = 'published', features = ?, updatedAt = ? WHERE slug = ?").run(item.name, item.description, item.category, item.platform, item.version, item.price, JSON.stringify(item.features), new Date().toISOString(), item.slug);
            continue;
        }
        const productId = (0, node_crypto_1.randomUUID)();
        db.prepare(`
      INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(productId, item.slug, item.name, item.description, item.category, item.platform, item.version, item.price, 'IDR', 'published', JSON.stringify(item.features), JSON.stringify([]), new Date().toISOString(), new Date().toISOString());
        db.prepare(`
      INSERT INTO license_types (id, productId, name, slug, durationDays, price, currency, maxActivations, features, environment, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run((0, node_crypto_1.randomUUID)(), productId, item.license.name, (0, utils_1.slugify)(item.license.name), item.license.durationDays, item.price, 'IDR', item.license.maxActivations, JSON.stringify(item.features), 'production', new Date().toISOString());
    }
}
