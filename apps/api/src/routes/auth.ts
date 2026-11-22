import { Router } from 'express';
import { z } from 'zod';
import { authService } from '../services/authService.js';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { getDb } from '@database/connection';
import { asyncRoute } from '../middleware/auth.js';
import { config } from '../config.js';

export const authRoutes = Router();

// OTP messages go out over WhatsApp or email: keep them from being used to spam contacts.
const otpLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: 'Terlalu banyak permintaan OTP. Coba lagi nanti.' } });
const loginLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { ok: false, message: 'Terlalu banyak percobaan. Coba lagi nanti.' } });

const PhoneOtpRequestSchema = z.object({
  phone: z.string().min(8).optional(),
  email: z.string().max(160).optional(),
}).refine((value) => Boolean(value.phone || value.email), { message: 'Nomor WhatsApp atau email wajib diisi' });

const RegisterSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(8).optional(),
  email: z.string().min(5).max(160).optional(),
  otp: z.string().length(6),
}).refine((value) => Boolean(value.phone || value.email), { message: 'Nomor WhatsApp atau email wajib diisi' });

const LoginSchema = z.object({
  phone: z.string().min(8).optional(),
  email: z.string().max(160).optional(),
  otp: z.string().length(6),
}).refine((value) => Boolean(value.phone || value.email), { message: 'Nomor WhatsApp atau email wajib diisi' });

authRoutes.post('/request-otp', otpLimiter, async (req, res) => {
  const parsed = PhoneOtpRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, message: 'Nomor WhatsApp atau email wajib diisi' });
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
    const detail = parsed.error.errors.map((e) => `${e.path.join('.') || 'form'}: ${e.message}`).join('; ');
    console.warn('[auth] register rejected:', detail);
    return res.status(400).json({ ok: false, message: 'Data registrasi tidak valid', detail });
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
    return res.status(400).json({ ok: false, message: 'Nomor WhatsApp atau email + OTP diperlukan' });
  }

  const forwarded = req.headers['x-forwarded-for'];
  const result = await authService.login(parsed.data, {
    ip: (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() || req.ip,
    userAgent: req.headers['user-agent'],
  });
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

/** Confirms the emailed verification link (?verify=<token> lands on /account). */
authRoutes.post('/verify-email', async (req, res) => {
  const token = String(req.body?.token || '');
  if (!token) return res.status(400).json({ ok: false, message: 'Tautan verifikasi tidak valid' });
  const result = await authService.verifyEmail(token);
  if (!result.ok) return res.status(400).json(result);
  return res.json({ ok: true, message: 'Email berhasil diverifikasi' });
});

/** Re-sends the verification link for the logged-in user's current email. */
authRoutes.post('/resend-verification', asyncRoute(async (req, res) => {
  const token = req.cookies?.leonxlab_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ ok: false, message: 'Not authenticated' });
  const decoded = jwt.verify(token, config.jwtSecret) as { sub?: string };
  const db = getDb();
  const user = await db.get('SELECT email FROM users WHERE id = ?', [decoded.sub]);
  if (!user) return res.status(404).json({ ok: false, message: 'User not found' });
  const result = await authService.requestEmailVerification(String(decoded.sub), user.email);
  if (!result.ok) return res.status(400).json(result);
  return res.json({ ok: true, message: 'Tautan verifikasi dikirim ke email Anda' });
}));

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
  const parsed = z.object({
    name: z.string().min(1).optional(),
    email: z.string().max(160).optional(),
  }).safeParse(req.body);
  if (!parsed.success || (!parsed.data.name && !parsed.data.email)) {
    return res.status(400).json({ ok: false, message: 'Invalid profile data' });
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as { sub?: string };
    const db = getDb();
    // Phone is the login identity (OTP); it is not editable from the profile form.
    // Email is validated first so a rejected email does not half-apply the profile update.
    if (parsed.data.email !== undefined) {
      const current = await db.get('SELECT email FROM users WHERE id = ?', [decoded.sub]);
      const result = await authService.updateEmail(String(decoded.sub), parsed.data.email);
      if (!result.ok) return res.status(400).json({ ok: false, message: result.message });
      // A changed address is unverified until the owner clicks the emailed link.
      if (current?.email !== result.email) {
        await db.run('UPDATE users SET emailVerifiedAt = NULL WHERE id = ?', [decoded.sub]);
        void authService.requestEmailVerification(String(decoded.sub), result.email).catch(() => { });
      }
    }
    if (parsed.data.name) {
      await db.run('UPDATE users SET name = ? WHERE id = ?', [parsed.data.name, decoded.sub]);
    }
    const user = await db.get('SELECT id, name, email, phone, role, emailVerifiedAt FROM users WHERE id = ?', [decoded.sub]);
    return res.json({ ok: true, user });
  } catch (error) {
    // A concurrent update hitting the users.email UNIQUE constraint is a client-visible
    // conflict, not an invalid session.
    if (parsed.data.email !== undefined && String((error as Error)?.message || '').includes('UNIQUE constraint failed')) {
      return res.status(409).json({ ok: false, message: 'Email sudah dipakai akun lain' });
    }
    return res.status(401).json({ ok: false, message: 'Invalid session' });
  }
}));
