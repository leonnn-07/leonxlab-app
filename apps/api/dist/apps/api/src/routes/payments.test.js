"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = require("node:crypto");
const vitest_1 = require("vitest");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
// Configuration is read at import time, so the environment is prepared before importing the app.
const firebaseKey = (0, node_crypto_1.generateKeyPairSync)('rsa', { modulusLength: 2048 });
process.env.PAKASIR_SLUG = 'leonxlab-app';
process.env.PAKASIR_API_KEY = 'test-api-key';
process.env.PAKASIR_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.INTERNAL_API_SECRET = 'internal-test-secret';
process.env.FIREBASE_WEB_API_KEY = 'test-web-api-key';
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    client_email: 'svc@leonxlab.iam.gserviceaccount.com',
    private_key: firebaseKey.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
});
const { createApp } = await import('../index.js');
const { runMigrations } = await import('@database/migrations');
const { getDb } = await import('@database/connection');
const { seedDefaultData } = await import('../seed.js');
const { decodeOfflineCode } = await import('@shared/licenseCode');
const { verifyLicensePayload } = await import('../services/licenseService.js');
const realFetch = globalThis.fetch;
let base = '';
let server;
const pakasir = { transactions: new Map(), failCreate: false, calls: [] };
function fakeResponse(status, body) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
(0, vitest_1.beforeAll)(async () => {
    globalThis.fetch = vitest_1.vi.fn(async (input, init) => {
        const url = String(input);
        if (url.startsWith('https://app.pakasir.com')) {
            pakasir.calls.push(`${init?.method || 'GET'} ${url}`);
            (0, vitest_1.expect)((init?.headers)['X-Api-Key']).toBe('test-api-key');
            const create = url.match(/\/api\/v2\/create-transaction\/leonxlab-app\/([^/]+)$/);
            if (create) {
                if (pakasir.failCreate)
                    return fakeResponse(500, { message: 'down' });
                const body = JSON.parse(String(init?.body));
                const txn = { txnId: `txn${pakasir.transactions.size + 1}`, orderId: decodeURIComponent(create[1]), amount: body.amount, status: 'pending' };
                pakasir.transactions.set(txn.txnId, txn);
                return fakeResponse(200, {
                    txn_id: txn.txnId, project: 'leonxlab-app', order_id: txn.orderId, amount: txn.amount, fee: 1000, total_payment: txn.amount + 1000,
                    payment_method: 'qris', qr_string: '00020101021226...', expired_at: new Date(Date.now() + 3_600_000).toISOString(), is_sandbox: false,
                });
            }
            const status = url.match(/\/api\/v2\/transaction-status\/leonxlab-app\/([^/]+)$/);
            if (status) {
                const txn = pakasir.transactions.get(decodeURIComponent(status[1]));
                if (!txn)
                    return fakeResponse(404, { message: 'not found' });
                return fakeResponse(200, { txn_id: txn.txnId, order_id: txn.orderId, amount: txn.amount, is_sandbox: false, status: txn.status, completed_at: null });
            }
            return fakeResponse(404, {});
        }
        if (url.includes('127.0.0.1:4002'))
            return fakeResponse(200, { ok: true });
        return realFetch(input, init);
    });
    await runMigrations();
    await seedDefaultData();
    server = createApp().listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
});
(0, vitest_1.afterAll)(async () => {
    globalThis.fetch = realFetch;
    await new Promise((resolve) => server.close(resolve));
});
(0, vitest_1.beforeEach)(() => {
    pakasir.failCreate = false;
});
async function api(path, init = {}) {
    const response = await realFetch(`${base}${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
        body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : {} };
}
async function checkout(extra = {}) {
    return api('/api/orders/checkout', {
        method: 'POST',
        json: { productSlug: 'donasix3', plan: 'monthly', title: 'JAMUAN KASIH', organizer: 'GETSEMANE', waNumber: '081234567890', ...extra },
    });
}
function webhook(txn, secret = 'test-webhook-secret', overrides = {}) {
    return api('/api/payments/pakasir/webhook', {
        method: 'POST',
        headers: { 'X-Secret': secret },
        json: { txn_id: txn.txnId, order_id: txn.orderId, amount: txn.amount, is_sandbox: false, status: 'completed', completed_at: new Date().toISOString(), ...overrides },
    });
}
(0, vitest_1.describe)('Pakasir checkout and webhook', () => {
    (0, vitest_1.it)('prices the order on the server and creates a Pakasir QRIS payment', async () => {
        const res = await checkout({ total: 1 });
        (0, vitest_1.expect)(res.status).toBe(201);
        (0, vitest_1.expect)(res.body.payment.provider).toBe('pakasir');
        (0, vitest_1.expect)(res.body.payment.amount).toBe(500000);
        (0, vitest_1.expect)(res.body.payment.totalPayment).toBe(501000);
        (0, vitest_1.expect)(res.body.payment.qrImage).toMatch(/^data:image\/svg\+xml;base64,/);
    });
    (0, vitest_1.it)('issues exactly one license per paid order, however many webhooks arrive', async () => {
        const res = await checkout();
        const orderId = res.body.orderId;
        const txn = [...pakasir.transactions.values()].find((t) => t.orderId === res.body.dx3Code);
        (0, vitest_1.expect)((await webhook(txn, 'wrong-secret')).status).toBe(401);
        (0, vitest_1.expect)((await webhook(txn, 'test-webhook-secret', { amount: 1 })).body.result).toBe('amount-mismatch');
        // Status API still says pending → not confirmed, nothing issued.
        (0, vitest_1.expect)((await webhook({ ...txn, txnId: txn.txnId }, 'test-webhook-secret', { status: 'completed' })).body.result).toBe('not-confirmed:pending');
        txn.status = 'completed';
        const results = await Promise.all([webhook(txn), webhook(txn), webhook(txn)]);
        (0, vitest_1.expect)(results.every((r) => r.status === 200)).toBe(true);
        const licenses = await getDb().all('SELECT * FROM licenses WHERE orderId = ?', [orderId]);
        (0, vitest_1.expect)(licenses).toHaveLength(1);
        const order = await api(`/api/orders/${orderId}`);
        (0, vitest_1.expect)(order.body.status).toBe('PAID');
        (0, vitest_1.expect)(order.body.licenseCode).toBe(licenses[0].compactCode);
        const offline = decodeOfflineCode(order.body.offlineLicenseCode);
        (0, vitest_1.expect)(verifyLicensePayload(offline.payload, offline.signature)).toBe(true);
        (0, vitest_1.expect)(offline.payload.environment).toBe('production');
    });
    (0, vitest_1.it)('falls back to GoPay QRIS with a unique amount when Pakasir is down', async () => {
        pakasir.failCreate = true;
        const res = await checkout();
        (0, vitest_1.expect)(res.status).toBe(201);
        (0, vitest_1.expect)(res.body.payment.provider).toBe('gopay');
        (0, vitest_1.expect)(res.body.payment.amount).toBeGreaterThan(500000);
        (0, vitest_1.expect)(res.body.payment.amount).toBeLessThan(501000);
        (0, vitest_1.expect)(res.body.fallbackReason).toBeTruthy();
    });
    (0, vitest_1.it)('lets the customer switch an open Pakasir order to the GoPay backup', async () => {
        const res = await checkout();
        const switched = await api(`/api/orders/${res.body.orderId}/payment/fallback`, { method: 'POST' });
        (0, vitest_1.expect)(switched.status).toBe(200);
        (0, vitest_1.expect)(switched.body.payment.provider).toBe('gopay');
    });
    (0, vitest_1.it)('protects manual approval behind admin or the internal bot secret', async () => {
        const res = await checkout();
        (0, vitest_1.expect)((await api(`/api/orders/${res.body.orderId}/approve`, { method: 'POST' })).status).toBe(401);
        const approved = await api(`/api/orders/${res.body.orderId}/approve`, { method: 'POST', headers: { 'X-Internal-Secret': 'internal-test-secret' } });
        (0, vitest_1.expect)(approved.status).toBe(200);
        (0, vitest_1.expect)(approved.body.compactCode).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){4}$/);
        (0, vitest_1.expect)((await api('/api/orders')).status).toBe(401);
        (0, vitest_1.expect)((await api('/api/customers')).status).toBe(401);
    });
});
(0, vitest_1.describe)('license activation and DonasiX3 registration', () => {
    async function paidLicense() {
        const res = await checkout();
        const approved = await api(`/api/orders/${res.body.orderId}/approve`, { method: 'POST', headers: { 'X-Internal-Secret': 'internal-test-secret' } });
        return approved.body.compactCode;
    }
    (0, vitest_1.it)('activates per device, enforces maxActivations and re-validates online', async () => {
        const code = await paidLicense();
        const activations = [];
        for (const device of ['device-0001', 'device-0002', 'device-0003']) {
            const res = await api('/api/licenses/activate', { method: 'POST', json: { code: code.toLowerCase().replace(/-/g, ' '), deviceId: device } });
            (0, vitest_1.expect)(res.status).toBe(200);
            activations.push(res.body);
        }
        const again = await api('/api/licenses/activate', { method: 'POST', json: { code, deviceId: 'device-0001' } });
        (0, vitest_1.expect)(again.status).toBe(200); // same device does not use a new slot
        const fourth = await api('/api/licenses/activate', { method: 'POST', json: { code, deviceId: 'device-0004' } });
        (0, vitest_1.expect)(fourth.status).toBe(409);
        const valid = await api('/api/licenses/validate', { method: 'POST', json: { licenseId: again.body.payload.licenseId, deviceId: 'device-0001', activationSecret: again.body.activationSecret } });
        (0, vitest_1.expect)(valid.body.licenseStatus).toBe('active');
        const stale = await api('/api/licenses/validate', { method: 'POST', json: { licenseId: again.body.payload.licenseId, deviceId: 'device-0001', activationSecret: activations[0].activationSecret } });
        (0, vitest_1.expect)(stale.status).toBe(401); // secret rotated on re-activation
    });
    (0, vitest_1.it)('registers an output app, locks out PIN guessing and mints scoped Firebase tokens', async () => {
        const code = await paidLicense();
        const activation = (await api('/api/licenses/activate', { method: 'POST', json: { code, deviceId: 'output-pc-1' } })).body;
        const reg = await api('/api/dx3/register', { method: 'POST', json: { licenseId: activation.payload.licenseId, deviceId: 'output-pc-1', activationSecret: activation.activationSecret } });
        (0, vitest_1.expect)(reg.status).toBe(200);
        (0, vitest_1.expect)(reg.body.appId).toMatch(/^DX3-[0-9A-Z]{8}$/);
        (0, vitest_1.expect)(reg.body.pin).toMatch(/^\d{6}$/);
        const stored = await getDb().get('SELECT pinHash FROM dx3_apps WHERE appId = ?', [reg.body.appId]);
        (0, vitest_1.expect)(stored.pinHash).not.toContain(reg.body.pin);
        // A second PC with the same license joins the same event namespace without a new PIN.
        const activation2 = (await api('/api/licenses/activate', { method: 'POST', json: { code, deviceId: 'output-pc-2' } })).body;
        const reg2 = await api('/api/dx3/register', { method: 'POST', json: { licenseId: activation2.payload.licenseId, deviceId: 'output-pc-2', activationSecret: activation2.activationSecret } });
        (0, vitest_1.expect)(reg2.body.appId).toBe(reg.body.appId);
        (0, vitest_1.expect)(reg2.body.pin).toBeNull();
        const wrongPin = reg.body.pin === '000000' ? '111111' : '000000';
        for (let i = 0; i < 5; i += 1) {
            (0, vitest_1.expect)((await api(`/api/dx3/apps/${reg.body.appId}/input-session`, { method: 'POST', json: { pin: wrongPin } })).status).toBe(401);
        }
        (0, vitest_1.expect)((await api(`/api/dx3/apps/${reg.body.appId}/input-session`, { method: 'POST', json: { pin: reg.body.pin } })).status).toBe(429);
        const output = await api(`/api/dx3/apps/${reg.body.appId}/token`, { method: 'POST', json: { deviceId: 'output-pc-1', appSecret: reg.body.appSecret } });
        (0, vitest_1.expect)(output.status).toBe(200);
        const decoded = jsonwebtoken_1.default.decode(output.body.token);
        (0, vitest_1.expect)(decoded.claims).toMatchObject({ appId: reg.body.appId, role: 'output', pinVersion: 1 });
        const [header, payload, signature] = output.body.token.split('.');
        (0, vitest_1.expect)((0, node_crypto_1.verify)('RSA-SHA256', Buffer.from(`${header}.${payload}`), firebaseKey.publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
        // PIN rotation bumps pinVersion so old Input tokens stop matching the database rules.
        const rotated = await api(`/api/dx3/apps/${reg.body.appId}/pin`, { method: 'POST', json: { deviceId: 'output-pc-1', appSecret: reg.body.appSecret } });
        (0, vitest_1.expect)(rotated.body.pinVersion).toBe(2);
        await getDb().run('DELETE FROM dx3_pin_attempts');
        const input = await api(`/api/dx3/apps/${reg.body.appId}/input-session`, { method: 'POST', json: { pin: rotated.body.pin, operator: 'Meja 1' } });
        (0, vitest_1.expect)(input.status).toBe(200);
        (0, vitest_1.expect)(jsonwebtoken_1.default.decode(input.body.token).claims).toMatchObject({ role: 'input', pinVersion: 2 });
    });
});
