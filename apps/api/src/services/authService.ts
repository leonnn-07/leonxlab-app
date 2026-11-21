import { randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { getDb } from '@database/connection';
import { config } from '../config.js';
import { requestWaGateway } from './waGatewayClient.js';
import { emailConfigured, sendOtpEmail } from './emailService.js';

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWNS_MS = [60_000, 3 * 60_000, 5 * 60_000];
const PENDING_SEND_TTL_MS = 30_000;
const OWNER_PHONE = '+6285921352007';
type OtpEntry = { otp: string; expiresAt: number; attempts: number };
const otpStore = new Map<string, OtpEntry>();
const MAX_OTP_ATTEMPTS = 5;

const normalizePhone = (value: string) => {
  const raw = String(value || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (raw.startsWith('+')) return `+${digits}`;
  if (digits.startsWith('62')) return `+${digits}`;
  if (digits.startsWith('0')) return `+62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `+62${digits}`;
  return `+${digits}`;
};

const isValidOtpTarget = (phone: string) => {
  const digits = normalizePhone(phone).replace(/\D/g, '');
  return /^[1-9]\d{7,14}$/.test(digits);
};

const normalizeEmail = (value: string) => String(value || '').trim().toLowerCase();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Accounts created before email registration existed got a synthetic address
 * (phone digits @leonxlab.app); checkout customers use …@wa.leonxlab.app.
 * Those are not real inboxes — "belum ada email" means one of these.
 */
export function isPlaceholderEmail(email?: string | null) {
  const value = normalizeEmail(email || '');
  return !value || /^\d+@(wa\.)?leonxlab\.app$/.test(value);
}

async function sendOtpViaWhatsApp(phone: string, otp: string) {
  try {
    const payload = await requestWaGateway<{ ok?: boolean; message?: string }>('/api/send-otp', {
      method: 'POST',
      body: {
        phone,
        otp,
      },
      timeoutMs: 10_000,
    });
    if (!payload.ok) {
      return {
        ok: false,
        status: 503,
        message: payload.message || 'WhatsApp sedang tidak tersedia.',
      };
    }

    return { ok: true, status: 200 };
  } catch (error) {
    return {
      ok: false,
      status: 503,
      message: error instanceof Error ? error.message : 'WhatsApp sedang tidak tersedia.',
    };
  }
}

const RequestOtpSchema = z.object({
  phone: z.string().min(8).optional(),
  email: z.string().max(160).optional(),
}).refine((value) => Boolean(value.phone || value.email), { message: 'Nomor WhatsApp atau email wajib diisi' });

const RegisterSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(8),
  email: z.string().min(5).max(160),
  otp: z.string().length(6),
});

const LoginSchema = z.object({
  phone: z.string().min(8).optional(),
  email: z.string().max(160).optional(),
  otp: z.string().length(6),
}).refine((value) => Boolean(value.phone || value.email), { message: 'Nomor WhatsApp atau email wajib diisi' });

/** The OTP store is keyed by the normalized contact (phone or email) it was sent to. */
function issueOtp(contact: string) {
  const otp = String(randomInt(100000, 1000000));
  otpStore.set(contact, { otp, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });
  return otp;
}

function resendCooldownMs(sendCount: number) {
  return RESEND_COOLDOWNS_MS[Math.min(Math.max(sendCount - 1, 0), RESEND_COOLDOWNS_MS.length - 1)]!;
}

async function reserveOtpSend(contact: string) {
  const db = getDb();
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const pendingToken = randomUUID();

  return db.tx(async (tx) => {
    const select = `SELECT sendCount, lastSentAt, pendingAt FROM auth_otp_cooldowns WHERE phone = ?${tx.dialect === 'postgres' ? ' FOR UPDATE' : ''}`;
    let state = await tx.get(select, [contact]);

    if (!state) {
      const inserted = await tx.run(
        'INSERT INTO auth_otp_cooldowns (phone, sendCount, lastSentAt, pendingAt, pendingToken) VALUES (?, 0, NULL, ?, ?) ON CONFLICT(phone) DO NOTHING',
        [contact, nowIso, pendingToken],
      );
      if (inserted.changes) return { ok: true as const, pendingToken, sendCount: 0 };
      state = await tx.get(select, [contact]);
    }

    const pendingAt = state?.pendingAt ? Date.parse(state.pendingAt) : NaN;
    if (Number.isFinite(pendingAt) && now < pendingAt + PENDING_SEND_TTL_MS) {
      return { ok: false as const, retryAfterSeconds: Math.max(1, Math.ceil((pendingAt + PENDING_SEND_TTL_MS - now) / 1000)), message: 'Permintaan OTP sedang diproses. Coba lagi sebentar.' };
    }

    const sendCount = Number(state?.sendCount || 0);
    const lastSentAt = state?.lastSentAt ? Date.parse(state.lastSentAt) : NaN;
    if (Number.isFinite(lastSentAt)) {
      const retryAfterSeconds = Math.ceil((lastSentAt + resendCooldownMs(sendCount) - now) / 1000);
      if (retryAfterSeconds > 0) {
        return { ok: false as const, retryAfterSeconds, message: `Tunggu ${retryAfterSeconds} detik sebelum meminta kode OTP lagi.` };
      }
    }

    await tx.run('UPDATE auth_otp_cooldowns SET pendingAt = ?, pendingToken = ? WHERE phone = ?', [nowIso, pendingToken, contact]);
    return { ok: true as const, pendingToken, sendCount };
  });
}

/** Lets another send through after a failed delivery (the pending slot must not stay reserved). */
async function releaseOtpSend(contact: string, pendingToken: string) {
  await getDb().run('UPDATE auth_otp_cooldowns SET pendingAt = NULL, pendingToken = NULL WHERE phone = ? AND pendingToken = ?', [contact, pendingToken]);
}

async function commitOtpSend(contact: string, pendingToken: string, sendCount: number) {
  const lastSentAt = new Date().toISOString();
  await getDb().run(
    'UPDATE auth_otp_cooldowns SET sendCount = sendCount + 1, lastSentAt = ?, pendingAt = NULL, pendingToken = NULL WHERE phone = ? AND pendingToken = ?',
    [lastSentAt, contact, pendingToken],
  );
  return Math.floor(resendCooldownMs(sendCount + 1) / 1000);
}

/** Checks an OTP; the code is burned after too many wrong guesses so it cannot be brute-forced. */
function checkOtp(contact: string, otp: string) {
  const entry = otpStore.get(contact);
  if (!entry || Date.now() >= entry.expiresAt) {
    otpStore.delete(contact);
    return false;
  }
  if (entry.otp === otp) return true;
  entry.attempts += 1;
  if (entry.attempts >= MAX_OTP_ATTEMPTS) otpStore.delete(contact);
  return false;
}

const isDevOtpVisible = () => {
  return process.env.NODE_ENV !== 'production' || process.env.SHOW_DEV_OTP === 'true';
};

export const authService = {
  /**
   * Sends a sign-in OTP over WhatsApp or email. Two channels, one purpose:
   *  - WhatsApp is the primary path (phone sign-in).
   *  - Email is both an explicit choice and the automatic backup when the WhatsApp
   *    gateway is down and the account has a real (non-placeholder) address on file.
   */
  async requestOtp(input: unknown) {
    const parsed = RequestOtpSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: 'Nomor WhatsApp atau email tidak valid' };
    }

    const db = getDb();
    const email = normalizeEmail(parsed.data.email || '');
    const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : '';

    // ── Email channel: the account must already exist (registration starts from WhatsApp) ──
    if (!phone) {
      if (!email || !EMAIL_RE.test(email)) {
        return { ok: false, message: 'Alamat email tidak valid' };
      }
      const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);
      // Placeholder addresses are not real inboxes; treat them as "not registered by email".
      if (!user || isPlaceholderEmail(user.email)) {
        return { ok: false, status: 404, message: 'Email belum terdaftar. Masuk dengan nomor WhatsApp terlebih dahulu untuk mendaftar.' };
      }
      const reservation = await reserveOtpSend(email);
      if (!reservation.ok) {
        return { ok: false, status: 429, message: reservation.message, retryAfterSeconds: reservation.retryAfterSeconds };
      }
      if (!emailConfigured()) {
        await releaseOtpSend(email, reservation.pendingToken);
        return { ok: false, status: 503, message: 'Layanan email belum tersedia. Gunakan OTP WhatsApp.' };
      }
      const otp = issueOtp(email);
      const sent = await sendOtpEmail(email, otp);
      if (!sent.ok) {
        otpStore.delete(email);
        await releaseOtpSend(email, reservation.pendingToken);
        return { ok: false, status: 503, message: 'Gagal mengirim OTP via email. Coba lagi atau gunakan WhatsApp.' };
      }
      const resendAfterSeconds = await commitOtpSend(email, reservation.pendingToken, reservation.sendCount);
      return {
        ok: true,
        message: 'OTP telah dikirim ke email Anda.',
        otp: isDevOtpVisible() ? otp : undefined,
        channel: 'email',
        email,
        resendAfterSeconds,
      };
    }

    // ── WhatsApp channel, with automatic email fallback when the gateway is down ──
    if (!phone || !isValidOtpTarget(phone)) {
      return { ok: false, message: 'Nomor telepon tidak valid untuk OTP WhatsApp.' };
    }

    const reservation = await reserveOtpSend(phone);
    if (!reservation.ok) {
      return { ok: false, status: 429, message: reservation.message, retryAfterSeconds: reservation.retryAfterSeconds };
    }

    const otp = issueOtp(phone);
    const delivery = await sendOtpViaWhatsApp(phone, otp);
    if (!delivery.ok) {
      const user = await db.get('SELECT * FROM users WHERE phone = ?', [phone]);
      if (user && !isPlaceholderEmail(user.email) && emailConfigured()) {
        const userEmail = normalizeEmail(user.email);
        const sent = await sendOtpEmail(userEmail, otp);
        if (sent.ok) {
          // The client now signs in with { email, otp }: move the code to the email key and
          // carry the resend cooldown over so the channel switch does not reset the ladder.
          const entry = otpStore.get(phone);
          otpStore.delete(phone);
          if (entry) otpStore.set(userEmail, entry);
          const resendAfterSeconds = await commitOtpSend(phone, reservation.pendingToken, reservation.sendCount);
          const emailReservation = await reserveOtpSend(userEmail);
          if (emailReservation.ok) await commitOtpSend(userEmail, emailReservation.pendingToken, emailReservation.sendCount);
          return {
            ok: true,
            message: 'WhatsApp sedang tidak tersedia. OTP dikirim ke email terdaftar Anda.',
            otp: isDevOtpVisible() ? otp : undefined,
            channel: 'email',
            email: userEmail,
            phone,
            resendAfterSeconds,
          };
        }
        console.error('[auth] email fallback failed:', sent.error);
      }
      otpStore.delete(phone);
      await releaseOtpSend(phone, reservation.pendingToken);
      const needsEmail = Boolean(user && isPlaceholderEmail(user.email));
      return {
        ok: false,
        status: 503,
        message: needsEmail
          ? 'WhatsApp sedang tidak tersedia dan akun Anda belum memiliki email terdaftar. Tambahkan email di akun Anda untuk menerima OTP cadangan.'
          : delivery.message || 'Gagal mengirim OTP via WhatsApp.',
      };
    }

    const resendAfterSeconds = await commitOtpSend(phone, reservation.pendingToken, reservation.sendCount);
    return {
      ok: true,
      message: 'OTP telah dikirim ke nomor telepon Anda.',
      otp: isDevOtpVisible() ? otp : undefined,
      channel: 'whatsapp',
      phone,
      resendAfterSeconds,
    };
  },

  async register(input: unknown) {
    const parsed = RegisterSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: 'Data registrasi tidak valid' };
    }

    const phone = normalizePhone(parsed.data.phone);
    const email = normalizeEmail(parsed.data.email);
    if (!email || !EMAIL_RE.test(email) || isPlaceholderEmail(email)) {
      return { ok: false, message: 'Alamat email tidak valid' };
    }
    if (!checkOtp(phone, parsed.data.otp)) {
      return { ok: false, message: 'OTP tidak valid atau sudah kedaluwarsa' };
    }

    const db = getDb();
    const existing = await db.get('SELECT id FROM users WHERE phone = ?', [phone]);
    if (existing) {
      otpStore.delete(phone);
      return { ok: false, message: 'Akun sudah terdaftar. Silakan login dengan OTP.' };
    }
    const emailTaken = await db.get('SELECT id FROM users WHERE email = ?', [email]);
    if (emailTaken) {
      return { ok: false, message: 'Email sudah dipakai akun lain. Gunakan email yang berbeda.' };
    }

    const role = phone === OWNER_PHONE ? 'owner' : 'user';
    const userId = randomUUID();
    const passwordHash = await bcrypt.hash(parsed.data.otp, 10);
    await db.run(
      'INSERT INTO users (id, email, phone, passwordHash, role, name, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [userId, email, phone, passwordHash, role, parsed.data.name, new Date().toISOString()],
    );
    otpStore.delete(phone);

    const token = jwt.sign({ sub: userId, role, phone }, config.jwtSecret, { expiresIn: '30d' });
    return {
      ok: true,
      token,
      user: { id: userId, phone, email, name: parsed.data.name, role },
      message: 'Akun berhasil dibuat',
    };
  },

  async login(input: unknown) {
    const parsed = LoginSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: 'Nomor WhatsApp atau email + OTP diperlukan' };
    }

    const db = getDb();
    const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : '';
    const email = normalizeEmail(parsed.data.email || '');
    if (!phone && (!email || !EMAIL_RE.test(email))) {
      return { ok: false, message: 'Nomor WhatsApp atau email tidak valid' };
    }

    const contact = phone || email;
    if (!checkOtp(contact, parsed.data.otp)) {
      return { ok: false, message: 'OTP tidak valid atau sudah kedaluwarsa' };
    }

    const user = phone
      ? await db.get('SELECT * FROM users WHERE phone = ?', [phone])
      : await db.get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) return { ok: false, message: 'Akun belum terdaftar' };

    otpStore.delete(contact);
    const token = jwt.sign({ sub: user.id, role: user.role || 'user', phone: user.phone }, config.jwtSecret, { expiresIn: '30d' });
    return {
      ok: true,
      token,
      user: { id: user.id, phone: user.phone, email: user.email, name: user.name, role: user.role || 'user' },
      message: 'Login berhasil',
    };
  },

  /** Adds or replaces the account's real email (used by the forced email step and the profile form). */
  async updateEmail(userId: string, email: string) {
    const normalized = normalizeEmail(email);
    if (!normalized || !EMAIL_RE.test(normalized) || isPlaceholderEmail(normalized)) {
      return { ok: false as const, message: 'Alamat email tidak valid' };
    }
    const db = getDb();
    const taken = await db.get('SELECT id FROM users WHERE email = ? AND id != ?', [normalized, userId]);
    if (taken) return { ok: false as const, message: 'Email sudah dipakai akun lain' };
    try {
      await db.run('UPDATE users SET email = ? WHERE id = ?', [normalized, userId]);
    } catch {
      // UNIQUE constraint race with another account claiming the same address.
      return { ok: false as const, message: 'Email sudah dipakai akun lain' };
    }
    return { ok: true as const, email: normalized };
  },
};
