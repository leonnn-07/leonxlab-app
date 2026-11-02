import { Router } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { getDb } from '@database/connection';
import { asyncRoute, requireAdmin, requireAdminOrInternal, requireUser } from '../middleware/auth.js';
import { entitlementService } from '../services/entitlementService.js';
export const customerRoutes = Router();
/** The signed-in user's licenses, subscriptions, projects and downloadable apps. */
customerRoutes.get('/me/entitlements', requireUser, asyncRoute(async (req, res) => {
    const phone = String(req.user?.phone || '').replace(/\D/g, '');
    if (!phone)
        return res.json({ items: [], downloads: [] });
    return res.json({ items: await entitlementService.forPhone(phone), downloads: await entitlementService.downloadsFor(phone) });
}));
// Customer records contain names and phone numbers: admin only.
customerRoutes.get('/', requireAdmin, asyncRoute(async (_req, res) => {
    return res.json(await getDb().all('SELECT * FROM customers ORDER BY createdAt DESC'));
}));
customerRoutes.post('/', requireAdminOrInternal, asyncRoute(async (req, res) => {
    const schema = z.object({
        name: z.string().min(1),
        // Accepts synthetic addresses such as @wa.local created by the bot.
        email: z.string().min(3),
        company: z.string().optional().nullable(),
        phone: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid customer payload' });
    const db = getDb();
    const existing = await db.get('SELECT id FROM customers WHERE email = ?', [parsed.data.email]);
    if (existing)
        return res.status(200).json({ ok: true, customerId: existing.id });
    const id = randomUUID();
    await db.run('INSERT INTO customers (id, name, email, phone, company, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, parsed.data.name, parsed.data.email, parsed.data.phone || null, parsed.data.company || null, 'active', new Date().toISOString()]);
    return res.status(201).json({ ok: true, customerId: id });
}));
customerRoutes.patch('/:id', requireAdmin, asyncRoute(async (req, res) => {
    const parsed = z.object({
        name: z.string().min(1).optional(),
        email: z.string().email().optional(),
        phone: z.string().optional().nullable(),
        company: z.string().optional().nullable(),
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid update payload' });
    const db = getDb();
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
