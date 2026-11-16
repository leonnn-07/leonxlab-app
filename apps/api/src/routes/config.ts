import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { asyncRoute, isAdminSession, readSession } from '../middleware/auth.js';
import { qrDataUrl } from '../services/qrService.js';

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
    const response = await fetch(`${config.botBaseUrl}/bot/qr`, { headers: { 'X-Internal-Secret': config.internalApiSecret }, signal: AbortSignal.timeout(5000) });
    if (response.status === 403) {
      // The bot is up but rejected the shared secret, so check INTERNAL_API_SECRET on both dynos.
      console.error(`[whatsapp-setup] bot at ${config.botBaseUrl} rejected X-Internal-Secret (HTTP 403); internal secret configured: ${Boolean(config.internalApiSecret)}`);
      return res.status(503).json({ ok: false, message: 'Bot WhatsApp menolak autentikasi internal (INTERNAL_API_SECRET tidak cocok). Periksa log Heroku.' });
    }
    if (!response.ok) {
      console.error(`[whatsapp-setup] bot at ${config.botBaseUrl} answered HTTP ${response.status} for /bot/qr`);
      return res.status(503).json({ ok: false, message: `Bot WhatsApp mengembalikan error (HTTP ${response.status}). Periksa log Heroku.` });
    }
    const body = await response.json() as {
      ready?: boolean;
      qr?: string | null;
      connectedAt?: string | null;
      connectionState?: string | null;
      lastConnectionError?: string | null;
    };
    return res.json({
      ok: true,
      ready: Boolean(body.ready),
      connectedAt: body.connectedAt || null,
      image: body.qr ? await qrDataUrl(body.qr) : null,
      connectionState: body.connectionState || null,
      connectionError: body.lastConnectionError || null,
    });
  } catch (error) {
    const cause = (error as { cause?: { code?: string } })?.cause?.code || (error as Error)?.name || 'error';
    console.error(`[whatsapp-setup] cannot reach bot at ${config.botBaseUrl}: ${cause} ${(error as Error)?.message || ''}`.trim());
    return res.status(503).json({ ok: false, message: 'Layanan WhatsApp (bot) tidak merespons. Periksa log Heroku.' });
  }
}

async function requestSetupQrRegeneration(res: Response) {
  try {
    const response = await fetch(`${config.botBaseUrl}/bot/qr/regenerate`, {
      method: 'POST',
      headers: { 'X-Internal-Secret': config.internalApiSecret },
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json() as { message?: string; regenerating?: boolean };
    if (!response.ok) {
      return res.status(response.status === 409 ? 409 : 503).json({ ok: false, message: body.message || 'Bot tidak dapat membuat QR baru.' });
    }
    return res.status(202).json({
      ok: true,
      ready: false,
      connectedAt: null,
      image: null,
      connectionState: 'resetting',
      regenerating: Boolean(body.regenerating),
    });
  } catch (error) {
    const cause = (error as { cause?: { code?: string } })?.cause?.code || (error as Error)?.name || 'error';
    console.error(`[whatsapp-setup] cannot regenerate QR at ${config.botBaseUrl}: ${cause} ${(error as Error)?.message || ''}`.trim());
    return res.status(503).json({ ok: false, message: 'Bot tidak merespons permintaan membuat QR baru. Periksa log Heroku.' });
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
