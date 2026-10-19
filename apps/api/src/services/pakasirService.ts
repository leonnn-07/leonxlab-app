import { timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

/**
 * Pakasir API v2 client (https://pakasir.com/p/create-transaction).
 * - Auth: `X-Api-Key` header; project slug in the path.
 * - Webhook: POST with `X-Secret` header, sent when a transaction completes.
 * - Rate limits: 2 req/s overall, one status check per transaction every 4 s.
 */

export type PakasirMethod = 'qris' | 'payment_link' | 'bri_va' | 'bni_va' | 'cimb_niaga_va' | 'danamon_va' | 'maybank_va' | 'bnc_va' | 'bsi_va' | 'muamalat_va' | 'ocbc_va';

export type PakasirTransaction = {
  txnId: string;
  orderId: string;
  amount: number;
  fee: number;
  totalPayment: number;
  method: string;
  qrString: string | null;
  vaNumber: string | null;
  paymentLink: string | null;
  expiredAt: string | null;
  isSandbox: boolean;
};

export type PakasirStatus = {
  txnId: string;
  orderId: string;
  amount: number;
  status: 'pending' | 'completed' | 'canceled' | string;
  isSandbox: boolean;
  completedAt: string | null;
};

export const PAKASIR_LIMITS: Record<string, { min: number; max: number }> = {
  qris: { min: 500, max: 10_000_000 },
  payment_link: { min: 500, max: 50_000_000 },
};

export class PakasirError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export function isPakasirConfigured() {
  return Boolean(config.pakasirSlug && config.pakasirApiKey);
}

function unwrap(body: any) {
  return body?.payment || body?.transaction || body?.data || body || {};
}

let lastRequestAt = 0;
async function throttle() {
  const wait = lastRequestAt + 550 - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();
}

async function request(path: string, init: RequestInit = {}) {
  await throttle();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(`${config.pakasirBaseUrl}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Api-Key': config.pakasirApiKey,
        ...(init.headers || {}),
      },
    });
    const text = await response.text();
    let body: any = {};
    try { body = text ? JSON.parse(text) : {}; } catch { body = { message: text.slice(0, 200) }; }
    if (!response.ok) throw new PakasirError(body?.message || body?.error || `Pakasir HTTP ${response.status}`, response.status);
    return body;
  } catch (error) {
    if (error instanceof PakasirError) throw error;
    throw new PakasirError(error instanceof Error ? error.message : String(error));
  } finally {
    clearTimeout(timer);
  }
}

export async function createPakasirTransaction(orderId: string, amount: number, method: PakasirMethod = config.pakasirMethod as PakasirMethod): Promise<PakasirTransaction> {
  if (!isPakasirConfigured()) throw new PakasirError('Pakasir is not configured');
  const limits = PAKASIR_LIMITS[method];
  if (limits && (amount < limits.min || amount > limits.max)) {
    throw new PakasirError(`Nominal ${amount} di luar batas ${method} (${limits.min}-${limits.max})`);
  }
  const body = await request(`/api/v2/create-transaction/${encodeURIComponent(config.pakasirSlug)}/${encodeURIComponent(orderId)}`, {
    method: 'POST',
    body: JSON.stringify({ method, amount: Math.round(amount) }),
  });
  const p = unwrap(body);
  const txnId = String(p.txn_id || p.txnId || '');
  if (!txnId) throw new PakasirError('Pakasir response has no txn_id');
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

export async function getPakasirStatus(txnId: string): Promise<PakasirStatus> {
  if (!isPakasirConfigured()) throw new PakasirError('Pakasir is not configured');
  const body = await request(`/api/v2/transaction-status/${encodeURIComponent(config.pakasirSlug)}/${encodeURIComponent(txnId)}`, { method: 'GET' });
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
export function verifyPakasirWebhookSecret(received: unknown) {
  const expected = config.pakasirWebhookSecret;
  if (!expected || typeof received !== 'string' || !received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function paymentLinkFor(txnId: string) {
  return `${config.pakasirBaseUrl}/pay-v2/${encodeURIComponent(txnId)}`;
}
