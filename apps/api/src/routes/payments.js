import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { getDb } from '@database/connection';
import { asyncRoute } from '../middleware/auth.js';
import { config } from '../config.js';
import { getPakasirStatus, isPakasirConfigured, verifyPakasirWebhookSecret } from '../services/pakasirService.js';
import { orderService } from '../services/orderService.js';
export const paymentRoutes = Router();
/**
 * Pakasir webhook (configure in the Pakasir project as https://leonxlab.app/api/payments/pakasir/webhook).
 * Verification layers: X-Secret header → known transaction → amount match → sandbox policy →
 * confirmation with the transaction-status API. Processing is idempotent per txn_id.
 */
paymentRoutes.post('/pakasir/webhook', asyncRoute(async (req, res) => {
    if (!config.pakasirWebhookSecret) {
        console.error('[pakasir-webhook] PAKASIR_WEBHOOK_SECRET is not configured; rejecting webhook');
        return res.status(503).json({ ok: false });
    }
    if (!verifyPakasirWebhookSecret(req.headers['x-secret'])) {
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
    const db = getDb();
    const eventKey = `pakasir:${txnId}:${status}`;
    const recorded = await db.run('INSERT INTO webhook_events (id, provider, eventKey, payload, receivedAt) VALUES (?, ?, ?, ?, ?) ON CONFLICT (eventKey) DO NOTHING', [randomUUID(), 'pakasir', eventKey, JSON.stringify(body).slice(0, 4000), new Date().toISOString()]);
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
    if (body.is_sandbox === true && !config.pakasirAllowSandbox)
        return finish('sandbox-rejected');
    // Defense in depth: ask Pakasir directly. If the status API is unreachable the authenticated
    // webhook is accepted; the reconciler would also have caught a completed transaction later.
    if (isPakasirConfigured()) {
        try {
            const confirmed = await getPakasirStatus(txnId);
            if (confirmed.status !== 'completed')
                return finish(`not-confirmed:${confirmed.status}`);
        }
        catch (error) {
            console.warn('[pakasir-webhook] status confirmation unavailable:', error instanceof Error ? error.message : error);
        }
    }
    const result = await orderService.markPaidAndIssue(payment.orderId, { provider: 'pakasir', providerRef: payment.providerRef || txnId, actor: 'pakasir-webhook' });
    if (!result.ok)
        return finish(`error:${result.error}`, 500);
    return finish(result.alreadyPaid ? 'already-paid' : 'paid');
}));
