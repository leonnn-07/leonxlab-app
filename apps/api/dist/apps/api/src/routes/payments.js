"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentRoutes = void 0;
const express_1 = require("express");
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const auth_js_1 = require("../middleware/auth.js");
const config_js_1 = require("../config.js");
const pakasirService_js_1 = require("../services/pakasirService.js");
const orderService_js_1 = require("../services/orderService.js");
exports.paymentRoutes = (0, express_1.Router)();
/**
 * Pakasir webhook (configure in the Pakasir project as https://leonxlab.app/api/payments/pakasir/webhook).
 * Verification layers: X-Secret header → known transaction → amount match → sandbox policy →
 * confirmation with the transaction-status API. Processing is idempotent per txn_id.
 */
exports.paymentRoutes.post('/pakasir/webhook', (0, auth_js_1.asyncRoute)(async (req, res) => {
    if (!config_js_1.config.pakasirWebhookSecret) {
        console.error('[pakasir-webhook] PAKASIR_WEBHOOK_SECRET is not configured; rejecting webhook');
        return res.status(503).json({ ok: false });
    }
    if (!(0, pakasirService_js_1.verifyPakasirWebhookSecret)(req.headers['x-secret'])) {
        console.warn('[pakasir-webhook] invalid X-Secret from', req.ip);
        return res.status(401).json({ ok: false });
    }
    const body = req.body || {};
    const txnId = String(body.txn_id || '').trim();
    const orderCode = String(body.order_id || '').trim();
    const status = String(body.status || '').toLowerCase();
    const amount = Number(body.amount);
    if (!txnId || !orderCode)
        return res.status(400).json({ ok: false, error: 'txn_id and order_id are required' });
    const db = (0, connection_1.getDb)();
    const eventKey = `pakasir:${txnId}:${status}`;
    const recorded = await db.run('INSERT INTO webhook_events (id, provider, eventKey, payload, receivedAt) VALUES (?, ?, ?, ?, ?) ON CONFLICT (eventKey) DO NOTHING', [(0, node_crypto_1.randomUUID)(), 'pakasir', eventKey, JSON.stringify(body).slice(0, 4000), new Date().toISOString()]);
    const finish = async (result, httpStatus = 200) => {
        await db.run('UPDATE webhook_events SET processedAt = ?, result = ? WHERE eventKey = ?', [new Date().toISOString(), result, eventKey]);
        return res.status(httpStatus).json({ ok: httpStatus === 200, result });
    };
    if (!recorded.changes) {
        const previous = await db.get('SELECT result FROM webhook_events WHERE eventKey = ?', [eventKey]);
        if (previous?.result === 'paid' || previous?.result === 'already-paid')
            return res.json({ ok: true, result: 'duplicate' });
    }
    if (status !== 'completed')
        return finish(`ignored-status:${status || 'none'}`);
    const payment = await db.get(`SELECT pay.*, o.dx3Code FROM payments pay JOIN orders o ON o.id = pay.orderId
     WHERE pay.provider = 'pakasir' AND (pay.providerRef = ? OR o.dx3Code = ?) ORDER BY CASE WHEN pay.providerRef = ? THEN 0 ELSE 1 END LIMIT 1`, [txnId, orderCode, txnId]);
    if (!payment)
        return finish('unknown-transaction');
    if (payment.dx3Code !== orderCode)
        return finish('order-mismatch');
    if (![Math.round(Number(payment.amount)), Math.round(Number(payment.totalPayment))].includes(Math.round(amount))) {
        console.error(`[pakasir-webhook] amount mismatch ${txnId}: got ${amount}, expected ${payment.amount}`);
        return finish('amount-mismatch');
    }
    if (body.is_sandbox === true && !config_js_1.config.pakasirAllowSandbox)
        return finish('sandbox-rejected');
    // Defense in depth: ask Pakasir directly. If the status API is unreachable the authenticated
    // webhook is accepted; the reconciler would also have caught a completed transaction later.
    if ((0, pakasirService_js_1.isPakasirConfigured)()) {
        try {
            const confirmed = await (0, pakasirService_js_1.getPakasirStatus)(txnId);
            if (confirmed.status !== 'completed')
                return finish(`not-confirmed:${confirmed.status}`);
        }
        catch (error) {
            console.warn('[pakasir-webhook] status confirmation unavailable:', error instanceof Error ? error.message : error);
        }
    }
    const result = await orderService_js_1.orderService.markPaidAndIssue(payment.orderId, { provider: 'pakasir', providerRef: payment.providerRef || txnId, actor: 'pakasir-webhook' });
    if (!result.ok)
        return finish(`error:${result.error}`, 500);
    return finish(result.alreadyPaid ? 'already-paid' : 'paid');
}));
