// Environment first — config is read at import time.
process.env.QRIS_STRING = '00020101021126610014COM.GO-JEK.WWW01189360091436097590840210G6097590840303UMI51440014ID.CO.QRIS.WWW0215ID10264815910670303UMI5204573453033605802ID5925www.LeonXLab.app, Softwar6015JAKARTA SELATAN61051219062070703A016304B822';
process.env.INTERNAL_API_SECRET = 'lxpay-test-internal-secret';
process.env.JWT_SECRET = 'lxpay-test-jwt-secret';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { createApp } from '../index.ts';
import { runMigrations } from '@database/migrations';
import { getDb } from '@database/connection';
import { lxpayService, computeFees, uniqueCodeWidth } from '../services/lxpayService.js';
import { config } from '../config.js';
const db = getDb();
let server;
let base = '';
function adminToken(role = 'admin') {
    return jwt.sign({ sub: 'test-admin', role, phone: '6285921352007' }, config.jwtSecret);
}
async function api(path, init = {}) {
    const response = await fetch(`${base}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
        body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : {} };
}
describe('LxPay gateway', () => {
    beforeAll(async () => {
        await runMigrations();
        server = createApp().listen(0);
        base = `http://127.0.0.1:${server.address().port}`;
    });
    afterAll(async () => {
        await new Promise((resolve) => server.close(resolve));
    });
    describe('fee math (both bearers)', () => {
        it('customer mode marks up whole rupiah', () => {
            const { gross, feeAmount, credit } = computeFees(100_000, 'customer', 1);
            expect(gross).toBe(101_000);
            expect(feeAmount).toBe(1_000);
            expect(credit).toBe(100_000);
        });
        it('platform mode deducts tax from merchant credit', () => {
            const { gross, feeAmount, credit } = computeFees(100_000, 'platform', 1);
            expect(gross).toBe(100_000);
            expect(feeAmount).toBe(1_000);
            expect(credit).toBe(99_000);
        });
        it('unique code width drops to 3 once platform float >= Rp90.000', () => {
            expect(uniqueCodeWidth(89_999)).toBe(4);
            expect(uniqueCodeWidth(90_000)).toBe(3);
            expect(uniqueCodeWidth(90_001)).toBe(3);
        });
    });
    describe('merchant registration + API', () => {
        let merchant;
        let apiKey;
        it('registers a merchant and returns an API key once', async () => {
            const result = await lxpayService.registerMerchant({
                name: 'Toko Contoh',
                businessName: 'CV Contoh',
                waNumber: '081234567890',
                feeMode: 'customer',
            });
            expect(result.alreadyRegistered).toBe(false);
            expect(result.apiKey).toMatch(/^xpk_live_/);
            merchant = result.merchant;
            apiKey = result.apiKey;
            expect(merchant.status).toBe('active');
            expect(merchant.feeMode).toBe('customer');
        });
        it('re-registering the same WhatsApp number returns the existing merchant', async () => {
            const result = await lxpayService.registerMerchant({
                name: 'Toko Contoh',
                waNumber: '081234567890',
            });
            expect(result.alreadyRegistered).toBe(true);
            expect(result.apiKey).toBeNull();
            expect(result.merchant.merchantId).toBe(merchant.merchantId);
        });
        it('rejects invalid WhatsApp number', async () => {
            await expect(lxpayService.registerMerchant({ name: 'Toko Valid', waNumber: '0812' })).rejects.toMatchObject({
                code: 'invalid_wa_number',
            });
        });
    });
    describe('merchant API v1 (Bearer xpk_live_)', () => {
        let merchant;
        let apiKey;
        beforeAll(async () => {
            const result = await lxpayService.registerMerchant({
                name: 'Toko API',
                waNumber: '081299990001',
                feeMode: 'platform',
                feePercent: 2,
            });
            merchant = result.merchant;
            apiKey = result.apiKey;
        });
        it('rejects calls without a valid API key', async () => {
            const res = await api('/api/lxpay/v1/me', { headers: { Authorization: 'Bearer wrong' } });
            expect(res.status).toBe(401);
            const res2 = await api('/api/lxpay/v1/me');
            expect(res2.status).toBe(401);
        });
        it('creates a PENDING transaction with unique code and QRIS', async () => {
            const res = await api('/api/lxpay/v1/transactions', {
                method: 'POST',
                headers: { Authorization: `Bearer ${apiKey}` },
                json: { amount: 100_000, reference: 'inv-001' },
            });
            expect(res.status).toBe(201);
            expect(res.body.ok).toBe(true);
            expect(res.body.transaction.status).toBe('PENDING');
            expect(res.body.transaction.reference).toBe('inv-001');
            expect(res.body.transaction.amount).toBe(100_000);
            // platform mode: merchant credited amount - 2% tax
            expect(res.body.transaction.feeAmount).toBe(2_000);
            expect(res.body.transaction.netAmount).toBe(98_000);
            expect(res.body.pay.amountWithCode).toBeGreaterThan(100_000);
            expect(res.body.pay.qrisPayload).toBeTruthy();
            expect(res.body.transaction.qrisPayload).toBeTruthy();
        });
        it('is idempotent per merchant + reference', async () => {
            const res = await api('/api/lxpay/v1/transactions', {
                method: 'POST',
                headers: { Authorization: `Bearer ${apiKey}` },
                json: { amount: 100_000, reference: 'inv-001' },
            });
            expect(res.status).toBe(200);
            expect(res.body.idempotent).toBe(true);
        });
        it('rejects reference taken by a completed transaction', async () => {
            // Mark the existing transaction PAID directly so the reference is taken.
            await db.run('UPDATE lxpay_transactions SET status = ? WHERE reference = ? AND merchantId = ?', ['PAID', 'inv-001', merchant.merchantId]);
            const res = await api('/api/lxpay/v1/transactions', {
                method: 'POST',
                headers: { Authorization: `Bearer ${apiKey}` },
                json: { amount: 100_000, reference: 'inv-001' },
            });
            expect(res.status).toBe(409);
            expect(res.body.error).toBe('reference_taken');
        });
    });
    describe('portal (requireUser)', () => {
        it('rejects unauthenticated access', async () => {
            const res = await api('/api/lxpay/portal/me');
            expect(res.status).toBe(401);
            const res2 = await api('/api/lxpay/portal/transactions', { method: 'POST', json: { amount: 500 } });
            expect(res2.status).toBe(401);
        });
    });
    describe('admin settlement', () => {
        let platform;
        let adminTokenValue;
        beforeAll(async () => {
            platform = await lxpayService.ensurePlatformMerchant(db);
            adminTokenValue = adminToken('admin');
        });
        it('settles statement lines FIFO against PENDING transactions and credits the platform float', async () => {
            await db.run('DELETE FROM lxpay_transactions WHERE merchantId = ?', [platform.merchantId]);
            await db.run('UPDATE lxpay_merchants SET balance = 0 WHERE merchantId = ?', [platform.merchantId]);
            // Two pending transactions with the same amountWithCode (gross + unique code).
            const t1 = (await lxpayService.createTransaction({
                merchant: platform, amount: 100_000, reference: 'settle-1', metadata: { orderId: 'order-1' },
            })).transaction;
            const t2 = (await lxpayService.createTransaction({
                merchant: platform, amount: 100_000, reference: 'settle-2', metadata: { orderId: 'order-2' },
            })).transaction;
            const res = await api(`/api/lxpay/admin/merchants/${encodeURIComponent(platform.merchantId)}/settle`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${adminTokenValue}` },
                json: { statement: `${t1.amountWithCode}\n${t2.amountWithCode}` },
            });
            expect(res.status).toBe(200);
            expect(res.body.ok).toBe(true);
            expect(res.body.settled).toHaveLength(2);
            expect(res.body.settled[0].reference).toBe('settle-1');
            expect(res.body.settled[1].reference).toBe('settle-2');
            const fresh = await db.get('SELECT balance FROM lxpay_merchants WHERE merchantId = ?', [platform.merchantId]);
            expect(fresh.balance).toBeGreaterThan(0);
        });
        it('leaves unmatched lines unmatched', async () => {
            const res = await api(`/api/lxpay/admin/merchants/${encodeURIComponent(platform.merchantId)}/settle`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${adminTokenValue}` },
                json: { statement: '999999999' },
            });
            expect(res.status).toBe(200);
            expect(res.body.unmatched).toHaveLength(1);
        });
        it('rejects settlement without admin', async () => {
            const res = await api(`/api/lxpay/admin/merchants/${encodeURIComponent(platform.merchantId)}/settle`, {
                method: 'POST',
                json: { statement: '1000' },
            });
            expect(res.status).toBe(401);
        });
    });
    describe('limits', () => {
        it('rejects amount below min', async () => {
            await expect(lxpayService.createTransaction({
                merchant: (await lxpayService.ensurePlatformMerchant(db)),
                amount: 100,
                reference: 'tiny-1',
            })).rejects.toMatchObject({ code: 'invalid_amount' });
        });
    });
});
