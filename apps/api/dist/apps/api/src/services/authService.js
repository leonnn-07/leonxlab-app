"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authService = void 0;
const node_crypto_1 = require("node:crypto");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const zod_1 = require("zod");
const connection_1 = require("@database/connection");
const config_js_1 = require("../config.js");
const OTP_TTL_MS = 5 * 60 * 1000;
const OWNER_PHONE = '+6285921352007';
const otpStore = new Map();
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
            headers: { 'Content-Type': 'application/json' },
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
const RequestOtpSchema = zod_1.z.object({
    phone: zod_1.z.string().min(8),
});
const RegisterSchema = zod_1.z.object({
    name: zod_1.z.string().min(2),
    phone: zod_1.z.string().min(8),
    otp: zod_1.z.string().length(6),
});
const LoginSchema = zod_1.z.object({
    phone: zod_1.z.string().min(8),
    otp: zod_1.z.string().length(6),
});
function ensureUserPhoneColumn() {
    const db = (0, connection_1.getDatabase)();
    const cols = db.pragma('table_info(users)');
    if (!cols.some((column) => column.name === 'phone')) {
        db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
    }
    try {
        db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone)');
    }
    catch {
        // SQLite allows duplicate null values in a unique index, which is acceptable for the OTP flow.
    }
}
function issueOtp(phone) {
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    otpStore.set(phone, { otp, expiresAt: Date.now() + OTP_TTL_MS });
    return otp;
}
const isDevOtpVisible = () => {
    return process.env.NODE_ENV !== 'production' || process.env.SHOW_DEV_OTP === 'true';
};
exports.authService = {
    async requestOtp(input) {
        const parsed = RequestOtpSchema.safeParse(input);
        if (!parsed.success) {
            return { ok: false, message: 'Nomor telepon tidak valid' };
        }
        const phone = normalizePhone(parsed.data.phone);
        if (!phone || !isValidOtpTarget(phone)) {
            return { ok: false, message: 'Nomor telepon tidak valid untuk OTP WhatsApp.' };
        }
        const otp = issueOtp(phone);
        const delivery = await sendOtpViaWhatsApp(phone, otp);
        if (!delivery.ok) {
            otpStore.delete(phone);
            return { ok: false, message: delivery.message || 'Gagal mengirim OTP via WhatsApp Web.' };
        }
        return {
            ok: true,
            message: 'OTP telah dikirim ke nomor telepon Anda.',
            otp: isDevOtpVisible() ? otp : undefined,
            phone,
        };
    },
    async register(input) {
        const parsed = RegisterSchema.safeParse(input);
        if (!parsed.success) {
            return { ok: false, message: 'Data registrasi tidak valid' };
        }
        ensureUserPhoneColumn();
        const phone = normalizePhone(parsed.data.phone);
        const otpEntry = otpStore.get(phone);
        const validOtp = otpEntry && otpEntry.otp === parsed.data.otp && Date.now() < otpEntry.expiresAt;
        if (!validOtp) {
            return { ok: false, message: 'OTP tidak valid atau sudah kedaluwarsa' };
        }
        const db = (0, connection_1.getDatabase)();
        const email = `${phone.replace(/\D/g, '')}@leonxlab.app`;
        const existing = db.prepare('SELECT * FROM users WHERE phone = ? OR email = ?').get(phone, email);
        if (existing) {
            otpStore.delete(phone);
            return { ok: false, message: 'Akun sudah terdaftar. Silakan login dengan OTP.' };
        }
        const role = phone === OWNER_PHONE ? 'owner' : 'user';
        const userId = (0, node_crypto_1.randomUUID)();
        const passwordHash = await bcryptjs_1.default.hash(parsed.data.otp, 10);
        db.prepare(`
      INSERT INTO users (id, email, phone, passwordHash, role, name, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(userId, email, phone, passwordHash, role, parsed.data.name, new Date().toISOString());
        const token = jsonwebtoken_1.default.sign({ sub: userId, role, phone }, config_js_1.config.jwtSecret, { expiresIn: '30d' });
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
        ensureUserPhoneColumn();
        const phone = normalizePhone(parsed.data.phone);
        const otpEntry = otpStore.get(phone);
        const validOtp = otpEntry && otpEntry.otp === parsed.data.otp && Date.now() < otpEntry.expiresAt;
        if (!validOtp) {
            return { ok: false, message: 'OTP tidak valid atau sudah kedaluwarsa' };
        }
        const db = (0, connection_1.getDatabase)();
        const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
        if (!user)
            return { ok: false, message: 'Akun belum terdaftar' };
        otpStore.delete(phone);
        const token = jsonwebtoken_1.default.sign({ sub: user.id, role: user.role || 'user', phone: user.phone }, config_js_1.config.jwtSecret, { expiresIn: '30d' });
        return {
            ok: true,
            token,
            user: { id: user.id, phone: user.phone, email: user.email, name: user.name, role: user.role || 'user' },
            message: 'Login berhasil',
        };
    },
};
