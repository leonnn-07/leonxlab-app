import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { asyncRoute, isAdminSession, readSession } from '../middleware/auth.js';
import { qrDataUrl } from '../services/qrService.js';
import { requestWaGateway, WaGatewayError } from '../services/waGatewayClient.js';

export const configRoutes = Router();

configRoutes.get('/', (_req, res) => {
  return res.json({ csWhatsapp: config.csWhatsapp });
});

// The setup page polls every 4 seconds, so allow a full QR-waiting window.
const setupLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: 'Terlalu banyak percobaan.' } });

function keyMatches(candidate: unknown) {
  if (!config.botSetupKey || typeof candidate !== 'string') return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(config.botSetupKey);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function respondWithSetupStatus(res: Response) {
  try {
    const body = await requestWaGateway<{
      ready?: boolean;
      qr?: string | null;
      connectedAt?: string | null;
      connectionState?: string | null;
      lastConnectionError?: string | null;
    }>('/bot/qr', { admin: true, timeoutMs: 5000 });
    return res.json({
      ok: true,
      ready: Boolean(body.ready),
      connectedAt: body.connectedAt || null,
      image: body.qr ? await qrDataUrl(body.qr) : null,
      connectionState: body.connectionState || null,
      connectionError: body.lastConnectionError || null,
    });
  } catch (error) {
    const status = error instanceof WaGatewayError && error.status === 409 ? 409 : 503;
    return res.status(status).json({ ok: false, message: 'WhatsApp sedang tidak tersedia.' });
  }
}

async function requestSetupQrRegeneration(res: Response) {
  try {
    const body = await requestWaGateway<{ regenerating?: boolean }>('/bot/qr/regenerate', {
      method: 'POST',
      admin: true,
      body: {},
      timeoutMs: 10_000,
    });
    return res.status(202).json({
      ok: true,
      ready: false,
      connectedAt: null,
      image: null,
      connectionState: 'resetting',
      regenerating: Boolean(body.regenerating),
    });
  } catch (error) {
    const status = error instanceof WaGatewayError && error.status === 409 ? 409 : 503;
    return res.status(status).json({ ok: false, message: 'WhatsApp sedang tidak tersedia.' });
  }
}

configRoutes.get('/whatsapp-setup', setupLimiter, asyncRoute(async (req, res) => {
  if (!isAdminSession(readSession(req)) && !keyMatches(req.get('x-bot-setup-key'))) {
    return res.status(401).json({ ok: false, message: 'Admin login atau kunci setup diperlukan.' });
  }
  return respondWithSetupStatus(res);
}));

/**
 * WhatsApp pairing for /whatsapp-setup. Allowed with an admin session OR the BOT_SETUP_KEY, because
 * admin login itself needs WhatsApp OTP (the very thing being paired).
 */
configRoutes.post('/whatsapp-setup', setupLimiter, asyncRoute(async (req, res) => {
  if (!isAdminSession(readSession(req)) && !keyMatches(req.body?.key)) return res.status(401).json({ ok: false, message: 'Kunci setup salah' });
  if (req.body?.action === 'regenerate') return requestSetupQrRegeneration(res);
  return respondWithSetupStatus(res);
}));
