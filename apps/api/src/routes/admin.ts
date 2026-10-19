import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { getDb } from '@database/connection';
import { config } from '../config.js';
import { asyncRoute, requireAdmin } from '../middleware/auth.js';
import { getPaymentIntegrationStatus, savePaymentSettings } from '../services/paymentPollingService.js';
import { isPakasirConfigured } from '../services/pakasirService.js';
import { getKeepAliveStatus, runKeepAlive } from '../services/keepAliveService.js';
import { isFirebaseConfigured } from '../services/firebaseTokenService.js';
import { isSupabaseStorageConfigured } from '../services/storageService.js';
import { qrDataUrl } from '../services/qrService.js';

export const adminRoutes = Router();

function hasPaymentConfigSecret(header: unknown) {
  if (!config.paymentConfigSecret || typeof header !== 'string') return false;
  const a = Buffer.from(header);
  const b = Buffer.from(config.paymentConfigSecret);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Owner updates GoPay tokens over WhatsApp → bot → this endpoint (shared secret, not a session).
adminRoutes.put('/payment-integration/internal', asyncRoute(async (req, res) => {
  if (!hasPaymentConfigSecret(req.headers['x-payment-config-secret'])) {
    return res.status(403).json({ ok: false, message: 'Internal payment configuration access denied' });
  }
  const body = req.body || {};
  await savePaymentSettings({
    merchantId: typeof body.merchantId === 'string' ? body.merchantId : undefined,
    bearerToken: typeof body.bearerToken === 'string' ? body.bearerToken : undefined,
    refreshCookie: typeof body.refreshCookie === 'string' ? body.refreshCookie : undefined,
    browserId: typeof body.browserId === 'string' ? body.browserId : undefined,
  });
  return res.json({ ok: true, message: 'Payment credentials updated securely.' });
}));

adminRoutes.get('/payment-integration/internal', (req, res) => {
  if (!hasPaymentConfigSecret(req.headers['x-payment-config-secret'])) {
    return res.status(403).json({ ok: false, message: 'Internal payment configuration access denied' });
  }
  return res.json({ ok: true, ...getPaymentIntegrationStatus() });
});

adminRoutes.use(requireAdmin);

adminRoutes.get('/payment-integration', (_req, res) => {
  return res.json({
    ok: true,
    ...getPaymentIntegrationStatus(),
    pakasir: { configured: isPakasirConfigured(), slug: config.pakasirSlug || null, webhookSecretConfigured: Boolean(config.pakasirWebhookSecret), webhookUrl: `${config.appUrl.replace(/\/$/, '')}/api/payments/pakasir/webhook` },
  });
});

adminRoutes.put('/payment-integration', asyncRoute(async (req, res) => {
  const body = req.body || {};
  for (const key of ['merchantId', 'bearerToken', 'refreshCookie', 'browserId']) {
    if (body[key] !== undefined && typeof body[key] !== 'string') return res.status(400).json({ ok: false, message: `${key} invalid` });
  }
  await savePaymentSettings({
    merchantId: body.merchantId,
    bearerToken: body.bearerToken,
    refreshCookie: body.refreshCookie,
    browserId: body.browserId,
    amountScale: body.amountScale === undefined ? undefined : Number(body.amountScale),
  });
  return res.json({ ok: true, message: 'Payment integration updated. Tokens are stored server-side.' });
}));

adminRoutes.get('/system', asyncRoute(async (_req, res) => {
  const db = getDb();
  return res.json({
    ok: true,
    database: db.dialect === 'postgres' ? 'supabase-postgres' : 'sqlite',
    storage: isSupabaseStorageConfigured() ? 'supabase-storage' : 'local-disk',
    realtime: isFirebaseConfigured() ? 'firebase' : 'not-configured',
    pakasir: isPakasirConfigured(),
    keepAlive: getKeepAliveStatus(),
  });
}));

adminRoutes.post('/keepalive', asyncRoute(async (_req, res) => {
  return res.json({ ok: true, ...(await runKeepAlive('admin-manual')) });
}));

/** WhatsApp pairing QR — admin only (whoever scans it controls the bot number). */
adminRoutes.get('/bot/qr', asyncRoute(async (_req, res) => {
  try {
    const response = await fetch(`${config.botBaseUrl}/bot/qr`, { headers: { 'X-Internal-Secret': config.internalApiSecret }, signal: AbortSignal.timeout(5000) });
    if (response.status === 204) return res.status(204).end();
    const body = await response.json() as { qr?: string; ready?: boolean };
    return res.status(response.status).json({ ...body, image: body.qr ? await qrDataUrl(body.qr) : null });
  } catch {
    return res.status(503).json({ ok: false, message: 'Bot tidak merespons' });
  }
}));

adminRoutes.get('/overview', asyncRoute(async (_req, res) => {
  const db = getDb();
  const count = async (sql: string, params: unknown[] = []) => Number((await db.get<{ count: number }>(sql, params))?.count || 0);
  const revenue = await db.get<{ total: number }>("SELECT COALESCE(SUM(total), 0) AS total FROM orders WHERE status = 'PAID'");
  res.json({
    totalCustomers: await count('SELECT COUNT(*) AS count FROM customers'),
    totalOrders: await count('SELECT COUNT(*) AS count FROM orders'),
    totalProducts: await count('SELECT COUNT(*) AS count FROM products'),
    activeLicenses: await count("SELECT COUNT(*) AS count FROM licenses WHERE status = 'active'"),
    revokedLicenses: await count("SELECT COUNT(*) AS count FROM licenses WHERE status = 'revoked'"),
    pendingPayments: await count("SELECT COUNT(*) AS count FROM orders WHERE status IN ('WAITING_PAYMENT', 'PAYMENT_SUBMITTED')"),
    revenue: Number(revenue?.total || 0),
  });
}));
