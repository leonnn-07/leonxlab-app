"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.customerRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const auth_js_1 = require("../middleware/auth.js");
const entitlementService_js_1 = require("../services/entitlementService.js");
exports.customerRoutes = (0, express_1.Router)();
/** The signed-in user's licenses, subscriptions, projects and downloadable apps. */
exports.customerRoutes.get('/me/entitlements', auth_js_1.requireUser, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const phone = String(req.user?.phone || '').replace(/\D/g, '');
    if (!phone)
        return res.json({ items: [], downloads: [] });
    return res.json({ items: await entitlementService_js_1.entitlementService.forPhone(phone), downloads: await entitlementService_js_1.entitlementService.downloadsFor(phone) });
}));
// Customer records contain names and phone numbers: admin only.
exports.customerRoutes.get('/', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (_req, res) => {
    return res.json(await (0, connection_1.getDb)().all('SELECT * FROM customers ORDER BY createdAt DESC'));
}));
exports.customerRoutes.post('/', auth_js_1.requireAdminOrInternal, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const schema = zod_1.z.object({
        name: zod_1.z.string().min(1),
        // Accepts synthetic addresses such as @wa.local created by the bot.
        email: zod_1.z.string().min(3),
        company: zod_1.z.string().optional().nullable(),
        phone: zod_1.z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid customer payload' });
    const db = (0, connection_1.getDb)();
    const existing = await db.get('SELECT id FROM customers WHERE email = ?', [parsed.data.email]);
    if (existing)
        return res.status(200).json({ ok: true, customerId: existing.id });
    const id = (0, node_crypto_1.randomUUID)();
    await db.run('INSERT INTO customers (id, name, email, phone, company, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, parsed.data.name, parsed.data.email, parsed.data.phone || null, parsed.data.company || null, 'active', new Date().toISOString()]);
    return res.status(201).json({ ok: true, customerId: id });
}));
exports.customerRoutes.patch('/:id', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        name: zod_1.z.string().min(1).optional(),
        email: zod_1.z.string().email().optional(),
        phone: zod_1.z.string().optional().nullable(),
        company: zod_1.z.string().optional().nullable(),
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid update payload' });
    const db = (0, connection_1.getDb)();
    const customer = await db.get('SELECT id FROM customers WHERE id = ?', [req.params.id]);
    if (!customer)
        return res.status(404).json({ error: 'Customer not found' });
    const updates = [];
    const values = [];
    for (const key of ['name', 'email', 'phone', 'company']) {
        if (parsed.data[key] !== undefined) {
            updates.push(`${key} = ?`);
            values.push(parsed.data[key]);
        }
    }
    if (!updates.length)
        return res.status(400).json({ error: 'No updates provided' });
    try {
        await db.run(`UPDATE customers SET ${updates.join(', ')} WHERE id = ?`, [...values, req.params.id]);
        return res.json({ ok: true, customer: await db.get('SELECT * FROM customers WHERE id = ?', [req.params.id]) });
    }
    catch (error) {
        if (/unique|duplicate/i.test(String(error?.message)))
            return res.status(409).json({ error: 'Email already exists' });
        return res.status(500).json({ error: 'Failed to update customer' });
    }
}));
