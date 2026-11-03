"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.customerRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
exports.customerRoutes = (0, express_1.Router)();
exports.customerRoutes.get('/', (_req, res) => {
    const db = (0, connection_1.getDatabase)();
    return res.json(db.prepare('SELECT * FROM customers ORDER BY createdAt DESC').all());
});
exports.customerRoutes.post('/', (req, res) => {
    const schema = zod_1.z.object({
        name: zod_1.z.string().min(2),
        email: zod_1.z.string().email(),
        company: zod_1.z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid customer payload' });
    const db = (0, connection_1.getDatabase)();
    const id = (0, node_crypto_1.randomUUID)();
    db.prepare(`INSERT INTO customers (id, name, email, company, status, createdAt) VALUES (?, ?, ?, ?, ?, ?)`).run(id, parsed.data.name, parsed.data.email, parsed.data.company || null, 'active', new Date().toISOString());
    return res.status(201).json({ ok: true, customerId: id });
});
