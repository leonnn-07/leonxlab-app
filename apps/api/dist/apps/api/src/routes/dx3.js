"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.dx3Routes = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const auth_js_1 = require("../middleware/auth.js");
const dx3Service_js_1 = require("../services/dx3Service.js");
/** DonasiX3 Output/Input registration and realtime access. */
exports.dx3Routes = (0, express_1.Router)();
const limiter = (0, express_rate_limit_1.default)({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });
const pinLimiter = (0, express_rate_limit_1.default)({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Terlalu banyak percobaan PIN dari jaringan ini.' } });
const AppId = zod_1.z.string().regex(/^DX3-[0-9A-Z]{8}$/);
const DeviceAuth = zod_1.z.object({ deviceId: zod_1.z.string().min(8).max(128), appSecret: zod_1.z.string().min(20).max(200) });
exports.dx3Routes.use(limiter);
exports.dx3Routes.post('/register', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        licenseId: zod_1.z.string().min(3).max(80),
        deviceId: zod_1.z.string().min(8).max(128),
        activationSecret: zod_1.z.string().min(16).max(200),
        deviceName: zod_1.z.string().max(120).optional(),
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Invalid registration request' });
    const result = await dx3Service_js_1.dx3Service.register(parsed.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
exports.dx3Routes.post('/apps/:appId/token', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const appId = AppId.safeParse(req.params.appId);
    const auth = DeviceAuth.safeParse(req.body);
    if (!appId.success || !auth.success)
        return res.status(400).json({ ok: false, error: 'Invalid request' });
    const result = await dx3Service_js_1.dx3Service.outputToken(appId.data, auth.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
exports.dx3Routes.post('/apps/:appId/heartbeat', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const appId = AppId.safeParse(req.params.appId);
    const auth = DeviceAuth.safeParse(req.body);
    if (!appId.success || !auth.success)
        return res.status(400).json({ ok: false, error: 'Invalid request' });
    const result = await dx3Service_js_1.dx3Service.heartbeat(appId.data, auth.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
exports.dx3Routes.post('/apps/:appId/pin', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const appId = AppId.safeParse(req.params.appId);
    const auth = DeviceAuth.safeParse(req.body);
    if (!appId.success || !auth.success)
        return res.status(400).json({ ok: false, error: 'Invalid request' });
    const result = await dx3Service_js_1.dx3Service.regeneratePin(appId.data, auth.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
exports.dx3Routes.post('/apps/:appId/input-session', pinLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const appId = AppId.safeParse(String(req.params.appId || '').toUpperCase());
    const body = zod_1.z.object({ pin: zod_1.z.string().regex(/^\d{6}$/), operator: zod_1.z.string().max(40).optional() }).safeParse(req.body);
    if (!appId.success || !body.success)
        return res.status(400).json({ ok: false, error: 'App ID atau PIN tidak valid' });
    const result = await dx3Service_js_1.dx3Service.inputSession(appId.data, body.data, req.ip || 'unknown');
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
exports.dx3Routes.get('/apps', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const search = typeof req.query.q === 'string' ? req.query.q.slice(0, 60) : '';
    return res.json(await dx3Service_js_1.dx3Service.directory(search));
}));
