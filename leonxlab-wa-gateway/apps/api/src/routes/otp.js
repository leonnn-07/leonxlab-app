import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { createHash } from 'node:crypto';
import { getDb } from '../../../../packages/database/src/connection.js';
import { asyncRoute, requireAdmin, requireUser } from '../middleware/auth.js';
import { OtpError, OTP_LIMITS, otpService, accountView, serviceView, orderView, topupView } from '../services/otpService.js';
import { otpConfig } from '../services/otpConfig.js';
/**
 * LxOTP routes.
 *  - /api/otp/v1/…      account API (Bearer otpk_live_…, fully public, self-service)
 *  - /api/otp/portal/…  dashboard for the logged-in site user
 *  - /api/otp/admin/…   owner console: balances, top-ups, catalog pricing, accounts
 */
export const otpRoutes = Router();
const windowMs = Math.max(1, Number(process.env.RATE_LIMIT_WINDOW_SECONDS || 60)) * 1000;
const apiLimiter = rateLimit({
    windowMs,
    max: Math.max(1, Number(process.env.RATE_LIMIT_MAX_PER_IP || 120)),
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: 'rate_limited' },
});
const apiKeyLimiter = rateLimit({
    windowMs,
    max: Math.max(1, Number(process.env.RATE_LIMIT_MAX_PER_KEY || 60)),
    keyGenerator: (req) => createHash('sha256').update(String(req.headers.authorization || 'missing')).digest('hex'),
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: 'rate_limited' },
});
function fail(res, error) {
    if (error instanceof OtpError)
        return res.status(error.status).json({ ok: false, error: error.code, message: error.message });
    if (error instanceof z.ZodError)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ') });
    throw error;
}
async function accountAuth(req, res) {
    const header = req.headers.authorization || '';
    const apiKey = header.replace(/^Bearer\s+/i, '');
    const account = await otpService.accountByApiKey(apiKey);
    if (!account) {
        res.status(401).json({ ok: false, error: 'unauthorized', message: 'API key tidak valid' });
        return null;
    }
    res.locals.otpAccount = account;
    return account;
}
function apiRoute(handler) {
    return asyncRoute(async (req, res) => {
        const account = await accountAuth(req, res);
        if (!account)
            return;
        return handler(req, res, account);
    });
}
otpRoutes.get(['/', '/v1'], (_req, res) => res.json({
    ok: true,
    name: 'LxOTP — OTP as a Service',
    docs: '/docs/otp',
    endpoints: [
        'GET /api/otp/services',
        'GET /api/otp/v1/me',
        'GET /api/otp/v1/balance',
        'POST /api/otp/v1/quote',
        'POST /api/otp/v1/send-otp',
        'POST /api/otp/v1/resend-otp',
        'POST /api/otp/v1/orders/:reference/verify',
        'GET /api/otp/v1/orders',
        'GET /api/otp/v1/orders/:reference',
        'GET /api/otp/v1/ledger',
        'POST /api/otp/v1/topups',
        'GET /api/otp/v1/topups',
        'GET /api/otp/v1/topups/:reference',
        'GET /api/otp/portal/me',
        'POST /api/otp/portal/register',
        'GET /api/otp/portal/dashboard',
        'GET /api/otp/admin/overview',
    ],
}));
// ── Public catalog ───────────────────────────────────────────────────────────
otpRoutes.get('/services', asyncRoute(async (_req, res) => {
    try {
        const services = await otpService.listServices(true, 0);
        res.json({ ok: true, currency: 'IDR', limits: OTP_LIMITS, services });
    }
    catch (error) {
        fail(res, error);
    }
}));
// ── Account API v1 ───────────────────────────────────────────────────────────
const v1 = Router();
otpRoutes.use('/v1', apiLimiter, apiKeyLimiter, v1);
// `apiRoute` resolves the Bearer key and hands the account straight to the handler.
const withAccount = apiRoute;
v1.get('/me', withAccount(async (_req, res, account) => {
    res.json({ ok: true, account: accountView(account, true), limits: OTP_LIMITS });
}));
v1.get('/balance', withAccount(async (_req, res, account) => {
    res.json({ ok: true, balance: Number(account.balance || 0), currency: account.currency || 'IDR', status: account.status });
}));
v1.get('/services', withAccount(async (_req, res, account) => {
    try {
        const services = await otpService.listServices(true, Number(account.discountPercent || 0));
        res.json({ ok: true, currency: 'IDR', discountPercent: Number(account.discountPercent || 0), services });
    }
    catch (error) {
        fail(res, error);
    }
}));
const QuoteSchema = z.object({
    serviceCode: z.string().min(2).max(40),
    qty: z.number().int().min(1).max(OTP_LIMITS.maxOrderQty).optional(),
});
v1.post('/quote', withAccount(async (req, res, account) => {
    try {
        const input = QuoteSchema.parse(req.body || {});
        const { service, qty, unitPrice, total } = await otpService.quote(account, input.serviceCode, input.qty ?? 1);
        res.json({ ok: true, quote: { serviceCode: service.code, name: service.name, qty, unitPrice, total, currency: 'IDR' } });
    }
    catch (error) {
        fail(res, error);
    }
}));
const SendSchema = z.object({
    serviceCode: z.string().min(2).max(40).default('wa-otp'),
    phone: z.string().min(8).max(20),
    qty: z.number().int().min(1).max(OTP_LIMITS.maxOrderQty).optional(),
    metadata: z.record(z.unknown()).optional(),
});
v1.post('/send-otp', withAccount(async (req, res, account) => {
    try {
        const input = SendSchema.parse(req.body || {});
        const result = await otpService.sendOtp(account, input);
        res.status(201).json({
            ok: true,
            order: orderView(result.order),
            charged: { unitPrice: result.unitPrice, total: result.total, currency: 'IDR' },
            balance: result.balanceAfter,
            verifyUrl: `${otpConfig.appUrl.replace(/\/$/, '')}/api/otp/v1/orders/${result.order.reference}/verify`,
        });
    }
    catch (error) {
        fail(res, error);
    }
}));
v1.post('/resend-otp', withAccount(async (req, res, account) => {
    try {
        const input = z.object({
            reference: z.string().min(4).max(64),
            phone: z.string().min(8).max(20),
        }).parse(req.body || {});
        const previous = await otpService.orderForAccount(account, input.reference);
        if (!previous)
            return res.status(404).json({ ok: false, error: 'order_not_found', message: 'Order OTP tidak ditemukan' });
        const result = await otpService.sendOtp(account, { serviceCode: previous.serviceCode, phone: input.phone, metadata: { resendOf: input.reference } });
        res.status(201).json({
            ok: true,
            order: orderView(result.order),
            charged: { unitPrice: result.unitPrice, total: result.total, currency: 'IDR' },
            balance: result.balanceAfter,
            resendOf: input.reference,
        });
    }
    catch (error) {
        fail(res, error);
    }
}));
v1.post('/orders/:reference/verify', withAccount(async (req, res, account) => {
    try {
        const input = z.object({ otp: z.string().min(4).max(10) }).parse(req.body || {});
        const result = await otpService.verifyOtp(account, String(req.params.reference), input.otp);
        res.status(result.verified ? 200 : 400).json({
            ok: result.verified,
            verified: result.verified,
            alreadyVerified: result.alreadyVerified,
            order: orderView(result.order),
        });
    }
    catch (error) {
        fail(res, error);
    }
}));
v1.get('/orders', withAccount(async (req, res, account) => {
    try {
        const rows = await otpService.listOrders(account, Number(req.query.limit || 50), Number(req.query.offset || 0));
        res.json({ ok: true, orders: rows.map((row) => orderView(row)) });
    }
    catch (error) {
        fail(res, error);
    }
}));
v1.get('/orders/:reference', withAccount(async (req, res, account) => {
    try {
        const row = await otpService.orderForAccount(account, String(req.params.reference));
        if (!row)
            return res.status(404).json({ ok: false, error: 'order_not_found', message: 'Order OTP tidak ditemukan' });
        res.json({ ok: true, order: orderView(row) });
    }
    catch (error) {
        fail(res, error);
    }
}));
v1.get('/ledger', withAccount(async (req, res, account) => {
    try {
        res.json({ ok: true, entries: await otpService.listLedger(account, Number(req.query.limit || 50)) });
    }
    catch (error) {
        fail(res, error);
    }
}));
v1.post('/topups', withAccount(async (req, res, account) => {
    try {
        const input = z.object({ amount: z.number().int().min(OTP_LIMITS.minTopup).max(OTP_LIMITS.maxTopup) }).parse(req.body || {});
        const topup = await otpService.createTopup(account, input);
        res.status(201).json({
            ok: true,
            topup: topupView(topup, { withQris: true }),
            pay: { amount: topup.totalAmount, uniqueCode: topup.uniqueCode, qrisPayload: topup.qrisPayload },
        });
    }
    catch (error) {
        fail(res, error);
    }
}));
v1.get('/topups', withAccount(async (req, res, account) => {
    try {
        const rows = await otpService.listTopups(account, Number(req.query.limit || 50));
        res.json({ ok: true, topups: rows.map((row) => topupView(row, { withQris: true })) });
    }
    catch (error) {
        fail(res, error);
    }
}));
v1.get('/topups/:reference', withAccount(async (req, res, account) => {
    try {
        const row = await otpService.topupForAccount(account, String(req.params.reference));
        if (!row)
            return res.status(404).json({ ok: false, error: 'topup_not_found', message: 'Top-up tidak ditemukan' });
        res.json({ ok: true, topup: topupView(row, { withQris: true }) });
    }
    catch (error) {
        fail(res, error);
    }
}));
// ── Portal (the logged-in site user's own panel) ─────────────────────────────
const portal = Router();
otpRoutes.use('/portal', portal);
function userIdOf(req) {
    const user = req.user || {};
    return String(user.phone || user.sub || user.id || '');
}
portal.get('/me', requireUser, asyncRoute(async (req, res) => {
    try {
        const account = await otpService.accountForUser(userIdOf(req));
        res.json({ ok: true, account: account ? accountView(account, true) : null, limits: OTP_LIMITS });
    }
    catch (error) {
        fail(res, error);
    }
}));
portal.post('/register', requireUser, asyncRoute(async (req, res) => {
    try {
        const input = z.object({
            name: z.string().min(2).max(60),
            phone: z.string().min(8).max(20),
            email: z.string().email().max(120).optional().or(z.literal('')),
        }).parse(req.body || {});
        const result = await otpService.registerAccount({ ...input, userId: userIdOf(req) });
        res.status(result.alreadyRegistered ? 200 : 201).json({
            ok: true,
            alreadyRegistered: result.alreadyRegistered,
            account: accountView(result.account, true),
            apiKey: result.apiKey, // shown exactly once, on first registration
        });
    }
    catch (error) {
        fail(res, error);
    }
}));
portal.post('/settings', requireUser, asyncRoute(async (req, res) => {
    try {
        const account = await otpService.accountForUser(userIdOf(req));
        if (!account)
            return res.status(404).json({ ok: false, message: 'Daftar sebagai akun OTP terlebih dahulu' });
        const input = z.object({
            name: z.string().min(2).max(60).optional(),
            email: z.string().max(120).optional().or(z.literal('')),
            webhookUrl: z.string().max(200).optional().or(z.literal('')),
        }).parse(req.body || {});
        const updated = await otpService.updateAccount(account.accountId, {
            ...input,
            webhookUrl: input.webhookUrl === '' ? null : input.webhookUrl,
        });
        res.json({ ok: true, account: accountView(updated, true) });
    }
    catch (error) {
        fail(res, error);
    }
}));
portal.post('/rotate-api-key', requireUser, asyncRoute(async (req, res) => {
    try {
        const account = await otpService.accountForUser(userIdOf(req));
        if (!account)
            return res.status(404).json({ ok: false, message: 'Akun OTP tidak ditemukan' });
        res.json({ ok: true, apiKey: await otpService.rotateApiKey(account.accountId) });
    }
    catch (error) {
        fail(res, error);
    }
}));
portal.get('/dashboard', requireUser, asyncRoute(async (req, res) => {
    try {
        const account = await otpService.accountForUser(userIdOf(req));
        if (!account)
            return res.json({ ok: true, account: null, services: await otpService.listServices(true, 0), orders: [], topups: [], ledger: [] });
        const [services, orders, topups, ledger] = await Promise.all([
            otpService.listServices(true, Number(account.discountPercent || 0)),
            otpService.listOrders(account, 25),
            otpService.listTopups(account, 25),
            otpService.listLedger(account, 25),
        ]);
        res.json({
            ok: true,
            account: accountView(account, true),
            services,
            orders: orders.map((row) => orderView(row)),
            topups: topups.map((row) => topupView(row, { withQris: true })),
            ledger,
        });
    }
    catch (error) {
        fail(res, error);
    }
}));
portal.post('/topups', requireUser, asyncRoute(async (req, res) => {
    try {
        const account = await otpService.accountForUser(userIdOf(req));
        if (!account)
            return res.status(404).json({ ok: false, message: 'Daftar sebagai akun OTP terlebih dahulu' });
        const input = z.object({ amount: z.number().int().min(OTP_LIMITS.minTopup).max(OTP_LIMITS.maxTopup) }).parse(req.body || {});
        const topup = await otpService.createTopup(account, input);
        res.status(201).json({
            ok: true,
            topup: topupView(topup, { withQris: true }),
            pay: { amount: topup.totalAmount, uniqueCode: topup.uniqueCode, qrisPayload: topup.qrisPayload },
        });
    }
    catch (error) {
        fail(res, error);
    }
}));
portal.post('/topups/:reference/cancel', requireUser, asyncRoute(async (req, res) => {
    try {
        const account = await otpService.accountForUser(userIdOf(req));
        if (!account)
            return res.status(404).json({ ok: false, message: 'Akun OTP tidak ditemukan' });
        const row = await otpService.topupForAccount(account, String(req.params.reference));
        if (!row || row.status !== 'PENDING')
            return res.status(404).json({ ok: false, message: 'Top-up tidak ditemukan atau sudah diproses' });
        res.json({ ok: true, topup: topupView(await otpService.cancelTopup(row.reference, `account:${account.accountId}`)) });
    }
    catch (error) {
        fail(res, error);
    }
}));
portal.post('/send-otp', requireUser, asyncRoute(async (req, res) => {
    try {
        const account = await otpService.accountForUser(userIdOf(req));
        if (!account)
            return res.status(404).json({ ok: false, message: 'Daftar sebagai akun OTP terlebih dahulu' });
        const input = SendSchema.parse(req.body || {});
        const result = await otpService.sendOtp(account, input);
        res.status(201).json({
            ok: true,
            order: orderView(result.order),
            charged: { unitPrice: result.unitPrice, total: result.total, currency: 'IDR' },
            balance: result.balanceAfter,
        });
    }
    catch (error) {
        fail(res, error);
    }
}));
// ── Admin console ────────────────────────────────────────────────────────────
const admin = Router();
otpRoutes.use('/admin', requireAdmin, admin);
admin.get('/overview', asyncRoute(async (_req, res) => {
    try {
        const overview = await otpService.overview();
        res.json({ ok: true, ...overview, limits: OTP_LIMITS, webhookReady: Boolean(otpConfig.internalApiSecret) });
    }
    catch (error) {
        fail(res, error);
    }
}));
admin.get('/accounts', asyncRoute(async (_req, res) => {
    try {
        const accounts = await otpService.listAccounts();
        res.json({ ok: true, accounts: accounts.map((row) => accountView(row, true)) });
    }
    catch (error) {
        fail(res, error);
    }
}));
/** Owner sets an account's balance directly (correction, promo, manual top-up). */
admin.post('/accounts/:accountId/balance', asyncRoute(async (req, res) => {
    try {
        const input = z.object({
            amount: z.number().int().positive(),
            direction: z.enum(['credit', 'debit']).default('credit'),
            reason: z.string().max(200).optional(),
        }).parse(req.body || {});
        const result = await otpService.adjustBalance(String(req.params.accountId), input, 'admin');
        res.json({ ok: true, account: accountView(result.account, true), balanceAfter: result.balanceAfter });
    }
    catch (error) {
        fail(res, error);
    }
}));
admin.post('/accounts/:accountId/settings', asyncRoute(async (req, res) => {
    try {
        const updated = await otpService.updateAccount(String(req.params.accountId), req.body || {});
        res.json({ ok: true, account: accountView(updated, true) });
    }
    catch (error) {
        fail(res, error);
    }
}));
admin.post('/accounts/:accountId/rotate-api-key', asyncRoute(async (req, res) => {
    try {
        res.json({ ok: true, apiKey: await otpService.rotateApiKey(String(req.params.accountId)) });
    }
    catch (error) {
        fail(res, error);
    }
}));
admin.get('/topups', asyncRoute(async (_req, res) => {
    try {
        res.json({ ok: true, topups: (await otpService.listPendingTopups()).map((row) => topupView(row)) });
    }
    catch (error) {
        fail(res, error);
    }
}));
admin.post('/topups/:reference/confirm', asyncRoute(async (req, res) => {
    try {
        const result = await otpService.confirmTopup(String(req.params.reference), 'admin');
        res.json({ ok: true, topup: topupView(result.topup), balanceAfter: result.balanceAfter });
    }
    catch (error) {
        fail(res, error);
    }
}));
admin.post('/topups/:reference/cancel', asyncRoute(async (req, res) => {
    try {
        res.json({ ok: true, topup: topupView(await otpService.cancelTopup(String(req.params.reference), 'admin')) });
    }
    catch (error) {
        fail(res, error);
    }
}));
admin.get('/services', asyncRoute(async (_req, res) => {
    try {
        const services = await otpService.listServices(false, 0);
        const rows = await getDb().all('SELECT code, costPrice FROM otp_services');
        const costByCode = new Map(rows.map((row) => [row.code, Number(row.costPrice || 0)]));
        res.json({
            ok: true,
            services: services.map((service) => ({ ...service, costPrice: costByCode.get(service.code) ?? 0 })),
        });
    }
    catch (error) {
        fail(res, error);
    }
}));
admin.post('/services/:code', asyncRoute(async (req, res) => {
    try {
        const updated = await otpService.updateService(String(req.params.code), req.body || {});
        const row = await getDb().get('SELECT * FROM otp_services WHERE code = ?', [String(req.params.code)]);
        res.json({ ok: true, service: serviceView(row, updated?.tiers?.map((tier) => ({ minQty: tier.minQty, unitPrice: tier.unitPrice })) || []) });
    }
    catch (error) {
        fail(res, error);
    }
}));
admin.post('/catalog/seed', asyncRoute(async (_req, res) => {
    try {
        const created = await otpService.ensureCatalog();
        res.json({ ok: true, created, services: await otpService.listServices(false) });
    }
    catch (error) {
        fail(res, error);
    }
}));
/** Account login helper: the owner's own account, so admin balance edits have a target. */
admin.post('/accounts/platform', asyncRoute(async (_req, res) => {
    try {
        const account = await otpService.ensurePlatformAccount();
        res.json({ ok: true, account: accountView(account, true) });
    }
    catch (error) {
        fail(res, error);
    }
}));
