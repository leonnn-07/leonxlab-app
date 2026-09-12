import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { getDatabase } from '@database/connection';
import { config } from '../config.js';
import { getPaymentIntegrationStatus, savePaymentSettings } from '../services/paymentPollingService.js';
export const adminRoutes = Router();
adminRoutes.put('/payment-integration/internal', (req, res) => {
    if (!config.paymentConfigSecret || req.headers['x-payment-config-secret'] !== config.paymentConfigSecret) {
        return res.status(403).json({ ok: false, message: 'Internal payment configuration access denied' });
    }
    const body = req.body || {};
    savePaymentSettings({
        merchantId: typeof body.merchantId === 'string' ? body.merchantId : undefined,
        bearerToken: typeof body.bearerToken === 'string' ? body.bearerToken : undefined,
        refreshCookie: typeof body.refreshCookie === 'string' ? body.refreshCookie : undefined,
        browserId: typeof body.browserId === 'string' ? body.browserId : undefined,
    });
    return res.json({ ok: true, message: 'Payment credentials updated securely.' });
});
adminRoutes.get('/payment-integration/internal', (req, res) => {
    if (!config.paymentConfigSecret || req.headers['x-payment-config-secret'] !== config.paymentConfigSecret) {
        return res.status(403).json({ ok: false, message: 'Internal payment configuration access denied' });
    }
    return res.json({ ok: true, ...getPaymentIntegrationStatus() });
});
function requireAdmin(req, res, next) {
    const token = req.cookies?.leonxlab_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
        return res.status(401).json({ ok: false, message: 'Authentication required' });
    }
    try {
        const payload = jwt.verify(token, config.jwtSecret);
        if (payload.role !== 'admin' && payload.role !== 'owner') {
            return res.status(403).json({ ok: false, message: 'Admin access required' });
        }
        req.user = payload;
        return next();
    }
    catch {
        return res.status(401).json({ ok: false, message: 'Invalid or expired session' });
    }
}
adminRoutes.use(requireAdmin);
adminRoutes.get('/payment-integration', (_req, res) => {
    return res.json({ ok: true, ...getPaymentIntegrationStatus() });
});
adminRoutes.put('/payment-integration', (req, res) => {
    const body = req.body || {};
    if (body.merchantId !== undefined && typeof body.merchantId !== 'string')
        return res.status(400).json({ ok: false, message: 'merchantId invalid' });
    if (body.bearerToken !== undefined && typeof body.bearerToken !== 'string')
        return res.status(400).json({ ok: false, message: 'bearerToken invalid' });
    if (body.refreshCookie !== undefined && typeof body.refreshCookie !== 'string')
        return res.status(400).json({ ok: false, message: 'refreshCookie invalid' });
    if (body.browserId !== undefined && typeof body.browserId !== 'string')
        return res.status(400).json({ ok: false, message: 'browserId invalid' });
    savePaymentSettings({
        merchantId: body.merchantId,
        bearerToken: body.bearerToken,
        refreshCookie: body.refreshCookie,
        browserId: body.browserId,
        amountScale: body.amountScale === undefined ? undefined : Number(body.amountScale),
    });
    return res.json({ ok: true, message: 'Payment integration updated. Tokens are stored server-side.' });
});
adminRoutes.get('/overview', (_req, res) => {
    const db = getDatabase();
    const totals = {
        customers: db.prepare('SELECT COUNT(*) AS count FROM customers').get(),
        orders: db.prepare('SELECT COUNT(*) AS count FROM orders').get(),
        products: db.prepare('SELECT COUNT(*) AS count FROM products').get(),
        activeLicenses: db.prepare('SELECT COUNT(*) AS count FROM licenses WHERE status = ?').get('active'),
        revokedLicenses: db.prepare('SELECT COUNT(*) AS count FROM licenses WHERE status = ?').get('revoked'),
        totalRevenue: db.prepare('SELECT COALESCE(SUM(total), 0) AS total FROM orders WHERE status = ?').get('PAID'),
    };
    res.json({
        totalCustomers: totals.customers.count,
        totalOrders: totals.orders.count,
        totalProducts: totals.products.count,
        activeLicenses: totals.activeLicenses.count,
        revokedLicenses: totals.revokedLicenses.count,
        revenue: totals.totalRevenue.total,
    });
});
