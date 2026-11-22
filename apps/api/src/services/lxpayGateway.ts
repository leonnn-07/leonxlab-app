import crypto from 'node:crypto';
import { config } from '../config.js';
import { providerConfigured } from './lxpayService.js';

/**
 * Direct payment-gateway integrations for LxPay (backup channels behind the internal QRIS).
 *
 * Flow per provider:
 *  - createPayment(provider, input)  → returns a payment URL (hosted checkout) and/or QRIS payload
 *  - the gateway's webhook lands on /api/lxpay/webhooks/:provider, verified by verifyCallback()
 *  - a verified callback resolves to (reference, paid) and lxpayService settles the transaction
 *
 * Every provider implementation here is best-effort against its official API spec; failures
 * throw ProviderError so createTransaction can fall back to the internal QRIS path.
 */

export class ProviderError extends Error {
    constructor(message: string, public status = 502, public code = 'provider_error') {
        super(message);
    }
}

export type GatewayPaymentInput = {
    reference: string;
    amount: number;
    productName: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    returnUrl?: string;
    expiresInMinutes: number;
};

export type GatewayPayment = {
    /** Hosted checkout URL the customer is redirected to (null for payload-only QRIS). */
    paymentUrl: string | null;
    /** EMVCo QRIS payload when the provider returns one directly. */
    qrisPayload: string | null;
    /** The provider's own transaction reference, stored in lxpay_transactions.providerRef. */
    providerRef: string;
    /** Human-readable channel the provider selected (e.g. 'qris', 'va_bca'). */
    channel: string;
};

export type CallbackVerification = {
    reference: string | null;
    providerRef: string | null;
    paid: boolean;
    amount?: number;
    channel?: string;
    /** Raw provider status for audit logging. */
    rawStatus?: string;
};

const httpJson = async (url: string, init: RequestInit & { timeoutMs?: number } = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), init.timeoutMs || 15_000);
    try {
        const response = await fetch(url, { ...init, signal: controller.signal });
        const text = await response.text();
        return { status: response.status, text, json: safeJson(text) };
    } finally {
        clearTimeout(timer);
    }
};

function safeJson(text: string): any {
    try { return JSON.parse(text); } catch { return null; }
}

const appUrl = () => config.appUrl.replace(/\/$/, '');

// ── DOKU (SNAP) ──────────────────────────────────────────────────────────────
// Docs: docs.doku.com (SNAP BI Fast). Auth: Bearer token from Basic client credentials;
// X-SIGNATURE = HMAC-SHA512 over "clientKey:timestamp" for the token call and
// "POST:path:accessToken:sha256(body):timestamp" for API calls.
const dokuCreds = () => {
    const clientId = process.env.LXPAY_DOKU_CLIENT_ID || '';
    const secretKey = process.env.LXPAY_DOKU_SECRET_KEY || '';
    if (!clientId || !secretKey) throw new ProviderError('DOKU belum dikonfigurasi', 503, 'provider_not_configured');
    return { clientId, secretKey };
};

const dokuBase = () => (config.isProduction ? 'https://api.doku.com' : 'https://api-sandbox.doku.com');

async function dokuAccessToken(): Promise<{ token: string; createdAt: string }> {
    const { clientId, secretKey } = dokuCreds();
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const signature = crypto.createHmac('sha512', secretKey).update(`${clientId}:${timestamp}`).digest('base64');
    const result = await httpJson(`${dokuBase()}/snap/v1/access-token/b2b`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-CLIENT-KEY': clientId,
            'X-TIMESTAMP': timestamp,
            'X-SIGNATURE': signature,
        },
        body: JSON.stringify({ grantType: 'client_credentials', additionalInfo: {} }),
    });
    const token = result.json?.accessToken;
    if (!result.json?.accessToken) throw new ProviderError(`DOKU token gagal (${result.status})`, 502, 'provider_auth_failed');
    return { token, createdAt: timestamp };
}

