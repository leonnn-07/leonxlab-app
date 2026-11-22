import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { getDb } from '@database/connection';
import { asyncRoute, requireAdmin, requireAdminOrInternal, requireUser } from '../middleware/auth.js';
import { orderService } from '../services/orderService.js';
import { resolveProof, saveProofImage } from '../services/storageService.js';
import { notifyOwnerPaymentProof } from '../services/notifyService.js';

export const orderRoutes = Router();

const checkoutLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Terlalu banyak order dibuat. Coba lagi nanti.' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── Customer checkout ──────────────────────────────────────────────────────────

orderRoutes.post('/checkout', checkoutLimiter, asyncRoute(async (req, res) => {
  const parsed = z.object({
    productSlug: z.string().min(2).max(80),
    plan: z.enum(['monthly', 'yearly', 'trial']),
    title: z.string().trim().min(2).max(160),
    organizer: z.string().trim().min(2).max(160),
    waNumber: z.string().min(8).max(20),
    email: z.string().trim().max(160).optional(),
    customerName: z.string().trim().max(120).optional(),
    renewRef: z.string().regex(/^rh_[0-9a-f]{12}$/).optional(),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: 'Lengkapi semua data pesanan dengan benar' });
  const result = await orderService.checkout(parsed.data);
  if (!result.ok) return res.status(result.status).json({ ok: false, error: result.error });
  return res.status(201).json(result);
}));

/** Customer cancels an unpaid order from the order page. */
orderRoutes.post('/:id/cancel', asyncRoute(async (req, res) => {
  if (!UUID.test(String(req.params.id))) return res.status(404).json({ ok: false, error: 'Order not found' });
  const result = await orderService.cancelByCustomer(String(req.params.id));
  if (!result.ok) return res.status(result.status).json({ ok: false, error: result.error });
  return res.json({ ok: true, message: 'Pesanan dibatalkan' });
}));

orderRoutes.get('/mine', requireUser, asyncRoute(async (req, res) => {
  const phone = String((req as any).user?.phone || '').replace(/\D/g, '');
  if (!phone) return res.json([]);
  const local = phone.startsWith('62') ? `0${phone.slice(2)}` : phone;
  const rows = await getDb().all(
    `SELECT o.id, o.status, o.title, o.organizer, o.total, o.currency, o.licenseCode, o.licenseExpiresAt, o.createdAt, o.paidAt, p.name AS productName
     FROM orders o LEFT JOIN products p ON p.id = o.productId
     WHERE o.waNumber = ? OR o.waNumber = ? ORDER BY o.createdAt DESC LIMIT 100`,
    [phone, local],
  );
  return res.json(rows);
}));

