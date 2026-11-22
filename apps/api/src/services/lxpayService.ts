import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { getDb, type Db } from '@database/connection';
import { config } from '../config.js';
import { makeDynamicQris, qrDataUrl } from './qrService.js';
import { gatewayCreate, isGatewayProvider } from './lxpayGateway.js';

/**
 * LxPay — LeonXLab's own payment gateway.
 *
 * Platforms (merchants) register, receive an API key and settle through LxPay. Money model:
 *  - Every transaction carries a 1% platform tax (merchant.feePercent). The merchant picks who
 *    bears it: 'customer' marks the customer-facing amount up in whole rupiah; 'platform' deducts
 *    it from what the merchant receives.
 *  - A rotating unique code (4 digits, 3 once the platform float passes Rp90k) is appended to the
 *    customer-facing amount so one shared bank account can match payments to the transaction.
 *  - Withdrawals cost a flat Rp1.000 on top of the 1% tax.
 *  - QRIS comes from the merchant's own static QRIS payload, or LxPay's own when they have none.
 *  - Settlement: the owner pastes bank/QRIS mutation lines (one per line); each line is matched
 *    FIFO against still-PENDING transactions of exactly that amount created within 24h before.
 */
export const LXPAY_PROVIDERS = ['qrisstatik', 'midtrans', 'duitku', 'xendit', 'doku', 'ipaymu', 'faspay', 'fasypay'] as const;
export type LxpayProvider = (typeof LXPAY_PROVIDERS)[number];

export const LXPAY_LIMITS = { min: 500, max: 10_000_000, withdrawMin: 10_000, withdrawFee: 1_000 } as const;

export class LxpayError extends Error {
    constructor(message: string, readonly status: number, readonly code: string) {
        super(message);
    }
}

const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const SETTLE_BACK_WINDOW_MS = 24 * 60 * 60 * 1000;

function newXpMerchantId() {
    return `xp_${randomBytes(6).toString('hex')}`;
}
function newApiKey() {
    return `xpk_live_${randomBytes(24).toString('base64url')}`;
}
function newWebhookSecret() {
    return `xwhs_${randomBytes(18).toString('base64url')}`;
}
function newReference(prefix: string) {
    return `${prefix}_${Date.now().toString(36)}${randomBytes(8).toString('hex')}`;
}

const num = (value: unknown, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

/** Unique-code width: 4 digits normally; 3 once the platform float is large enough that most 4-digit codes are taken. */
export function uniqueCodeWidth(platformBalance: number) {
    return platformBalance >= 90_000 ? 3 : 4;
}

/** Amount the customer pays vs what the merchant receives, given who bears the 1% tax. */
export function computeFees(amount: number, feeMode: string, feePercent: number) {
    const percent = Math.max(0, Math.min(10, num(feePercent, 1)));
    if (feeMode === 'platform') {
        const feeAmount = Math.round((amount * percent) / 100);
        return { gross: amount, feeAmount, credit: amount - feeAmount };
    }
    const gross = Math.ceil(amount * (1 + percent / 100));
    return { gross, feeAmount: gross - amount, credit: amount };
}

export function providerConfigured(provider: string) {
    if (provider === 'qrisstatik') return Boolean(config.qrisString);
    return Boolean((config.lxpayProviders as Record<string, string | undefined>)?.[provider]);
}

function normalizePhone(value: unknown) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.startsWith('62')) return digits;
    if (digits.startsWith('0')) return `62${digits.slice(1)}`;
    if (digits.startsWith('8')) return `62${digits}`;
    return digits;
}

function safeJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

