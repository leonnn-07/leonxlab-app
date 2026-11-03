"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const vitest_1 = require("vitest");
const admin_js_1 = require("./admin.js");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const connection_1 = require("@database/connection");
const migrations_1 = require("@database/migrations");
const licenseCode_1 = require("@shared/licenseCode");
const licenseService_js_1 = require("../services/licenseService.js");
const config_js_1 = require("../config.js");
(0, vitest_1.describe)('admin auth guard', () => {
    (0, vitest_1.beforeAll)(async () => {
        await (0, migrations_1.runMigrations)();
    });
    (0, vitest_1.it)('rejects unauthenticated access to overview', async () => {
        const app = (0, express_1.default)();
        app.use((0, cookie_parser_1.default)());
        app.use(express_1.default.json());
        app.use('/api/admin', admin_js_1.adminRoutes);
        const server = app.listen(0);
        const port = server.address().port;
        try {
            const response = await fetch(`http://127.0.0.1:${port}/api/admin/overview`);
            (0, vitest_1.expect)(response.status).toBe(401);
        }
        finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
    (0, vitest_1.it)('clears the admin session cookie on logout', async () => {
        const app = (0, express_1.default)();
        app.use((0, cookie_parser_1.default)());
        app.use(express_1.default.json());
        app.use('/api/auth', (await import('./auth.js')).authRoutes);
        const server = app.listen(0);
        const port = server.address().port;
        try {
            const response = await fetch(`http://127.0.0.1:${port}/api/auth/logout`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });
            (0, vitest_1.expect)(response.status).toBe(200);
            const setCookie = response.headers.get('set-cookie') || '';
            (0, vitest_1.expect)(setCookie.toLowerCase()).toContain('leonxlab_token=;');
        }
        finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
    (0, vitest_1.it)('registers and logs in with a phone OTP flow', async () => {
        const originalFetch = global.fetch;
        const originalShowDevOtp = process.env.SHOW_DEV_OTP;
        process.env.SHOW_DEV_OTP = 'true';
        global.fetch = vitest_1.vi.fn(async (url, init) => {
            const requestUrl = String(url);
            if (requestUrl.includes('/api/send-otp')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ ok: true, message: 'OTP berhasil dikirim via WhatsApp Web.' }),
                };
            }
            return originalFetch(url, init);
        });
        const app = (0, express_1.default)();
        app.use((0, cookie_parser_1.default)());
        app.use(express_1.default.json());
        app.use('/api/auth', (await import('./auth.js')).authRoutes);
        const server = app.listen(0);
        const port = server.address().port;
        const phone = `+628${String(Math.floor(100000000 + Math.random() * 900000000)).padStart(9, '0')}`;
        try {
            const registerOtpResponse = await fetch(`http://127.0.0.1:${port}/api/auth/request-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone }),
            });
            (0, vitest_1.expect)(registerOtpResponse.status).toBe(200);
            const registerOtpData = await registerOtpResponse.json();
            (0, vitest_1.expect)(registerOtpData.otp).toMatch(/^\d{6}$/);
            const registerResponse = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: 'Noel', phone, otp: registerOtpData.otp }),
            });
            (0, vitest_1.expect)(registerResponse.status).toBe(200);
            const loginOtpResponse = await fetch(`http://127.0.0.1:${port}/api/auth/request-otp`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone }),
            });
            (0, vitest_1.expect)(loginOtpResponse.status).toBe(200);
            const loginOtpData = await loginOtpResponse.json();
            const loginResponse = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone, otp: loginOtpData.otp }),
            });
            (0, vitest_1.expect)(loginResponse.status).toBe(200);
            const setCookie = loginResponse.headers.get('set-cookie') || '';
            (0, vitest_1.expect)(setCookie.toLowerCase()).toContain('leonxlab_token=');
        }
        finally {
            global.fetch = originalFetch;
            if (originalShowDevOtp === undefined)
                delete process.env.SHOW_DEV_OTP;
            else
                process.env.SHOW_DEV_OTP = originalShowDevOtp;
            await new Promise((resolve) => server.close(resolve));
        }
    });
    (0, vitest_1.it)('fails cleanly when WhatsApp delivery is rejected', async () => {
        const originalFetch = global.fetch;
        const originalBotBase = process.env.BOT_API_BASE_URL;
        process.env.BOT_API_BASE_URL = 'http://127.0.0.1:4002';
        global.fetch = vitest_1.vi.fn(async () => ({
            ok: false,
            status: 500,
            json: async () => ({ ok: false, message: 'Gagal mengirim OTP via WhatsApp Web.' }),
        }));
        try {
            const { authService } = await import('../services/authService.js');
            const result = await authService.requestOtp({ phone: '+6285921352007' });
            (0, vitest_1.expect)(result.ok).toBe(false);
            (0, vitest_1.expect)(result.message.toLowerCase()).toContain('mengirim');
        }
        finally {
            global.fetch = originalFetch;
            if (originalBotBase === undefined)
                delete process.env.BOT_API_BASE_URL;
            else
                process.env.BOT_API_BASE_URL = originalBotBase;
        }
    });
    (0, vitest_1.it)('hides OTP by default unless explicitly enabled for dev testing', async () => {
        const originalNodeEnv = process.env.NODE_ENV;
        const originalShowDevOtp = process.env.SHOW_DEV_OTP;
        const originalFetch = global.fetch;
        process.env.NODE_ENV = 'production';
        delete process.env.SHOW_DEV_OTP;
        global.fetch = vitest_1.vi.fn(async () => ({
            ok: true,
            status: 200,
            json: async () => ({ ok: true, message: 'OTP berhasil dikirim via WhatsApp Web.' }),
        }));
        try {
            const { authService } = await import('../services/authService.js');
            const result = await authService.requestOtp({ phone: '+6285921352007' });
            (0, vitest_1.expect)(result.ok).toBe(true);
            (0, vitest_1.expect)(result.otp).toBeUndefined();
            process.env.SHOW_DEV_OTP = 'true';
            const devResult = await authService.requestOtp({ phone: '+6285921352007' });
            (0, vitest_1.expect)(devResult.ok).toBe(true);
            (0, vitest_1.expect)(devResult.otp).toMatch(/^\d{6}$/);
        }
        finally {
            global.fetch = originalFetch;
            if (originalNodeEnv === undefined)
                delete process.env.NODE_ENV;
            else
                process.env.NODE_ENV = originalNodeEnv;
            if (originalShowDevOtp === undefined)
                delete process.env.SHOW_DEV_OTP;
            else
                process.env.SHOW_DEV_OTP = originalShowDevOtp;
        }
    });
    (0, vitest_1.it)('creates a manual license with the DonasiX3 event metadata fields', async () => {
        await (0, migrations_1.runMigrations)();
        const app = (0, express_1.default)();
        app.use((0, cookie_parser_1.default)());
        app.use(express_1.default.json());
        app.use('/api/licenses', (await import('./licenses.js')).licenseRoutes);
        const db = (0, connection_1.getDb)();
        const productId = 'manual-license-test-product';
        await db.run(`INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`, [productId, 'manual-license-test-product', 'Manual License Test Product', 'Test product', 'Event Software', 'Windows', '1.0.0', 1000000, 'IDR',
            'published', JSON.stringify(['feature']), '[]', new Date().toISOString(), new Date().toISOString()]);
        const server = app.listen(0);
        const port = server.address().port;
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
            (0, vitest_1.expect)(anonymous.status).toBe(401);
            const listAnonymous = await fetch(`http://127.0.0.1:${port}/api/licenses`);
            (0, vitest_1.expect)(listAnonymous.status).toBe(401);
            const adminToken = jsonwebtoken_1.default.sign({ sub: 'admin-test', role: 'owner' }, config_js_1.config.jwtSecret);
            const response = await fetch(`http://127.0.0.1:${port}/api/licenses`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
                body,
            });
            (0, vitest_1.expect)(response.status).toBe(201);
            const payload = await response.json();
            (0, vitest_1.expect)(payload.license.title).toBe('PENGGALANGAN DANA PEMBANGUNAN INDONESIA');
            (0, vitest_1.expect)(payload.license.organizer).toBe('INDONESIA');
            (0, vitest_1.expect)(payload.license.operatingDate).toBe(new Date().toISOString().slice(0, 10));
            (0, vitest_1.expect)(payload.license.referenceCode).toMatch(/^[A-Z0-9-]+$/);
            (0, vitest_1.expect)(payload.compactCode).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){4}$/);
            // The offline code must carry the signature so the desktop app can verify it without internet.
            const offline = (0, licenseCode_1.decodeOfflineCode)(payload.offlineLicenseCode);
            (0, vitest_1.expect)(offline?.signature).toBeTruthy();
            (0, vitest_1.expect)((0, licenseService_js_1.verifyLicensePayload)(offline.payload, offline.signature)).toBe(true);
        }
        finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });
});