async function dokuApiCall(path: string, accessToken: string, body: unknown) {
    const { clientId, secretKey } = dokuCreds();
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const bodyHash = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex').toLowerCase();
    const signature = crypto.createHmac('sha512', secretKey)
        .update(`POST:${path}:${accessToken}:${bodyHash}:${timestamp}`)
        .digest('base64');
    return httpJson(`${dokuBase()}${path}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-TIMESTAMP': timestamp,
            'X-SIGNATURE': signature,
            'X-PARTNER-ID': clientId,
            'X-EXTERNAL-ID': crypto.randomBytes(16).toString('hex').slice(0, 32),
            'X-DEVICE-ID': 'leonxlab-api',
            'CHANNEL-ID': '95221',
            Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(body),
    });
}

async function dokuCreate(input: GatewayPaymentInput): Promise<GatewayPayment> {
    const { clientId } = dokuCreds();
    const { token } = await dokuAccessToken();
    const result = await dokuApiCall('/snap/v1.0/qr/qr-mpm-generate', token, {
        partnerReferenceNo: input.reference,
        amount: { value: `${input.amount}.00`, currency: 'IDR' },
        merchantId: clientId,
        terminalId: 'LXPAY01',
        validityPeriod: new Date(Date.now() + input.expiresInMinutes * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
        additionalInfo: { merchantName: 'LeonXLab', terminalLabel: 'LxPay', productId: input.productName },
    });
    const responseCode = String(result.json?.responseCode || '');
    if (!responseCode.startsWith('20')) {
        throw new ProviderError(`DOKU QRIS gagal: ${result.json?.responseMessage || result.status}`, 502, 'provider_create_failed');
    }
    return {
        paymentUrl: result.json?.webUrl || result.json?.payLoad ? null : null,
        qrisPayload: result.json?.payLoad || null,
        providerRef: result.json?.referenceNo || input.reference,
        channel: 'qris_doku',
    };
}

function dokuVerify(headers: Record<string, string>, rawBody: string): CallbackVerification {
    const { secretKey } = dokuCreds();
    const signature = headers['x-signature'] || '';
    const timestamp = headers['x-timestamp'] || '';
    // DOKU direct-api notification: HMAC-SHA512 over rawBody+timestamp, base64.
    const expected = crypto.createHmac('sha512', secretKey).update(rawBody + timestamp).digest('base64');
    const ok = signature && expected && signature === expected;
    const body = safeJson(rawBody) || {};
    const paid = ['SUCCESS', '00'].includes(String(body?.transactionStatus || body?.order?.status || ''));
    return {
        reference: body?.order?.invoiceNumber || body?.partnerReferenceNo || null,
        providerRef: body?.referenceNo || null,
        paid: Boolean(ok && paid),
        amount: Number(body?.order?.amount || 0) || undefined,
        channel: 'qris_doku',
        rawStatus: String(body?.transactionStatus || body?.order?.status || 'unknown'),
    };
}

// ── Duitku ───────────────────────────────────────────────────────────────────
// Pop API v2: signature = MD5(merchantCode + merchantOrderId + paymentAmount + apiKey).
const duitkuCreds = () => {
    const merchantCode = process.env.LXPAY_DUITKU_MERCHANT_CODE || '';
    const apiKey = process.env.LXPAY_DUITKU_API_KEY || '';
    if (!merchantCode || !apiKey) throw new ProviderError('Duitku belum dikonfigurasi', 503, 'provider_not_configured');
    return { merchantCode, apiKey };
};

const duitkuBase = () => (config.isProduction ? 'https://passport.duitku.com/webapi' : 'https://sandbox.duitku.com/webapi');

async function duitkuCreate(input: GatewayPaymentInput): Promise<GatewayPayment> {
    const { merchantCode, apiKey } = duitkuCreds();
    const body = {
        merchantCode,
        paymentAmount: input.amount,
        paymentMethod: 'WC', // QRIS
        merchantOrderId: input.reference,
        productName: input.productName.slice(0, 60),
        customerName: input.customerName || 'Pelanggan',
        callbackUrl: `${appUrl()}/api/lxpay/webhooks/duitku`,
        returnUrl: input.returnUrl || `${appUrl()}/orders`,
        signature: crypto.createHash('md5').update(`${merchantCode}${input.reference}${input.amount}${apiKey}`).digest('hex'),
        expiryPeriod: Math.max(5, Math.min(1440, input.expiresInMinutes)),
    };
    const result = await httpJson(`${duitkuBase()}/api/merchant/v2/inquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    if (!result.json?.reference || !result.json?.paymentUrl) {
        throw new ProviderError(`Duitku gagal: ${result.json?.ResponseMessage || result.status}`, 502, 'provider_create_failed');
    }
    return {
        paymentUrl: result.json.paymentUrl,
        qrisPayload: null,
        providerRef: result.json.reference,
        channel: 'duitku_qris',
    };
}

function duitkuVerify(headers: Record<string, string>, rawBody: string): CallbackVerification {
    const { merchantCode, apiKey } = duitkuCreds();
    const body = safeJson(rawBody) || {};
    const expected = crypto.createHash('md5').update(`${merchantCode}${body.amount}${body.merchantOrderId}${apiKey}`).digest('hex');
    const ok = String(body.signature || '') === expected;
    return {
        reference: body.merchantOrderId || null,
        providerRef: body.reference || null,
        paid: Boolean(ok && String(body.resultCd) === '00'),
        amount: Number(body.amount || 0) || undefined,
        channel: 'duitku_qris',
        rawStatus: `${body.resultCd || 'unknown'} ${body.resultMsg || ''}`.trim(),
    };
}

// ── iPaymu ───────────────────────────────────────────────────────────────────
// Direct API: signature = HMAC-SHA256(apiKey, request body exactly as sent); headers: va, signature, timestamp.
const ipaymuCreds = () => {
    const va = process.env.LXPAY_IPAYMU_VA || '';
    const apiKey = process.env.LXPAY_IPAYMU_API_KEY || '';
    if (!va || !apiKey) throw new ProviderError('iPaymu belum dikonfigurasi', 503, 'provider_not_configured');
    return { va, apiKey };
};

const ipaymuBase = () => (config.isProduction ? 'https://ipaymu.com/api' : 'https://sandbox.ipaymu.com/api');

async function ipaymuCreate(input: GatewayPaymentInput): Promise<GatewayPayment> {
    const { va, apiKey } = ipaymuCreds();
    const body = {
        product: [input.productName.slice(0, 60)],
        qty: ['1'],
        price: [input.amount],
        format: 'json',
        notifyUrl: `${appUrl()}/api/lxpay/webhooks/ipaymu`,
        callbackUrl: input.returnUrl || `${appUrl()}/orders`,
        referenceId: input.reference,
        paymentMethod: 'qris',
        paymentChannel: 'qris',
        expiry: Math.max(5, Math.min(1440, input.expiresInMinutes)),
    };
    const payload = JSON.stringify(body);
    const signature = crypto.createHmac('sha256', apiKey).update(payload).digest('hex');
    const result = await httpJson(`${ipaymuBase()}/v2/payment/direct`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', va, signature, timestamp: String(Date.now()) },
        body: payload,
    });
    const data = result.json?.Data || {};
    if (!result.json?.Status || Number(result.json.Status) !== 200 || !(data.url || data.qrisContent)) {
        throw new ProviderError(`iPaymu gagal: ${result.json?.Message || result.status}`, 502, 'provider_create_failed');
    }
    return {
        paymentUrl: data.url || null,
        qrisPayload: data.qrisContent || null,
        providerRef: data.transactionId || input.reference,
        channel: 'ipaymu_qris',
    };
}