orderRoutes.get('/:id', asyncRoute(async (req, res) => {
  if (!UUID.test(String(req.params.id))) return res.status(404).json({ error: 'Order not found' });
  const order = await orderService.publicOrder(String(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  return res.json(order);
}));

orderRoutes.post('/:id/payment/fallback', asyncRoute(async (req, res) => {
  if (!UUID.test(String(req.params.id))) return res.status(404).json({ ok: false, error: 'Order tidak ditemukan' });
  const result = await orderService.useFallback(String(req.params.id));
  if (!result.ok) return res.status(result.status).json({ ok: false, error: result.error });
  return res.json(result);
}));

orderRoutes.post('/:id/payment-proof', asyncRoute(async (req, res) => {
  if (!UUID.test(String(req.params.id))) return res.status(404).json({ error: 'Order not found' });
  const { proofUrl: submittedProofUrl, proofData } = req.body ?? {};
  const db = getDb();
  const order = await db.get('SELECT o.*, p.name AS productName FROM orders o LEFT JOIN products p ON p.id = o.productId WHERE o.id = ?', [String(req.params.id)]);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (order.status === 'PAID') return res.status(409).json({ error: 'Order sudah lunas' });

  let stored: string | null = null;
  if (typeof proofData === 'string') {
    const match = proofData.match(/^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return res.status(400).json({ error: 'Format gambar tidak didukung (PNG/JPG/WEBP)' });
    const data = Buffer.from(match[2], 'base64');
    if (data.length > 5 * 1024 * 1024) return res.status(413).json({ error: 'Ukuran gambar maksimal 5 MB' });
    const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
    stored = await saveProofImage(`${randomUUID()}.${extension}`, `image/${match[1] === 'jpg' ? 'jpeg' : match[1]}`, data);
  } else if (typeof submittedProofUrl === 'string' && /^https:\/\/\S{8,500}$/.test(submittedProofUrl)) {
    stored = submittedProofUrl;
  }
  if (!stored) return res.status(400).json({ error: 'Upload foto bukti atau masukkan URL https yang valid' });

  const now = new Date().toISOString();
  await db.run('UPDATE orders SET status = ?, proofUrl = ?, proofSubmittedAt = ?, updatedAt = ? WHERE id = ?',
    ['PAYMENT_SUBMITTED', stored, now, now, order.id]);
  void notifyOwnerPaymentProof({
    orderId: order.id,
    customerName: order.title || 'Customer',
    amount: Number(order.paymentAmount || order.total || 0),
    proofUrl: `${process.env.APP_URL || 'https://leonxlab.app'}/api/orders/${order.id}/proof`,
    productName: order.productName || 'DonasiX3',
  });
  return res.json({ ok: true, orderId: order.id, status: 'PAYMENT_SUBMITTED' });
}));

orderRoutes.get('/:id/proof', asyncRoute(async (req, res) => {
  if (!UUID.test(String(req.params.id))) return res.status(404).end();
  const order = await getDb().get('SELECT proofUrl FROM orders WHERE id = ?', [String(req.params.id)]);
  if (!order?.proofUrl) return res.status(404).end();
  const resolved = await resolveProof(order.proofUrl);
  if (!resolved) return res.status(404).end();
  res.set('Cache-Control', 'private, no-store');
  if ('redirect' in resolved) return res.redirect(302, resolved.redirect);
  return res.sendFile(resolved.file);
}));

// ── Admin / internal (WhatsApp bot) ────────────────────────────────────────────

orderRoutes.get('/', requireAdminOrInternal, asyncRoute(async (_req, res) => {
  return res.json(await getDb().all('SELECT o.*, p.name AS productName FROM orders o LEFT JOIN products p ON p.id = o.productId ORDER BY o.createdAt DESC LIMIT 500'));
}));

orderRoutes.post('/:id/status', requireAdmin, asyncRoute(async (req, res) => {
  const parsed = z.object({ status: z.enum(['PENDING', 'WAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'CANCELLED', 'EXPIRED', 'REFUNDED']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid status (gunakan approve untuk menandai lunas)' });
  await getDb().run('UPDATE orders SET status = ?, updatedAt = ? WHERE id = ?', [parsed.data.status, new Date().toISOString(), String(req.params.id)]);
  return res.json({ ok: true });
}));

/** Manual approval (admin dashboard or owner replying "acc" on WhatsApp). */
orderRoutes.post('/:id/approve', requireAdminOrInternal, asyncRoute(async (req, res) => {
  const requested = String(req.params.id || '').trim();
  const order = await getDb().get('SELECT id FROM orders WHERE LOWER(id) = LOWER(?) OR UPPER(dx3Code) = UPPER(?)', [requested, requested]);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  const actor = (req as any).user?.role === 'internal' ? 'whatsapp-owner' : `admin:${(req as any).user?.sub}`;
  const result = await orderService.markPaidAndIssue(order.id, { provider: 'manual', actor });
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  return res.json({ ok: true, orderId: order.id, compactCode: result.compactCode, expiresAt: result.expiresAt, alreadyApproved: result.alreadyPaid });
}));
