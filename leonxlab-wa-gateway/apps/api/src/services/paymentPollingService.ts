import { getDb } from '@database/connection';
import { config } from '../config.js';
import { orderService } from './orderService.js';

/**
 * GoPay merchant transaction polling — the backup payment path. Orders paid by static QRIS are
 * matched on their unique amount. Also hosts the shared background schedule (Pakasir reconcile,
 * order expiry).
 */

type PaymentSettings = {
  merchantId: string;
  bearerToken: string;
  refreshCookie: string;
  browserId: string;
  amountScale: number;
};

type PaymentTransaction = {
  id?: string;
  action_status?: string;
  amount?: number;
};

let pollTimer: NodeJS.Timeout | null = null;
let reconcileTimer: NodeJS.Timeout | null = null;
let polling = false;
let reconciling = false;
let lastHealthCheck = 0;
let lastHealthAttempt = 0;
let integrationStatus: 'disabled' | 'ok' | 'unauthorized' | 'error' = 'disabled';
let lastError = '';

async function readSettings(): Promise<PaymentSettings | null> {
  const row = await getDb().get('SELECT * FROM payment_integration_settings WHERE id = 1');
  const merchantId = row?.merchantId || config.paymentMerchantId;
  const bearerToken = row?.bearerToken || config.paymentBearerToken;
  const refreshCookie = row?.refreshCookie || config.paymentRefreshCookie;
  const browserId = row?.browserId || config.paymentBrowserId;
  if (!merchantId || !bearerToken || !refreshCookie) return null;
  return { merchantId, bearerToken, refreshCookie, browserId, amountScale: Number(row?.amountScale || config.paymentAmountScale || 100) };
}

function transactionRows(body: any): PaymentTransaction[] {
  if (Array.isArray(body)) return body;
  for (const candidate of [body?.transaction_history, body?.transactions, body?.data?.transaction_history, body?.data?.transactions]) {
    if (Array.isArray(candidate)) return candidate;
  }
  return [];
}

async function fetchTransactions(settings: PaymentSettings) {
  const end = new Date();
  const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
  const params = new URLSearchParams({
    from: '0',
    size: '100',
    statuses: 'SETTLEMENT,CAPTURE,REFUND,PARTIAL_REFUND',
    payment_types: 'QRIS,GOPAY,OFFLINE_CREDIT_CARD,OFFLINE_DEBIT_CARD,CREDIT_CARD',
    start_time: start.toISOString(),
    end_time: end.toISOString(),
    merchant_ids: settings.merchantId,
  });
  const response = await fetch(`${config.paymentTransactionsUrl}?${params}`, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: 'application/json',
      'Authentication-Type': 'go-id',
      Authorization: `Bearer ${settings.bearerToken}`,
      Cookie: `refresh_token=${settings.refreshCookie}; browser_id=${settings.browserId}; auth_method=goid; selected_country=ID`,
    },
  });
  if (response.status === 401) {
    integrationStatus = 'unauthorized';
    throw new Error('Payment provider credentials unauthorized');
  }
  if (!response.ok) throw new Error(`Payment provider returned HTTP ${response.status}`);
  integrationStatus = 'ok';
  return transactionRows(await response.json());
}

async function pollGopayOrders() {
  if (polling) return;
  polling = true;
  try {
    const settings = await readSettings();
    if (!settings) {
      integrationStatus = 'disabled';
      return;
    }
    const db = getDb();
    const now = new Date().toISOString();
    const pending = await db.all(
      "SELECT * FROM payments WHERE provider = 'gopay' AND status = 'PENDING' AND (expiresAt IS NULL OR expiresAt > ?)",
      [now],
    );
    if (Date.now() - lastHealthAttempt < config.paymentHealthIntervalMs && !pending.length) return;
    lastHealthAttempt = Date.now();
    const transactions = await fetchTransactions(settings);
    lastHealthCheck = Date.now();
    lastError = '';
    for (const payment of pending) {
      const expected = Math.round(Number(payment.amount) * settings.amountScale);
      const match = transactions.find((t) =>
        ['SETTLEMENT', 'CAPTURE'].includes(String(t.action_status || '').toUpperCase()) && Number(t.amount) === expected);
      if (!match) continue;
      const transactionId = String(match.id || '');
      if (transactionId) {
        const used = await db.get("SELECT id FROM orders WHERE paymentTransactionId = ? AND paymentProvider = 'gopay'", [transactionId]);
        if (used) continue;
      }
      await db.run("UPDATE payments SET status = 'PAID', paidAt = ?, metadata = ?, updatedAt = ? WHERE id = ?",
        [now, JSON.stringify({ gopayTransactionId: transactionId || null }), now, payment.id]);
      await orderService.markPaidAndIssue(payment.orderId, { provider: 'gopay', providerRef: payment.providerRef, actor: 'gopay-poller' });
      if (transactionId) await db.run('UPDATE orders SET paymentTransactionId = ? WHERE id = ?', [transactionId, payment.orderId]);
    }
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    if (integrationStatus !== 'unauthorized') integrationStatus = 'error';
    console.error('[gopay-poller]', lastError);
  } finally {
    polling = false;
  }
}

async function reconcileCycle() {
  if (reconciling) return;
  reconciling = true;
  try {
    await orderService.reconcilePakasir();
    await orderService.expireStaleOrders();
  } catch (error) {
    console.error('[payments] reconcile cycle failed:', error instanceof Error ? error.message : error);
  } finally {
    reconciling = false;
  }
}

export function startPaymentPolling() {
  if (pollTimer) return;
  pollTimer = setInterval(() => void pollGopayOrders(), config.paymentPollIntervalMs);
  reconcileTimer = setInterval(() => void reconcileCycle(), config.pakasirReconcileIntervalMs);
  pollTimer.unref();
  reconcileTimer.unref();
  void reconcileCycle();
}

export function stopPaymentPolling() {
  if (pollTimer) clearInterval(pollTimer);
  if (reconcileTimer) clearInterval(reconcileTimer);
  pollTimer = null;
  reconcileTimer = null;
}

export function getPaymentIntegrationStatus() {
  return { status: integrationStatus, lastHealthCheck, lastError, polling: Boolean(polling) };
}

export async function savePaymentSettings(input: Partial<PaymentSettings>) {
  const current = (await readSettings()) || {
    merchantId: '', bearerToken: '', refreshCookie: '', browserId: '', amountScale: config.paymentAmountScale || 100,
  };
  const next = {
    ...current,
    ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)),
  } as PaymentSettings;
  await getDb().run(
    `INSERT INTO payment_integration_settings (id, merchantId, bearerToken, refreshCookie, browserId, amountScale, updatedAt)
     VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET merchantId = excluded.merchantId, bearerToken = excluded.bearerToken, refreshCookie = excluded.refreshCookie,
       browserId = excluded.browserId, amountScale = excluded.amountScale, updatedAt = excluded.updatedAt`,
    [next.merchantId, next.bearerToken, next.refreshCookie, next.browserId, next.amountScale, new Date().toISOString()],
  );
  integrationStatus = 'disabled';
  lastError = '';
}