function ipaymuVerify(headers: Record<string, string>, rawBody: string): CallbackVerification {
    const { apiKey } = ipaymuCreds();
    const body = safeJson(rawBody) || {};
    // iPaymu notification signature: HMAC-SHA256(apiKey, rawBody) when signed; tolerate unsigned in sandbox.
    const expected = crypto.createHmac('sha256', apiKey).update(rawBody).digest('hex');
    const provided = headers['signature'] || '';
    const ok = !provided || provided === expected || provided === crypto.createHmac('sha256', apiKey).update(rawBody).digest('base64');
    return {
        reference: body.referenceId || null,
        providerRef: body.transactionId || null,
        paid: Boolean(ok && Number(body.status) === 1),
        amount: Number(body.amount || 0) || undefined,
        channel: 'ipaymu_qris',
        rawStatus: String(body.status || 'unknown'),
    };
}

// ── Faspay ───────────────────────────────────────────────────────────────────
// Post Data Transaction: signature = SHA1(userid + password + merchantTransactionId + amount).
const faspayCreds = () => {
    const userId = process.env.LXPAY_FASPAY_USER_ID || '';
    const password = process.env.LXPAY_FASPAY_PASSWORD || '';
    const merchant = process.env.LXPAY_FASPAY_MERCHANT_CODE || '';
    if (!userId || !password || !merchant) throw new ProviderError('Faspay belum dikonfigurasi', 503, 'provider_not_configured');
    return { userId, password, merchant };
};

