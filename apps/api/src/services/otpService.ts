import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { getDb, type Db } from '../../../../packages/database/src/connection.js';
import { otpConfig } from './otpConfig.js';
import { makeDynamicQris } from './qrService.js';

/**
 * LxOTP — OTP-as-a-service.
 *
 * Platforms buy OTP deliveries against a prepaid balance instead of running their own WhatsApp
 * sender. Money model:
 *  - Every account holds a balance in whole rupiah. An OTP order is priced, debited and recorded in
 *    the same transaction, so a delivery can never happen against money that was not reserved.
 *  - The catalog (`otp_services`) carries a list price; volume tiers (`otp_price_tiers`) lower the
 *    unit price from a minimum quantity. The account's own discount tier (`discountPercent`) is
 *    applied on top, so large senders pay less without the owner editing the catalog.
 *  - A minimum platform margin is enforced: `unitPrice` never drops below `costPrice + MIN_MARGIN`,
 *    which keeps every sale profitable even at the deepest volume tier.
 *  - Top-ups go through QRIS with a rotating unique code appended to the amount (same trick as
 *    LxPay), so one shared account can match an incoming payment to the top-up that made it.
 *  - Every balance mutation writes an `otp_ledger` row with the resulting balance, so the ledger
 *    can always be reconciled against `otp_accounts.balance`.
 *  - The OTP itself is only stored as a SHA-256 hash; never logged, never returned by the API.
 */
export const OTP_CHANNELS = ['whatsapp', 'sms', 'email'] as const;
export type OtpChannel = (typeof OTP_CHANNELS)[number];

export const OTP_LIMITS = {
    minTopup: 10_000,
    maxTopup: 20_000_000,
    minOrderQty: 1,
    maxOrderQty: 1000,
    /** Smallest rupiah margin a sale may keep above the provider cost price. */
    minMargin: 50,
    /** OTP validity, in minutes. */
    otpTtlMinutes: 5,
    /** Credited automatically when a new account self-registers, so integration can be tried free. */
    signupBonus: 1_000,
} as const;

export class OtpError extends Error {
    constructor(message: string, readonly status: number, readonly code: string) {
        super(message);
    }
}

const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const num = (value: unknown, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const nowIso = () => new Date().toISOString();

function safeJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

function newOtpAccountId() {
    return `otp_${randomBytes(6).toString('hex')}`;
}
function newApiKey() {
    return `otpk_live_${randomBytes(24).toString('base64url')}`;
}
function newWebhookSecret() {
    return `otwhs_${randomBytes(18).toString('base64url')}`;
}
function newReference(prefix: string) {
    return `${prefix}_${Date.now().toString(36)}${randomBytes(6).toString('hex')}`;
}

/** 62… form, matching the bot's `toJid` (it accepts 0…/8…/62… equally). */
export function normalizePhone(value: unknown) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.startsWith('62')) return digits;
    if (digits.startsWith('0')) return `62${digits.slice(1)}`;
    if (digits.startsWith('8')) return `62${digits}`;
    return digits;
}

export function isValidPhone(value: unknown) {
    return /^62\d{8,13}$/.test(normalizePhone(value));
}

/** Six digits, no leading zero: 100000–999999, so a code always renders with its full width. */
export function generateOtp() {
    return String(randomInt(100_000, 1_000_000));
}

/**
 * Picks the unit price for `qty` deliveries: the deepest tier the quantity reaches, then the
 * account discount, floored so the sale always clears `minMargin` above cost.
 */
export function priceFor(service: { basePrice: unknown; costPrice?: unknown }, tiers: Array<{ minQty: unknown; unitPrice: unknown }>, qty: number, discountPercent = 0) {
    const quantity = Math.max(1, Math.round(num(qty, 1)));
    let unitPrice = Math.round(num(service.basePrice, 0));
    for (const tier of tiers) {
        if (quantity >= num(tier.minQty, 1)) unitPrice = Math.min(unitPrice, Math.round(num(tier.unitPrice, unitPrice)));
    }
    const discount = Math.max(0, Math.min(60, num(discountPercent, 0)));
    if (discount > 0) unitPrice = Math.round(unitPrice * (1 - discount / 100));
    const floor = Math.round(num(service.costPrice, 0)) + OTP_LIMITS.minMargin;
    if (floor > 0) unitPrice = Math.max(unitPrice, floor);
    return { qty: quantity, unitPrice, total: unitPrice * quantity };
}

