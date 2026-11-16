import { Router } from 'express';
import { z } from 'zod';
import { authService } from '../services/authService.js';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { getDb } from '@database/connection';
import { asyncRoute } from '../middleware/auth.js';
import { config } from '../config.js';

export const authRoutes = Router();

// OTP messages go out over WhatsApp: keep them from being used to spam numbers.
const otpLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: 'Terlalu banyak permintaan OTP. Coba lagi nanti.' } });
const loginLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: 'Terlalu banyak percobaan. Coba lagi nanti.' } });

const PhoneOtpRequestSchema = z.object({
  phone: z.string().min(8),
});

const RegisterSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(8),
  otp: z.string().length(6),
});

const LoginSchema = z.object({
  phone: z.string().min(8),
  otp: z.string().length(6),
});

authRoutes.post('/request-otp', otpLimiter, async (req, res) => {
  const parsed = PhoneOtpRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, message: 'Nomor telepon tidak valid' });
  }

  const result = await authService.requestOtp(parsed.data) as
    | { ok: true; message: string; otp?: string; phone?: string; status?: number; resendAfterSeconds?: number }
    | { ok: false; message: string; status?: number; otp?: undefined; phone?: undefined; retryAfterSeconds?: number };

  if (!result.ok) {
    if (result.status === 429 && result.retryAfterSeconds) {
      res.set('Retry-After', String(result.retryAfterSeconds));
    }
    return res.status(result.status ?? 400).json(result);
  }

  return res.json(result);
});

authRoutes.post('/register', loginLimiter, async (req, res) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, message: 'Data registrasi tidak valid' });
  }

  try {
    const result = await authService.register(parsed.data);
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
  } catch (error) {
    console.error('[auth] registration failed:', error);
    return res.status(500).json({ ok: false, message: 'Registrasi gagal diproses.' });
  }
});

authRoutes.post('/login', loginLimiter, async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, message: 'Phone + OTP login required' });
  }

  const result = await authService.login(parsed.data);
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

authRoutes.post('/logout', (_req, res) => {
  res.clearCookie('leonxlab_token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  return res.json({ ok: true, message: 'Logged out' });
});

authRoutes.get('/me', asyncRoute(async (req, res) => {
  const token = req.cookies?.leonxlab_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) {
    return res.status(401).json({ ok: false, message: 'Not authenticated' });
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as { sub?: string };
    const user = await getDb().get('SELECT id, name, email, phone, role FROM users WHERE id = ?', [decoded.sub]);
    if (user) {
      return res.json({ ok: true, user: { ...user, isAdmin: user.role === 'admin' || user.role === 'owner' } });
    }

    return res.status(404).json({ ok: false, message: 'User not found' });
  } catch (error) {
    return res.status(401).json({ ok: false, message: 'Invalid session' });
  }
}));

authRoutes.patch('/me', asyncRoute(async (req, res) => {
  const token = req.cookies?.leonxlab_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ ok: false, message: 'Not authenticated' });
  const parsed = z.object({ name: z.string().min(1), phone: z.string().optional().nullable() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, message: 'Invalid profile data' });

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as { sub?: string };
    const db = getDb();
    // Phone is the login identity (OTP); it is not editable from the profile form.
    await db.run('UPDATE users SET name = ? WHERE id = ?', [parsed.data.name, decoded.sub]);
    const user = await db.get('SELECT id, name, email, phone, role FROM users WHERE id = ?', [decoded.sub]);
    return res.json({ ok: true, user });
  } catch {
    return res.status(401).json({ ok: false, message: 'Invalid session' });
  }
}));
