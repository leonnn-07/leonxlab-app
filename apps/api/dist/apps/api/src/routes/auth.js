"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const authService_js_1 = require("../services/authService.js");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const connection_1 = require("@database/connection");
const auth_js_1 = require("../middleware/auth.js");
const config_js_1 = require("../config.js");
exports.authRoutes = (0, express_1.Router)();
// OTP messages go out over WhatsApp: keep them from being used to spam numbers.
const otpLimiter = (0, express_rate_limit_1.default)({ windowMs: 10 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: 'Terlalu banyak permintaan OTP. Coba lagi nanti.' } });
const loginLimiter = (0, express_rate_limit_1.default)({ windowMs: 10 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: 'Terlalu banyak percobaan. Coba lagi nanti.' } });
const PhoneOtpRequestSchema = zod_1.z.object({
    phone: zod_1.z.string().min(8),
});
const RegisterSchema = zod_1.z.object({
    name: zod_1.z.string().min(2),
    phone: zod_1.z.string().min(8),
    otp: zod_1.z.string().length(6),
});
const LoginSchema = zod_1.z.object({
    phone: zod_1.z.string().min(8),
    otp: zod_1.z.string().length(6),
});
exports.authRoutes.post('/request-otp', otpLimiter, async (req, res) => {
    const parsed = PhoneOtpRequestSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ ok: false, message: 'Nomor telepon tidak valid' });
    }
    const result = await authService_js_1.authService.requestOtp(parsed.data);
    if (!result.ok) {
        return res.status(result.status ?? 400).json(result);
    }
    return res.json(result);
});
exports.authRoutes.post('/register', loginLimiter, async (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ ok: false, message: 'Data registrasi tidak valid' });
    }
    try {
        const result = await authService_js_1.authService.register(parsed.data);
        if (!result.ok) {
            const status = result.message?.toLowerCase().includes('sudah terdaftar') ? 409 : 401;
            return res.status(status).json(result);
        }
        res.cookie('leonxlab_token', result.token, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            maxAge: 30 * 24 * 60 * 60 * 1000,
        });
        return res.json(result);
    }
    catch (error) {
        console.error('[auth] registration failed:', error);
        return res.status(500).json({ ok: false, message: 'Registrasi gagal diproses.' });
    }
});
exports.authRoutes.post('/login', loginLimiter, async (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ ok: false, message: 'Phone + OTP login required' });
    }
    const result = await authService_js_1.authService.login(parsed.data);
    if (!result.ok) {
        return res.status(401).json(result);
    }
    res.cookie('leonxlab_token', result.token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    return res.json(result);
});
exports.authRoutes.post('/logout', (_req, res) => {
    res.clearCookie('leonxlab_token', {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
    });
    return res.json({ ok: true, message: 'Logged out' });
});
exports.authRoutes.get('/me', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const token = req.cookies?.leonxlab_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) {
        return res.status(401).json({ ok: false, message: 'Not authenticated' });
    }
    try {
        const decoded = jsonwebtoken_1.default.verify(token, config_js_1.config.jwtSecret);
        const user = await (0, connection_1.getDb)().get('SELECT id, name, email, phone, role FROM users WHERE id = ?', [decoded.sub]);
        if (user) {
            return res.json({ ok: true, user: { ...user, isAdmin: user.role === 'admin' || user.role === 'owner' } });
        }
        return res.status(404).json({ ok: false, message: 'User not found' });
    }
    catch (error) {
        return res.status(401).json({ ok: false, message: 'Invalid session' });
    }
}));
exports.authRoutes.patch('/me', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const token = req.cookies?.leonxlab_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token)
        return res.status(401).json({ ok: false, message: 'Not authenticated' });
    const parsed = zod_1.z.object({ name: zod_1.z.string().min(1), phone: zod_1.z.string().optional().nullable() }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ ok: false, message: 'Invalid profile data' });
    try {
        const decoded = jsonwebtoken_1.default.verify(token, config_js_1.config.jwtSecret);
        const db = (0, connection_1.getDb)();
        // Phone is the login identity (OTP); it is not editable from the profile form.
        await db.run('UPDATE users SET name = ? WHERE id = ?', [parsed.data.name, decoded.sub]);
        const user = await db.get('SELECT id, name, email, phone, role FROM users WHERE id = ?', [decoded.sub]);
        return res.json({ ok: true, user });
    }
    catch {
        return res.status(401).json({ ok: false, message: 'Invalid session' });
    }
}));