export function accountView(row: any, withSecrets = false) {
    if (!row) return null;
    const out: Record<string, unknown> = {
        accountId: row.accountId,
        name: row.name,
        phone: row.phone || null,
        email: row.email || null,
        status: row.status,
        balance: num(row.balance, 0),
        currency: row.currency || 'IDR',
        discountPercent: num(row.discountPercent, 0),
        testMode: Boolean(row.testMode),
        webhookUrl: row.webhookUrl || null,
        webhookConfigured: Boolean(row.webhookSecret),
        totalSent: num(row.totalSent, 0),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
    if (withSecrets) {
        out.apiKeyLast4 = row.apiKeyLast4 || null;
        out.webhookSecret = row.webhookSecret || null;
    }
    return out;
}

export function serviceView(row: any, tiers: Array<{ minQty: unknown; unitPrice: unknown }> = [], discountPercent = 0) {
    if (!row) return null;
    const list = tiers
        .map((tier) => ({ minQty: num(tier.minQty, 1), unitPrice: num(tier.unitPrice, 0) }))
        .sort((a, b) => a.minQty - b.minQty);
    return {
        code: row.code,
        name: row.name,
        channel: row.channel || 'whatsapp',
        country: row.country || 'ID',
        description: row.description || null,
        status: row.status,
        senderName: row.senderName || null,
        basePrice: num(row.basePrice, 0),
        price: priceFor(row, list, 1, discountPercent).unitPrice,
        priceFrom: list.length ? Math.min(...list.map((tier) => tier.unitPrice)) : num(row.basePrice, 0),
        tiers: list.map((tier) => ({ ...tier, priceAfterDiscount: priceFor(row, list, tier.minQty, discountPercent).unitPrice })),
        updatedAt: row.updatedAt,
    };
}

export function orderView(row: any) {
    if (!row) return null;
    return {
        reference: row.reference,
        accountId: row.accountId,
        serviceCode: row.serviceCode,
        channel: row.channel || 'whatsapp',
        phone: row.phone,
        status: row.status,
        price: num(row.price, 0),
        attempts: num(row.attempts, 0),
        expiresAt: row.expiresAt || null,
        sentAt: row.sentAt || null,
        verifiedAt: row.verifiedAt || null,
        failedReason: row.failedReason || null,
        metadata: row.metadata ? safeJson(row.metadata) : null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}

export function topupView(row: any, opts: { withQris?: boolean } = {}) {
    if (!row) return null;
    const out: Record<string, unknown> = {
        reference: row.reference,
        accountId: row.accountId,
        amount: num(row.amount, 0),
        feeAmount: num(row.feeAmount, 0),
        totalAmount: num(row.totalAmount, 0),
        uniqueCode: num(row.uniqueCode, 0),
        status: row.status,
        channel: row.channel || 'qris',
        expiresAt: row.expiresAt || null,
        paidAt: row.paidAt || null,
        cancelledAt: row.cancelledAt || null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
    if (opts.withQris && row.qrisPayload && row.status === 'PENDING') out.qrisPayload = row.qrisPayload;
    return out;
}

function ledgerView(row: any) {
    if (!row) return null;
    return {
        type: row.type,
        direction: row.direction,
        amount: num(row.amount, 0),
        balanceAfter: num(row.balanceAfter, 0),
        reference: row.reference || null,
        description: row.description || null,
        actor: row.actor || null,
        metadata: row.metadata ? safeJson(row.metadata) : null,
        createdAt: row.createdAt,
    };
}

/** Rotating unique code for a top-up amount, so one bank/QRIS account can match many payers. */
async function reserveUniqueCode(db: Db, accountId: string) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
        const code = randomInt(1, 999);
        const taken = await db.get("SELECT 1 AS present FROM otp_topups WHERE uniqueCode = ? AND status = 'PENDING' AND accountId = ?", [code, accountId]);
        if (!taken) return code;
    }
    throw new OtpError('Gagal memesan kode unik, coba lagi', 503, 'code_pool_busy');
}

/** Writes a signed balance movement and returns the balance it produced. Caller must hold the tx. */
async function postLedger(tx: Db, entry: {
    accountId: string;
    type: string;
    direction: 'credit' | 'debit';
    amount: number;
    reference?: string | null;
    description?: string | null;
    actor?: string | null;
    metadata?: Record<string, unknown> | null;
}) {
    const amount = Math.abs(Math.round(num(entry.amount, 0)));
    if (!amount) throw new OtpError('Nominal ledger tidak boleh nol', 400, 'invalid_amount');
    const current = await tx.get('SELECT balance FROM otp_accounts WHERE accountId = ?', [entry.accountId]);
    if (!current) throw new OtpError('Akun OTP tidak ditemukan', 404, 'account_not_found');
    const balanceAfter = num(current.balance, 0) + (entry.direction === 'credit' ? amount : -amount);
    if (balanceAfter < 0) throw new OtpError('Saldo tidak mencukupi', 402, 'insufficient_balance');
    await tx.run('UPDATE otp_accounts SET balance = ?, updatedAt = ? WHERE accountId = ?', [balanceAfter, nowIso(), entry.accountId]);
    await tx.run(
        `INSERT INTO otp_ledger (id, accountId, type, direction, amount, balanceAfter, reference, description, actor, metadata, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [randomUUID(), entry.accountId, entry.type, entry.direction, amount, balanceAfter, entry.reference || null,
            entry.description || null, entry.actor || null, entry.metadata ? JSON.stringify(entry.metadata) : null, nowIso()],
    );
    return balanceAfter;
}

/** Sends an OTP message over the in-dyno WhatsApp bot. Throws with a readable reason on failure. */
async function deliverWhatsApp(phone: string, code: string, template?: string | null) {
    const text = (template || 'Kode OTP Anda: *{{otp}}*. Berlaku {{minutes}} menit. Jangan berikan kode ini kepada siapa pun.')
        .replace(/\{\{\s*otp\s*\}\}/g, code)
        .replace(/\{\{\s*minutes\s*\}\}/g, String(OTP_LIMITS.otpTtlMinutes));
    for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
            const response = await fetch(`${otpConfig.gatewayUrl}/api/send-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Internal-Secret': otpConfig.internalApiSecret },
                body: JSON.stringify({ phone, otp: code, text }),
                signal: AbortSignal.timeout(15_000),
            });
            if (response.ok) return;
            const body = await response.text().catch(() => '');
            const reason = (safeJson(body) as any)?.message || body || `HTTP ${response.status}`;
            if (attempt === 1) throw new OtpError(`Gagal mengirim OTP: ${reason}`, 502, 'delivery_failed');
        } catch (error) {
            if (error instanceof OtpError) throw error;
            if (attempt === 1) {
                throw new OtpError(`Gagal mengirim OTP: ${error instanceof Error ? error.message : 'koneksi ke layanan WhatsApp gagal'}`, 502, 'delivery_failed');
            }
        }
        await new Promise((resolve) => setTimeout(resolve, 1200));
    }
}

