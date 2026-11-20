import { generateKeyPairSync, verify } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';

// Configuration is read at import time, so the environment is prepared before importing the app.
const firebaseKey = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.PAKASIR_SLUG = 'leonxlab-app';
process.env.PAKASIR_API_KEY = 'test-api-key';
process.env.PAKASIR_WEBHOOK_SECRET = 'test-webhook-secret';
process.env.INTERNAL_API_SECRET = 'internal-test-secret';
process.env.FIREBASE_WEB_API_KEY = 'test-web-api-key';
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
  client_email: 'svc@leonxlab.iam.gserviceaccount.com',
  private_key: firebaseKey.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
});

const { config } = await import('../config.js');
const { getDb: getDbForLxpay } = await import('@database/connection');
// Checkout prefers LeonXLab's own LxPay gateway once a platform merchant exists. These tests assert
// the Pakasir and GoPay fallback paths, so the platform merchant provisioning is stubbed out below.
const clearLxpayPlatform = () => {
  try {
    getDbForLxpay().run("DELETE FROM lxpay_merchants WHERE isPlatform = 1");
  } catch { /* table may not exist yet before migrations */ }
};
// ensurePlatformMerchant re-creates the platform merchant inside checkout itself (after migrations
// seed it), so deleting or suspending rows in beforeEach is not enough. Stub it out entirely so
// checkout's LxPay attempt fails and the Pakasir/GoPay fallback paths these tests assert on run.
let ensurePlatformMerchant: any = null;
const stubLxpayPlatform = async () => {
  const mod = await import('../services/lxpayService.js');
  const lxpayService = mod.lxpayService;
  if (ensurePlatformMerchant === null) {
    ensurePlatformMerchant = lxpayService.ensurePlatformMerchant;
    lxpayService.ensurePlatformMerchant = async () => null;
  }
};
const { createApp } = await import('../index.js');
const { runMigrations } = await import('@database/migrations');
const { getDb } = await import('@database/connection');
const { seedDefaultData } = await import('../seed.js');
const { decodeOfflineCode } = await import('@shared/licenseCode');
const { verifyLicensePayload } = await import('../services/licenseService.js');

const realFetch = globalThis.fetch;
let base = '';
let server: any;

type FakeTxn = { txnId: string; orderId: string; amount: number; status: string };
const pakasir = { transactions: new Map<string, FakeTxn>(), failCreate: false, calls: [] as string[] };

function fakeResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeAll(async () => {
  globalThis.fetch = vi.fn(async (input: any, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://app.pakasir.com')) {
      pakasir.calls.push(`${init?.method || 'GET'} ${url}`);
      expect((init?.headers as any)['X-Api-Key']).toBe('test-api-key');
      const create = url.match(/\/api\/v2\/create-transaction\/leonxlab-app\/([^/]+)$/);
      if (create) {
        if (pakasir.failCreate) return fakeResponse(500, { message: 'down' });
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
        if (!txn) return fakeResponse(404, { message: 'not found' });
        return fakeResponse(200, { txn_id: txn.txnId, order_id: txn.orderId, amount: txn.amount, is_sandbox: false, status: txn.status, completed_at: null });
      }
      return fakeResponse(404, {});
    }
    if (url.includes('127.0.0.1:4002')) return fakeResponse(200, { ok: true });
    return realFetch(input, init);
  }) as any;

  await runMigrations();
  await seedDefaultData();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  globalThis.fetch = realFetch;
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(async () => {
  pakasir.failCreate = false;
  clearLxpayPlatform();
  await stubLxpayPlatform();
});

async function api(path: string, init: RequestInit & { json?: unknown } = {}) {
  const response = await realFetch(`${base}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : {} };
}

async function checkout(extra: Record<string, unknown> = {}) {
  return api('/api/orders/checkout', {
    method: 'POST',
    json: { productSlug: 'donasix3', plan: 'monthly', title: 'JAMUAN KASIH', organizer: 'GETSEMANE', waNumber: '081234567890', ...extra },
  });
}

function webhook(txn: FakeTxn, secret = 'test-webhook-secret', overrides: Record<string, unknown> = {}) {
  return api('/api/payments/pakasir/webhook', {
    method: 'POST',
    headers: { 'X-Secret': secret },
    json: { txn_id: txn.txnId, order_id: txn.orderId, amount: txn.amount, is_sandbox: false, status: 'completed', completed_at: new Date().toISOString(), ...overrides },
  });
}

describe('Pakasir checkout and webhook', () => {
  it('prices the order on the server and creates a Pakasir QRIS payment', async () => {
    const res = await checkout({ total: 1 });
    expect(res.status).toBe(201);
    expect(res.body.payment.provider).toBe('pakasir');
    expect(res.body.payment.amount).toBe(500000);
    expect(res.body.payment.totalPayment).toBe(501000);
    expect(res.body.payment.qrImage).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it('issues exactly one license per paid order, however many webhooks arrive', async () => {
    const res = await checkout();
    const orderId = res.body.orderId;
    const txn = [...pakasir.transactions.values()].find((t) => t.orderId === res.body.dx3Code)!;

    expect((await webhook(txn, 'wrong-secret')).status).toBe(401);
    expect((await webhook(txn, 'test-webhook-secret', { amount: 1 })).body.result).toBe('amount-mismatch');

    // Status API still says pending → not confirmed, nothing issued.
    expect((await webhook({ ...txn, txnId: txn.txnId }, 'test-webhook-secret', { status: 'completed' })).body.result).toBe('not-confirmed:pending');

    txn.status = 'completed';
    const results = await Promise.all([webhook(txn), webhook(txn), webhook(txn)]);
    expect(results.every((r) => r.status === 200)).toBe(true);

    const licenses = await getDb().all('SELECT * FROM licenses WHERE orderId = ?', [orderId]);
    expect(licenses).toHaveLength(1);

    const order = await api(`/api/orders/${orderId}`);
    expect(order.body.status).toBe('PAID');
    expect(order.body.licenseCode).toBe(licenses[0].compactCode);
    const offline = decodeOfflineCode(order.body.offlineLicenseCode);
    expect(verifyLicensePayload(offline!.payload as any, offline!.signature)).toBe(true);
    expect(offline!.payload.environment).toBe('production');
  });

  it('falls back to GoPay QRIS with a unique amount when Pakasir is down', async () => {
    pakasir.failCreate = true;
    const res = await checkout();
    expect(res.status).toBe(201);
    expect(res.body.payment.provider).toBe('gopay');
    expect(res.body.payment.amount).toBeGreaterThan(500000);
    expect(res.body.payment.amount).toBeLessThan(501000);
    expect(res.body.fallbackReason).toBeTruthy();
  });

  it('lets the customer switch an open Pakasir order to the GoPay backup', async () => {
    const res = await checkout();
    const switched = await api(`/api/orders/${res.body.orderId}/payment/fallback`, { method: 'POST' });
    expect(switched.status).toBe(200);
    expect(switched.body.payment.provider).toBe('gopay');
  });

  it('protects manual approval behind admin or the internal bot secret', async () => {
    const res = await checkout();
    expect((await api(`/api/orders/${res.body.orderId}/approve`, { method: 'POST' })).status).toBe(401);
    const approved = await api(`/api/orders/${res.body.orderId}/approve`, { method: 'POST', headers: { 'X-Internal-Secret': 'internal-test-secret' } });
    expect(approved.status).toBe(200);
    expect(approved.body.compactCode).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){4}$/);
    expect((await api('/api/orders')).status).toBe(401);
    expect((await api('/api/customers')).status).toBe(401);
  });
});

describe('license activation and DonasiX3 registration', () => {
  async function paidLicense() {
    const res = await checkout();
    const approved = await api(`/api/orders/${res.body.orderId}/approve`, { method: 'POST', headers: { 'X-Internal-Secret': 'internal-test-secret' } });
    return approved.body.compactCode as string;
  }

  it('activates per device, enforces maxActivations and re-validates online', async () => {
    const code = await paidLicense();
    const activations = [];
    for (const device of ['device-0001', 'device-0002', 'device-0003']) {
      const res = await api('/api/licenses/activate', { method: 'POST', json: { code: code.toLowerCase().replace(/-/g, ' '), deviceId: device } });
      expect(res.status).toBe(200);
      activations.push(res.body);
    }
    const again = await api('/api/licenses/activate', { method: 'POST', json: { code, deviceId: 'device-0001' } });
    expect(again.status).toBe(200); // same device does not use a new slot
    const fourth = await api('/api/licenses/activate', { method: 'POST', json: { code, deviceId: 'device-0004' } });
    expect(fourth.status).toBe(409);

    const valid = await api('/api/licenses/validate', { method: 'POST', json: { licenseId: again.body.payload.licenseId, deviceId: 'device-0001', activationSecret: again.body.activationSecret } });
    expect(valid.body.licenseStatus).toBe('active');
    const stale = await api('/api/licenses/validate', { method: 'POST', json: { licenseId: again.body.payload.licenseId, deviceId: 'device-0001', activationSecret: activations[0].activationSecret } });
    expect(stale.status).toBe(401); // secret rotated on re-activation
  });

  it('registers an output app, locks out PIN guessing and mints scoped Firebase tokens', async () => {
    const code = await paidLicense();
    const activation = (await api('/api/licenses/activate', { method: 'POST', json: { code, deviceId: 'output-pc-1' } })).body;
    const reg = await api('/api/dx3/register', { method: 'POST', json: { licenseId: activation.payload.licenseId, deviceId: 'output-pc-1', activationSecret: activation.activationSecret } });
    expect(reg.status).toBe(200);
    expect(reg.body.appId).toMatch(/^DX3-[0-9A-Z]{8}$/);
    expect(reg.body.pin).toMatch(/^\d{6}$/);

    const stored = await getDb().get('SELECT pinHash FROM dx3_apps WHERE appId = ?', [reg.body.appId]);
    expect(stored.pinHash).not.toContain(reg.body.pin);

    // A second PC with the same license joins the same event namespace without a new PIN.
    const activation2 = (await api('/api/licenses/activate', { method: 'POST', json: { code, deviceId: 'output-pc-2' } })).body;
    const reg2 = await api('/api/dx3/register', { method: 'POST', json: { licenseId: activation2.payload.licenseId, deviceId: 'output-pc-2', activationSecret: activation2.activationSecret } });
    expect(reg2.body.appId).toBe(reg.body.appId);
    expect(reg2.body.pin).toBeNull();

    const wrongPin = reg.body.pin === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      expect((await api(`/api/dx3/apps/${reg.body.appId}/input-session`, { method: 'POST', json: { pin: wrongPin } })).status).toBe(401);
    }
    expect((await api(`/api/dx3/apps/${reg.body.appId}/input-session`, { method: 'POST', json: { pin: reg.body.pin } })).status).toBe(429);

    const output = await api(`/api/dx3/apps/${reg.body.appId}/token`, { method: 'POST', json: { deviceId: 'output-pc-1', appSecret: reg.body.appSecret } });
    expect(output.status).toBe(200);
    const decoded = jwt.decode(output.body.token) as any;
    expect(decoded).toMatchObject({
      iss: 'svc@leonxlab.iam.gserviceaccount.com',
      sub: 'svc@leonxlab.iam.gserviceaccount.com',
      aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
      uid: expect.any(String),
    });
    expect(decoded.claims).toMatchObject({ appId: reg.body.appId, role: 'output', pinVersion: 1 });
    const [header, payload, signature] = output.body.token.split('.');
    expect(verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), firebaseKey.publicKey, Buffer.from(signature, 'base64url'))).toBe(true);

    // PIN rotation bumps pinVersion so old Input tokens stop matching the database rules.
    const rotated = await api(`/api/dx3/apps/${reg.body.appId}/pin`, { method: 'POST', json: { deviceId: 'output-pc-1', appSecret: reg.body.appSecret } });
    expect(rotated.body.pinVersion).toBe(2);
    await getDb().run('DELETE FROM dx3_pin_attempts');
    const input = await api(`/api/dx3/apps/${reg.body.appId}/input-session`, { method: 'POST', json: { pin: rotated.body.pin, operator: 'Meja 1' } });
    expect(input.status).toBe(200);
    expect(jwt.decode(input.body.token)).toMatchObject({ claims: { appId: reg.body.appId, role: 'input', pinVersion: 2 } });
  });
});

describe('License Manager subscription and API', () => {
  it('provisions an API account on purchase and serves the documented API', async () => {
    const order = await api('/api/orders/checkout', { method: 'POST', json: { productSlug: 'license-manager', plan: 'monthly', title: 'Toko Software', organizer: 'PT Contoh', waNumber: '081299990000' } });
    expect(order.body.payment.amount).toBe(100000);
    await api(`/api/orders/${order.body.orderId}/approve`, { method: 'POST', headers: { 'X-Internal-Secret': 'internal-test-secret' } });
    const view = await api(`/api/orders/${order.body.orderId}`);
    const lm = view.body.licenseManager;
    expect(lm.accountId).toMatch(/^lm_[0-9a-f]{12}$/);
    expect(lm.apiKey).toMatch(/^lmk_live_/);

    expect((await api('/api/lm/v1/licenses', { method: 'POST', json: {} })).status).toBe(401);
    const created = await api('/api/lm/v1/licenses', { method: 'POST', headers: { Authorization: `Bearer ${lm.apiKey}` }, json: { product: 'my-app', maxActivations: 1 } });
    expect(created.status).toBe(201);
    const key = created.body.license.licenseKey;

    const activated = await api('/api/lm/v1/activate', { method: 'POST', json: { accountId: lm.accountId, licenseKey: key.toLowerCase(), deviceId: 'pc-1' } });
    expect(activated.body.valid).toBe(true);
    const { signature, ok: _ok, ...payload } = activated.body;
    const { canonicalLicensePayload } = await import('@shared/licenseCode');
    expect(verify(null, Buffer.from(canonicalLicensePayload(payload)), lm.publicKey, Buffer.from(signature, 'base64'))).toBe(true);

    expect((await api('/api/lm/v1/activate', { method: 'POST', json: { accountId: lm.accountId, licenseKey: key, deviceId: 'pc-2' } })).body).toMatchObject({ valid: false, reason: 'activation_limit' });
    expect((await api('/api/lm/v1/validate', { method: 'POST', json: { accountId: lm.accountId, licenseKey: key, deviceId: 'pc-1' } })).body.valid).toBe(true);

    await api(`/api/lm/v1/licenses/${key}`, { method: 'PATCH', headers: { Authorization: `Bearer ${lm.apiKey}` }, json: { status: 'revoked' } });
    expect((await api('/api/lm/v1/validate', { method: 'POST', json: { accountId: lm.accountId, licenseKey: key, deviceId: 'pc-1' } })).body).toMatchObject({ valid: false, status: 'revoked' });

    // Renewal with the same WhatsApp number extends the same account.
    const renewal = await api('/api/orders/checkout', { method: 'POST', json: { productSlug: 'license-manager', plan: 'monthly', title: 'Toko Software', organizer: 'PT Contoh', waNumber: '081299990000' } });
    await api(`/api/orders/${renewal.body.orderId}/approve`, { method: 'POST', headers: { 'X-Internal-Secret': 'internal-test-secret' } });
    const renewed = (await api(`/api/orders/${renewal.body.orderId}`)).body.licenseManager;
    expect(renewed.accountId).toBe(lm.accountId);
    expect(Date.parse(renewed.expiresAt)).toBeGreaterThan(Date.parse(lm.expiresAt));
  });
});
