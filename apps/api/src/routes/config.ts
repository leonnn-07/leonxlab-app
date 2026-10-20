import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { asyncRoute, isAdminSession, readSession } from '../middleware/auth.js';
import { qrDataUrl } from '../services/qrService.js';

export const configRoutes = Router();

configRoutes.get('/', (_req, res) => {
  return res.json({ csWhatsapp: config.csWhatsapp });
});

const setupLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: 'Terlalu banyak percobaan.' } });

function keyMatches(candidate: unknown) {
  if (!config.botSetupKey || typeof candidate !== 'string') return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(config.botSetupKey);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * WhatsApp pairing for /whatsapp-setup. Allowed with an admin session OR the BOT_SETUP_KEY, because
 * admin login itself needs WhatsApp OTP (the very thing being paired).
 */
configRoutes.post('/whatsapp-setup', setupLimiter, asyncRoute(async (req, res) => {
  if (!isAdminSession(readSession(req)) && !keyMatches(req.body?.key)) return res.status(401).json({ ok: false, message: 'Kunci setup salah' });
  try {
    const response = await fetch(`${config.botBaseUrl}/bot/qr`, { headers: { 'X-Internal-Secret': config.internalApiSecret }, signal: AbortSignal.timeout(5000) });
    const body = await response.json() as { ready?: boolean; qr?: string | null; connectedAt?: string | null };
    return res.json({ ok: true, ready: Boolean(body.ready), connectedAt: body.connectedAt || null, image: body.qr ? await qrDataUrl(body.qr) : null });
  } catch {
    return res.status(503).json({ ok: false, message: 'Layanan WhatsApp (bot) tidak merespons. Periksa log Heroku.' });
  }
}));
