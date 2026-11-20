import { config } from '../config.js';
import { requestWaGateway } from './waGatewayClient.js';

/** Calls the in-dyno WhatsApp bot. Failures are logged, never thrown: payments must not depend on WhatsApp. */
async function callBot(path: string, body: Record<string, unknown>, attempts = 3) {
  let lastError = '';
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await requestWaGateway(path, {
        method: 'POST',
        body,
        timeoutMs: 10_000,
      });
      return true;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
  }
  console.error(`[notify] ${path} failed: ${lastError}`);
  return false;
}

export function orderUrl(orderId: string) {
  return `${config.appUrl.replace(/\/$/, '')}/orders/${orderId}`;
}

export function notifyOwnerPaymentProof(input: { orderId: string; customerName: string; amount: number; proofUrl: string; productName: string }) {
  return callBot('/bot/notify-new-payment', { ...input, orderUrl: orderUrl(input.orderId) });
}

export function notifyLicenseIssued(input: { orderId: string; waNumber?: string | null; customerName: string; productName: string; compactCode: string; expiresAt: string | null; amount: number; provider: string; kind?: 'donasix3' | 'license-manager' | 'releasehub' }) {
  return callBot('/bot/notify-license', { ...input, orderUrl: orderUrl(input.orderId) });
}

export function notifyLxpayPaid(input: { reference: string; merchantName: string; merchantWa?: string | null; amount: number; amountWithCode: number; uniqueCode: number; netAmount: number; paidAt: string | null }) {
  return callBot('/bot/notify-lxpay', input);
}