async function notifyAccountWebhook(account: any, payload: Record<string, unknown>) {
    if (!account?.webhookUrl) return;
    const body = JSON.stringify(payload);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (account.webhookSecret) headers['X-Otp-Signature'] = sha(`${account.webhookSecret}.${body}`);
    for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
            const response = await fetch(account.webhookUrl, { method: 'POST', headers, body, signal: AbortSignal.timeout(10_000) });
            if (response.ok) return;
        } catch {
            // retried below; the account can poll the order status meanwhile
        }
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
    console.error(`[otp] account webhook failed: ${account.accountId} ${account.webhookUrl}`);
}

export const otpService = {
    /**
     * Seeds the default catalog. Idempotent: only missing service codes are inserted, so owner edits
     * and tier changes are never overwritten on restart.
     */
    async ensureCatalog(db: Db = getDb()) {
        const now = nowIso();
        const catalog = [
            {
                code: 'wa-otp', name: 'WhatsApp OTP', channel: 'whatsapp', basePrice: 350, costPrice: 150,
                description: 'Kode OTP dikirim lewat WhatsApp resmi LeonXLab, sampai dalam hitungan detik.',
                tiers: [{ minQty: 1, unitPrice: 350 }, { minQty: 100, unitPrice: 300 }, { minQty: 1_000, unitPrice: 265 }, { minQty: 10_000, unitPrice: 235 }],
            },
            {
                code: 'web-otp', name: 'OTP Verifikasi Web', channel: 'whatsapp', basePrice: 300, costPrice: 150,
                description: 'OTP untuk verifikasi login dan transaksi pada aplikasi web Anda.',
                tiers: [{ minQty: 1, unitPrice: 300 }, { minQty: 500, unitPrice: 270 }, { minQty: 5_000, unitPrice: 240 }],
            },
            {
                code: 'wa-notif', name: 'Notifikasi WhatsApp', channel: 'whatsapp', basePrice: 275, costPrice: 120,
                description: 'Pesan transaksional (bukti bayar, pengingat, status pesanan) lewat WhatsApp.',
                tiers: [{ minQty: 1, unitPrice: 275 }, { minQty: 500, unitPrice: 240 }, { minQty: 5_000, unitPrice: 210 }],
            },
        ];
        let created = 0;
        for (let index = 0; index < catalog.length; index += 1) {
            const item = catalog[index];
            const existing = await db.get('SELECT code FROM otp_services WHERE code = ?', [item.code]);
            if (existing) continue;
            await db.run(
                `INSERT INTO otp_services (id, code, name, channel, country, description, basePrice, costPrice, currency, status, senderName, sortOrder, createdAt, updatedAt)
                 VALUES (?, ?, ?, ?, 'ID', ?, ?, ?, 'IDR', 'active', 'LeonXLab', ?, ?, ?)`,
                [randomUUID(), item.code, item.name, item.channel, item.description, item.basePrice, item.costPrice, index, now, now],
            );
            for (const tier of item.tiers) {
                await db.run('INSERT INTO otp_price_tiers (id, serviceCode, minQty, unitPrice, createdAt) VALUES (?, ?, ?, ?, ?)',
                    [randomUUID(), item.code, tier.minQty, tier.unitPrice, now]);
            }
            created += 1;
        }
        return created;
    },

    /** The platform's own account, used to test delivery and to hold the float. */
    async ensurePlatformAccount(db: Db = getDb()): Promise<any> {
        const existing = await db.get('SELECT * FROM otp_accounts WHERE accountId = ?', ['otp_leonxlab']);
        if (existing) return existing;
        const now = nowIso();
        await db.run(
            `INSERT INTO otp_accounts (id, accountId, name, phone, email, apiKey, apiKeyLast4, status, testMode, balance, currency,
             discountPercent, totalSent, createdAt, updatedAt)
             VALUES (?, 'otp_leonxlab', 'LeonXLab', ?, 'support@leonxlab.app', ?, ?, 'active', 0, ?, 'IDR', 0, 0, ?, ?)`,
            [randomUUID(), normalizePhone(otpConfig.ownerNumber), newApiKey(), 'plat', OTP_LIMITS.signupBonus, now, now],
        );
        await db.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [randomUUID(), 'system', 'OTP_PLATFORM_ACCOUNT_CREATED', 'otp_account', 'otp_leonxlab', now, '{}']);
        return db.get('SELECT * FROM otp_accounts WHERE accountId = ?', ['otp_leonxlab']);
    },

    /** Self-registration. One account per phone; re-registering returns the existing account. */
    async registerAccount(input: { name: string; phone: string; email?: string; userId?: string | null }) {
        const db = getDb();
        const name = String(input.name || '').trim();
        const phone = normalizePhone(input.phone);
        if (name.length < 2) throw new OtpError('Nama minimal 2 karakter', 400, 'invalid_name');
        if (!isValidPhone(phone)) throw new OtpError('Nomor WhatsApp tidak valid (format 62…)', 400, 'invalid_phone');
        const existing = await db.get('SELECT * FROM otp_accounts WHERE phone = ? LIMIT 1', [phone]);
        if (existing) return { account: existing, apiKey: null, alreadyRegistered: true };

        const accountId = newOtpAccountId();
        const apiKey = newApiKey();
        const now = nowIso();
        await db.tx(async (tx: Db) => {
            await tx.run(
                `INSERT INTO otp_accounts (id, accountId, userId, phone, name, email, apiKey, apiKeyLast4, status, testMode, balance,
                 currency, discountPercent, totalSent, createdAt, updatedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, 0, 'IDR', 0, 0, ?, ?)`,
                [randomUUID(), accountId, input.userId || null, phone, name, String(input.email || '').trim().toLowerCase() || null,
                    apiKey, apiKey.slice(-4), now, now],
            );
            await postLedger(tx, {
                accountId, type: 'BONUS', direction: 'credit', amount: OTP_LIMITS.signupBonus,
                description: 'Bonus saldo pendaftaran', actor: 'system',
            });
            await tx.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [randomUUID(), phone, 'OTP_ACCOUNT_REGISTERED', 'otp_account', accountId, now, JSON.stringify({ name })]);
        });
        return { account: await db.get('SELECT * FROM otp_accounts WHERE accountId = ?', [accountId]), apiKey, alreadyRegistered: false };
    },

    async accountByApiKey(apiKey: string | undefined) {
        if (!apiKey || typeof apiKey !== 'string' || !apiKey.startsWith('otpk_live_')) return null;
        return getDb().get('SELECT * FROM otp_accounts WHERE apiKey = ?', [apiKey]);
    },

    async accountByAccountId(accountId: string) {
        return getDb().get('SELECT * FROM otp_accounts WHERE accountId = ?', [accountId]);
    },

    async accountForUser(userId: string) {
        if (!userId) return null;
        return getDb().get('SELECT * FROM otp_accounts WHERE userId = ? OR phone = ? LIMIT 1', [userId, normalizePhone(userId)]);
    },

    async listAccounts() {
        return getDb().all('SELECT * FROM otp_accounts ORDER BY createdAt DESC');
    },

    async rotateApiKey(accountId: string) {
        const apiKey = newApiKey();
        const result = await getDb().run('UPDATE otp_accounts SET apiKey = ?, apiKeyLast4 = ?, updatedAt = ? WHERE accountId = ?',
            [apiKey, apiKey.slice(-4), nowIso(), accountId]);
        if (!result.changes) throw new OtpError('Akun OTP tidak ditemukan', 404, 'account_not_found');
        return apiKey;
    },

    async updateAccount(accountId: string, patch: {
        name?: string; email?: string | null; status?: string; discountPercent?: number; testMode?: boolean;
        webhookUrl?: string | null; rotateWebhookSecret?: boolean;
    }) {
        const db = getDb();
        const account = await db.get('SELECT * FROM otp_accounts WHERE accountId = ?', [accountId]);
        if (!account) throw new OtpError('Akun OTP tidak ditemukan', 404, 'account_not_found');
        const sets: string[] = ['updatedAt = ?'];
        const args: unknown[] = [nowIso()];
        if (patch.name !== undefined) {
            const name = String(patch.name).trim();
            if (name.length < 2) throw new OtpError('Nama minimal 2 karakter', 400, 'invalid_name');
            sets.push('name = ?'); args.push(name);
        }
        if (patch.email !== undefined) {
            sets.push('email = ?');
            args.push(String(patch.email || '').trim().toLowerCase() || null);
        }
        if (patch.status !== undefined) {
            if (patch.status !== 'active' && patch.status !== 'suspended') throw new OtpError('Status tidak valid', 400, 'invalid_status');
            sets.push('status = ?'); args.push(patch.status);
        }
        if (patch.discountPercent !== undefined) {
            const percent = num(patch.discountPercent, -1);
            if (percent < 0 || percent > 60) throw new OtpError('Diskon harus antara 0 dan 60 persen', 400, 'invalid_discount');
            sets.push('discountPercent = ?'); args.push(percent);
        }
        if (patch.testMode !== undefined) { sets.push('testMode = ?'); args.push(patch.testMode ? 1 : 0); }
        if (patch.webhookUrl !== undefined) {
            const url = String(patch.webhookUrl || '').trim();
            if (url && !/^https?:\/\//.test(url)) throw new OtpError('URL webhook harus diawali http(s)://', 400, 'invalid_webhook_url');
            sets.push('webhookUrl = ?'); args.push(url || null);
        }
        if (patch.rotateWebhookSecret) { sets.push('webhookSecret = ?'); args.push(newWebhookSecret()); }
        args.push(accountId);
        await db.run(`UPDATE otp_accounts SET ${sets.join(', ')} WHERE accountId = ?`, args as any[]);
        return db.get('SELECT * FROM otp_accounts WHERE accountId = ?', [accountId]);
    },

    async listServices(onlyActive = true, discountPercent = 0) {
        const db = getDb();
        const rows = onlyActive
            ? await db.all("SELECT * FROM otp_services WHERE status = 'active' ORDER BY sortOrder ASC, name ASC")
            : await db.all('SELECT * FROM otp_services ORDER BY sortOrder ASC, name ASC');
        const tiers = await db.all('SELECT * FROM otp_price_tiers ORDER BY minQty ASC');
        return rows.map((row: any) => serviceView(row, tiers.filter((tier: any) => tier.serviceCode === row.code), discountPercent));
    },

    async updateService(code: string, patch: { name?: string; description?: string | null; basePrice?: number; costPrice?: number; status?: string; senderName?: string | null; template?: string | null; tiers?: Array<{ minQty: number; unitPrice: number }> }) {
        const db = getDb();
        const row = await db.get('SELECT * FROM otp_services WHERE code = ?', [code]);
        if (!row) throw new OtpError('Layanan tidak ditemukan', 404, 'service_not_found');
        const sets: string[] = ['updatedAt = ?'];
        const args: unknown[] = [nowIso()];
        if (patch.name !== undefined) {
            const name = String(patch.name).trim();
            if (name.length < 2) throw new OtpError('Nama layanan minimal 2 karakter', 400, 'invalid_name');
            sets.push('name = ?'); args.push(name);
        }
        if (patch.description !== undefined) {
            sets.push('description = ?');
            args.push(String(patch.description || '').trim() || null);
        }
        if (patch.basePrice !== undefined) {
            const price = Math.round(num(patch.basePrice, -1));
            if (price < 1) throw new OtpError('Harga dasar minimal Rp1', 400, 'invalid_price');
            sets.push('basePrice = ?'); args.push(price);
        }
        if (patch.costPrice !== undefined) {
            const cost = Math.round(num(patch.costPrice, -1));
            if (cost < 0) throw new OtpError('Harga modal tidak boleh negatif', 400, 'invalid_cost');
            sets.push('costPrice = ?'); args.push(cost);
        }
        if (patch.status !== undefined) {
            if (patch.status !== 'active' && patch.status !== 'inactive') throw new OtpError('Status layanan tidak valid', 400, 'invalid_status');
            sets.push('status = ?'); args.push(patch.status);
        }
        if (patch.senderName !== undefined) {
            sets.push('senderName = ?');
            args.push(String(patch.senderName || '').trim() || null);
        }
        if (patch.template !== undefined) {
            const template = String(patch.template || '').trim();
            if (template && !template.includes('{{otp}}')) throw new OtpError('Template wajib memuat {{otp}}', 400, 'invalid_template');
            sets.push('template = ?'); args.push(template || null);
        }
        args.push(code);
        await db.run(`UPDATE otp_services SET ${sets.join(', ')} WHERE code = ?`, args as any[]);

        if (patch.tiers !== undefined) {
            const tiers = patch.tiers
                .map((tier) => ({ minQty: Math.max(1, Math.round(num(tier.minQty, 1))), unitPrice: Math.round(num(tier.unitPrice, 0)) }))
                .filter((tier) => tier.unitPrice > 0)
                .sort((a, b) => a.minQty - b.minQty);
            if (!tiers.length) throw new OtpError('Minimal satu tier harga', 400, 'invalid_tiers');
            for (let i = 1; i < tiers.length; i += 1) {
                // Volume pricing: a deeper tier must never cost more per unit than the one before it.
                if (tiers[i].unitPrice > tiers[i - 1].unitPrice) {
                    throw new OtpError(`Harga tier ${tiers[i].minQty}+ tidak boleh lebih mahal dari tier sebelumnya`, 400, 'invalid_tiers');
                }
            }
            await db.tx(async (tx: Db) => {
                await tx.run('DELETE FROM otp_price_tiers WHERE serviceCode = ?', [code]);
                const now = nowIso();
                for (const tier of tiers) {
                    await tx.run('INSERT INTO otp_price_tiers (id, serviceCode, minQty, unitPrice, createdAt) VALUES (?, ?, ?, ?, ?)',
                        [randomUUID(), code, tier.minQty, tier.unitPrice, now]);
                }
            });
        }
        return serviceView(await db.get('SELECT * FROM otp_services WHERE code = ?', [code]),
            await db.all('SELECT * FROM otp_price_tiers WHERE serviceCode = ? ORDER BY minQty ASC', [code]));
    },

    /**
     * Creates a top-up and its dynamic QRIS. The customer pays `totalAmount` (amount + unique code);
     * the fee is what the payment channel costs, so the account is credited the full `amount`.
     */
    async createTopup(account: any, input: { amount: number; channel?: string }) {
        const db = getDb();
        if (account.status !== 'active') throw new OtpError('Akun sedang dinonaktifkan', 403, 'account_suspended');
        const amount = Math.round(num(input.amount, 0));
        if (amount < OTP_LIMITS.minTopup) throw new OtpError(`Minimal top-up Rp${OTP_LIMITS.minTopup.toLocaleString('id-ID')}`, 400, 'amount_too_small');
        if (amount > OTP_LIMITS.maxTopup) throw new OtpError(`Maksimal top-up Rp${OTP_LIMITS.maxTopup.toLocaleString('id-ID')}`, 400, 'amount_too_large');
        const uniqueCode = await reserveUniqueCode(db, account.accountId);
        const totalAmount = amount + uniqueCode;
        let qrisPayload: string;
        try {
            qrisPayload = makeDynamicQris(totalAmount, otpConfig.qrisString);
        } catch (error) {
            throw new OtpError(`QRIS belum tersedia: ${error instanceof Error ? error.message : 'payload tidak valid'}`, 503, 'qris_unavailable');
        }
        const reference = newReference('otpt');
        const now = nowIso();
        const expiresAt = new Date(Date.now() + 60 * 60_000).toISOString();
        await db.run(
            `INSERT INTO otp_topups (id, reference, accountId, amount, feeAmount, totalAmount, uniqueCode, qrisPayload, status, channel,
             createdAt, updatedAt, expiresAt) VALUES (?, ?, ?, ?, 0, ?, ?, ?, 'PENDING', 'qris', ?, ?, ?)`,
            [randomUUID(), reference, account.accountId, amount, totalAmount, uniqueCode, qrisPayload, now, now, expiresAt],
        );
        return db.get('SELECT * FROM otp_topups WHERE reference = ?', [reference]);
    },

    async topupForAccount(account: any, reference: string) {
        return getDb().get('SELECT * FROM otp_topups WHERE accountId = ? AND reference = ?', [account.accountId, reference]);
    },

    async listTopups(account: any, limit = 50) {
        return getDb().all('SELECT * FROM otp_topups WHERE accountId = ? ORDER BY createdAt DESC LIMIT ?',
            [account.accountId, Math.min(200, Math.max(1, num(limit, 50)))]);
    },

    async listPendingTopups() {
        return getDb().all("SELECT * FROM otp_topups WHERE status = 'PENDING' ORDER BY createdAt ASC LIMIT 200");
    },

    /** Owner (or the payment webhook) confirms a top-up: credit the account and close the row. */
    async confirmTopup(reference: string, actor: string, opts: { amountPaid?: number } = {}) {
        const db = getDb();
        const row = await db.get('SELECT * FROM otp_topups WHERE reference = ?', [reference]);
        if (!row) throw new OtpError('Top-up tidak ditemukan', 404, 'topup_not_found');
        if (row.status !== 'PENDING') throw new OtpError('Top-up sudah diproses', 409, 'topup_not_pending');
        const now = nowIso();
        let balanceAfter = 0;
        await db.tx(async (tx: Db) => {
            const stillPending = await tx.get("SELECT id FROM otp_topups WHERE id = ? AND status = 'PENDING'", [row.id]);
            if (!stillPending) throw new OtpError('Top-up sudah diproses', 409, 'topup_not_pending');
            await tx.run("UPDATE otp_topups SET status = 'PAID', paidAt = ?, updatedAt = ?, confirmedBy = ? WHERE id = ?",
                [now, now, actor, row.id]);
            balanceAfter = await postLedger(tx, {
                accountId: row.accountId, type: 'TOPUP', direction: 'credit', amount: num(row.amount),
                reference, description: `Top-up saldo ${reference}`, actor,
                metadata: { amountPaid: num(opts.amountPaid, num(row.totalAmount)), uniqueCode: num(row.uniqueCode) },
            });
            await tx.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [randomUUID(), actor, 'OTP_TOPUP_PAID', 'otp_topup', reference, now, JSON.stringify({ amount: num(row.amount), balanceAfter })]);
        });
        const account = await db.get('SELECT * FROM otp_accounts WHERE accountId = ?', [row.accountId]);
        void notifyAccountWebhook(account, { event: 'topup.paid', reference, amount: num(row.amount), balance: balanceAfter, paidAt: now });
        return { topup: await db.get('SELECT * FROM otp_topups WHERE reference = ?', [reference]), balanceAfter };
    },

    async cancelTopup(reference: string, actor: string) {
        const db = getDb();
        const row = await db.get('SELECT * FROM otp_topups WHERE reference = ?', [reference]);
        if (!row) throw new OtpError('Top-up tidak ditemukan', 404, 'topup_not_found');
        if (row.status !== 'PENDING') throw new OtpError('Top-up sudah diproses', 409, 'topup_not_pending');
        const now = nowIso();
        await db.run("UPDATE otp_topups SET status = 'CANCELLED', cancelledAt = ?, updatedAt = ? WHERE id = ? AND status = 'PENDING'", [now, now, row.id]);
        await db.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [randomUUID(), actor, 'OTP_TOPUP_CANCELLED', 'otp_topup', reference, now, '{}']);
        return db.get('SELECT * FROM otp_topups WHERE reference = ?', [reference]);
    },

    /** Owner-side balance adjustment outside any top-up (correction, promo, refund). */
    async adjustBalance(accountId: string, input: { amount: number; direction: 'credit' | 'debit'; reason?: string }, actor: string) {
        const db = getDb();
        const amount = Math.round(num(input.amount, 0));
        if (amount <= 0) throw new OtpError('Nominal penyesuaian harus lebih dari 0', 400, 'invalid_amount');
        let balanceAfter = 0;
        await db.tx(async (tx: Db) => {
            balanceAfter = await postLedger(tx, {
                accountId, type: 'ADJUSTMENT', direction: input.direction, amount,
                description: String(input.reason || '').trim() || `Penyesuaian saldo oleh ${actor}`,
                actor, reference: null,
            });
            await tx.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [randomUUID(), actor, 'OTP_BALANCE_ADJUSTED', 'otp_account', accountId, nowIso(),
                    JSON.stringify({ amount, direction: input.direction, balanceAfter, reason: input.reason || null })]);
        });
        return { account: await db.get('SELECT * FROM otp_accounts WHERE accountId = ?', [accountId]), balanceAfter };
    },

    /** The account's price for a service + quantity, without creating anything. */
    async quote(account: any, serviceCode: string, qty = 1) {
        const db = getDb();
        const service = await db.get("SELECT * FROM otp_services WHERE code = ? AND status = 'active'", [serviceCode]);
        if (!service) throw new OtpError('Layanan OTP tidak ditemukan', 404, 'service_not_found');
        const tiers = await db.all('SELECT * FROM otp_price_tiers WHERE serviceCode = ? ORDER BY minQty ASC', [serviceCode]);
        return { service, ...priceFor(service, tiers, qty, num(account?.discountPercent, 0)) };
    },

    /**
     * Issues an OTP: prices it, debits the balance, generates the code and delivers it. The debit and
     * the order row are committed together, so a delivery failure is refunded rather than leaked.
     */
    async sendOtp(account: any, input: { serviceCode: string; phone: string; qty?: number; metadata?: Record<string, unknown> }) {
        const db = getDb();
        if (account.status !== 'active') throw new OtpError('Akun sedang dinonaktifkan', 403, 'account_suspended');
        const phone = normalizePhone(input.phone);
        if (!isValidPhone(phone)) throw new OtpError('Nomor tujuan tidak valid (format 62…)', 400, 'invalid_phone');
        const qty = Math.round(num(input.qty, 1));
        if (qty < OTP_LIMITS.minOrderQty || qty > OTP_LIMITS.maxOrderQty) {
            throw new OtpError(`Jumlah per permintaan antara ${OTP_LIMITS.minOrderQty} dan ${OTP_LIMITS.maxOrderQty}`, 400, 'invalid_qty');
        }
        const { service, unitPrice, total } = await this.quote(account, String(input.serviceCode || '').trim(), qty);
        if (service.channel !== 'whatsapp') throw new OtpError(`Channel ${service.channel} belum diaktifkan`, 409, 'channel_unavailable');

        const code = generateOtp();
        const reference = newReference('otpo');
        const now = nowIso();
        const expiresAt = new Date(Date.now() + OTP_LIMITS.otpTtlMinutes * 60_000).toISOString();
        let balanceAfter = 0;
        await db.tx(async (tx: Db) => {
            balanceAfter = await postLedger(tx, {
                accountId: account.accountId, type: 'OTP_SENT', direction: 'debit', amount: total,
                reference, description: `${service.name} → ${phone}`, actor: account.accountId,
                metadata: { serviceCode: service.code, qty, unitPrice, phone, testMode: Boolean(account.testMode) },
            });
            await tx.run(
                `INSERT INTO otp_orders (id, reference, accountId, serviceCode, channel, phone, otpHash, status, price, provider,
                 attempts, expiresAt, metadata, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, 'baileys', 0, ?, ?, ?, ?)`,
                [randomUUID(), reference, account.accountId, service.code, service.channel, phone, sha(code), total,
                    expiresAt, input.metadata ? JSON.stringify(input.metadata) : null, now, now],
            );
        });

        try {
            await deliverWhatsApp(phone, code, service.template);
        } catch (error) {
            // Delivery never happened, so the hold is released in full and the order closes as FAILED.
            const failedAt = nowIso();
            await db.tx(async (tx: Db) => {
                await postLedger(tx, {
                    accountId: account.accountId, type: 'OTP_REFUND', direction: 'credit', amount: total,
                    reference, description: `Refund gagal kirim ${reference}`, actor: 'system',
                });
                await tx.run("UPDATE otp_orders SET status = 'FAILED', failedReason = ?, updatedAt = ? WHERE reference = ?",
                    [error instanceof Error ? error.message : String(error), failedAt, reference]);
            });
            throw error;
        }

        const sentAt = nowIso();
        await db.run("UPDATE otp_orders SET status = 'SENT', sentAt = ?, attempts = 1, updatedAt = ? WHERE reference = ?", [sentAt, sentAt, reference]);
        await db.run('UPDATE otp_accounts SET totalSent = totalSent + 1, updatedAt = ? WHERE accountId = ?', [sentAt, account.accountId]);
        const order = await db.get('SELECT * FROM otp_orders WHERE reference = ?', [reference]);
        void notifyAccountWebhook(account, {
            event: 'otp.sent', reference, phone, serviceCode: service.code, status: 'SENT', price: total, balance: balanceAfter, sentAt,
        });
        return { order, balanceAfter, service, unitPrice, total };
    },

    async orderForAccount(account: any, reference: string) {
        return getDb().get('SELECT * FROM otp_orders WHERE accountId = ? AND reference = ?', [account.accountId, reference]);
    },

    async listOrders(account: any, limit = 50, offset = 0) {
        return getDb().all('SELECT * FROM otp_orders WHERE accountId = ? ORDER BY createdAt DESC LIMIT ? OFFSET ?',
            [account.accountId, Math.min(200, Math.max(1, num(limit, 50))), Math.max(0, num(offset, 0))]);
    },

    /** Verifies a code the customer typed. Marks the order VERIFIED once, so it cannot be replayed. */
    async verifyOtp(account: any, reference: string, code: string) {
        const db = getDb();
        const order = await db.get('SELECT * FROM otp_orders WHERE accountId = ? AND reference = ?', [account.accountId, reference]);
        if (!order) throw new OtpError('Order OTP tidak ditemukan', 404, 'order_not_found');
        if (order.status === 'VERIFIED') return { verified: true, alreadyVerified: true, order };
        if (order.status !== 'SENT') throw new OtpError(`Order berstatus ${order.status}, tidak bisa diverifikasi`, 409, 'order_not_verifiable');
        if (order.expiresAt && new Date(order.expiresAt).getTime() < Date.now()) {
            await db.run("UPDATE otp_orders SET status = 'EXPIRED', updatedAt = ? WHERE id = ?", [nowIso(), order.id]);
            throw new OtpError('Kode OTP sudah kedaluwarsa', 410, 'otp_expired');
        }
        const given = sha(String(code || '').trim());
        const expected = String(order.otpHash || '');
        const match = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
        const at = nowIso();
        // Attempts are capped so a leaked reference cannot be brute-forced.
        await db.run('UPDATE otp_orders SET attempts = attempts + 1, updatedAt = ? WHERE id = ?', [at, order.id]);
        if (!match) {
            const attempts = num(order.attempts, 0) + 1;
            if (attempts >= 5) {
                await db.run("UPDATE otp_orders SET status = 'FAILED', failedReason = 'Terlalu banyak percobaan verifikasi', updatedAt = ? WHERE id = ?", [at, order.id]);
            }
            return { verified: false, alreadyVerified: false, order: await db.get('SELECT * FROM otp_orders WHERE reference = ?', [reference]) };
        }
        await db.run("UPDATE otp_orders SET status = 'VERIFIED', verifiedAt = ?, updatedAt = ? WHERE id = ? AND status = 'SENT'", [at, at, order.id]);
        return { verified: true, alreadyVerified: false, order: await db.get('SELECT * FROM otp_orders WHERE reference = ?', [reference]) };
    },

    async listLedger(account: any, limit = 50) {
        const rows = await getDb().all('SELECT * FROM otp_ledger WHERE accountId = ? ORDER BY createdAt DESC LIMIT ?',
            [account.accountId, Math.min(200, Math.max(1, num(limit, 50)))]);
        return rows.map(ledgerView);
    },

    /** Admin picture: balances, order volume, revenue and margin over the last 30 days. */
    async overview() {
        const db = getDb();
        await this.ensureCatalog(db);
        const accounts = await db.all('SELECT * FROM otp_accounts ORDER BY createdAt DESC');
        const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const totals = await db.get(
            `SELECT COUNT(*) AS orders, COALESCE(SUM(price), 0) AS revenue,
                    COALESCE(SUM(CASE WHEN status = 'SENT' OR status = 'VERIFIED' THEN 1 ELSE 0 END), 0) AS delivered,
                    COALESCE(SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END), 0) AS failed
             FROM otp_orders WHERE createdAt >= ?`, [since]) || {};
        const topups = await db.get(
            "SELECT COALESCE(SUM(amount), 0) AS total FROM otp_topups WHERE status = 'PAID' AND createdAt >= ?", [since]) || {};
        const services = await this.listServices(false);
        const costs = await db.all('SELECT code, costPrice FROM otp_services');
        // Margin = revenue minus provider cost per delivered code, using each service's modal price.
        const grossMargin = await db.get(
            `SELECT COALESCE(SUM(o.price - COALESCE(s.costPrice, 0)), 0) AS margin
             FROM otp_orders o LEFT JOIN otp_services s ON s.code = o.serviceCode
             WHERE o.createdAt >= ? AND o.status IN ('SENT', 'VERIFIED')`, [since]) || {};
        return {
            accounts: accounts.map((row: any) => accountView(row)),
            services,
            pendingTopups: await this.listPendingTopups(),
            stats: {
                windowDays: 30,
                orders: num(totals.orders),
                delivered: num(totals.delivered),
                failed: num(totals.failed),
                revenue: num(totals.revenue),
                margin: num(grossMargin.margin),
                topups: num(topups.total),
                outstandingBalance: accounts.reduce((sum: number, row: any) => sum + num(row.balance), 0),
                costPricesConfigured: costs.filter((row: any) => num(row.costPrice) > 0).length,
            },
        };
    },
};
