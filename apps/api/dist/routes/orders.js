"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
exports.orderRoutes = (0, express_1.Router)();
exports.orderRoutes.get('/', (_req, res) => {
    const db = (0, connection_1.getDatabase)();
    const rows = db.prepare('SELECT * FROM orders ORDER BY createdAt DESC').all();
    return res.json(rows);
});
exports.orderRoutes.post('/', (req, res) => {
    const schema = zod_1.z.object({
        customerId: zod_1.z.string(),
        productId: zod_1.z.string(),
        status: zod_1.z.enum(['PENDING', 'WAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'PAID', 'CANCELLED', 'EXPIRED', 'REFUNDED']).default('PENDING'),
        total: zod_1.z.number().nonnegative(),
        currency: zod_1.z.string().default('USD'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid order payload' });
    const db = (0, connection_1.getDatabase)();
    const orderId = (0, node_crypto_1.randomUUID)();
    db.prepare(`INSERT INTO orders (id, customerId, productId, status, total, currency, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(orderId, parsed.data.customerId, parsed.data.productId, parsed.data.status, parsed.data.total, parsed.data.currency, new Date().toISOString(), new Date().toISOString());
    return res.status(201).json({ ok: true, orderId });
});
