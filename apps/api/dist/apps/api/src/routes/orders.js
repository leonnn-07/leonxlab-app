"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const auth_js_1 = require("../middleware/auth.js");
const orderService_js_1 = require("../services/orderService.js");
const storageService_js_1 = require("../services/storageService.js");
const notifyService_js_1 = require("../services/notifyService.js");
exports.orderRoutes = (0, express_1.Router)();
const checkoutLimiter = (0, express_rate_limit_1.default)({ windowMs: 10 * 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Terlalu banyak order dibuat. Coba lagi nanti.' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// ── Customer checkout ──────────────────────────────────────────────────────────
exports.orderRoutes.post('/checkout', checkoutLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        productSlug: zod_1.z.string().min(2).max(80),
        plan: zod_1.z.enum(['monthly', 'yearly', 'trial']),
        title: zod_1.z.string().trim().min(2).max(160),
        organizer: zod_1.z.string().trim().min(2).max(160),
        waNumber: zod_1.z.string().min(8).max(20),
        customerName: zod_1.z.string().trim().max(120).optional(),
        renewRef: zod_1.z.string().regex(/^rh_[0-9a-f]{12}$/).optional(),
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Lengkapi semua data pesanan dengan benar' });
    const result = await orderService_js_1.orderService.checkout(parsed.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.status(201).json(result);
}));
exports.orderRoutes.get('/mine', auth_js_1.requireUser, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const phone = String(req.user?.phone || '').replace(/\D/g, '');
    if (!phone)
        return res.json([]);
    const local = phone.startsWith('62') ? `0${phone.slice(2)}` : phone;
    const rows = await (0, connection_1.getDb)().all(`SELECT o.id, o.status, o.title, o.organizer, o.total, o.currency, o.licenseCode, o.licenseExpiresAt, o.createdAt, o.paidAt, p.name AS productName
     FROM orders o LEFT JOIN products p ON p.id = o.productId
     WHERE o.waNumber = ? OR o.waNumber = ? ORDER BY o.createdAt DESC LIMIT 100`, [phone, local]);
    return res.json(rows);
}));
exports.orderRoutes.get('/:id', (0, auth_js_1.asyncRoute)(async (req, res) => {
    if (!UUID.test(String(req.params.id)))
        return res.status(404).json({ error: 'Order not found' });
    const order = await orderService_js_1.orderService.publicOrder(String(req.params.id));
    if (!order)
        return res.status(404).json({ error: 'Order not found' });
    return res.json(order);
}));
exports.orderRoutes.post('/:id/payment/fallback', (0, auth_js_1.asyncRoute)(async (req, res) => {
    if (!UUID.test(String(req.params.id)))
        return res.status(404).json({ ok: false, error: 'Order tidak ditemukan' });
    const result = await orderService_js_1.orderService.useFallback(String(req.params.id));
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
exports.orderRoutes.post('/:id/payment-proof', (0, auth_js_1.asyncRoute)(async (req, res) => {
    if (!UUID.test(String(req.params.id)))
        return res.status(404).json({ error: 'Order not found' });
    const { proofUrl: submittedProofUrl, proofData } = req.body ?? {};
    const db = (0, connection_1.getDb)();
    const order = await db.get('SELECT o.*, p.name AS productName FROM orders o LEFT JOIN products p ON p.id = o.productId WHERE o.id = ?', [String(req.params.id)]);
    if (!order)
        return res.status(404).json({ error: 'Order not found' });
    if (order.status === 'PAID')
        return res.status(409).json({ error: 'Order sudah lunas' });
    let stored = null;
    if (typeof proofData === 'string') {
        const match = proofData.match(/^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/);
        if (!match)
            return res.status(400).json({ error: 'Format gambar tidak didukung (PNG/JPG/WEBP)' });
        const data = Buffer.from(match[2], 'base64');
        if (data.length > 5 * 1024 * 1024)
            return res.status(413).json({ error: 'Ukuran gambar maksimal 5 MB' });
        const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
        stored = await (0, storageService_js_1.saveProofImage)(`${(0, node_crypto_1.randomUUID)()}.${extension}`, `image/${match[1] === 'jpg' ? 'jpeg' : match[1]}`, data);
    }
    else if (typeof submittedProofUrl === 'string' && /^https:\/\/\S{8,500}$/.test(submittedProofUrl)) {
        stored = submittedProofUrl;
    }
    if (!stored)
        return res.status(400).json({ error: 'Upload foto bukti atau masukkan URL https yang valid' });
    const now = new Date().toISOString();
    await db.run('UPDATE orders SET status = ?, proofUrl = ?, proofSubmittedAt = ?, updatedAt = ? WHERE id = ?', ['PAYMENT_SUBMITTED', stored, now, now, order.id]);
    void (0, notifyService_js_1.notifyOwnerPaymentProof)({
        orderId: order.id,
        customerName: order.title || 'Customer',
        amount: Number(order.paymentAmount || order.total || 0),
        proofUrl: `${process.env.APP_URL || 'https://leonxlab.app'}/api/orders/${order.id}/proof`,
        productName: order.productName || 'DonasiX3',
    });
    return res.json({ ok: true, orderId: order.id, status: 'PAYMENT_SUBMITTED' });
}));
exports.orderRoutes.get('/:id/proof', (0, auth_js_1.asyncRoute)(async (req, res) => {
    if (!UUID.test(String(req.params.id)))
        return res.status(404).end();
    const order = await (0, connection_1.getDb)().get('SELECT proofUrl FROM orders WHERE id = ?', [String(req.params.id)]);
    if (!order?.proofUrl)
        return res.status(404).end();
    const resolved = await (0, storageService_js_1.resolveProof)(order.proofUrl);
    if (!resolved)
        return res.status(404).end();
    res.set('Cache-Control', 'private, no-store');
    if ('redirect' in resolved)
        return res.redirect(302, resolved.redirect);
    return res.sendFile(resolved.file);
}));
// ── Admin / internal (WhatsApp bot) ────────────────────────────────────────────
exports.orderRoutes.get('/', auth_js_1.requireAdminOrInternal, (0, auth_js_1.asyncRoute)(async (_req, res) => {
    return res.json(await (0, connection_1.getDb)().all('SELECT o.*, p.name AS productName FROM orders o LEFT JOIN products p ON p.id = o.productId ORDER BY o.createdAt DESC LIMIT 500'));
}));
exports.orderRoutes.post('/:id/status', auth_js_1.requireAdmin, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({ status: zod_1.z.enum(['PENDING', 'WAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'CANCELLED', 'EXPIRED', 'REFUNDED']) }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ error: 'Invalid status (gunakan approve untuk menandai lunas)' });
    await (0, connection_1.getDb)().run('UPDATE orders SET status = ?, updatedAt = ? WHERE id = ?', [parsed.data.status, new Date().toISOString(), String(req.params.id)]);
    return res.json({ ok: true });
}));
/** Manual approval (admin dashboard or owner replying "acc" on WhatsApp). */
exports.orderRoutes.post('/:id/approve', auth_js_1.requireAdminOrInternal, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const requested = String(req.params.id || '').trim();
    const order = await (0, connection_1.getDb)().get('SELECT id FROM orders WHERE LOWER(id) = LOWER(?) OR UPPER(dx3Code) = UPPER(?)', [requested, requested]);
    if (!order)
        return res.status(404).json({ error: 'Order not found' });
    const actor = req.user?.role === 'internal' ? 'whatsapp-owner' : `admin:${req.user?.sub}`;
    const result = await orderService_js_1.orderService.markPaidAndIssue(order.id, { provider: 'manual', actor });
    if (!result.ok)
        return res.status(result.status).json({ error: result.error });
    return res.json({ ok: true, orderId: order.id, compactCode: result.compactCode, expiresAt: result.expiresAt, alreadyApproved: result.alreadyPaid });
}));
