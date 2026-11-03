"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authRoutes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const authService_js_1 = require("../services/authService.js");
exports.authRoutes = (0, express_1.Router)();
const LoginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(6),
});
exports.authRoutes.post('/login', async (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ ok: false, message: 'Invalid login payload' });
    }
    const result = await authService_js_1.authService.login(parsed.data);
    if (!result.ok) {
        return res.status(401).json(result);
    }
    res.cookie('leonxlab_token', result.token, { httpOnly: true, sameSite: 'lax' });
    return res.json(result);
});
