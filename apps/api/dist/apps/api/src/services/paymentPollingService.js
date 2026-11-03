"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startPaymentPolling = startPaymentPolling;
exports.stopPaymentPolling = stopPaymentPolling;
exports.getPaymentIntegrationStatus = getPaymentIntegrationStatus;
exports.savePaymentSettings = savePaymentSettings;
const connection_1 = require("@database/connection");
const config_js_1 = require("../config.js");
const orderService_js_1 = require("./orderService.js");
let pollTimer = null;
let reconcileTimer = null;
let polling = false;
let reconciling = false;
let lastHealthCheck = 0;
let lastHealthAttempt = 0;
let integrationStatus = 'disabled';
let lastError = '';
async function readSettings() {
    const row = await (0, connection_1.getDb)().get('SELECT * FROM payment_integration_settings WHERE id = 1');
    const merchantId = row?.merchantId || config_js_1.config.paymentMerchantId;
    const bearerToken = row?.bearerToken || config_js_1.config.paymentBearerToken;
    const refreshCookie = row?.refreshCookie || config_js_1.config.paymentRefreshCookie;
    const browserId = row?.browserId || config_js_1.config.paymentBrowserId;
    if (!merchantId || !bearerToken || !refreshCookie)
        return null;
    return { merchantId, bearerToken, refreshCookie, browserId, amountScale: Number(row?.amountScale || config_js_1.config.paymentAmountScale || 100) };
}
function transactionRows(body) {
    if (Array.isArray(body))
        return body;
    for (const candidate of [body?.transaction_history, body?.transactions, body?.data?.transaction_history, body?.data?.transactions]) {
        if (Array.isArray(candidate))
            return candidate;
    }
    return [];
}
async function fetchTransactions(settings) {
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
    const response = await fetch(`${config_js_1.config.paymentTransactionsUrl}?${params}`, {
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
    if (!response.ok)
        throw new Error(`Payment provider returned HTTP ${response.status}`);
    integrationStatus = 'ok';
    return transactionRows(await response.json());
}
async function pollGopayOrders() {
    if (polling)
        return;
    polling = true;
    try {
        const settings = await readSettings();
        if (!settings) {
            integrationStatus = 'disabled';
            return;
        }
        const db = (0, connection_1.getDb)();
        const now = new Date().toISOString();
        const pending = await db.all("SELECT * FROM payments WHERE provider = 'gopay' AND status = 'PENDING' AND (expiresAt IS NULL OR expiresAt > ?)", [now]);
        if (Date.now() - lastHealthAttempt < config_js_1.config.paymentHealthIntervalMs && !pending.length)
            return;
        lastHealthAttempt = Date.now();
        const transactions = await fetchTransactions(settings);
        lastHealthCheck = Date.now();
        lastError = '';
        for (const payment of pending) {
            const expected = Math.round(Number(payment.amount) * settings.amountScale);
            const match = transactions.find((t) => ['SETTLEMENT', 'CAPTURE'].includes(String(t.action_status || '').toUpperCase()) && Number(t.amount) === expected);
            if (!match)
                continue;
            const transactionId = String(match.id || '');
            if (transactionId) {
                const used = await db.get("SELECT id FROM orders WHERE paymentTransactionId = ? AND paymentProvider = 'gopay'", [transactionId]);
                if (used)
                    continue;
            }
            await db.run("UPDATE payments SET status = 'PAID', paidAt = ?, metadata = ?, updatedAt = ? WHERE id = ?", [now, JSON.stringify({ gopayTransactionId: transactionId || null }), now, payment.id]);
            await orderService_js_1.orderService.markPaidAndIssue(payment.orderId, { provider: 'gopay', providerRef: payment.providerRef, actor: 'gopay-poller' });
            if (transactionId)
                await db.run('UPDATE orders SET paymentTransactionId = ? WHERE id = ?', [transactionId, payment.orderId]);
        }
    }
    catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        if (integrationStatus !== 'unauthorized')
            integrationStatus = 'error';
        console.error('[gopay-poller]', lastError);
    }
    finally {
        polling = false;
    }
}
async function reconcileCycle() {
    if (reconciling)
        return;
    reconciling = true;
    try {
        await orderService_js_1.orderService.reconcilePakasir();
        await orderService_js_1.orderService.expireStaleOrders();
    }
    catch (error) {
        console.error('[payments] reconcile cycle failed:', error instanceof Error ? error.message : error);
    }
    finally {
        reconciling = false;
    }
}
function startPaymentPolling() {
    if (pollTimer)
        return;
    pollTimer = setInterval(() => void pollGopayOrders(), config_js_1.config.paymentPollIntervalMs);
    reconcileTimer = setInterval(() => void reconcileCycle(), config_js_1.config.pakasirReconcileIntervalMs);
    pollTimer.unref();
    reconcileTimer.unref();
    void reconcileCycle();
}
function stopPaymentPolling() {
    if (pollTimer)
        clearInterval(pollTimer);
    if (reconcileTimer)
        clearInterval(reconcileTimer);
    pollTimer = null;
    reconcileTimer = null;
}
function getPaymentIntegrationStatus() {
    return { status: integrationStatus, lastHealthCheck, lastError, polling: Boolean(polling) };
}
async function savePaymentSettings(input) {
    const current = (await readSettings()) || {
        merchantId: '', bearerToken: '', refreshCookie: '', browserId: '', amountScale: config_js_1.config.paymentAmountScale || 100,
    };
    const next = {
        ...current,
        ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)),
    };
    await (0, connection_1.getDb)().run(`INSERT INTO payment_integration_settings (id, merchantId, bearerToken, refreshCookie, browserId, amountScale, updatedAt)
     VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET merchantId = excluded.merchantId, bearerToken = excluded.bearerToken, refreshCookie = excluded.refreshCookie,
       browserId = excluded.browserId, amountScale = excluded.amountScale, updatedAt = excluded.updatedAt`, [next.merchantId, next.bearerToken, next.refreshCookie, next.browserId, next.amountScale, new Date().toISOString()]);
    integrationStatus = 'disabled';
    lastError = '';
}
