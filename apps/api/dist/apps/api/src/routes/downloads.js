"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.downloadRoutes = void 0;
const express_1 = require("express");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const connection_1 = require("@database/connection");
const auth_js_1 = require("../middleware/auth.js");
const appDownloadService_js_1 = require("../services/appDownloadService.js");
exports.downloadRoutes = (0, express_1.Router)();
// Password guesses are limited per IP.
const ticketLimiter = (0, express_rate_limit_1.default)({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited', message: 'Terlalu banyak percobaan. Coba lagi nanti.' } });
function fail(res, error) {
    if (error instanceof appDownloadService_js_1.DownloadError)
        return res.status(error.status).json({ ok: false, error: error.code, message: error.message });
    throw error;
}
exports.downloadRoutes.get('/', (0, auth_js_1.asyncRoute)(async (_req, res) => {
    return res.json(await (0, connection_1.getDb)().all("SELECT id, name, version, platform FROM products WHERE status = 'published' ORDER BY createdAt DESC"));
}));
/** Signed-in user (plus install password when set) → 60-second, IP-bound download link. */
exports.downloadRoutes.post('/apps/:slug/ticket', ticketLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const session = (0, auth_js_1.readSession)(req);
    if (!session)
        return res.status(401).json({ ok: false, error: 'login_required', message: 'Masuk ke leonxlab.app untuk mengunduh' });
    try {
        const ticket = await appDownloadService_js_1.appDownloadService.issueTicket(String(req.params.slug), {
            userId: session.sub,
            phone: String(session.phone || '').replace(/\D/g, ''),
            isAdmin: (0, auth_js_1.isAdminSession)(session),
            ip: req.ip || '',
        }, typeof req.body?.password === 'string' ? req.body.password : undefined);
        return res.json({ ok: true, ...ticket });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.downloadRoutes.get('/t/:token', (0, auth_js_1.asyncRoute)(async (req, res) => {
    try {
        const file = await appDownloadService_js_1.appDownloadService.openTicket(String(req.params.token), req.ip || '');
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
        if (error instanceof appDownloadService_js_1.DownloadError) {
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
