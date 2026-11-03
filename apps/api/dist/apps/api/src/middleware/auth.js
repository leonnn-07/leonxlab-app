"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.asyncRoute = void 0;
exports.readSession = readSession;
exports.isInternalRequest = isInternalRequest;
exports.isAdminSession = isAdminSession;
exports.requireAdmin = requireAdmin;
exports.requireAdminOrInternal = requireAdminOrInternal;
exports.requireUser = requireUser;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const node_crypto_1 = require("node:crypto");
const config_js_1 = require("../config.js");
function readSession(req) {
    const token = req.cookies?.leonxlab_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token)
        return null;
    try {
        return jsonwebtoken_1.default.verify(token, config_js_1.config.jwtSecret);
    }
    catch {
        return null;
    }
}
function isInternalRequest(req) {
    const received = req.headers['x-internal-secret'];
    const expected = config_js_1.config.internalApiSecret;
    if (!expected || typeof received !== 'string')
        return false;
    const a = Buffer.from(received);
    const b = Buffer.from(expected);
    return a.length === b.length && (0, node_crypto_1.timingSafeEqual)(a, b);
}
function isAdminSession(session) {
    return session?.role === 'admin' || session?.role === 'owner';
}
function requireAdmin(req, res, next) {
    const session = readSession(req);
    if (!session)
        return res.status(401).json({ ok: false, message: 'Authentication required' });
    if (!isAdminSession(session))
        return res.status(403).json({ ok: false, message: 'Admin access required' });
    req.user = session;
    return next();
}
/** Admin user, or the in-dyno WhatsApp bot authenticated with the internal secret. */
function requireAdminOrInternal(req, res, next) {
    if (isInternalRequest(req)) {
        req.user = { sub: 'internal', role: 'internal' };
        return next();
    }
    return requireAdmin(req, res, next);
}
function requireUser(req, res, next) {
    const session = readSession(req);
    if (!session)
        return res.status(401).json({ ok: false, message: 'Silakan login terlebih dahulu' });
    req.user = session;
    return next();
}
/** Wraps async route handlers so rejected promises reach the error middleware. */
const asyncRoute = (handler) => (req, res, next) => {
    handler(req, res, next).catch(next);
};
exports.asyncRoute = asyncRoute;