export function merchantView(row: any, withSecrets = false) {
    if (!row) return null;
    const out: Record<string, unknown> = {
        merchantId: row.merchantId,
        name: row.name,
        businessName: row.businessName || null,
        waNumber: row.waNumber || null,
        status: row.status,
        feeMode: row.feeMode,
        feePercent: num(row.feePercent, 1),
        withdrawFee: num(row.withdrawFeeFlats, LXPAY_LIMITS.withdrawFee),
        balance: num(row.balance, 0),
        uniqueCodeEnabled: Boolean(row.uniqueCodeEnabled),
        provider: row.provider || 'qrisstatik',
        providerReady: providerConfigured(row.provider || 'qrisstatik'),
        qrisConfigured: Boolean(row.qrisPayload || config.qrisString),
        qrisPayload: row.qrisPayload || null,
        ownQris: Boolean(row.qrisPayload),
        apiWebhookUrl: row.apiWebhookUrl || null,
        apiWebhookSecretConfigured: Boolean(row.apiWebhookSecret),
        isPlatform: Boolean(row.isPlatform),
        holdsStore: Boolean(row.isLxpayStore),
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
    if (withSecrets) {
        out.apiKeyLast4 = row.apiKeyLast4 || null;
        out.apiWebhookSecret = row.apiWebhookSecret || null;
    }
    return out;
}

export function transactionView(row: any, opts: { withQrisPayload?: boolean; withQrisImage?: boolean } = {}) {
    // Hosted-checkout providers return a payment URL instead of (or next to) a QRIS payload;
    // surface it from the metadata so API consumers can redirect the customer.
    let paymentUrl: string | null = null;
    try { paymentUrl = JSON.parse(row.metadata || '{}')?.paymentUrl || null; } catch { paymentUrl = null; }
    if (!row) return null;
    const view: Record<string, unknown> = {
        reference: row.reference,
        merchantId: row.merchantId,
        status: row.status,
        amount: num(row.amount),
        uniqueCode: num(row.uniqueCode),
        amountWithCode: num(row.amountWithCode),
        feeAmount: num(row.feeAmount),
        netAmount: num(row.netAmount),
        payerPaid: row.payerPaid === null || row.payerPaid === undefined ? null : num(row.payerPaid),
        channel: row.channel || 'qris',
        paymentUrl,
        metadata: row.metadata ? safeJson(row.metadata) : null,
        expiresAt: row.expiresAt || null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        paidAt: row.paidAt || null,
        completedAt: row.completedAt || null,
        cancelledAt: row.cancelledAt || null,
    };
    if (opts.withQrisPayload && row.qrisPayload) view.qrisPayload = row.qrisPayload;
    if (opts.withQrisImage) {
        try {
            view.qrImage = qrDataUrl(row.qrisPayload || config.qrisString || '');
        } catch {
            view.qrImage = null;
        }
    }
    return view;
}

function withdrawalView(row: any) {
    if (!row) return null;
    return {
        reference: row.reference,
        merchantId: row.merchantId,
        status: row.status,
        amount: num(row.amount),
        feeAmount: num(row.feeAmount),
        netAmount: num(row.netAmount),
        bankCode: row.bankCode,
        accountIdentifier: row.accountIdentifier,
        accountName: row.accountName || null,
        createdAt: row.createdAt,
        processedAt: row.processedAt || null,
        completedAt: row.completedAt || null,
        cancelledAt: row.cancelledAt || null,
    };
}

/** Picks an unused unique code and reserves it; codes are never reused while their transaction is live. */
async function reserveUniqueCode(db: Db, merchantId: string, width: number) {
    const max = 10 ** width - 1;
    for (let attempt = 0; attempt < 40; attempt += 1) {
        const code = randomInt(1, max);
        try {
            await db.run('INSERT INTO lxpay_unique_codes (code, merchantId, claimedAt) VALUES (?, ?, ?)', [code, merchantId, new Date().toISOString()]);
            return code;
        } catch {
            // Unique-PK collision — try another code.
        }
    }
    throw new LxpayError('Gagal memesan kode unik, coba lagi', 503, 'code_pool_busy');
}

export const lxpayService = {
    /** Settles a transaction from a verified direct-gateway webhook (see lxpayGateway.ts). */
    async settleGatewayPaid(reference: string, paid: { amount: number; providerRef?: string | null; channel?: string }, actor: string) {
        return settleGatewayPayment(getDb(), reference, paid, actor);
    },

    /** The LxPay store itself: one reserved merchant holding the platform's own QRIS and float. */
    async ensurePlatformMerchant(db: Db = getDb()): Promise<any> {
        const existing = await db.get('SELECT * FROM lxpay_merchants WHERE isPlatform = 1 AND isLxpayStore = 1 LIMIT 1')
            || await db.get('SELECT * FROM lxpay_merchants WHERE merchantId = ?', ['xp_leonxlab']);
        if (existing) return existing;
        const now = new Date().toISOString();
        const apiKey = newApiKey();
        await db.run(
            `INSERT INTO lxpay_merchants (id, merchantId, name, businessName, waNumber, apiKey, apiKeyLast4, status, feeMode, feePercent,
             withdrawFeeFlats, balance, excluded, isPlatform, isLxpayStore, uniqueCodeEnabled, qrisPayload, provider, createdAt, updatedAt)
             VALUES (?, 'xp_leonxlab', 'LeonXLab', 'LeonXLab', ?, ?, ?, 'active', 'customer', 1, ?, 0, 0, 1, 1, 1, ?, 'qrisstatik', ?, ?)`,
            [randomUUID(), normalizePhone(config.ownerNumber), apiKey, apiKey.slice(-4), LXPAY_LIMITS.withdrawFee, config.qrisString || null, now, now],
        );
        const created = await db.get('SELECT * FROM lxpay_merchants WHERE merchantId = ?', ['xp_leonxlab']);
        await db.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [randomUUID(), 'system', 'LXPAY_PLATFORM_CREATED', 'lxpay_merchant', 'xp_leonxlab', now, '{}']);
        return created;
    },

    /** Merchant self-registration: one merchant per WhatsApp number; re-registering returns the existing one. */
    async registerMerchant(input: { name: string; businessName?: string; waNumber: string; userId?: string | null; feeMode?: 'customer' | 'platform'; feePercent?: number; isStore?: boolean }) {
        const db = getDb();
        const name = String(input.name || '').trim();
        const waNumber = normalizePhone(input.waNumber);
        if (name.length < 2) throw new LxpayError('Nama merchant minimal 2 karakter', 400, 'invalid_name');
        if (!/^62\d{8,13}$/.test(waNumber)) throw new LxpayError('Nomor WhatsApp tidak valid (format 62…)', 400, 'invalid_wa_number');
        const existing = await db.get('SELECT * FROM lxpay_merchants WHERE waNumber = ? LIMIT 1', [waNumber]);
        if (existing) return { merchant: existing, apiKey: null, alreadyRegistered: true };
        const now = new Date().toISOString();
        const merchantId = newXpMerchantId();
        const apiKey = newApiKey();
        const feeMode = input.feeMode === 'platform' ? 'platform' : 'customer';
        const feePercent = Math.max(0, Math.min(10, Number.isFinite(input.feePercent) ? Number(input.feePercent) : 1));
        await db.run(
            `INSERT INTO lxpay_merchants (id, merchantId, userId, name, businessName, waNumber, apiKey, apiKeyLast4, status, feeMode, feePercent,
             withdrawFeeFlats, balance, excluded, isPlatform, isLxpayStore, uniqueCodeEnabled, qrisPayload, provider, createdAt, updatedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, 0, 0, 0, ?, 1, NULL, 'qrisstatik', ?, ?)`,
            [randomUUID(), merchantId, input.userId || null, name, input.businessName?.trim() || null, waNumber, apiKey, apiKey.slice(-4),
                feeMode, feePercent, LXPAY_LIMITS.withdrawFee, input.isStore ? 1 : 0, now, now],
        );
        const merchant = await db.get('SELECT * FROM lxpay_merchants WHERE merchantId = ?', [merchantId]);
        await db.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [randomUUID(), waNumber, 'LXPAY_MERCHANT_REGISTERED', 'lxpay_merchant', merchantId, now, JSON.stringify({ name, feeMode })]);
        return { merchant, apiKey, alreadyRegistered: false };
    },

    async merchantByApiKey(apiKey: string | undefined) {
        if (!apiKey || typeof apiKey !== 'string' || !apiKey.startsWith('xpk_live_')) return null;
        return getDb().get('SELECT * FROM lxpay_merchants WHERE apiKey = ?', [apiKey]);
    },

    async merchantByMerchantId(merchantId: string) {
        return getDb().get('SELECT * FROM lxpay_merchants WHERE merchantId = ?', [merchantId]);
    },

    async listMerchants() {
        return getDb().all('SELECT * FROM lxpay_merchants ORDER BY createdAt DESC');
    },

    async updateMerchant(merchantId: string, patch: {
        feeMode?: string; feePercent?: number; uniqueCodeEnabled?: boolean; qrisPayload?: string | null; provider?: string;
        status?: string; excluded?: boolean; apiWebhookUrl?: string | null; rotateWebhookSecret?: boolean;
    }) {
        const db = getDb();
        const merchant = await db.get('SELECT * FROM lxpay_merchants WHERE merchantId = ?', [merchantId]);
        if (!merchant) throw new LxpayError('Merchant tidak ditemukan', 404, 'merchant_not_found');
        const sets: string[] = ['updatedAt = ?'];
        const args: unknown[] = [new Date().toISOString()];
        if (patch.feeMode !== undefined) {
            if (patch.feeMode !== 'customer' && patch.feeMode !== 'platform') throw new LxpayError('feeMode harus customer atau platform', 400, 'invalid_fee_mode');
            sets.push('feeMode = ?'); args.push(patch.feeMode);
        }
        if (patch.feePercent !== undefined) {
            const percent = num(patch.feePercent, -1);
            if (percent < 0 || percent > 10) throw new LxpayError('Pajak harus antara 0 dan 10 persen', 400, 'invalid_fee_percent');
            sets.push('feePercent = ?'); args.push(percent);
        }
        if (patch.uniqueCodeEnabled !== undefined) { sets.push('uniqueCodeEnabled = ?'); args.push(patch.uniqueCodeEnabled ? 1 : 0); }
        if (patch.qrisPayload !== undefined) {
            const payload = String(patch.qrisPayload || '').trim();
            if (payload && !/^\d{10,}[A-Za-z0-9/+\-=\s]*$/.test(payload)) throw new LxpayError('QRIS payload tidak valid', 400, 'invalid_qris');
            sets.push('qrisPayload = ?'); args.push(payload || null);
        }
        if (patch.provider !== undefined) {
            if (!(LXPAY_PROVIDERS as readonly string[]).includes(patch.provider)) throw new LxpayError('Provider tidak dikenal', 400, 'unknown_provider');
            if (patch.provider !== 'qrisstatik' && !providerConfigured(patch.provider)) {
                throw new LxpayError(`Provider ${patch.provider} belum dikonfigurasi`, 409, 'provider_not_configured');
            }
            sets.push('provider = ?'); args.push(patch.provider);
        }
        if (patch.status !== undefined) {
            if (patch.status !== 'active' && patch.status !== 'suspended') throw new LxpayError('Status tidak valid', 400, 'invalid_status');
            sets.push('status = ?'); args.push(patch.status);
        }
        if (patch.excluded !== undefined) { sets.push('excluded = ?'); args.push(patch.excluded ? 1 : 0); }
        if (patch.apiWebhookUrl !== undefined) {
            const url = String(patch.apiWebhookUrl || '').trim();
            if (url && !/^https?:\/\//.test(url)) throw new LxpayError('URL webhook harus diawali http(s)://', 400, 'invalid_webhook_url');
            sets.push('apiWebhookUrl = ?'); args.push(url || null);
        }
        if (patch.rotateWebhookSecret) { sets.push('apiWebhookSecret = ?'); args.push(newWebhookSecret()); }
        args.push(merchantId);
        await db.run(`UPDATE lxpay_merchants SET ${sets.join(', ')} WHERE merchantId = ?`, args as any[]);
        return db.get('SELECT * FROM lxpay_merchants WHERE merchantId = ?', [merchantId]);
    },

    async rotateApiKey(merchantId: string) {
        const apiKey = newApiKey();
        const result = await getDb().run('UPDATE lxpay_merchants SET apiKey = ?, apiKeyLast4 = ?, updatedAt = ? WHERE merchantId = ?',
            [apiKey, apiKey.slice(-4), new Date().toISOString(), merchantId]);
        if (!result.changes) throw new LxpayError('Merchant tidak ditemukan', 404, 'merchant_not_found');
        return apiKey;
    },

    /** Create a PENDING transaction (merchant API + portal). Idempotent per merchant reference. */
    async createTransaction(input: {
        merchant: any;
        amount: number;
        feeBearer?: 'customer' | 'platform';
        reference?: string;
        metadata?: Record<string, unknown>;
        expiresInMinutes?: number;
    }) {
        const db = getDb();
        const merchant = input.merchant;
        if (merchant.status !== 'active') throw new LxpayError('Merchant sedang dinonaktifkan', 403, 'merchant_suspended');
        const amount = Math.round(num(input.amount, 0));
        if (!Number.isFinite(amount) || amount < LXPAY_LIMITS.min || amount > LXPAY_LIMITS.max) {
            throw new LxpayError(`Nominal harus antara Rp${LXPAY_LIMITS.min} dan Rp${LXPAY_LIMITS.max.toLocaleString('id-ID')}`, 400, 'invalid_amount');
        }
        if (input.reference) {
            const duplicate = await db.get('SELECT * FROM lxpay_transactions WHERE merchantId = ? AND reference = ?', [merchant.merchantId, input.reference]);
            if (duplicate) {
                if (duplicate.status === 'PENDING') return { transaction: duplicate, idempotent: true };
                throw new LxpayError('Reference sudah dipakai transaksi selesai', 409, 'reference_taken');
            }
        }
        const feeBearer = input.feeBearer === 'platform' || input.feeBearer === 'customer' ? input.feeBearer
            : (merchant.feeMode === 'platform' ? 'platform' : 'customer');
        const { gross, feeAmount, credit } = computeFees(amount, feeBearer, num(merchant.feePercent, 1));

        // The rotating code rides on the customer's total, but only when the customer bears the markup:
        // with feeMode 'platform' the merchant is billed through settlement math instead.
        const platform = await this.ensurePlatformMerchant(db);
        const width = uniqueCodeWidth(Number(platform?.balance || 0));
        let uniqueCode = 0;
        if (merchant.uniqueCodeEnabled) uniqueCode = await reserveUniqueCode(db, merchant.merchantId, width);
        const amountWithCode = gross + uniqueCode;
        const reference = String(input.reference || '').trim() || newReference('lx');
        const now = new Date().toISOString();
        const expiresAt = new Date(Date.now() + Math.max(5, num(input.expiresInMinutes, 60)) * 60_000).toISOString();

        let qrisPayload: string | null = null;
        let paymentUrl: string | null = null;
        let providerRef: string | null = null;
        let channel: string | null = null;
        // Direct gateway first (DOKU/Duitku/iPaymu/…): the provider hosts the payment page or
        // returns its own QRIS. Falls back to the internal dynamic QRIS when the provider is
        // unavailable or the merchant has no direct-capable provider configured.
        const provider = merchant.provider || 'qrisstatik';
        if (isGatewayProvider(provider)) {
            try {
                const payment = await gatewayCreate(provider, {
                    reference,
                    amount: amountWithCode,
                    productName: String(input.metadata?.productName || input.metadata?.orderId || `LxPay ${reference}`),
                    customerName: input.metadata?.customerName === undefined ? undefined : String(input.metadata.customerName),
                    customerEmail: input.metadata?.customerEmail === undefined ? undefined : String(input.metadata.customerEmail),
                    returnUrl: input.metadata?.returnUrl === undefined ? undefined : String(input.metadata.returnUrl),
                    expiresInMinutes: Math.max(5, num(input.expiresInMinutes, 60)),
                });
                qrisPayload = payment.qrisPayload;
                paymentUrl = payment.paymentUrl;
                providerRef = payment.providerRef;
                channel = payment.channel;
            } catch (error) {
                console.error(`[lxpay] gateway ${provider} unavailable, falling back to internal QRIS:`, error instanceof Error ? error.message : error);
            }
        }
        if (!qrisPayload && !paymentUrl) {
            try {
                qrisPayload = makeDynamicQris(amountWithCode, merchant.qrisPayload || config.qrisString);
                channel = channel || 'qris_internal';
            } catch (error) {
                throw new LxpayError(`QRIS belum tersedia: ${error instanceof Error ? error.message : 'payload tidak valid'}`, 503, 'qris_unavailable');
            }
        }
        const metadata = { ...(input.metadata || {}), feeBearer, ...(paymentUrl ? { paymentUrl } : {}) };
        await db.run(
            `INSERT INTO lxpay_transactions (id, merchantId, reference, amount, uniqueCode, amountWithCode, qrisPayload, status, feeAmount,
             netAmount, payerPaid, providerRef, channel, metadata, createdAt, updatedAt, expiresAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
            [randomUUID(), merchant.merchantId, reference, amount, uniqueCode, amountWithCode, qrisPayload, feeAmount,
                credit, providerRef, channel || 'qris', JSON.stringify(metadata), now, now, expiresAt],
        );
        const tx = await db.get('SELECT * FROM lxpay_transactions WHERE merchantId = ? AND reference = ?', [merchant.merchantId, reference]);
        return { transaction: tx, idempotent: false, credit, paymentUrl };
    },

    async transactionForMerchant(merchant: any, reference: string) {
        return getDb().get('SELECT * FROM lxpay_transactions WHERE merchantId = ? AND reference = ?', [merchant.merchantId, reference]);
    },

    async listTransactions(merchant: any, limit = 50, offset = 0) {
        return getDb().all(
            'SELECT * FROM lxpay_transactions WHERE merchantId = ? ORDER BY createdAt DESC LIMIT ? OFFSET ?',
            [merchant.merchantId, Math.min(200, Math.max(1, num(limit, 50))), Math.max(0, num(offset, 0))],
        );
    },

    /** Statement settlement — the owner pastes bank mutation lines; each settles FIFO. */
    async settleStatement(input: { merchantId: string; statement: string; atFrom?: number; actor: string }) {
        const db = getDb();
        const merchant = await db.get('SELECT * FROM lxpay_merchants WHERE merchantId = ?', [input.merchantId]);
        if (!merchant) throw new LxpayError('Merchant tidak ditemukan', 404, 'merchant_not_found');
        const lines = String(input.statement || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        if (!lines.length) throw new LxpayError('Tidak ada baris mutasi untuk diproses', 400, 'empty_statement');
        const atFrom = num(input.atFrom, Date.now());
        const settled: unknown[] = [];
        const unmatched: unknown[] = [];
        for (let dir = 0; dir < lines.length; dir += 1) {
            const amount = parseAmount(lines[dir]);
            if (!amount) { unmatched.push({ line: lines[dir], reason: 'nominal tidak terbaca' }); continue; }
            const result = await settleMutation(db, merchant, { amount, dir, atFrom }, input.actor);
            if (result) settled.push(result);
            else unmatched.push({ line: lines[dir], amount, reason: 'tidak ada transaksi PENDING yang cocok' });
        }
        const refreshed = await db.get('SELECT * FROM lxpay_merchants WHERE merchantId = ?', [input.merchantId]);
        return { settled, unmatched, merchant: merchantView(refreshed) };
    },
};

/** The last Rp-amount in a statement line (handles 1.234.567 and 1,234,567). */
function parseAmount(line: string) {
    const matches = [...line.matchAll(/(?:Rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{4,})/g)].pop();
    if (!matches) return 0;
    return Number(matches[1].replace(/[.,]/g, ''));
}

/**
 * Marks a transaction PAID from a verified gateway webhook (direct provider integrations).
 * Idempotent: only a PENDING transaction settles; the caller learns whether it was first.
 */
async function settleGatewayPayment(db: Db, reference: string, paid: { amount: number; providerRef?: string | null; channel?: string }, actor: string) {
    const tx0 = await db.get('SELECT * FROM lxpay_transactions WHERE reference = ?', [reference]);
    if (!tx0) return { ok: false as const, status: 404, error: 'Transaction not found' };
    const merchant = await db.get('SELECT * FROM lxpay_merchants WHERE merchantId = ?', [tx0.merchantId]);
    if (!merchant) return { ok: false as const, status: 404, error: 'Merchant not found' };
    const mutation = { amount: Number(paid.amount) || Number(tx0.amountWithCode), dir: 1, atFrom: 0 };
    const result = await settleMutation(db, merchant, mutation, actor);
    if (!result) return { ok: false as const, status: 409, error: 'Already settled or amount not matching' };
    if (paid.providerRef || paid.channel) {
        await db.run('UPDATE lxpay_transactions SET providerRef = COALESCE(?, providerRef), channel = COALESCE(?, channel) WHERE id = ?',
            [paid.providerRef || null, paid.channel || null, result.id]);
    }
    return { ok: true as const, reference, alreadyPaid: false };
}

async function settleMutation(db: Db, merchant: any, mutation: { amount: number; dir: number; atFrom: number }, actor: string) {
    const earliest = new Date(mutation.atFrom - SETTLE_BACK_WINDOW_MS).toISOString();
    const candidates = await db.all(
        `SELECT * FROM lxpay_transactions
         WHERE merchantId = ? AND status = 'PENDING' AND amountWithCode = ?
           AND createdAt >= ? AND createdAt <= ?
         ORDER BY createdAt ASC`,
        [merchant.merchantId, mutation.amount, earliest, new Date(mutation.atFrom + 15_000).toISOString()],
    );
    const target = candidates[0];
    if (!target) return null;
    const now = new Date().toISOString();
    const credit = Number(target.amountWithCode) - Number(target.feeAmount);
    const platform = await lxpayService.ensurePlatformMerchant(db);
    let metadataOrderId: string | null = null;
    await db.tx(async (tx: Db) => {
        const stillPending = await tx.get("SELECT id FROM lxpay_transactions WHERE id = ? AND status = 'PENDING'", [target.id]);
        if (!stillPending) return;
        await tx.run(
            `UPDATE lxpay_transactions SET status = 'PAID', payerPaid = ?, feeAmount = ?, netAmount = ?, paidAt = ?, updatedAt = ?
             WHERE id = ? AND status = 'PENDING'`,
            [mutation.amount, target.feeAmount, credit, now, now, target.id],
        );
        await tx.run('UPDATE lxpay_merchants SET balance = balance + ?, updatedAt = ? WHERE merchantId = ?', [credit, now, merchant.merchantId]);
        await tx.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [randomUUID(), actor, 'LXPAY_TRANSACTION_PAID', 'lxpay_transaction', target.reference, now,
                JSON.stringify({ merchant: merchant.merchantId, payerPaid: mutation.amount, feeAmount: target.feeAmount, credit })]);
        const metadata = target.metadata ? safeJson(target.metadata) as any : null;
        if (metadata?.orderId) metadataOrderId = metadata.orderId;
    });
    // Site checkout rides on metadata.orderId: settle the order through the normal issuing path
    // outside the db.tx so markPaidAndIssue's own tx does not deadlock SQLite.
    if (metadataOrderId) {
        try {
            const { orderService } = await import('./orderService.js');
            await orderService.markPaidAndIssue(metadataOrderId, { provider: 'lxpay', providerRef: target.reference, actor: 'lxpay-settlement' });
        } catch (error) {
            console.error('[lxpay] order settlement failed:', error instanceof Error ? error.message : error);
        }
    }
    return { id: target.id, reference: target.reference };
    void notifyMerchantWebhook(merchant, { event: 'transaction.paid', reference: target.reference, amount: Number(target.amount), amountWithCode: Number(target.amountWithCode), payerPaid: mutation.amount, paidAt: now });
    void import('./notifyService.js').then(({ notifyLxpayPaid }) =>
        notifyLxpayPaid({
            reference: target.reference,
            merchantName: merchant.name,
            merchantWa: merchant.waNumber,
            amount: Number(target.amount),
            amountWithCode: Number(target.amountWithCode),
            uniqueCode: Number(target.uniqueCode),
            netAmount: credit,
            paidAt: now,
        }));
    return { reference: target.reference, amount: mutation.amount, credit };
}

async function notifyMerchantWebhook(merchant: any, payload: Record<string, unknown>) {
    if (!merchant?.apiWebhookUrl) return;
    const body = JSON.stringify(payload);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (merchant.apiWebhookSecret) headers['X-Lxpay-Signature'] = sha(`${merchant.apiWebhookSecret}.${body}`);
    for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
            const response = await fetch(merchant.apiWebhookUrl, { method: 'POST', headers, body, signal: AbortSignal.timeout(10_000) });
            if (response.ok) return;
        } catch {
            // retried below; the merchant can poll the status endpoint meanwhile
        }
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
    console.error(`[lxpay] merchant webhook failed: ${merchant.merchantId} ${merchant.apiWebhookUrl}`);
}

// ── withdrawals ──────────────────────────────────────────────────────────────
export const withdrawApi = {
    async create(merchant: any, input: { amount: number; bankCode: string; accountIdentifier: string; accountName?: string }) {
        const db = getDb();
        if (merchant.status !== 'active') throw new LxpayError('Merchant sedang dinonaktifkan', 403, 'merchant_suspended');
        const amount = Math.round(num(input.amount, 0));
        if (!Number.isFinite(amount) || amount < LXPAY_LIMITS.withdrawMin) {
            throw new LxpayError(`Minimal penarikan Rp${LXPAY_LIMITS.withdrawMin.toLocaleString('id-ID')}`, 400, 'invalid_amount');
        }
        const feeAmount = num(merchant.withdrawFeeFlats, LXPAY_LIMITS.withdrawFee);
        const withdrawTax = Math.round((amount * num(merchant.feePercent, 1)) / 100);
        const netAmount = amount - feeAmount - withdrawTax;
        if (netAmount <= 0) throw new LxpayError('Nominal terlalu kecil setelah biaya', 400, 'amount_below_fees');
        const bankCode = String(input.bankCode || '').trim().toUpperCase() || 'QRIS';
        const accountIdentifier = String(input.accountIdentifier || '').trim();
        if (accountIdentifier.length < 4) throw new LxpayError('Nomor rekening / target tidak valid', 400, 'invalid_account');
        const now = new Date().toISOString();
        const reference = newReference('xwd');
        await db.tx(async (tx: Db) => {
            const row = await tx.get('SELECT balance FROM lxpay_merchants WHERE merchantId = ?', [merchant.merchantId]);
            if (Number(row?.balance || 0) < amount + feeAmount + withdrawTax) throw new LxpayError('Saldo tidak mencukupi', 409, 'insufficient_balance');
            await tx.run('UPDATE lxpay_merchants SET balance = balance - ?, updatedAt = ? WHERE merchantId = ?', [amount + feeAmount + withdrawTax, now, merchant.merchantId]);
            await tx.run(
                `INSERT INTO lxpay_withdrawals (id, merchantId, reference, amount, feeAmount, netAmount, bankCode, accountIdentifier,
                 accountName, status, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
                [randomUUID(), merchant.merchantId, reference, amount, feeAmount + withdrawTax, netAmount, bankCode, accountIdentifier,
                    String(input.accountName || '').trim() || null, now, now],
            );
            await tx.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [randomUUID(), merchant.merchantId, 'LXPAY_WITHDRAW_REQUESTED', 'lxpay_withdrawal', reference, now,
                    JSON.stringify({ amount, feeAmount: feeAmount + withdrawTax, netAmount })]);
        });
        return withdrawalView(await db.get('SELECT * FROM lxpay_withdrawals WHERE reference = ?', [reference]));
    },

    async listForMerchant(merchant: any, limit = 50) {
        const rows = await getDb().all('SELECT * FROM lxpay_withdrawals WHERE merchantId = ? ORDER BY createdAt DESC LIMIT ?',
            [merchant.merchantId, Math.min(200, Math.max(1, num(limit, 50)))]);
        return rows.map(withdrawalView);
    },

    async listPending() {
        const rows = await getDb().all("SELECT * FROM lxpay_withdrawals WHERE status = 'PENDING' ORDER BY createdAt ASC LIMIT 200");
        return rows.map(withdrawalView);
    },

    /** Owner marks the transfer as done; the balance was already debited at request time. */
    async complete(reference: string, actor: string) {
        const db = getDb();
        const now = new Date().toISOString();
        const result = await db.run("UPDATE lxpay_withdrawals SET status = 'COMPLETED', processedAt = ?, completedAt = ?, updatedAt = ? WHERE reference = ? AND status = 'PENDING'", [now, now, now, reference]);
        if (!result.changes) throw new LxpayError('Penarikan tidak ditemukan atau sudah diproses', 409, 'withdrawal_not_pending');
        const row = await db.get('SELECT * FROM lxpay_withdrawals WHERE reference = ?', [reference]);
        await db.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [randomUUID(), actor, 'LXPAY_WITHDRAW_COMPLETED', 'lxpay_withdrawal', reference, now, JSON.stringify({ netAmount: Number(row.netAmount) })]);
        const merchant = await db.get('SELECT * FROM lxpay_merchants WHERE merchantId = ?', [row.merchantId]);
        void notifyMerchantWebhook(merchant, { event: 'withdrawal.completed', reference, status: 'COMPLETED', netAmount: Number(row.netAmount) });
        return withdrawalView(row);
    },

    async cancel(reference: string, actor: string) {
        const db = getDb();
        const now = new Date().toISOString();
        const row = await db.get('SELECT * FROM lxpay_withdrawals WHERE reference = ? AND status = ?', [reference, 'PENDING']);
        if (!row) throw new LxpayError('Penarikan tidak ditemukan atau sudah diproses', 409, 'withdrawal_not_pending');
        await db.tx(async (tx: Db) => {
            await tx.run("UPDATE lxpay_withdrawals SET status = 'CANCELLED', cancelledAt = ?, updatedAt = ? WHERE id = ?", [now, now, row.id]);
            // Refund what was debited when the request was made.
            await tx.run('UPDATE lxpay_merchants SET balance = balance + ?, updatedAt = ? WHERE merchantId = ?', [Number(row.amount) + Number(row.feeAmount), now, row.merchantId]);
            await tx.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [randomUUID(), actor, 'LXPAY_WITHDRAW_CANCELLED', 'lxpay_withdrawal', reference, now, '{}']);
        });
        return withdrawalView(await db.get('SELECT * FROM lxpay_withdrawals WHERE reference = ?', [reference]));
    },
};
