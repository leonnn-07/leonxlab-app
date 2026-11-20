import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { asyncRoute } from '../middleware/auth.js';
import { dx3Service } from '../services/dx3Service.js';
/** DonasiX3 Output/Input registration and realtime access. */
export const dx3Routes = Router();
const limiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });
const pinLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Terlalu banyak percobaan PIN dari jaringan ini.' } });
const AppId = z.string().regex(/^DX3-[0-9A-Z]{8}$/);
const DeviceAuth = z.object({ deviceId: z.string().min(8).max(128), appSecret: z.string().min(20).max(200) });
dx3Routes.use(limiter);
dx3Routes.post('/register', asyncRoute(async (req, res) => {
    const parsed = z.object({
        licenseId: z.string().min(3).max(80),
        deviceId: z.string().min(8).max(128),
        activationSecret: z.string().min(16).max(200),
        deviceName: z.string().max(120).optional(),
    }).safeParse(req.body);
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'Invalid registration request' });
    const result = await dx3Service.register(parsed.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
dx3Routes.post('/apps/:appId/token', asyncRoute(async (req, res) => {
    const appId = AppId.safeParse(req.params.appId);
    const auth = DeviceAuth.safeParse(req.body);
    if (!appId.success || !auth.success)
        return res.status(400).json({ ok: false, error: 'Invalid request' });
    const result = await dx3Service.outputToken(appId.data, auth.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
dx3Routes.post('/apps/:appId/heartbeat', asyncRoute(async (req, res) => {
    const appId = AppId.safeParse(req.params.appId);
    const auth = DeviceAuth.safeParse(req.body);
    if (!appId.success || !auth.success)
        return res.status(400).json({ ok: false, error: 'Invalid request' });
    const result = await dx3Service.heartbeat(appId.data, auth.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
dx3Routes.post('/apps/:appId/pin', asyncRoute(async (req, res) => {
    const appId = AppId.safeParse(req.params.appId);
    const auth = DeviceAuth.safeParse(req.body);
    if (!appId.success || !auth.success)
        return res.status(400).json({ ok: false, error: 'Invalid request' });
    const result = await dx3Service.regeneratePin(appId.data, auth.data);
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
dx3Routes.post('/apps/:appId/input-session', pinLimiter, asyncRoute(async (req, res) => {
    const appId = AppId.safeParse(String(req.params.appId || '').toUpperCase());
    const body = z.object({ pin: z.string().regex(/^\d{6}$/), operator: z.string().max(40).optional() }).safeParse(req.body);
    if (!appId.success || !body.success)
        return res.status(400).json({ ok: false, error: 'App ID atau PIN tidak valid' });
    const result = await dx3Service.inputSession(appId.data, body.data, req.ip || 'unknown');
    if (!result.ok)
        return res.status(result.status).json({ ok: false, error: result.error });
    return res.json(result);
}));
dx3Routes.get('/apps', asyncRoute(async (req, res) => {
    const search = typeof req.query.q === 'string' ? req.query.q.slice(0, 60) : '';
    return res.json(await dx3Service.directory(search));
}));
