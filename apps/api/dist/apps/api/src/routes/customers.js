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
        name: zod_1.z.string().min(1),
        // Terima email apapun termasuk format @wa.local dari bot
        email: zod_1.z.string().min(3),
        company: zod_1.z.string().optional().nullable(),
        phone: zod_1.z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid customer payload' });
    const db = (0, connection_1.getDatabase)();
    // Upsert: kalau email sudah ada, return customer yang ada (bukan error)
    const existing = db.prepare('SELECT * FROM customers WHERE email = ?').get(parsed.data.email);
    if (existing) {
        return res.status(200).json({ ok: true, customerId: existing.id });
    }
    const id = (0, node_crypto_1.randomUUID)();
    db.prepare(`INSERT INTO customers (id, name, email, phone, company, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, parsed.data.name, parsed.data.email, parsed.data.phone || null, parsed.data.company || null, 'active', new Date().toISOString());
    return res.status(201).json({ ok: true, customerId: id });
});
exports.customerRoutes.patch('/:id', (req, res) => {
    const schema = zod_1.z.object({
        name: zod_1.z.string().min(1).optional(),
        email: zod_1.z.string().email().optional(),
        phone: zod_1.z.string().optional().nullable(),
        company: zod_1.z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid update payload' });
    const db = (0, connection_1.getDatabase)();
    const { id } = req.params;
    // Check if customer exists
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) {
        return res.status(404).json({ error: 'Customer not found' });
    }
    // Build update query
    const updates = [];
    const values = [];
    if (parsed.data.name !== undefined) {
        updates.push('name = ?');
        values.push(parsed.data.name);
    }
    if (parsed.data.email !== undefined) {
        updates.push('email = ?');
        values.push(parsed.data.email);
    }
    if (parsed.data.phone !== undefined) {
        updates.push('phone = ?');
        values.push(parsed.data.phone);
    }
    if (parsed.data.company !== undefined) {
        updates.push('company = ?');
        values.push(parsed.data.company);
    }
    if (updates.length === 0) {
        return res.status(400).json({ error: 'No updates provided' });
    }
    values.push(id);
    const query = `UPDATE customers SET ${updates.join(', ')} WHERE id = ?`;
    try {
        db.prepare(query).run(...values);
        const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
        return res.json({ ok: true, customer: updated });
    }
    catch (error) {
        if (error.message?.includes('UNIQUE')) {
            return res.status(409).json({ error: 'Email already exists' });
        }
        return res.status(500).json({ error: 'Failed to update customer' });
    }
});
