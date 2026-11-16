import { randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { getDb } from '@database/connection';
import { config } from '../config.js';
const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWNS_MS = [60_000, 3 * 60_000, 5 * 60_000];
const PENDING_SEND_TTL_MS = 30_000;
const OWNER_PHONE = '+6285921352007';
const otpStore = new Map();
const MAX_OTP_ATTEMPTS = 5;
const normalizePhone = (value) => {
    const raw = String(value || '').trim();
    const digits = raw.replace(/\D/g, '');
    if (!digits)
        return '';
    if (raw.startsWith('+'))
        return `+${digits}`;
    if (digits.startsWith('62'))
        return `+${digits}`;
    if (digits.startsWith('0'))
        return `+62${digits.slice(1)}`;
    if (digits.startsWith('8'))
        return `+62${digits}`;
    return `+${digits}`;
};
const isValidOtpTarget = (phone) => {
    const digits = normalizePhone(phone).replace(/\D/g, '');
    return /^[1-9]\d{7,14}$/.test(digits);
};
async function sendOtpViaWhatsApp(phone, otp) {
    const baseUrl = process.env.BOT_API_BASE_URL || process.env.BOT_BASE_URL || 'http://127.0.0.1:4002';
    try {
        const response = await fetch(`${baseUrl}/api/send-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': config.internalApiSecret },
            body: JSON.stringify({
                phone,
                otp,
            }),
        });
        const rawText = typeof response.text === 'function' ? await response.text().catch(() => '') : '';
        let payload = {};
        if (rawText) {
            try {
                payload = JSON.parse(rawText);
            }
            catch {
                payload = {
                    ok: false,
                    message: `Bot WhatsApp mengembalikan respons yang tidak valid: ${rawText.slice(0, 200)}`,
                };
            }
        }
        else if (typeof response.json === 'function') {
            try {
                payload = await response.json();
            }
            catch {
                payload = {};
            }
        }
        if (!response.ok || !payload.ok) {
            return {
                ok: false,
                status: response.status || 503,
                message: payload.message || 'Gagal mengirim OTP via WhatsApp Web.',
            };
        }
        return { ok: true, status: 200 };
    }
    catch (error) {
        return {
            ok: false,
            status: 503,
            message: error instanceof Error ? error.message : 'Gagal menghubungi bot WhatsApp Web.',
        };
    }
}
const RequestOtpSchema = z.object({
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
function issueOtp(phone) {
    const otp = String(randomInt(100000, 1000000));
    otpStore.set(phone, { otp, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });
    return otp;
}
function resendCooldownMs(sendCount) {
    return RESEND_COOLDOWNS_MS[Math.min(Math.max(sendCount - 1, 0), RESEND_COOLDOWNS_MS.length - 1)];
}
async function reserveOtpSend(phone) {
    const db = getDb();
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const pendingToken = randomUUID();
    return db.tx(async (tx) => {
        const select = `SELECT sendCount, lastSentAt, pendingAt FROM auth_otp_cooldowns WHERE phone = ?${tx.dialect === 'postgres' ? ' FOR UPDATE' : ''}`;
        let state = await tx.get(select, [phone]);
        if (!state) {
            const inserted = await tx.run('INSERT INTO auth_otp_cooldowns (phone, sendCount, lastSentAt, pendingAt, pendingToken) VALUES (?, 0, NULL, ?, ?) ON CONFLICT(phone) DO NOTHING', [phone, nowIso, pendingToken]);
            if (inserted.changes)
                return { ok: true, pendingToken, sendCount: 0 };
            state = await tx.get(select, [phone]);
        }
        const pendingAt = state?.pendingAt ? Date.parse(state.pendingAt) : NaN;
        if (Number.isFinite(pendingAt) && now < pendingAt + PENDING_SEND_TTL_MS) {
            return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((pendingAt + PENDING_SEND_TTL_MS - now) / 1000)), message: 'Permintaan OTP sedang diproses. Coba lagi sebentar.' };
        }
        const sendCount = Number(state?.sendCount || 0);
        const lastSentAt = state?.lastSentAt ? Date.parse(state.lastSentAt) : NaN;
        if (Number.isFinite(lastSentAt)) {
            const retryAfterSeconds = Math.ceil((lastSentAt + resendCooldownMs(sendCount) - now) / 1000);
            if (retryAfterSeconds > 0) {
                return { ok: false, retryAfterSeconds, message: `Tunggu ${retryAfterSeconds} detik sebelum meminta kode OTP lagi.` };
            }
        }
        await tx.run('UPDATE auth_otp_cooldowns SET pendingAt = ?, pendingToken = ? WHERE phone = ?', [nowIso, pendingToken, phone]);
        return { ok: true, pendingToken, sendCount };
    });
}
/** Checks an OTP; the code is burned after too many wrong guesses so it cannot be brute-forced. */
function checkOtp(phone, otp) {
    const entry = otpStore.get(phone);
    if (!entry || Date.now() >= entry.expiresAt) {
        otpStore.delete(phone);
        return false;
    }
    if (entry.otp === otp)
        return true;
    entry.attempts += 1;
    if (entry.attempts >= MAX_OTP_ATTEMPTS)
        otpStore.delete(phone);
    return false;
}
const isDevOtpVisible = () => {
    return process.env.NODE_ENV !== 'production' || process.env.SHOW_DEV_OTP === 'true';
};
export const authService = {
    async requestOtp(input) {
        const parsed = RequestOtpSchema.safeParse(input);
        if (!parsed.success) {
            return { ok: false, message: 'Nomor telepon tidak valid' };
        }
        const phone = normalizePhone(parsed.data.phone);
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
            otpStore.delete(phone);
            await getDb().run('UPDATE auth_otp_cooldowns SET pendingAt = NULL, pendingToken = NULL WHERE phone = ? AND pendingToken = ?', [phone, reservation.pendingToken]);
            return { ok: false, status: delivery.status === 503 || delivery.status === 0 ? 503 : 502, message: delivery.message || 'Gagal mengirim OTP via WhatsApp.' };
        }
        const lastSentAt = new Date().toISOString();
        await getDb().run('UPDATE auth_otp_cooldowns SET sendCount = sendCount + 1, lastSentAt = ?, pendingAt = NULL, pendingToken = NULL WHERE phone = ? AND pendingToken = ?', [lastSentAt, phone, reservation.pendingToken]);
        const resendAfterSeconds = Math.floor(resendCooldownMs(reservation.sendCount + 1) / 1000);
        return {
            ok: true,
            message: 'OTP telah dikirim ke nomor telepon Anda.',
            otp: isDevOtpVisible() ? otp : undefined,
            phone,
            resendAfterSeconds,
        };
    },
    async register(input) {
        const parsed = RegisterSchema.safeParse(input);
        if (!parsed.success) {
            return { ok: false, message: 'Data registrasi tidak valid' };
        }
        const phone = normalizePhone(parsed.data.phone);
        if (!checkOtp(phone, parsed.data.otp)) {
            return { ok: false, message: 'OTP tidak valid atau sudah kedaluwarsa' };
        }
        const db = getDb();
        const email = `${phone.replace(/\D/g, '')}@leonxlab.app`;
        const existing = await db.get('SELECT * FROM users WHERE phone = ? OR email = ?', [phone, email]);
        if (existing) {
            otpStore.delete(phone);
            return { ok: false, message: 'Akun sudah terdaftar. Silakan login dengan OTP.' };
        }
        const role = phone === OWNER_PHONE ? 'owner' : 'user';
        const userId = randomUUID();
        const passwordHash = await bcrypt.hash(parsed.data.otp, 10);
        await db.run('INSERT INTO users (id, email, phone, passwordHash, role, name, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)', [userId, email, phone, passwordHash, role, parsed.data.name, new Date().toISOString()]);
        otpStore.delete(phone);
        const token = jwt.sign({ sub: userId, role, phone }, config.jwtSecret, { expiresIn: '30d' });
        return {
            ok: true,
            token,
            user: { id: userId, phone, name: parsed.data.name, role, email },
            message: 'Akun berhasil dibuat',
        };
    },
    async login(input) {
        const parsed = LoginSchema.safeParse(input);
        if (!parsed.success) {
            return { ok: false, message: 'Phone + OTP login required' };
        }
        const phone = normalizePhone(parsed.data.phone);
        if (!checkOtp(phone, parsed.data.otp)) {
            return { ok: false, message: 'OTP tidak valid atau sudah kedaluwarsa' };
        }
        const db = getDb();
        const user = await db.get('SELECT * FROM users WHERE phone = ?', [phone]);
        if (!user)
            return { ok: false, message: 'Akun belum terdaftar' };
        otpStore.delete(phone);
        const token = jwt.sign({ sub: user.id, role: user.role || 'user', phone: user.phone }, config.jwtSecret, { expiresIn: '30d' });
        return {
            ok: true,
            token,
            user: { id: user.id, phone: user.phone, email: user.email, name: user.name, role: user.role || 'user' },
            message: 'Login berhasil',
        };
    },
};
