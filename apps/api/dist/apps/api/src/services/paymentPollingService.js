"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startPaymentPolling = startPaymentPolling;
exports.getPaymentIntegrationStatus = getPaymentIntegrationStatus;
exports.savePaymentSettings = savePaymentSettings;
const connection_1 = require("@database/connection");
const config_js_1 = require("../config.js");
let pollTimer = null;
let healthTimer = null;
let polling = false;
let lastHealthCheck = 0;
let integrationStatus = 'disabled';
let lastError = '';
let lastHealthAttempt = 0;
function ensureColumns() {
    const db = (0, connection_1.getDatabase)();
    const columns = [
        ['paymentAmount', 'REAL'],
        ['paymentExpiresAt', 'TEXT'],
        ['paymentMatchedAt', 'TEXT'],
        ['paymentTransactionId', 'TEXT'],
    ];
    for (const [column, definition] of columns) {
        try {
            db.exec(`ALTER TABLE orders ADD COLUMN ${column} ${definition}`);
        }
        catch { /* already exists */ }
    }
}
function readSettings() {
    const db = (0, connection_1.getDatabase)();
    const row = db.prepare('SELECT * FROM payment_integration_settings WHERE id = 1').get();
    const merchantId = row?.merchantId || config_js_1.config.paymentMerchantId;
    const bearerToken = row?.bearerToken || config_js_1.config.paymentBearerToken;
    const refreshCookie = row?.refreshCookie || config_js_1.config.paymentRefreshCookie;
    const browserId = row?.browserId || config_js_1.config.paymentBrowserId;
    if (!merchantId || !bearerToken || !refreshCookie)
        return null;
    return {
        merchantId,
        bearerToken,
        refreshCookie,
        browserId,
        amountScale: Number(row?.amountScale || config_js_1.config.paymentAmountScale || 100),
    };
}
function transactionRows(body) {
    if (Array.isArray(body))
        return body;
    if (Array.isArray(body?.transaction_history))
        return body.transaction_history;
    if (Array.isArray(body?.transactions))
        return body.transactions;
    if (Array.isArray(body?.data?.transaction_history))
        return body.data.transaction_history;
    if (Array.isArray(body?.data?.transactions))
        return body.data.transactions;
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
async function approveOrder(orderId) {
    const response = await fetch(`http://127.0.0.1:${config_js_1.config.port}/api/orders/${encodeURIComponent(orderId)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
    });
    if (!response.ok)
        throw new Error(`Automatic approval failed with HTTP ${response.status}`);
}
async function pollPendingOrders() {
    if (polling)
        return;
    const settings = readSettings();
    if (!settings) {
        integrationStatus = 'disabled';
        return;
    }
    ensureColumns();
    const db = (0, connection_1.getDatabase)();
    const now = new Date().toISOString();
    db.prepare("UPDATE orders SET status = 'EXPIRED', updatedAt = ? WHERE status = 'WAITING_PAYMENT' AND paymentExpiresAt IS NOT NULL AND paymentExpiresAt <= ?").run(now, now);
    const orders = db.prepare("SELECT id, paymentAmount, paymentExpiresAt FROM orders WHERE status = 'WAITING_PAYMENT' AND paymentAmount IS NOT NULL AND (paymentExpiresAt IS NULL OR paymentExpiresAt > ?)").all(now);
    if (!orders.length)
        return;
    polling = true;
    try {
        const transactions = await fetchTransactions(settings);
        const pendingAmounts = new Map();
        for (const order of orders) {
            const expected = Math.round(Number(order.paymentAmount) * settings.amountScale);
            const matches = transactions.filter((transaction) => ['SETTLEMENT', 'CAPTURE'].includes(String(transaction.action_status || '').toUpperCase()) &&
                Number(transaction.amount) === expected);
            if (matches.length)
                pendingAmounts.set(expected, matches);
        }
        for (const order of orders) {
            const expected = Math.round(Number(order.paymentAmount) * settings.amountScale);
            const match = pendingAmounts.get(expected)?.[0];
            if (!match)
                continue;
            const transactionId = String(match.id || '');
            const duplicate = transactionId && db.prepare('SELECT id FROM orders WHERE paymentTransactionId = ?').get(transactionId);
            if (duplicate)
                continue;
            db.prepare('UPDATE orders SET paymentMatchedAt = ?, paymentTransactionId = ?, updatedAt = ? WHERE id = ?')
                .run(new Date().toISOString(), transactionId || null, new Date().toISOString(), order.id);
            await approveOrder(order.id);
        }
    }
    catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        if (integrationStatus !== 'unauthorized')
            integrationStatus = 'error';
        console.error('[payment-poller]', lastError);
    }
    finally {
        polling = false;
    }
}
async function healthCheck() {
    lastHealthAttempt = Date.now();
    const settings = readSettings();
    if (!settings) {
        integrationStatus = 'disabled';
        return;
    }
    try {
        await fetchTransactions(settings);
        lastHealthCheck = Date.now();
        lastError = '';
    }
    catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        console.error('[payment-health]', lastError);
    }
}
function startPaymentPolling() {
    if (pollTimer)
        return;
    ensureColumns();
    void pollPendingOrders();
    pollTimer = setInterval(() => void pollPendingOrders(), config_js_1.config.paymentPollIntervalMs);
    healthTimer = setInterval(() => {
        if (Date.now() - lastHealthAttempt >= config_js_1.config.paymentHealthIntervalMs)
            void healthCheck();
    }, 15_000);
}
function getPaymentIntegrationStatus() {
    return { status: integrationStatus, lastHealthCheck, lastError, polling: Boolean(polling) };
}
function savePaymentSettings(input) {
    const db = (0, connection_1.getDatabase)();
    const current = readSettings() || {
        merchantId: '', bearerToken: '', refreshCookie: '', browserId: '', amountScale: config_js_1.config.paymentAmountScale || 100,
    };
    const next = {
        ...current,
        ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)),
    };
    db.prepare(`INSERT INTO payment_integration_settings (id, merchantId, bearerToken, refreshCookie, browserId, amountScale, updatedAt)
    VALUES (1, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET merchantId=excluded.merchantId, bearerToken=excluded.bearerToken, refreshCookie=excluded.refreshCookie, browserId=excluded.browserId, amountScale=excluded.amountScale, updatedAt=excluded.updatedAt`)
        .run(next.merchantId, next.bearerToken, next.refreshCookie, next.browserId, next.amountScale, new Date().toISOString());
    integrationStatus = 'disabled';
    lastError = '';
}
