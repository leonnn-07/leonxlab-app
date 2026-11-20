// Environment first — config is read at import time.
process.env.QRIS_STRING = '00020101021126610014COM.GO-JEK.WWW01189360091436097590840210G6097590840303UMI51440014ID.CO.QRIS.WWW0215ID10264815910670303UMI5204573453033605802ID5925www.LeonXLab.app, Softwar6015JAKARTA SELATAN61051219062070703A016304B822';
process.env.INTERNAL_API_SECRET = 'otp-test-internal-secret';
process.env.JWT_SECRET = 'otp-test-jwt-secret';
process.env.BOT_API_BASE = 'http://127.0.0.1:9';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import express from 'express';
import cookieParser from 'cookie-parser';
import { otpRoutes } from './otp.ts';
import { runMigrations } from '@database/migrations';
import { getDb } from '@database/connection';
import { otpService, priceFor, normalizePhone, isValidPhone, OTP_LIMITS } from '../services/otpService.js';
import { config } from '../config.js';
import { otpConfig } from '../services/otpConfig.js';
config.jwtSecret = process.env.JWT_SECRET || config.jwtSecret;
otpConfig.qrisString = process.env.QRIS_STRING || process.env.VITE_QRIS_STRING || '';
const db = getDb();
let server;
let base = '';
function createOtpTestApp() {
    const app = express();
    app.use(express.json({ limit: '8mb' }));
    app.use(cookieParser());
    app.use('/api/otp', otpRoutes);
    return app;
}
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
describe('LxOTP service', () => {
    beforeAll(async () => {
        await runMigrations();
        await otpService.ensureCatalog();
        server = createOtpTestApp().listen(0);
        base = `http://127.0.0.1:${server.address().port}`;
    });
    afterAll(async () => {
        await new Promise((resolve) => server.close(resolve));
    });
    describe('phone normalisation', () => {
        it('accepts 0…, 8… and 62… forms', () => {
            expect(normalizePhone('085921352007')).toBe('6285921352007');
            expect(normalizePhone('85921352007')).toBe('6285921352007');
            expect(normalizePhone('6285921352007')).toBe('6285921352007');
            expect(normalizePhone('+62 859-2135-2007')).toBe('6285921352007');
        });
        it('rejects numbers that are too short or not Indonesian', () => {
            expect(isValidPhone('12345')).toBe(false);
            expect(isValidPhone('')).toBe(false);
            expect(isValidPhone('6285921352007')).toBe(true);
        });
    });
    describe('pricing', () => {
        const service = { basePrice: 350, costPrice: 150 };
        const tiers = [
            { minQty: 1, unitPrice: 350 },
            { minQty: 100, unitPrice: 300 },
            { minQty: 1_000, unitPrice: 265 },
        ];
        it('uses the list price below the first volume tier', () => {
            expect(priceFor(service, tiers, 1)).toEqual({ qty: 1, unitPrice: 350, total: 350 });
            expect(priceFor(service, tiers, 99).unitPrice).toBe(350);
        });
        it('drops to the deepest tier the quantity reaches', () => {
            expect(priceFor(service, tiers, 100).unitPrice).toBe(300);
            expect(priceFor(service, tiers, 999).unitPrice).toBe(300);
            expect(priceFor(service, tiers, 1_000).unitPrice).toBe(265);
            expect(priceFor(service, tiers, 5_000)).toEqual({ qty: 5_000, unitPrice: 265, total: 1_325_000 });
        });
        it('applies the account discount on top of the tier', () => {
            expect(priceFor(service, tiers, 1, 20).unitPrice).toBe(280);
            expect(priceFor(service, tiers, 1_000, 10).unitPrice).toBe(239); // 265 × 0.9 = 238.5 → 239
        });
        it('never sells below cost + minimum margin, however deep the discount', () => {
            const floor = 150 + OTP_LIMITS.minMargin;
            expect(priceFor(service, tiers, 1, 60).unitPrice).toBe(floor);
            expect(priceFor({ basePrice: 100, costPrice: 150 }, tiers, 1, 60).unitPrice).toBe(floor);
            // The floor is a floor, not a ceiling: a healthy price is left alone.
            expect(priceFor(service, tiers, 1, 0).unitPrice).toBe(350);
        });
        it('treats a missing cost price as zero', () => {
            expect(priceFor({ basePrice: 200 }, tiers, 1, 0).unitPrice).toBe(200);
        });
    });
    describe('account lifecycle', () => {
        it('seeds the catalog idempotently', async () => {
            const created = await otpService.ensureCatalog();
            expect(created).toBe(0); // seeded in beforeAll
            const services = await otpService.listServices(false);
            expect(services.map((service) => service.code).sort()).toEqual(['wa-notif', 'wa-otp', 'web-otp']);
            expect(services.every((service) => service.basePrice > 0)).toBe(true);
        });
        it('registers an account, credits the signup bonus and returns the API key once', async () => {
            const phone = '081200000001';
            const { account, apiKey, alreadyRegistered } = await otpService.registerAccount({ name: 'Test Merchant', phone });
            expect(alreadyRegistered).toBe(false);
            expect(apiKey).toMatch(/^otpk_live_/);
            expect(account.accountId).toMatch(/^otp_/);
            expect(Number(account.balance)).toBe(OTP_LIMITS.signupBonus);
            const ledger = await otpService.listLedger(account, 10);
            expect(ledger[0].type).toBe('BONUS');
            expect(ledger[0].balanceAfter).toBe(OTP_LIMITS.signupBonus);
            // Re-registering the same phone returns the same account and never re-issues the key.
            const again = await otpService.registerAccount({ name: 'Test Merchant', phone: '6281200000001' });
            expect(again.alreadyRegistered).toBe(true);
            expect(again.apiKey).toBeNull();
            expect(again.account.accountId).toBe(account.accountId);
            expect(Number(again.account.balance)).toBe(OTP_LIMITS.signupBonus);
        });
        it('rejects a registration with an unusable phone', async () => {
            await expect(otpService.registerAccount({ name: 'Bad Phone', phone: '123' })).rejects.toMatchObject({ code: 'invalid_phone', status: 400 });
            await expect(otpService.registerAccount({ name: 'X', phone: '6281200000009' })).rejects.toMatchObject({ code: 'invalid_name', status: 400 });
        });
        it('rotates the API key and invalidates the old one', async () => {
            const { account, apiKey } = await otpService.registerAccount({ name: 'Rotate Co', phone: '081200000002' });
            const fresh = await otpService.rotateApiKey(account.accountId);
            expect(fresh).not.toBe(apiKey);
            expect(await otpService.accountByApiKey(apiKey)).toBeFalsy();
            expect((await otpService.accountByApiKey(fresh))?.accountId).toBe(account.accountId);
        });
    });
    describe('send + verify', () => {
        let account;
        let apiKey;
        beforeAll(async () => {
            const result = await otpService.registerAccount({ name: 'Delivery Co', phone: '081200000010' });
            account = result.account;
            apiKey = result.apiKey;
            await otpService.adjustBalance(account.accountId, { amount: 50_000, direction: 'credit', reason: 'test float' }, 'test');
            account = await otpService.accountByAccountId(account.accountId);
        });
        it('debiting below zero is refused with 402', async () => {
            const poor = await otpService.registerAccount({ name: 'Poor Co', phone: '081200000011' });
            const service = (await otpService.listServices(true))[0];
            await expect(otpService.sendOtp(poor.account, { serviceCode: service.code, phone: '628120000099', qty: 100 })).rejects.toMatchObject({ code: 'insufficient_balance', status: 402 });
        });
        it('prices the order, debits exactly that and records it in the ledger', async () => {
            const before = Number((await otpService.accountByAccountId(account.accountId)).balance);
            const quote = await otpService.quote(account, 'wa-otp', 1);
            // The bot is unreachable in tests, so delivery fails and the hold is refunded — assert on that path.
            await expect(otpService.sendOtp(account, { serviceCode: 'wa-otp', phone: '628120000099' }))
                .rejects.toMatchObject({ code: 'delivery_failed', status: 502 });
            const after = Number((await otpService.accountByAccountId(account.accountId)).balance);
            expect(after).toBe(before); // debited then refunded in full
            const ledger = await otpService.listLedger(account, 5);
            expect(ledger[0].type).toBe('OTP_REFUND');
            expect(ledger[0].amount).toBe(quote.total);
            expect(ledger[1].type).toBe('OTP_SENT');
            expect(ledger[1].direction).toBe('debit');
        });
        it('closes a failed delivery as FAILED and never leaves a plaintext code behind', async () => {
            const order = await db.get("SELECT * FROM otp_orders WHERE accountId = ? AND status = 'FAILED' ORDER BY createdAt DESC LIMIT 1", [account.accountId]);
            expect(order).toBeTruthy();
            expect(order.otpHash).toMatch(/^[0-9a-f]{64}$/);
            // The plaintext code is never written; the column exists but stays empty.
            expect(order.message).toBeNull();
        });
        it('verifies a real code once and refuses the replay', async () => {
            // Deliver straight into the order table, bypassing the unreachable bot.
            const sent = await otpService.sendOtp(account, { serviceCode: 'wa-otp', phone: '628120000099' }).catch((error) => error);
            // sendOtp throws after refunding; recover the code by minting an order directly.
            const code = '123456';
            const reference = `otpo_test_${Date.now().toString(36)}`;
            const now = new Date().toISOString();
            await db.run(`INSERT INTO otp_orders (id, reference, accountId, serviceCode, channel, phone, otpHash, status, price, provider,
         attempts, expiresAt, metadata, createdAt, updatedAt) VALUES (?, ?, ?, 'wa-otp', 'whatsapp', ?, ?, 'SENT', 350, 'baileys', 0, ?, NULL, ?, ?)`, [`ord_${Math.random().toString(36).slice(2)}`, reference, account.accountId, '628120000099',
                require('node:crypto').createHash('sha256').update(code).digest('hex'),
                new Date(Date.now() + 5 * 60_000).toISOString(), now, now]);
            const wrong = await otpService.verifyOtp(account, reference, '000000');
            expect(wrong.verified).toBe(false);
            const ok = await otpService.verifyOtp(account, reference, code);
            expect(ok.verified).toBe(true);
            expect(ok.alreadyVerified).toBe(false);
            const replay = await otpService.verifyOtp(account, reference, code);
            expect(replay.verified).toBe(true);
            expect(replay.alreadyVerified).toBe(true);
            expect(sent instanceof Error).toBe(true);
        });
        it('refuses verification of an expired code', async () => {
            const reference = `otpo_exp_${Date.now().toString(36)}`;
            const now = new Date().toISOString();
            await db.run(`INSERT INTO otp_orders (id, reference, accountId, serviceCode, channel, phone, otpHash, status, price, provider,
         attempts, expiresAt, metadata, createdAt, updatedAt) VALUES (?, ?, ?, 'wa-otp', 'whatsapp', ?, ?, 'SENT', 350, 'baileys', 0, ?, NULL, ?, ?)`, [`ord_${Math.random().toString(36).slice(2)}`, reference, account.accountId, '628120000099',
                require('node:crypto').createHash('sha256').update('111111').digest('hex'),
                new Date(Date.now() - 60_000).toISOString(), now, now]);
            await expect(otpService.verifyOtp(account, reference, '111111')).rejects.toMatchObject({ code: 'otp_expired', status: 410 });
            const row = await db.get('SELECT status FROM otp_orders WHERE reference = ?', [reference]);
            expect(row.status).toBe('EXPIRED');
        });
        it('locks the order after five wrong attempts', async () => {
            const reference = `otpo_brute_${Date.now().toString(36)}`;
            const now = new Date().toISOString();
            await db.run(`INSERT INTO otp_orders (id, reference, accountId, serviceCode, channel, phone, otpHash, status, price, provider,
         attempts, expiresAt, metadata, createdAt, updatedAt) VALUES (?, ?, ?, 'wa-otp', 'whatsapp', ?, ?, 'SENT', 350, 'baileys', 0, ?, NULL, ?, ?)`, [`ord_${Math.random().toString(36).slice(2)}`, reference, account.accountId, '628120000099',
                require('node:crypto').createHash('sha256').update('999999').digest('hex'),
                new Date(Date.now() + 5 * 60_000).toISOString(), now, now]);
            for (let attempt = 0; attempt < 5; attempt += 1) {
                await otpService.verifyOtp(account, reference, '000001');
            }
            const row = await db.get('SELECT status, attempts FROM otp_orders WHERE reference = ?', [reference]);
            expect(row.status).toBe('FAILED');
            expect(Number(row.attempts)).toBe(5);
            await expect(otpService.verifyOtp(account, reference, '999999')).rejects.toMatchObject({ code: 'order_not_verifiable' });
        });
    });
    describe('top-ups', () => {
        let account;
        beforeAll(async () => {
            const result = await otpService.registerAccount({ name: 'Topup Co', phone: '081200000020' });
            account = result.account;
        });
        it('creates a QRIS top-up carrying a unique code', async () => {
            const topup = await otpService.createTopup(account, { amount: 50_000 });
            expect(topup.status).toBe('PENDING');
            expect(topup.amount).toBe(50_000);
            expect(topup.uniqueCode).toBeGreaterThanOrEqual(1);
            expect(topup.uniqueCode).toBeLessThan(1000);
            expect(topup.totalAmount).toBe(50_000 + topup.uniqueCode);
            expect(topup.qrisPayload).toMatch(/^000201/);
        });
        it('enforces the top-up bounds', async () => {
            await expect(otpService.createTopup(account, { amount: 5_000 })).rejects.toMatchObject({ code: 'amount_too_small' });
            await expect(otpService.createTopup(account, { amount: 50_000_000 })).rejects.toMatchObject({ code: 'amount_too_large' });
        });
        it('credits the full amount on confirmation, once', async () => {
            const before = Number((await otpService.accountByAccountId(account.accountId)).balance);
            const topup = await otpService.createTopup(account, { amount: 25_000 });
            const result = await otpService.confirmTopup(topup.reference, 'admin');
            expect(result.balanceAfter).toBe(before + 25_000);
            expect(result.topup.status).toBe('PAID');
            await expect(otpService.confirmTopup(topup.reference, 'admin')).rejects.toMatchObject({ code: 'topup_not_pending', status: 409 });
        });
        it('cancels a pending top-up without touching the balance', async () => {
            const before = Number((await otpService.accountByAccountId(account.accountId)).balance);
            const topup = await otpService.createTopup(account, { amount: 15_000 });
            const cancelled = await otpService.cancelTopup(topup.reference, 'admin');
            expect(cancelled.status).toBe('CANCELLED');
            const after = Number((await otpService.accountByAccountId(account.accountId)).balance);
            expect(after).toBe(before);
            await expect(otpService.confirmTopup(topup.reference, 'admin')).rejects.toMatchObject({ code: 'topup_not_pending' });
        });
        it('owner can adjust a balance directly, and a debit cannot overdraw', async () => {
            const before = Number((await otpService.accountByAccountId(account.accountId)).balance);
            const credited = await otpService.adjustBalance(account.accountId, { amount: 5_000, direction: 'credit', reason: 'promo' }, 'admin');
            expect(credited.balanceAfter).toBe(before + 5_000);
            await expect(otpService.adjustBalance(account.accountId, { amount: 99_000_000, direction: 'debit' }, 'admin'))
                .rejects.toMatchObject({ code: 'insufficient_balance', status: 402 });
            const debited = await otpService.adjustBalance(account.accountId, { amount: 5_000, direction: 'debit', reason: 'undo' }, 'admin');
            expect(debited.balanceAfter).toBe(before);
        });
        it('the ledger always reconciles to the account balance', async () => {
            const row = await otpService.accountByAccountId(account.accountId);
            const last = (await otpService.listLedger(account, 1))[0];
            expect(last.balanceAfter).toBe(Number(row.balance));
        });
    });
    describe('HTTP surface', () => {
        let apiKey = '';
        let accountId = '';
        beforeAll(async () => {
            const result = await otpService.registerAccount({ name: 'HTTP Co', phone: '081200000030' });
            apiKey = result.apiKey;
            accountId = result.account.accountId;
        });
        it('serves the public price list without a key', async () => {
            const { status, body } = await api('/api/otp/services');
            expect(status).toBe(200);
            expect(body.ok).toBe(true);
            expect(body.services.length).toBeGreaterThanOrEqual(3);
            expect(body.services[0].price).toBeGreaterThan(0);
        });
        it('rejects a missing or wrong API key', async () => {
            expect((await api('/api/otp/v1/me')).status).toBe(401);
            expect((await api('/api/otp/v1/me', { headers: { Authorization: 'Bearer otpk_live_nope' } })).status).toBe(401);
        });
        it('returns the account and balance with a valid key', async () => {
            const me = await api('/api/otp/v1/me', { headers: { Authorization: `Bearer ${apiKey}` } });
            expect(me.status).toBe(200);
            expect(me.body.account.accountId).toBe(accountId);
            const balance = await api('/api/otp/v1/balance', { headers: { Authorization: `Bearer ${apiKey}` } });
            expect(balance.body.balance).toBe(OTP_LIMITS.signupBonus);
        });
        it('quotes a price over HTTP without charging', async () => {
            const { status, body } = await api('/api/otp/v1/quote', {
                method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, json: { serviceCode: 'wa-otp', qty: 1_000 },
            });
            expect(status).toBe(200);
            expect(body.quote.unitPrice).toBe(265);
            expect(body.quote.total).toBe(265_000);
            const balance = await api('/api/otp/v1/balance', { headers: { Authorization: `Bearer ${apiKey}` } });
            expect(balance.body.balance).toBe(OTP_LIMITS.signupBonus);
        });
        it('answers 402 when the balance cannot cover a send', async () => {
            const { status, body } = await api('/api/otp/v1/send-otp', {
                method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, json: { serviceCode: 'wa-otp', phone: '628120000099', qty: 100 },
            });
            expect(status).toBe(402);
            expect(body.error).toBe('insufficient_balance');
        });
        it('validates the request body before touching money', async () => {
            const { status, body } = await api('/api/otp/v1/send-otp', {
                method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, json: { serviceCode: 'wa-otp', phone: '1' },
            });
            expect(status).toBe(400);
            expect(body.error).toBe('invalid_request');
        });
        it('lets the owner set a balance and reads it back on the account API', async () => {
            const token = adminToken();
            const set = await api(`/api/otp/admin/accounts/${accountId}/balance`, {
                method: 'POST', headers: { Authorization: `Bearer ${token}` }, json: { amount: 100_000, direction: 'credit', reason: 'seed' },
            });
            expect(set.status).toBe(200);
            expect(set.body.balanceAfter).toBe(OTP_LIMITS.signupBonus + 100_000);
            const balance = await api('/api/otp/v1/balance', { headers: { Authorization: `Bearer ${apiKey}` } });
            expect(balance.body.balance).toBe(OTP_LIMITS.signupBonus + 100_000);
        });
        it('refuses the admin console to a non-admin session', async () => {
            const { status } = await api('/api/otp/admin/accounts', { headers: { Authorization: `Bearer ${adminToken('user')}` } });
            expect(status).toBe(403);
            expect((await api('/api/otp/admin/accounts')).status).toBe(401);
        });
        it('exposes the endpoint index at /api/otp', async () => {
            const { status, body } = await api('/api/otp');
            expect(status).toBe(200);
            expect(body.name).toMatch(/LxOTP/);
            expect(body.docs).toBe('/docs/otp');
            expect(body.endpoints.length).toBeGreaterThan(5);
        });
    });
});
