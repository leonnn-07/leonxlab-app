"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.configRoutes = void 0;
const express_1 = require("express");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const node_crypto_1 = require("node:crypto");
const config_js_1 = require("../config.js");
const auth_js_1 = require("../middleware/auth.js");
const qrService_js_1 = require("../services/qrService.js");
exports.configRoutes = (0, express_1.Router)();
exports.configRoutes.get('/', (_req, res) => {
    return res.json({ csWhatsapp: config_js_1.config.csWhatsapp });
});
const setupLimiter = (0, express_rate_limit_1.default)({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: 'Terlalu banyak percobaan.' } });
function keyMatches(candidate) {
    if (!config_js_1.config.botSetupKey || typeof candidate !== 'string')
        return false;
    const a = Buffer.from(candidate);
    const b = Buffer.from(config_js_1.config.botSetupKey);
    return a.length === b.length && (0, node_crypto_1.timingSafeEqual)(a, b);
}
/**
 * WhatsApp pairing for /whatsapp-setup. Allowed with an admin session OR the BOT_SETUP_KEY, because
 * admin login itself needs WhatsApp OTP (the very thing being paired).
 */
exports.configRoutes.post('/whatsapp-setup', setupLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    if (!(0, auth_js_1.isAdminSession)((0, auth_js_1.readSession)(req)) && !keyMatches(req.body?.key))
        return res.status(401).json({ ok: false, message: 'Kunci setup salah' });
    try {
        const response = await fetch(`${config_js_1.config.botBaseUrl}/bot/qr`, { headers: { 'X-Internal-Secret': config_js_1.config.internalApiSecret }, signal: AbortSignal.timeout(5000) });
        const body = await response.json();
        return res.json({ ok: true, ready: Boolean(body.ready), connectedAt: body.connectedAt || null, image: body.qr ? await (0, qrService_js_1.qrDataUrl)(body.qr) : null });
    }
    catch {
        return res.status(503).json({ ok: false, message: 'Layanan WhatsApp (bot) tidak merespons. Periksa log Heroku.' });
    }
}));
