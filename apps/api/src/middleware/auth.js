import jwt from 'jsonwebtoken';
import { timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
export function readSession(req) {
    const token = req.cookies?.leonxlab_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token)
        return null;
    try {
        return jwt.verify(token, config.jwtSecret);
    }
    catch {
        return null;
    }
}
export function isInternalRequest(req) {
    const received = req.headers['x-internal-secret'];
    const expected = config.internalApiSecret;
    if (!expected || typeof received !== 'string')
        return false;
    const a = Buffer.from(received);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
}
export function isAdminSession(session) {
    return session?.role === 'admin' || session?.role === 'owner';
}
export function requireAdmin(req, res, next) {
    const session = readSession(req);
    if (!session)
        return res.status(401).json({ ok: false, message: 'Authentication required' });
    if (!isAdminSession(session))
        return res.status(403).json({ ok: false, message: 'Admin access required' });
    req.user = session;
    return next();
}
/** Admin user, or the in-dyno WhatsApp bot authenticated with the internal secret. */
export function requireAdminOrInternal(req, res, next) {
    if (isInternalRequest(req)) {
        req.user = { sub: 'internal', role: 'internal' };
        return next();
    }
    return requireAdmin(req, res, next);
}
export function requireUser(req, res, next) {
    const session = readSession(req);
    if (!session)
        return res.status(401).json({ ok: false, message: 'Silakan login terlebih dahulu' });
    req.user = session;
    return next();
}
/** Wraps async route handlers so rejected promises reach the error middleware. */
export const asyncRoute = (handler) => (req, res, next) => {
    handler(req, res, next).catch(next);
};
