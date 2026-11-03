"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PakasirError = exports.PAKASIR_LIMITS = void 0;
exports.isPakasirConfigured = isPakasirConfigured;
exports.createPakasirTransaction = createPakasirTransaction;
exports.getPakasirStatus = getPakasirStatus;
exports.verifyPakasirWebhookSecret = verifyPakasirWebhookSecret;
exports.paymentLinkFor = paymentLinkFor;
const node_crypto_1 = require("node:crypto");
const config_js_1 = require("../config.js");
exports.PAKASIR_LIMITS = {
    qris: { min: 500, max: 10_000_000 },
    payment_link: { min: 500, max: 50_000_000 },
};
class PakasirError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}
exports.PakasirError = PakasirError;
function isPakasirConfigured() {
    return Boolean(config_js_1.config.pakasirSlug && config_js_1.config.pakasirApiKey);
}
function unwrap(body) {
    return body?.payment || body?.transaction || body?.data || body || {};
}
let lastRequestAt = 0;
async function throttle() {
    const wait = lastRequestAt + 550 - Date.now();
    if (wait > 0)
        await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
}
async function request(path, init = {}) {
    await throttle();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
        const response = await fetch(`${config_js_1.config.pakasirBaseUrl}${path}`, {
            ...init,
            signal: controller.signal,
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'X-Api-Key': config_js_1.config.pakasirApiKey,
                ...(init.headers || {}),
            },
        });
        const text = await response.text();
        let body = {};
        try {
            body = text ? JSON.parse(text) : {};
        }
        catch {
            body = { message: text.slice(0, 200) };
        }
        if (!response.ok)
            throw new PakasirError(body?.message || body?.error || `Pakasir HTTP ${response.status}`, response.status);
        return body;
    }
    catch (error) {
        if (error instanceof PakasirError)
            throw error;
        throw new PakasirError(error instanceof Error ? error.message : String(error));
    }
    finally {
        clearTimeout(timer);
    }
}
async function createPakasirTransaction(orderId, amount, method = config_js_1.config.pakasirMethod) {
    if (!isPakasirConfigured())
        throw new PakasirError('Pakasir is not configured');
    const limits = exports.PAKASIR_LIMITS[method];
    if (limits && (amount < limits.min || amount > limits.max)) {
        throw new PakasirError(`Nominal ${amount} di luar batas ${method} (${limits.min}-${limits.max})`);
    }
    const body = await request(`/api/v2/create-transaction/${encodeURIComponent(config_js_1.config.pakasirSlug)}/${encodeURIComponent(orderId)}`, {
        method: 'POST',
        body: JSON.stringify({ method, amount: Math.round(amount) }),
    });
    const p = unwrap(body);
    const txnId = String(p.txn_id || p.txnId || '');
    if (!txnId)
        throw new PakasirError('Pakasir response has no txn_id');
    return {
        txnId,
        orderId: String(p.order_id || orderId),
        amount: Number(p.amount ?? amount),
        fee: Number(p.fee || 0),
        totalPayment: Number(p.total_payment ?? p.amount ?? amount),
        method: String(p.payment_method || method),
        qrString: p.qr_string || p.payment_number || null,
        vaNumber: p.va_number || null,
        paymentLink: p.payment_link || null,
        expiredAt: p.expired_at || null,
        isSandbox: Boolean(p.is_sandbox),
    };
}
async function getPakasirStatus(txnId) {
    if (!isPakasirConfigured())
        throw new PakasirError('Pakasir is not configured');
    const body = await request(`/api/v2/transaction-status/${encodeURIComponent(config_js_1.config.pakasirSlug)}/${encodeURIComponent(txnId)}`, { method: 'GET' });
    const t = unwrap(body);
    return {
        txnId: String(t.txn_id || txnId),
        orderId: String(t.order_id || ''),
        amount: Number(t.amount || 0),
        status: String(t.status || 'pending').toLowerCase(),
        isSandbox: Boolean(t.is_sandbox),
        completedAt: t.completed_at || null,
    };
}
/** Constant-time comparison of the webhook `X-Secret` header. */
function verifyPakasirWebhookSecret(received) {
    const expected = config_js_1.config.pakasirWebhookSecret;
    if (!expected || typeof received !== 'string' || !received)
        return false;
    const a = Buffer.from(received);
    const b = Buffer.from(expected);
    return a.length === b.length && (0, node_crypto_1.timingSafeEqual)(a, b);
}
function paymentLinkFor(txnId) {
    return `${config_js_1.config.pakasirBaseUrl}/pay-v2/${encodeURIComponent(txnId)}`;
}
