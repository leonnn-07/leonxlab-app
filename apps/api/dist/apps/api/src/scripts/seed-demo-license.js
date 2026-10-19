"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const migrations_1 = require("@database/migrations");
const seed_js_1 = require("../seed.js");
const privateKey = process.env.LICENSE_DEV_PRIVATE_KEY;
if (!privateKey) {
    throw new Error('LICENSE_DEV_PRIVATE_KEY is required to seed the demo license');
}
(0, migrations_1.runMigrations)();
(0, seed_js_1.seedDefaultData)();
const db = (0, connection_1.getDatabase)();
const product = db.prepare("SELECT id FROM products WHERE slug = 'donasix3'").get();
if (!product)
    throw new Error('DonasiX3 product is missing; run the default seed first');
const existing = db.prepare("SELECT referenceCode, offlineLicenseCode FROM licenses WHERE title = 'DEMO EVENT' AND organizer = 'LeonXLab' AND year = 2026 AND environment = 'development'").get();
if (existing?.offlineLicenseCode) {
    db.prepare("UPDATE licenses SET compactCode = 'LEON-XLAB-DX3E-DEMO' WHERE referenceCode = ?").run(existing.referenceCode);
    console.log(JSON.stringify(existing, null, 2));
    console.log('compactCode: LEON-XLAB-DX3E-DEMO');
    process.exit(0);
}
const issuedAt = new Date().toISOString();
const payload = {
    licenseSchemaVersion: 1,
    licenseId: `LIC-DEMO-${(0, node_crypto_1.randomUUID)().slice(0, 8).toUpperCase()}`,
    productId: product.id,
    appId: null,
    customerId: null,
    referenceCode: `DEMO-${(0, node_crypto_1.randomUUID)().replace(/-/g, '').slice(0, 16).toUpperCase()}`,
    title: 'DEMO EVENT',
    organizer: 'LeonXLab',
    year: 2026,
    environment: 'development',
    licenseType: 'Lifetime Demo',
    issuedAt,
    operatingDate: '2026-01-01',
    expiresAt: null,
    maxActivations: 99,
    features: ['*'],
};
const canonical = JSON.stringify(payload, Object.keys(payload).sort());
const signature = (0, node_crypto_1.sign)(null, Buffer.from(canonical), privateKey).toString('base64');
const offlineLicenseCode = `DX3.${Buffer.from(JSON.stringify({ payload, signature })).toString('base64url')}`;
const compactCode = 'LEON-XLAB-DX3E-DEMO';
const now = new Date().toISOString();
db.prepare(`
  INSERT INTO licenses (id, productId, customerId, compactCode, referenceCode, licenseId, title, organizer, year, licenseType, environment, issuedAt, operatingDate, expiresAt, status, maxActivations, features, offlineLicenseCode, revokedAt, createdAt)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`).run((0, node_crypto_1.randomUUID)(), product.id, null, compactCode, payload.referenceCode, payload.licenseId, payload.title, payload.organizer, payload.year, payload.licenseType, payload.environment, issuedAt, payload.operatingDate, null, 'active', payload.maxActivations, JSON.stringify(payload.features), offlineLicenseCode, null, now);
console.log(JSON.stringify({ referenceCode: payload.referenceCode, compactCode, offlineLicenseCode }, null, 2));
