"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminRoutes = void 0;
const express_1 = require("express");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const connection_1 = require("@database/connection");
const config_js_1 = require("../config.js");
const paymentPollingService_js_1 = require("../services/paymentPollingService.js");
exports.adminRoutes = (0, express_1.Router)();
exports.adminRoutes.put('/payment-integration/internal', (req, res) => {
    if (!config_js_1.config.paymentConfigSecret || req.headers['x-payment-config-secret'] !== config_js_1.config.paymentConfigSecret) {
        return res.status(403).json({ ok: false, message: 'Internal payment configuration access denied' });
    }
    const body = req.body || {};
    (0, paymentPollingService_js_1.savePaymentSettings)({
        merchantId: typeof body.merchantId === 'string' ? body.merchantId : undefined,
        bearerToken: typeof body.bearerToken === 'string' ? body.bearerToken : undefined,
        refreshCookie: typeof body.refreshCookie === 'string' ? body.refreshCookie : undefined,
        browserId: typeof body.browserId === 'string' ? body.browserId : undefined,
    });
    return res.json({ ok: true, message: 'Payment credentials updated securely.' });
});
exports.adminRoutes.get('/payment-integration/internal', (req, res) => {
    if (!config_js_1.config.paymentConfigSecret || req.headers['x-payment-config-secret'] !== config_js_1.config.paymentConfigSecret) {
        return res.status(403).json({ ok: false, message: 'Internal payment configuration access denied' });
    }
    return res.json({ ok: true, ...(0, paymentPollingService_js_1.getPaymentIntegrationStatus)() });
});
function requireAdmin(req, res, next) {
    const token = req.cookies?.leonxlab_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
        return res.status(401).json({ ok: false, message: 'Authentication required' });
    }
    try {
        const payload = jsonwebtoken_1.default.verify(token, config_js_1.config.jwtSecret);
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
exports.adminRoutes.use(requireAdmin);
exports.adminRoutes.get('/payment-integration', (_req, res) => {
    return res.json({ ok: true, ...(0, paymentPollingService_js_1.getPaymentIntegrationStatus)() });
});
exports.adminRoutes.put('/payment-integration', (req, res) => {
    const body = req.body || {};
    if (body.merchantId !== undefined && typeof body.merchantId !== 'string')
        return res.status(400).json({ ok: false, message: 'merchantId invalid' });
    if (body.bearerToken !== undefined && typeof body.bearerToken !== 'string')
        return res.status(400).json({ ok: false, message: 'bearerToken invalid' });
    if (body.refreshCookie !== undefined && typeof body.refreshCookie !== 'string')
        return res.status(400).json({ ok: false, message: 'refreshCookie invalid' });
    if (body.browserId !== undefined && typeof body.browserId !== 'string')
        return res.status(400).json({ ok: false, message: 'browserId invalid' });
    (0, paymentPollingService_js_1.savePaymentSettings)({
        merchantId: body.merchantId,
        bearerToken: body.bearerToken,
        refreshCookie: body.refreshCookie,
        browserId: body.browserId,
        amountScale: body.amountScale === undefined ? undefined : Number(body.amountScale),
    });
    return res.json({ ok: true, message: 'Payment integration updated. Tokens are stored server-side.' });
});
exports.adminRoutes.get('/overview', (_req, res) => {
    const db = (0, connection_1.getDatabase)();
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