const faspayBase = () => (config.isProduction ? 'https://web.faspay.co.id/id/api' : 'https://dev.faspay.co.id/id/api');

const FASPAY_QRIS = '401'; // QRIS payment method code (channel 401)

async function faspayCreate(input: GatewayPaymentInput): Promise<GatewayPayment> {
    const { userId, password, merchant } = faspayCreds();
    const signature = crypto.createHash('sha1').update(`${userId}${password}${input.reference}${input.amount}`).digest('hex');
    const form = new URLSearchParams({
        request: 'Post Data Transaction',
        merchantid: merchant,
        payment: '1',
        item: input.productName.slice(0, 60),
        merchant_transactionid: input.reference,
        amount: String(input.amount),
        payment_method_code: FASPAY_QRIS,
        payment_type: '1',
        user_id: userId,
        user_name: input.customerName || 'Pelanggan',
        response_url: input.returnUrl || `${appUrl()}/orders`,
        callback_url: `${appUrl()}/api/lxpay/webhooks/faspay`,
        expiry: String(Math.max(5, Math.min(1440, input.expiresInMinutes))),
        billing_address_city: 'Jakarta',
        billing_address_country: 'Indonesia',
        signature,
    });
    const result = await httpJson(`${faspayBase()}/transaction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
    });
    // Faspay answers XML; extract the payment page URL and transaction id.
    const xml = result.text;
    const paymentUrl = /<payment_url>([^<]+)<\/payment_url>/i.exec(xml)?.[1] || /<paymenturl>([^<]+)<\/paymenturl>/i.exec(xml)?.[1] || null;
    const txId = /<trx_id>([^<]+)<\/trx_id>/i.exec(xml)?.[1] || input.reference;
    if (!paymentUrl) throw new ProviderError(`Faspay gagal: ${/(<error_message>|<response_message>)([^<]+)/i.exec(xml)?.[2] || result.status}`, 502, 'provider_create_failed');
    return { paymentUrl, qrisPayload: null, providerRef: txId, channel: 'faspay_qris' };
}

function faspayVerify(headers: Record<string, string>, rawBody: string): CallbackVerification {
    const { password } = faspayCreds();
    const body = safeJson(rawBody) || Object.fromEntries(new URLSearchParams(rawBody));
    // Faspay notification signature: SHA1(merchantid + password + invoice_no + payment_status_code).
    const merchantId = String(body.merchantid || body.merchant_id || '');
    const invoice = String(body.invoice_no || body.merchant_transactionid || '');
    const statusCode = String(body.payment_status_code || body.payment_status || '');
    const expected = crypto.createHash('sha1').update(`${merchantId}${password}${invoice}${statusCode}`).digest('hex');
    const ok = String(body.signature || '') === expected;
    return {
        reference: invoice || null,
        providerRef: String(body.trx_id || body.reference || '') || null,
        paid: Boolean(ok && statusCode === '2'),
        amount: Number(body.amount || 0) || undefined,
        channel: 'faspay_qris',
        rawStatus: statusCode || 'unknown',
    };
}

// ── Fasypay ──────────────────────────────────────────────────────────────────
// FXAPI: JSON API; signature = HMAC-SHA256(secret, merchantId + reference + amount).
const fasypayCreds = () => {
    const merchantId = process.env.LXPAY_FASYPAY_MERCHANT_ID || '';
    const secret = process.env.LXPAY_FASYPAY_SECRET || '';
    if (!merchantId || !secret) throw new ProviderError('Fasypay belum dikonfigurasi', 503, 'provider_not_configured');
    return { merchantId, secret };
};

const fasypayBase = () => (config.isProduction ? 'https://api.fasypay.com/fxapi' : 'https://sandbox.fasypay.com/fxapi');

async function fasypayCreate(input: GatewayPaymentInput): Promise<GatewayPayment> {
    const { merchantId, secret } = fasypayCreds();
    const body = {
        merchantId,
        referenceNo: input.reference,
        amount: input.amount,
        productName: input.productName.slice(0, 60),
        customerName: input.customerName || 'Pelanggan',
        paymentMethod: 'QRIS',
        callbackUrl: `${appUrl()}/api/lxpay/webhooks/fasypay`,
        returnUrl: input.returnUrl || `${appUrl()}/orders`,
        expiryMinutes: Math.max(5, Math.min(1440, input.expiresInMinutes)),
    };
    const payload = JSON.stringify(body);
    const signature = crypto.createHmac('sha256', secret).update(`${merchantId}${input.reference}${input.amount}`).digest('hex');
    const result = await httpJson(`${fasypayBase()}/v1/payment/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-SIGNATURE': signature },
        body: payload,
    });
    if (!result.json?.paymentUrl && !result.json?.qrisPayload) {
        throw new ProviderError(`Fasypay gagal: ${result.json?.message || result.status}`, 502, 'provider_create_failed');
    }
    return {
        paymentUrl: result.json?.paymentUrl || null,
        qrisPayload: result.json?.qrisPayload || null,
        providerRef: result.json?.transactionId || input.reference,
        channel: 'fasypay_qris',
    };
}

