import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { timingSafeEqual } from 'node:crypto';

export type Session = { sub: string; role: string; phone?: string };

export function readSession(req: Request): Session | null {
  const token = req.cookies?.leonxlab_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET || 'dev-secret') as Session;
  } catch {
    return null;
  }
}

export function isInternalRequest(req: Request) {
  const received = req.headers['x-internal-secret'];
  const expected = process.env.INTERNAL_API_SECRET || process.env.WA_GATEWAY_TOKEN || '';
  if (!expected || typeof received !== 'string') return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isAdminSession(session: Session | null) {
  return session?.role === 'admin' || session?.role === 'owner';
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const session = readSession(req);
  if (!session) return res.status(401).json({ ok: false, message: 'Authentication required' });
  if (!isAdminSession(session)) return res.status(403).json({ ok: false, message: 'Admin access required' });
  (req as any).user = session;
  return next();
}

/** Admin user, or the in-dyno WhatsApp bot authenticated with the internal secret. */
export function requireAdminOrInternal(req: Request, res: Response, next: NextFunction) {
  if (isInternalRequest(req)) {
    (req as any).user = { sub: 'internal', role: 'internal' };
    return next();
  }
  return requireAdmin(req, res, next);
}

export function requireUser(req: Request, res: Response, next: NextFunction) {
  const session = readSession(req);
  if (!session) return res.status(401).json({ ok: false, message: 'Silakan login terlebih dahulu' });
  (req as any).user = session;
  return next();
}

/** Wraps async route handlers so rejected promises reach the error middleware. */
export const asyncRoute = <T extends Request = Request>(handler: (req: T, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    handler(req as T, res, next).catch(next);
  };
