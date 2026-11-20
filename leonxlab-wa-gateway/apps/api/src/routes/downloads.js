import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { getDb } from '@database/connection';
import { asyncRoute, isAdminSession, isInternalRequest, readSession } from '../middleware/auth.js';
import { DownloadError, appDownloadService } from '../services/appDownloadService.js';
import { entitlementService } from '../services/entitlementService.js';
import { clientIp } from '../utils/clientIp.js';
export const downloadRoutes = Router();
// Password guesses are limited per IP.
const ticketLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited', message: 'Terlalu banyak percobaan. Coba lagi nanti.' } });
function validWorkerSecret(received) {
    const expected = process.env.DOWNLOAD_SIGNING_SECRET;
    if (!expected || !received)
        return false;
    const a = Buffer.from(received);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}
function fail(res, error) {
    if (error instanceof DownloadError)
        return res.status(error.status).json({ ok: false, error: error.code, message: error.message });
    throw error;
}
downloadRoutes.get('/', asyncRoute(async (_req, res) => {
    return res.json(await getDb().all("SELECT id, name, version, platform FROM products WHERE status = 'published' ORDER BY createdAt DESC"));
}));
downloadRoutes.post('/worker/consume', asyncRoute(async (req, res) => {
    if (!validWorkerSecret(req.header('x-download-worker-secret')))
        return res.status(403).json({ ok: false, error: 'forbidden' });
    const ticketId = typeof req.body?.ticketId === 'string' ? req.body.ticketId : '';
    if (!/^[0-9a-f-]{36}$/i.test(ticketId))
        return res.status(400).json({ ok: false, error: 'invalid_ticket' });
    try {
        return res.json(await appDownloadService.consumeWorkerTicket(ticketId));
    }
    catch (error) {
        return fail(res, error);
    }
}));
/** Signed-in user (plus install password when set) → 60-second, IP-bound download link. */
downloadRoutes.post('/apps/:slug/ticket', ticketLimiter, asyncRoute(async (req, res) => {
    const session = readSession(req);
    if (!session)
        return res.status(401).json({ ok: false, error: 'login_required', message: 'Masuk ke leonxlab.app untuk mengunduh' });
    try {
        const ticket = await appDownloadService.issueTicket(String(req.params.slug), {
            userId: session.sub,
            phone: String(session.phone || '').replace(/\D/g, ''),
            isAdmin: isAdminSession(session),
            ip: clientIp(req),
        }, typeof req.body?.password === 'string' ? req.body.password : undefined);
        return res.json({ ok: true, ...ticket });
    }
    catch (error) {
        return fail(res, error);
    }
}));
/** Internal WhatsApp customer gets a short-lived link after an active purchase or grant is verified. */
downloadRoutes.post('/whatsapp/ticket', asyncRoute(async (req, res) => {
    if (!isInternalRequest(req))
        return res.status(403).json({ ok: false, error: 'forbidden' });
    const parsed = z.object({
        phone: z.string().regex(/^62[1-9]\d{7,11}$/),
        slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,79}$/),
        password: z.string().max(200).optional(),
    }).safeParse(req.body || {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request' });
    try {
        const phoneForms = [...new Set([parsed.data.phone, `0${parsed.data.phone.slice(2)}`, `+${parsed.data.phone}`])];
        const items = (await Promise.all(phoneForms.map((phone) => entitlementService.forPhone(phone)))).flat();
        if (!items.some((item) => item.productSlug === parsed.data.slug && item.status === 'active')) {
            return res.status(403).json({ ok: false, error: 'license_required', message: 'Produk belum memiliki pembelian atau penetapan yang aktif.' });
        }
        const ticket = await appDownloadService.issueWhatsAppTicket(parsed.data.slug, parsed.data.phone, parsed.data.password);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        return res.json({ ok: true, ...ticket });
    }
    catch (error) {
        return fail(res, error);
    }
}));
downloadRoutes.get('/t/:token', asyncRoute(async (req, res) => {
    try {
        const file = await appDownloadService.openTicket(String(req.params.token), clientIp(req));
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${file.fileName.replace(/"/g, '')}"`);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Robots-Tag', 'noindex');
        if (file.size)
            res.setHeader('Content-Length', String(file.size));
        file.body.on('error', () => res.destroy());
        file.body.pipe(res);
    }
    catch (error) {
        if (error instanceof DownloadError) {
            // Opened directly in the browser (e.g. a copied link): show a readable page.
            return res.status(error.status).type('html').send(`<!doctype html><meta charset="utf-8"><title>Link tidak berlaku</title>
<body style="font-family:Segoe UI,system-ui,sans-serif;background:#f3f3f3;display:grid;place-items:center;min-height:100vh;margin:0">
<div style="background:#fff;border:1px solid #e5e5e5;border-radius:8px;padding:28px;max-width:420px">
<h1 style="font-size:20px;margin:0 0 8px">Link unduhan tidak berlaku</h1>
<p style="color:#5d5d5d;margin:0 0 16px">${error.message}</p>
<a href="/store" style="background:#005fb8;color:#fff;padding:8px 16px;border-radius:4px;text-decoration:none">Buka leonxlab.app</a></div></body>`);
        }
        throw error;
    }
}));
/** Public product details available through an unexpired organization guest link. */
downloadRoutes.get('/guest/:token/info', asyncRoute(async (req, res) => {
    const token = String(req.params.token);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
        return res.status(410).json({ ok: false, error: 'guest_link_invalid', message: 'Link unduhan sudah kedaluwarsa atau dicabut.' });
    }
    try {
        const product = await appDownloadService.getGuestLinkProduct(token);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        return res.json(product);
    }
    catch (error) {
        return fail(res, error);
    }
}));
/** Unauthenticated guest download, available only through a valid organization guest link. */
downloadRoutes.post('/guest/:token/ticket', ticketLimiter, asyncRoute(async (req, res) => {
    const token = String(req.params.token);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
        return res.status(410).json({ ok: false, error: 'guest_link_invalid', message: 'Link unduhan sudah kedaluwarsa atau dicabut.' });
    }
    try {
        const ticket = await appDownloadService.issueGuestTicket(token, clientIp(req));
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        return res.json({ ok: true, ...ticket });
    }
    catch (error) {
        return fail(res, error);
    }
}));
/** Redirect legacy guest links to the product landing page instead of downloading immediately. */
downloadRoutes.get('/guest/:token', asyncRoute(async (req, res) => {
    const token = String(req.params.token);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
        return res.status(410).type('html').send('<!doctype html><meta charset="utf-8"><title>Link tidak berlaku</title><p>Link unduhan sudah kedaluwarsa atau dicabut.</p>');
    }
    try {
        await appDownloadService.getGuestLinkProduct(token);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        return res.redirect(302, `/productkey/${token}`);
    }
    catch (error) {
        if (error instanceof DownloadError) {
            return res.status(error.status).type('html').send(`<!doctype html><meta charset="utf-8"><title>Link tidak berlaku</title>
<body style="font-family:Segoe UI,system-ui,sans-serif;background:#f3f3f3;display:grid;place-items:center;min-height:100vh;margin:0">
<div style="background:#fff;border:1px solid #e5e5e5;border-radius:8px;padding:28px;max-width:420px">
<h1 style="font-size:20px;margin:0 0 8px">Link unduhan tidak berlaku</h1>
<p style="color:#5d5d5d;margin:0 0 16px">${error.message}</p>
<a href="/organizations" style="background:#005fb8;color:#fff;padding:8px 16px;border-radius:4px;text-decoration:none">Buka LeonXLab</a></div></body>`);
        }
        throw error;
    }
}));
