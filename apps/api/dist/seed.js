"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedDefaultData = seedDefaultData;
const node_crypto_1 = require("node:crypto");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const connection_1 = require("@database/connection");
const utils_1 = require("@shared/utils");
function seedDefaultData() {
    const db = (0, connection_1.getDatabase)();
    const existingAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get('admin@leonxlab.app');
    if (!existingAdmin) {
        db.prepare(`
      INSERT INTO users (id, email, passwordHash, role, name, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run((0, node_crypto_1.randomUUID)(), 'admin@leonxlab.app', bcryptjs_1.default.hashSync('admin123', 10), 'admin', 'LeonXLab Admin', new Date().toISOString());
    }
    const existingProduct = db.prepare('SELECT id FROM products WHERE slug = ?').get('donasix3');
    if (!existingProduct) {
        const productId = (0, node_crypto_1.randomUUID)();
        db.prepare(`
      INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(productId, 'donasix3', 'DonasiX3', 'Professional event donation management and live display system.', 'Event Software', 'Windows', '1.0.0', 199, 'USD', 'published', JSON.stringify([
            'Donation Input',
            'Donation Queue',
            'Popup Display',
            'Running Text',
            'Donation List',
            'Target Tracking',
            'Scenes / Presets',
            'Analytics',
            'Sessions',
            'Firebase integration',
            'Google Sheets integration',
            'Public WebSocket Overlay',
            'Multi-event isolation',
            'License protection',
        ]), JSON.stringify([]), new Date().toISOString(), new Date().toISOString());
        db.prepare(`
      INSERT INTO license_types (id, productId, name, slug, durationDays, price, currency, maxActivations, features, environment, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run((0, node_crypto_1.randomUUID)(), productId, 'Event License', (0, utils_1.slugify)('Event License'), 365, 199, 'USD', 3, JSON.stringify(['event-license', 'donation-display']), 'production', new Date().toISOString());
    }
}
