import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { getDb } from '@database/connection';
import { asyncRoute, requireAdmin, requireUser, isInternalRequest } from '../middleware/auth.js';
import { LxpayError, LXPAY_LIMITS, LXPAY_PROVIDERS, providerConfigured, lxpayService, withdrawApi, merchantView, transactionView } from '../services/lxpayService.js';
import { gatewayVerify, isGatewayProvider } from '../services/lxpayGateway.js';
import { config } from '../config.js';

/**
 * LxPay routes.
 *  - /api/lxpay/v1/…      merchant API (Bearer xpk_live_…, fully public, self-service)
 *  - /api/lxpay/portal/…  merchant dashboard for the logged-in site user
 *  - /api/lxpay/admin/…   owner console: providers, merchants, statement settlement, withdrawals
 *  - /api/lxpay/webhooks/…  direct-gateway callbacks (DOKU, Duitku, iPaymu, Faspay, Fasypay)
 */
export const lxpayRoutes = Router();

const apiLimiter = rateLimit({ windowMs: 60 * 1000, max: 240, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited' } });

function fail(res: any, error: unknown) {
    if (error instanceof LxpayError) return res.status(error.status).json({ ok: false, error: error.code, message: error.message });
    if (error instanceof z.ZodError) return res.status(400).json({ ok: false, error: 'invalid_request', message: error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ') });
    throw error;
}

function requireMerchant(req: any, res: any) {
    return res.locals.lxpayMerchant; // set by merchantAuth
}

async function merchantAuth(req: any, res: any) {
    const header = req.headers.authorization || '';
    const apiKey = header.replace(/^Bearer\s+/i, '');
    const merchant = await lxpayService.merchantByApiKey(apiKey);
    if (!merchant) {
        res.status(401).json({ ok: false, error: 'unauthorized', message: 'API key tidak valid' });
        return null;
    }
    res.locals.lxpayMerchant = merchant;
    return merchant;
}

function apiRoute(handler: (req: any, res: any) => Promise<any>) {
    return asyncRoute(async (req, res) => {
        const merchant = await merchantAuth(req, res);
        if (!merchant) return;
        return handler(req, res);
    });
}

// ── Direct-gateway webhooks ──────────────────────────────────────────────────
// Signature verification needs the exact bytes the gateway sent; express.json's verify
// callback stashes them on req.rawBody (index.ts). urlencoded callbacks (Faspay) fall
// back to parsing req.body.
lxpayRoutes.post('/webhooks/:provider', asyncRoute(async (req: any, res) => {
    const provider = String(req.params.provider || '');
    if (!isGatewayProvider(provider)) return res.status(404).json({ ok: false, error: 'unknown_provider' });
    const rawBody = req.rawBody?.toString('utf8')
        || (typeof req.body === 'string' ? req.body
            : req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) ? JSON.stringify(req.body) : String(req.body || ''));
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.headers)) {
        if (typeof value === 'string') headers[key.toLowerCase()] = value;
        else if (Array.isArray(value) && value[0]) headers[key.toLowerCase()] = value[0];
    }
    const verdict = gatewayVerify(provider, headers, rawBody);
    if (!verdict.reference) {
        console.error(`[lxpay-webhook:${provider}] unverifiable callback rejected`);
        return res.status(400).json({ ok: false, error: 'invalid_signature' });
    }
    if (verdict.paid) {
        const result = await lxpayService.settleGatewayPaid(verdict.reference, {
            amount: verdict.amount || 0,
            providerRef: verdict.providerRef,
            channel: verdict.channel,
        }, `gateway:${provider}`);
        if (!result.ok) {
            // 409 (already settled) still acknowledges the webhook so the gateway stops retrying.
            return res.status(result.status === 404 ? 404 : 200).json({ ok: result.ok, alreadySettled: result.status === 409 });
        }
    }
    // Duitku expects a plain {"StatusMessage":"SUCCESS"}; the rest tolerate JSON.
    if (provider === 'duitku') return res.json({ StatusMessage: 'SUCCESS' });
    return res.json({ ok: true });
}));

// ── Merchant API v1 ──────────────────────────────────────────────────────────
const v1 = Router();
lxpayRoutes.use('/v1', apiLimiter, v1);

const CreateTransactionSchema = z.object({
    amount: z.number().int().positive(),
    reference: z.string().max(64).optional(),
    feeBearer: z.enum(['customer', 'platform']).optional(),
    metadata: z.record(z.unknown()).optional(),
    expiresInMinutes: z.number().int().max(24 * 60).optional(),
});

v1.get('/me', apiRoute(async (req, res) => {
    res.json({ ok: true, merchant: merchantView(requireMerchant(req, res), true), limits: LXPAY_LIMITS });
}));

v1.get('/limits', (_req, res) => {
    res.json({ ok: true, limits: LXPAY_LIMITS, providers: LXPAY_PROVIDERS });
});

v1.post('/transactions', apiRoute(async (req, res) => {
    try {
        const input = CreateTransactionSchema.parse(req.body || {});
        const { transaction, idempotent } = await lxpayService.createTransaction({ merchant: requireMerchant(req, res), ...input });
        res.status(idempotent ? 200 : 201).json({
            ok: true,
            idempotent,
            transaction: transactionView(transaction, { withQrisPayload: true }),
            pay: { amountWithCode: transaction.amountWithCode, qrisPayload: transaction.qrisPayload },
        });
    } catch (error) {
        fail(res, error);
    }
}));

v1.get('/transactions/:reference', apiRoute(async (req, res) => {
    try {
        const row = await lxpayService.transactionForMerchant(requireMerchant(req, res), String(req.params.reference));
        if (!row) return res.status(404).json({ ok: false, error: 'transaction_not_found', message: 'Transaksi tidak ditemukan' });
        res.json({ ok: true, transaction: transactionView(row, { withQrisPayload: row.status === 'PENDING' }) });
    } catch (error) {
        fail(res, error);
    }
}));

v1.get('/transactions', apiRoute(async (req, res) => {
    try {
        const limit = Number(req.query.limit || 50);
        const offset = Number(req.query.offset || 0);
        const rows = await lxpayService.listTransactions(requireMerchant(req, res), limit, offset);
        res.json({ ok: true, transactions: rows.map((row: any) => transactionView(row)) });
    } catch (error) {
        fail(res, error);
    }
}));

v1.post('/withdrawals', apiRoute(async (req, res) => {
    try {
        const input = z.object({
            amount: z.number().int().positive(),
            bankCode: z.string().max(12),
            accountIdentifier: z.string().min(4).max(64),
            accountName: z.string().max(64).optional(),
        }).parse(req.body || {});
        const withdrawal = await withdrawApi.create(requireMerchant(req, res), input);
        res.status(201).json({ ok: true, withdrawal });
    } catch (error) {
        fail(res, error);
    }
}));

v1.get('/withdrawals', apiRoute(async (req, res) => {
    try {
        const withdrawals = await withdrawApi.listForMerchant(requireMerchant(req, res), Number(req.query.limit || 50));
        res.json({ ok: true, withdrawals });
    } catch (error) {
        fail(res, error);
    }
}));

// ── Merchant portal (the site user's own panel) ──────────────────────────────
const portal = Router();
lxpayRoutes.use('/portal', portal);

const RegisterSchema = z.object({
    name: z.string().min(2).max(60),
    businessName: z.string().max(80).optional().or(z.literal('')),
    waNumber: z.string().min(8).max(16),
    feeMode: z.enum(['customer', 'platform']).optional(),
});

async function portalMerchant(req: any, userId: string) {
    return getDb().get('SELECT * FROM lxpay_merchants WHERE (userId = ? OR waNumber = ?) LIMIT 1', [userId, userId]);
}

portal.get('/me', requireUser, asyncRoute(async (req, res) => {
    try {
        const userId = ((req as any).user?.phone) || ((req as any).user?.sub) || ((req as any).user?.id);
        const merchant = userId ? await portalMerchant(req, String(userId)) : null;
        res.json({ ok: true, merchant: merchant ? merchantView(merchant, true) : null });
    } catch (error) {
        fail(res, error);
    }
}));

const PortalCreateSchema = z.object({
    amount: z.number().int().positive(),
    reference: z.string().max(64).optional(),
    expiresInMinutes: z.number().int().max(24 * 60).optional(),
});

portal.post('/transactions', requireUser, asyncRoute(async (req, res) => {
    try {
        const userId = ((req as any).user?.phone) || ((req as any).user?.sub) || ((req as any).user?.id);
        const merchant = userId ? await portalMerchant(req, String(userId)) : null;
        if (!merchant) return res.status(404).json({ ok: false, message: 'Daftar sebagai merchant terlebih dahulu' });
        const input = PortalCreateSchema.parse(req.body || {});
        const { transaction } = await lxpayService.createTransaction({
            merchant,
            amount: input.amount,
            reference: input.reference,
            metadata: { portal: true },
            expiresInMinutes: input.expiresInMinutes,
        });
        res.status(201).json({
            ok: true,
            transaction: transactionView(transaction, { withQrisPayload: true }),
            pay: { amountWithCode: transaction.amountWithCode, qrisPayload: transaction.qrisPayload },
        });
    } catch (error) {
        fail(res, error);
    }
}));

portal.post('/register', requireUser, asyncRoute(async (req, res) => {
    try {
        const input = RegisterSchema.parse(req.body || {});
        const userId = ((req as any).user?.phone) || ((req as any).user?.sub) || ((req as any).user?.id);
        const serviceInput = { ...input, userId: userId ? String(userId) : null };
        const result = await lxpayService.registerMerchant(serviceInput);
        res.status(result.alreadyRegistered ? 200 : 201).json({
            ok: true,
            alreadyRegistered: result.alreadyRegistered,
            merchant: merchantView(result.merchant, true),
            apiKey: result.apiKey, // shown exactly once on first registration
        });
    } catch (error) {
        fail(res, error);
    }
}));

portal.post('/settings', requireUser, asyncRoute(async (req, res) => {
    try {
        const userId = ((req as any).user?.phone) || ((req as any).user?.sub) || ((req as any).user?.id);
        const merchant = userId ? await portalMerchant(req, String(userId)) : null;
        if (!merchant) return res.status(404).json({ ok: false, message: 'Daftar sebagai merchant terlebih dahulu' });
        const input = z.object({
            feeMode: z.enum(['customer', 'platform']).optional(),
            feePercent: z.number().min(0).max(10).optional(),
            uniqueCodeEnabled: z.boolean().optional(),
            qrisPayload: z.string().max(600).optional().or(z.null()),
            provider: z.enum(LXPAY_PROVIDERS).optional(),
            apiWebhookUrl: z.string().max(200).optional().or(z.literal('')),
        }).parse(req.body || {});
        const updated = await lxpayService.updateMerchant(merchant.merchantId, { ...input, apiWebhookUrl: input.apiWebhookUrl === '' ? null : input.apiWebhookUrl });
        res.json({ ok: true, merchant: merchantView(updated, true) });
    } catch (error) {
        fail(res, error);
    }
}));

portal.get('/transactions', requireUser, asyncRoute(async (req, res) => {
    try {
        const userId = ((req as any).user?.phone) || ((req as any).user?.sub) || ((req as any).user?.id);
        const merchant = userId ? await portalMerchant(req, String(userId)) : null;
        if (!merchant) return res.json({ ok: true, transactions: [], withdrawals: [] });
        const [transactions, withdrawals] = await Promise.all([
            lxpayService.listTransactions(merchant, 50),
            withdrawApi.listForMerchant(merchant, 50),
        ]);
        res.json({ ok: true, merchant: merchantView(merchant, true), transactions: transactions.map((row: any) => transactionView(row, { withQrisPayload: row.status === 'PENDING' })), withdrawals });
    } catch (error) {
        fail(res, error);
    }
}));

portal.post('/withdrawals', requireUser, asyncRoute(async (req, res) => {
    try {
        const userId = ((req as any).user?.phone) || ((req as any).user?.sub) || ((req as any).user?.id);
        const merchant = userId ? await portalMerchant(req, String(userId)) : null;
        if (!merchant) return res.status(404).json({ ok: false, message: 'Daftar sebagai merchant terlebih dahulu' });
        const input = z.object({
            amount: z.number().int().positive(),
            bankCode: z.string().max(12),
            accountIdentifier: z.string().min(4).max(64),
            accountName: z.string().max(64).optional(),
        }).parse(req.body || {});
        const withdrawal = await withdrawApi.create(merchant, input);
        res.status(201).json({ ok: true, withdrawal });
    } catch (error) {
        fail(res, error);
    }
}));
portal.post('/withdrawals/:reference/cancel', requireUser, asyncRoute(async (req, res) => {
    try {
        const userId = ((req as any).user?.phone) || ((req as any).user?.sub) || ((req as any).user?.id);
        const merchant = userId ? await portalMerchant(req, String(userId)) : null;
        if (!merchant) return res.status(404).json({ ok: false, message: 'Merchant tidak ditemukan' });
        const row = await withdrawApi.listForMerchant(merchant, 200);
        if (!row.some((item: any) => item.reference === String(req.params.reference) && item.status === 'PENDING')) {
            return res.status(404).json({ ok: false, message: 'Penarikan tidak ditemukan' });
        }
        res.json({ ok: true, withdrawal: await withdrawApi.cancel(String(req.params.reference), `merchant:${merchant.merchantId}`) });
    } catch (error) {
        fail(res, error);
    }
}));

// ── Admin console ────────────────────────────────────────────────────────────
const admin = Router();
lxpayRoutes.use('/admin', requireAdmin, admin);

admin.get('/overview', asyncRoute(async (_req, res) => {
    try {
        const platform = await lxpayService.ensurePlatformMerchant();
        const merchants = await lxpayService.listMerchants();
        const db = getDb();
        const pendingWithdrawals = await withdrawApi.listPending();
        res.json({
            ok: true,
            platform: merchantView(platform, true),
            providers: LXPAY_PROVIDERS.map((name) => ({ name, configured: providerConfigured(name), active: merchants.some((m: any) => m.provider === name) })),
            qrisConfigured: Boolean(config.qrisString),
            merchants: merchants.map((row: any) => merchantView(row)),
            pendingWithdrawals,
        });
    } catch (error) {
        fail(res, error);
    }
}));

admin.post('/providers', asyncRoute(async (req, res) => {
    try {
        const input = z.object({
            provider: z.enum(LXPAY_PROVIDERS),
            qrisPayloadFrom: z.enum(['customerId', 'apiKey', 'token']).optional(),
        }).parse(req.body || {});
        if (input.provider !== 'qrisstatik' && !providerConfigured(input.provider)) {
            return res.status(409).json({ ok: false, message: 'Kredensial provider belum diisi di environment (LXPAY_*).' });
        }
        res.json({ ok: true });
    } catch (error) {
        fail(res, error);
    }
}));

admin.post('/merchants/:merchantId/settings', asyncRoute(async (req, res) => {
    try {
        const updated = await lxpayService.updateMerchant(String(req.params.merchantId), req.body || {});
        res.json({ ok: true, merchant: merchantView(updated, true) });
    } catch (error) {
        fail(res, error);
    }
}));

admin.post('/merchants/:merchantId/register-api-key', asyncRoute(async (req, res) => {
    try {
        const apiKey = await lxpayService.rotateApiKey(String(req.params.merchantId));
        res.json({ ok: true, apiKey });
    } catch (error) {
        fail(res, error);
    }
}));

/** Statement settlement: the owner pastes bank/QRIS mutation lines for the platform account. */
admin.post('/merchants/:merchantId/settle', asyncRoute(async (req, res) => {
    try {
        const input = z.object({ statement: z.string().max(20_000) }).parse(req.body || {});
        const result = await lxpayService.settleStatement({ merchantId: String(req.params.merchantId), statement: input.statement, actor: 'admin' });
        res.json({ ok: true, ...result });
    } catch (error) {
        fail(res, error);
    }
}));

admin.get('/withdrawals', asyncRoute(async (_req, res) => {
    try {
        res.json({ ok: true, withdrawals: await withdrawApi.listPending() });
    } catch (error) {
        fail(res, error);
    }
}));

admin.post('/withdrawals/:reference/complete', asyncRoute(async (req, res) => {
    try {
        res.json({ ok: true, withdrawal: await withdrawApi.complete(String(req.params.reference), 'admin') });
    } catch (error) {
        fail(res, error);
    }
}));

admin.post('/withdrawals/:reference/cancel', asyncRoute(async (req, res) => {
    try {
        res.json({ ok: true, withdrawal: await withdrawApi.cancel(String(req.params.reference), 'admin') });
    } catch (error) {
        fail(res, error);
    }
}));

// Internal (bot / server.js helpers)
admin.post('/ensure-platform', asyncRoute(async (req, res) => {
    if (!isInternalRequest(req)) return res.status(403).json({ ok: false, message: 'Internal only' });
    const platform = await lxpayService.ensurePlatformMerchant();
    res.json({ ok: true, merchant: merchantView(platform, true) });
}));

void requireUser; void transactionView;
