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
/** WhatsApp bot self-service, restricted to the in-dyno bot/admin internal secret. */
customerRoutes.get('/internal/whatsapp/:phone', requireAdminOrInternal, asyncRoute(async (req, res) => {
    const phone = String(req.params.phone || '').replace(/\D/g, '');
    if (!/^62[1-9]\d{7,11}$/.test(phone))
        return res.status(400).json({ ok: false, error: 'invalid_phone' });
    const localPhone = `0${phone.slice(2)}`;
    const phoneForms = [...new Set([phone, localPhone, `+${phone}`])];
    const placeholders = phoneForms.map(() => '?').join(', ');
    const db = getDb();
    const orders = await db.all(`SELECT o.id, o.status, o.title, o.total, o.currency, o.createdAt, o.paidAt, p.slug AS productSlug, p.name AS productName
     FROM orders o LEFT JOIN products p ON p.id = o.productId
     WHERE o.waNumber IN (${placeholders}) ORDER BY o.createdAt DESC LIMIT 20`, phoneForms);
    const itemMap = new Map();
    const downloadMap = new Map();
    for (const candidate of phoneForms) {
        for (const item of await entitlementService.forPhone(candidate))
            itemMap.set(item.id, item);
        for (const download of await entitlementService.downloadsFor(candidate))
            downloadMap.set(download.slug, download);
    }
    const items = [...itemMap.values()];
    const ownedSlugs = new Set(items.filter((item) => item.status === 'active' && item.productSlug).map((item) => item.productSlug));
    const downloads = [...downloadMap.values()].filter((download) => ownedSlugs.has(download.slug));
    const [releaseHub, licenseManager, lxpay, lxotp, releaseHubVersions, lxpayTransactions, lxpayWithdrawals, lxotpOrders, lxotpTopups] = await Promise.all([
        db.all(`SELECT projectId, name, status, expiresAt FROM rh_projects WHERE waNumber IN (${placeholders}) ORDER BY createdAt DESC LIMIT 20`, phoneForms),
        db.all(`SELECT accountId, name, status, expiresAt FROM lm_accounts WHERE waNumber IN (${placeholders}) ORDER BY createdAt DESC LIMIT 20`, phoneForms),
        db.all(`SELECT merchantId, name, status, balance FROM lxpay_merchants WHERE waNumber IN (${placeholders}) AND COALESCE(isPlatform, 0) = 0 ORDER BY createdAt DESC LIMIT 20`, phoneForms),
        db.all(`SELECT accountId, name, status, balance FROM otp_accounts WHERE phone IN (${placeholders}) AND accountId != ? ORDER BY createdAt DESC LIMIT 20`, [...phoneForms, 'otp_leonxlab']),
        db.all(`SELECT projectId, version, channel, status, publishedAt FROM rh_versions WHERE projectId IN (SELECT projectId FROM rh_projects WHERE waNumber IN (${placeholders})) ORDER BY createdAt DESC LIMIT 20`, phoneForms),
        db.all(`SELECT reference, merchantId, status, amount, amountWithCode, createdAt FROM lxpay_transactions WHERE merchantId IN (SELECT merchantId FROM lxpay_merchants WHERE waNumber IN (${placeholders}) AND COALESCE(isPlatform, 0) = 0) ORDER BY createdAt DESC LIMIT 10`, phoneForms),
        db.all(`SELECT reference, merchantId, status, amount, netAmount, createdAt FROM lxpay_withdrawals WHERE merchantId IN (SELECT merchantId FROM lxpay_merchants WHERE waNumber IN (${placeholders}) AND COALESCE(isPlatform, 0) = 0) ORDER BY createdAt DESC LIMIT 10`, phoneForms),
        db.all(`SELECT reference, accountId, serviceCode, phone, status, price, createdAt FROM otp_orders WHERE accountId IN (SELECT accountId FROM otp_accounts WHERE phone IN (${placeholders}) AND accountId != 'otp_leonxlab') ORDER BY createdAt DESC LIMIT 10`, phoneForms),
        db.all(`SELECT reference, accountId, status, amount, totalAmount, createdAt FROM otp_topups WHERE accountId IN (SELECT accountId FROM otp_accounts WHERE phone IN (${placeholders}) AND accountId != 'otp_leonxlab') ORDER BY createdAt DESC LIMIT 10`, phoneForms),
    ]);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
        ok: true,
        orders,
        items,
        downloads,
        consoles: { releaseHub, licenseManager, lxpay, lxotp },
        activity: { releaseHubVersions, lxpayTransactions, lxpayWithdrawals, lxotpOrders, lxotpTopups },
    });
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