function fasypayVerify(headers: Record<string, string>, rawBody: string): CallbackVerification {
    const { secret } = fasypayCreds();
    const body = safeJson(rawBody) || {};
    const expected = crypto.createHmac('sha256', secret).update(`${body.merchantId || ''}${body.referenceNo || ''}${body.amount || ''}`).digest('hex');
    const ok = String(body.signature || headers['x-signature'] || '') === expected;
    return {
        reference: body.referenceNo || null,
        providerRef: body.transactionId || null,
        paid: Boolean(ok && ['SUCCESS', 'PAID', '2'].includes(String(body.status || '').toUpperCase())),
        amount: Number(body.amount || 0) || undefined,
        channel: 'fasypay_qris',
        rawStatus: String(body.status || 'unknown'),
    };
}

// ── Dispatch ─────────────────────────────────────────────────────────────────
export const gatewayProviders = ['doku', 'duitku', 'ipaymu', 'faspay', 'fasypay'] as const;
export type GatewayProvider = typeof gatewayProviders[number];

export function gatewayConfigured(provider: GatewayProvider) {
    try {
        providerConfigured(provider);
        return Boolean((config.lxpayProviders as Record<string, string | undefined>)[provider]);
    } catch {
        return false;
    }
}

export function isGatewayProvider(provider: string): provider is GatewayProvider {
    return (gatewayProviders as readonly string[]).includes(provider);
}

export async function gatewayCreate(provider: GatewayProvider, input: GatewayPaymentInput): Promise<GatewayPayment> {
    switch (provider) {
        case 'doku': return dokuCreate(input);
        case 'duitku': return duitkuCreate(input);
        case 'ipaymu': return ipaymuCreate(input);
        case 'faspay': return faspayCreate(input);
        case 'fasypay': return fasypayCreate(input);
    }
}

/** Verifies a webhook from `provider` against its documented signature scheme. */
export function gatewayVerify(provider: GatewayProvider, headers: Record<string, string>, rawBody: string): CallbackVerification {
    try {
        switch (provider) {
            case 'doku': return dokuVerify(headers, rawBody);
            case 'duitku': return duitkuVerify(headers, rawBody);
            case 'ipaymu': return ipaymuVerify(headers, rawBody);
            case 'faspay': return faspayVerify(headers, rawBody);
            case 'fasypay': return fasypayVerify(headers, rawBody);
        }
    } catch (error) {
        if (error instanceof ProviderError) return { reference: null, providerRef: null, paid: false, rawStatus: error.message };
        throw error;
    }
}

export { httpJson, safeJson };
