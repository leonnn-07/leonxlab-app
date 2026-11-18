import express from 'express';
import cookieParser from 'cookie-parser';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { adminRoutes } from './admin.js';
import jwt from 'jsonwebtoken';
import { getDb } from '@database/connection';
import { runMigrations } from '@database/migrations';
import { decodeOfflineCode } from '@shared/licenseCode';
import { verifyLicensePayload } from '../services/licenseService.js';
import { config } from '../config.js';

describe('admin auth guard', () => {
  beforeAll(async () => {
    await runMigrations();
  });

  it('rejects unauthenticated access to overview', async () => {
    const app = express();
    app.use(cookieParser());
    app.use(express.json());
    app.use('/api/admin', adminRoutes);

    const server = app.listen(0);
    const port = (server.address() as any).port;

    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/admin/overview`);
      expect(response.status).toBe(401);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('clears the admin session cookie on logout', async () => {
    const app = express();
    app.use(cookieParser());
    app.use(express.json());
    app.use('/api/auth', (await import('./auth.js')).authRoutes);

    const server = app.listen(0);
    const port = (server.address() as any).port;

    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });

      expect(response.status).toBe(200);
      const setCookie = response.headers.get('set-cookie') || '';
      expect(setCookie.toLowerCase()).toContain('leonxlab_token=;');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('registers and logs in with a phone OTP flow', async () => {
    const originalFetch = global.fetch;
    const originalShowDevOtp = process.env.SHOW_DEV_OTP;
    const originalGatewayUrl = config.waGatewayUrl;
    const originalGatewayToken = config.waGatewayToken;
    config.waGatewayUrl = 'http://gateway.test';
    config.waGatewayToken = 'test-gateway-token';
    process.env.SHOW_DEV_OTP = 'true';
    global.fetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const requestUrl = String(url);
      if (requestUrl.includes('/api/send-otp')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, message: 'OTP berhasil dikirim via WhatsApp Web.' }),
        } as any;
      }
      return originalFetch(url, init);
    }) as any;

    const app = express();
    app.use(cookieParser());
    app.use(express.json());
    app.use('/api/auth', (await import('./auth.js')).authRoutes);

    const server = app.listen(0);
    const port = (server.address() as any).port;
    const phone = `+628${String(Math.floor(100000000 + Math.random() * 900000000)).padStart(9, '0')}`;

    try {
      const registerOtpResponse = await fetch(`http://127.0.0.1:${port}/api/auth/request-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });

      expect(registerOtpResponse.status).toBe(200);
      const registerOtpData = await registerOtpResponse.json();
      expect(registerOtpData.otp).toMatch(/^\d{6}$/);

      const registerResponse = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Noel', phone, otp: registerOtpData.otp }),
      });

      expect(registerResponse.status).toBe(200);
      await getDb().run('UPDATE auth_otp_cooldowns SET lastSentAt = ? WHERE phone = ?', [new Date(Date.now() - 60_001).toISOString(), phone]);

      const loginOtpResponse = await fetch(`http://127.0.0.1:${port}/api/auth/request-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });

      expect(loginOtpResponse.status).toBe(200);
      const loginOtpData = await loginOtpResponse.json();

      const loginResponse = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, otp: loginOtpData.otp }),
      });

      expect(loginResponse.status).toBe(200);
      const setCookie = loginResponse.headers.get('set-cookie') || '';
      expect(setCookie.toLowerCase()).toContain('leonxlab_token=');
    } finally {
      global.fetch = originalFetch;
      config.waGatewayUrl = originalGatewayUrl;
      config.waGatewayToken = originalGatewayToken;
      if (originalShowDevOtp === undefined) delete process.env.SHOW_DEV_OTP; else process.env.SHOW_DEV_OTP = originalShowDevOtp;
      await new Promise((resolve) => server.close(resolve));
    }
  });


  it('enforces progressive OTP resend cooldowns per phone', async () => {
    const originalFetch = global.fetch;
    const originalGatewayUrl = config.waGatewayUrl;
    const originalGatewayToken = config.waGatewayToken;
    config.waGatewayUrl = 'http://gateway.test';
    config.waGatewayToken = 'test-gateway-token';
    global.fetch = vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (String(url).includes('/api/send-otp')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, message: 'OTP berhasil dikirim via WhatsApp Web.' }) } as any;
      }
      return originalFetch(url, init);
    }) as any;
    const { authService } = await import('../services/authService.js');
    const phone = `+628${String(Math.floor(100000000 + Math.random() * 900000000)).padStart(9, '0')}`;
    const setSentAgo = async (milliseconds: number) => getDb().run(
      'UPDATE auth_otp_cooldowns SET lastSentAt = ? WHERE phone = ?',
      [new Date(Date.now() - milliseconds).toISOString(), phone],
    );

    const app = express();
    app.use(express.json());
    app.use('/api/auth', (await import('./auth.js')).authRoutes);
    const server = app.listen(0);
    const base = `http://127.0.0.1:${(server.address() as any).port}`;
    try {
      const routePhone = `+628${String(Math.floor(100000000 + Math.random() * 900000000)).padStart(9, '0')}`;
      const firstResponse = await fetch(`${base}/api/auth/request-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: routePhone }),
      });
      expect(firstResponse.status).toBe(200);
      expect((await firstResponse.json()).resendAfterSeconds).toBe(60);
      const blockedResponse = await fetch(`${base}/api/auth/request-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: routePhone }),
      });
      expect(blockedResponse.status).toBe(429);
      expect(Number(blockedResponse.headers.get('retry-after'))).toBeGreaterThan(0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
    try {
      const first = await authService.requestOtp({ phone });
      expect(first).toMatchObject({ ok: true, resendAfterSeconds: 60 });

      const tooSoonPhone = `0${phone.slice(3)}`;
      const tooSoon = await authService.requestOtp({ phone: tooSoonPhone });
      expect(tooSoon).toMatchObject({ ok: false, status: 429 });
      expect(tooSoon.retryAfterSeconds).toBeGreaterThan(0);
      expect(tooSoon.retryAfterSeconds).toBeLessThanOrEqual(60);

      await setSentAgo(60_001);
      const second = await authService.requestOtp({ phone });
      expect(second).toMatchObject({ ok: true, resendAfterSeconds: 180 });
      await setSentAgo(180_001);
      const third = await authService.requestOtp({ phone });
      expect(third).toMatchObject({ ok: true, resendAfterSeconds: 300 });
      await setSentAgo(300_001);
      const fourth = await authService.requestOtp({ phone });
      expect(fourth).toMatchObject({ ok: true, resendAfterSeconds: 300 });
    } finally {
      global.fetch = originalFetch;
      config.waGatewayUrl = originalGatewayUrl;
      config.waGatewayToken = originalGatewayToken;
    }
  });
  it('fails cleanly when WhatsApp delivery is rejected', async () => {
    const originalFetch = global.fetch;
    const originalBotBase = process.env.BOT_API_BASE_URL;
    const originalGatewayUrl = config.waGatewayUrl;
    const originalGatewayToken = config.waGatewayToken;
    config.waGatewayUrl = 'http://gateway.test';
    config.waGatewayToken = 'test-gateway-token';
    process.env.BOT_API_BASE_URL = 'http://127.0.0.1:4002';
    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 500,
      arrayBuffer: async () => new ArrayBuffer(0),
    })) as any;

    try {
      const { authService } = await import('../services/authService.js');
      const result = await authService.requestOtp({ phone: '+6285921352007' });
      expect(result.ok).toBe(false);
      expect(result.message.toLowerCase()).toContain('tidak tersedia');
      const cooldown = await getDb().get('SELECT sendCount, pendingAt FROM auth_otp_cooldowns WHERE phone = ?', ['+6285921352007']);
      expect(cooldown.sendCount).toBe(0);
      expect(cooldown.pendingAt).toBeNull();
    } finally {
      global.fetch = originalFetch;
      config.waGatewayUrl = originalGatewayUrl;
      config.waGatewayToken = originalGatewayToken;
      if (originalBotBase === undefined) delete process.env.BOT_API_BASE_URL; else process.env.BOT_API_BASE_URL = originalBotBase;
    }
  });

  it('hides OTP by default unless explicitly enabled for dev testing', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalShowDevOtp = process.env.SHOW_DEV_OTP;
    const originalFetch = global.fetch;
    const originalGatewayUrl = config.waGatewayUrl;
    const originalGatewayToken = config.waGatewayToken;
    config.waGatewayUrl = 'http://gateway.test';
    config.waGatewayToken = 'test-gateway-token';
    process.env.NODE_ENV = 'production';
    delete process.env.SHOW_DEV_OTP;
    global.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, message: 'OTP berhasil dikirim via WhatsApp Web.' }),
    })) as any;

    try {
      const { authService } = await import('../services/authService.js');
      const result = await authService.requestOtp({ phone: '+6285921352008' });
      expect(result.ok).toBe(true);
      expect(result.otp).toBeUndefined();

      process.env.SHOW_DEV_OTP = 'true';
      const devResult = await authService.requestOtp({ phone: '+6285921352009' });
      expect(devResult.ok).toBe(true);
      expect(devResult.otp).toMatch(/^\d{6}$/);
    } finally {
      global.fetch = originalFetch;
      config.waGatewayUrl = originalGatewayUrl;
      config.waGatewayToken = originalGatewayToken;
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = originalNodeEnv;
      if (originalShowDevOtp === undefined) delete process.env.SHOW_DEV_OTP; else process.env.SHOW_DEV_OTP = originalShowDevOtp;
    }
  });

  it('creates a manual license with the DonasiX3 event metadata fields', async () => {
    await runMigrations();
    const app = express();
    app.use(cookieParser());
    app.use(express.json());
    app.use('/api/licenses', (await import('./licenses.js')).licenseRoutes);

    const db = getDb();
    const productId = 'manual-license-test-product';
    await db.run(`INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      [productId, 'manual-license-test-product', 'Manual License Test Product', 'Test product', 'Event Software', 'Windows', '1.0.0', 1000000, 'IDR',
        'published', JSON.stringify(['feature']), '[]', new Date().toISOString(), new Date().toISOString()]);

    const server = app.listen(0);
    const port = (server.address() as any).port;
    const body = JSON.stringify({
      productId,
      title: 'PENGGALANGAN DANA PEMBANGUNAN INDONESIA',
      organizer: 'INDONESIA',
      year: 2026,
      licenseType: 'standard',
      environment: 'production',
      expiresAt: '2027-09-30T00:00:00.000Z',
      maxActivations: 3,
      features: ['display', 'overlay'],
    });

    try {
      const anonymous = await fetch(`http://127.0.0.1:${port}/api/licenses`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      expect(anonymous.status).toBe(401);
      const listAnonymous = await fetch(`http://127.0.0.1:${port}/api/licenses`);
      expect(listAnonymous.status).toBe(401);

      const adminToken = jwt.sign({ sub: 'admin-test', role: 'owner' }, config.jwtSecret);
      const response = await fetch(`http://127.0.0.1:${port}/api/licenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body,
      });

      expect(response.status).toBe(201);
      const payload = await response.json();
      expect(payload.license.title).toBe('PENGGALANGAN DANA PEMBANGUNAN INDONESIA');
      expect(payload.license.organizer).toBe('INDONESIA');
      expect(payload.license.operatingDate).toBe(new Date().toISOString().slice(0, 10));
      expect(payload.license.referenceCode).toMatch(/^[A-Z0-9-]+$/);
      expect(payload.compactCode).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){4}$/);

      // The offline code must carry the signature so the desktop app can verify it without internet.
      const offline = decodeOfflineCode(payload.offlineLicenseCode);
      expect(offline?.signature).toBeTruthy();
      expect(verifyLicensePayload(offline!.payload as any, offline!.signature)).toBe(true);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
