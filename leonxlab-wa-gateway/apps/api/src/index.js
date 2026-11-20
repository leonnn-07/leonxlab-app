import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { runMigrations } from '@database/migrations';
import { getDb } from '@database/connection';
import { config } from './config.js';
import { seedDefaultData } from './seed.js';
import { authRoutes } from './routes/auth.js';
import { productRoutes } from './routes/products.js';
import { licenseRoutes } from './routes/licenses.js';
import { orderRoutes } from './routes/orders.js';
import { adminRoutes } from './routes/admin.js';
import { customerRoutes } from './routes/customers.js';
import { downloadRoutes } from './routes/downloads.js';
import { configRoutes } from './routes/config.js';
import { paymentRoutes } from './routes/payments.js';
import { dx3Routes } from './routes/dx3.js';
import { licenseManagerRoutes } from './routes/licenseManager.js';
import { lxpayRoutes } from './routes/lxpay.js';
import { releaseHubRoutes } from './routes/releaseHub.js';
import { organizationRoutes } from './routes/organizations.js';
import { pingOwnerRoutes } from './routes/pingOwner.js';
import { getStatus } from './services/statusService.js';
import { requestWaGateway } from './services/waGatewayClient.js';
import { proxyOtpRequest } from './services/otpGatewayProxy.js';
import { startPaymentPolling } from './services/paymentPollingService.js';
import { runKeepAlive, startKeepAlive } from './services/keepAliveService.js';
import { localPublicDir } from './services/storageService.js';
const API_INDEX = {
    ok: true,
    name: 'LeonXLab API',
    docs: '/docs',
    status: '/api/status',
    apis: {
        licenseManager: {
            ok: true,
            name: 'License Manager API v1',
            docs: '/docs/license-manager',
            endpoints: [
                'POST /api/lm/v1/activate      { accountId, licenseKey, deviceId, deviceName? }',
                'POST /api/lm/v1/validate      { accountId, licenseKey, deviceId }',
                'POST /api/lm/v1/deactivate    { accountId, licenseKey, deviceId }',
                'GET  /api/lm/v1/account                  (Bearer lmk_live_…)',
                'POST /api/lm/v1/account/rotate-key       (Bearer lmk_live_…)',
                'GET  /api/lm/v1/licenses                 (Bearer lmk_live_…)',
                'POST /api/lm/v1/licenses                 (Bearer lmk_live_…)',
                'PATCH /api/lm/v1/licenses/:licenseKey    (Bearer lmk_live_…)',
            ],
        },
        releaseHub: {
            ok: true,
            name: 'ReleaseHub API v1',
            docs: '/docs/releasehub',
            endpoints: [
                'GET  /api/rh/v1/projects/:projectId/latest?channel=stable&current=1.0.0',
                'GET  /api/rh/v1/projects/:projectId/versions',
                'GET  /api/rh/v1/projects/:projectId/versions/:version',
                'GET  /api/rh/v1/projects/:projectId/versions/:version/download',
                'GET  /api/rh/v1/project                                  (Bearer rhk_live_…)',
                'PATCH /api/rh/v1/project                                 (Bearer rhk_live_…)',
                'POST /api/rh/v1/project/versions                         (Bearer rhk_live_…)',
                'POST /api/rh/v1/project/versions/:version/upload-url     (Bearer rhk_live_…)',
                'POST /api/rh/v1/project/versions/:version/file-url       (Bearer rhk_live_…)  GitHub Release / URL publik',
                'POST /api/rh/v1/project/versions/:version/complete       (Bearer rhk_live_…)',
                'POST /api/rh/v1/project/versions/:version/publish        (Bearer rhk_live_…)',
            ],
        },
        lxpay: {
            ok: true,
            name: 'LxPay Payment Gateway',
            docs: '/docs/lxpay',
            endpoints: [
                'POST /api/lxpay/v1/transactions   (Bearer xpk_live_…)   create a PENDING QRIS transaction',
                'GET  /api/lxpay/v1/transactions                  (Bearer xpk_live_…)   merchant transaction list',
                'GET  /api/lxpay/v1/transactions/:reference       (Bearer xpk_live_…)   single transaction',
                'POST /api/lxpay/v1/withdrawals                   (Bearer xpk_live_…)   request a withdrawal',
                'GET  /api/lxpay/v1/withdrawals                   (Bearer xpk_live_…)   merchant withdrawal list',
                'GET  /api/lxpay/portal/me                                       requireUser',
                'POST /api/lxpay/portal/register                                 requireUser',
                'POST /api/lxpay/admin/overview                                  requireAdmin',
            ],
        },
        otp: {
            ok: true,
            name: 'LxOTP — OTP as a Service',
            docs: '/docs/otp',
            endpoints: [
                'GET  /api/otp/services                                    public price list',
                'GET  /api/otp/v1/me                              (Bearer otpk_live_…)   account + balance',
                'GET  /api/otp/v1/balance                         (Bearer otpk_live_…)   current balance',
                'POST /api/otp/v1/quote                           (Bearer otpk_live_…)   price for a quantity, charges nothing',
                'POST /api/otp/v1/send-otp                        (Bearer otpk_live_…)   debit and deliver an OTP',
                'POST /api/otp/v1/resend-otp                      (Bearer otpk_live_…)   send again for an existing order',
                'POST /api/otp/v1/orders/:reference/verify        (Bearer otpk_live_…)   verify a code the user typed',
                'GET  /api/otp/v1/orders                          (Bearer otpk_live_…)   order history',
                'GET  /api/otp/v1/ledger                          (Bearer otpk_live_…)   balance movements',
                'POST /api/otp/v1/topups                          (Bearer otpk_live_…)   create a QRIS top-up',
                'GET  /api/otp/portal/me                                          requireUser',
                'POST /api/otp/portal/register                                    requireUser',
                'POST /api/otp/admin/accounts/:accountId/balance                  requireAdmin',
            ],
        },
    },
};
export function createApp() {
    const app = express();
    // Heroku router → server.js proxy → API: trust both hops so rate limits see the real client IP.
    app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 2));
    app.disable('x-powered-by');
    app.use(helmet({ contentSecurityPolicy: false }));
    const siteOrigin = config.appUrl.replace(/\/$/, '');
    const allowedOrigins = new Set([siteOrigin, siteOrigin.replace('://', '://www.'), 'http://localhost:5175', 'http://localhost:5000']);
    app.use(cors({
        // The desktop app calls without an Origin header; browsers must come from our own site.
        origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
        credentials: true,
    }));
    app.use(express.json({ limit: '8mb' }));
    app.use(cookieParser());
    app.use(rateLimit({ windowMs: 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false }));
    app.get('/health', (_req, res) => res.json({ ok: true }));
    // Hit daily by .github/workflows/keepalive.yml so Supabase never sees an idle week.
    const keepAliveLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 12, standardHeaders: true, legacyHeaders: false });
    app.get('/api/health/keepalive', keepAliveLimiter, async (_req, res) => {
        const result = await runKeepAlive('external-schedule');
        res.status(result.database ? 200 : 503).json({ ok: result.database, at: result.at });
    });
    app.get('/api/status', async (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.json(await getStatus());
    });
    app.get('/bot/status', async (_req, res) => {
        try {
            res.setHeader('Cache-Control', 'no-store');
            const status = await requestWaGateway('/bot/status', { timeoutMs: 4000 });
            res.json({
                ...status,
                ...(!status.ready ? { message: 'WhatsApp sedang tidak tersedia.' } : {}),
            });
        }
        catch {
            res.status(503).json({ ok: false, ready: false, pairing: false, message: 'WhatsApp sedang tidak tersedia.' });
        }
    });
    app.use('/api/ping-owner', pingOwnerRoutes);
    app.get(['/api', '/api/'], (_req, res) => res.json(API_INDEX));
    app.use('/api/auth', authRoutes);
    app.use('/api/organizations', organizationRoutes);
    app.use('/api/products', productRoutes);
    app.use('/api/licenses', licenseRoutes);
    app.use('/api/orders', orderRoutes);
    app.use('/api/payments', paymentRoutes);
    app.use('/api/dx3', dx3Routes);
    // License Manager public API (customer apps call this cross-origin with an API key / account id).
    app.get(['/api/lm', '/api/lm/v1'], (_req, res) => res.json(API_INDEX.apis.licenseManager));
    app.use('/api/lm', cors({ origin: true, credentials: false }), licenseManagerRoutes);
    // ReleaseHub public API (update checks from customer apps; console uploads from the browser).
    app.get(['/api/rh', '/api/rh/v1'], (_req, res) => res.json(API_INDEX.apis.releaseHub));
    app.use('/api/rh', cors({ origin: true, credentials: false }), releaseHubRoutes);
    app.use('/api/admin', adminRoutes);
    app.use('/api/customers', customerRoutes);
    app.use('/api/downloads', downloadRoutes);
    app.use('/api/config', configRoutes);
    app.get(['/api/lxpay', '/api/lxpay/v1'], (_req, res) => res.json(API_INDEX.apis.lxpay));
    app.use('/api/lxpay', lxpayRoutes);
    app.use('/api/otp', (req, res) => { void proxyOtpRequest(req, res); });
    // Local fallback for public media when Supabase Storage is not configured (development).
    app.use('/api/media', express.static(localPublicDir, { fallthrough: false, maxAge: '7d', dotfiles: 'deny', index: false }));
    // Legacy upload URLs now go through the access-checked proof endpoint.
    app.use('/uploads', (_req, res) => res.status(410).json({ error: 'Moved: use /api/orders/:id/proof' }));
    // Unknown API routes (including a GET on a POST-only endpoint) answer in JSON, never Express HTML.
    app.use('/api', (req, res) => res.status(404).json({
        ok: false,
        error: 'not_found',
        message: `${req.method} ${req.originalUrl.split('?')[0]} tidak ada. Periksa method (GET/POST) dan path; daftar endpoint: GET /api`,
        docs: `${siteOrigin}/docs`,
    }));
    app.use((error, _req, res, _next) => {
        console.error('[api] unhandled request error:', error);
        if (error?.type === 'entity.too.large')
            return res.status(413).json({ ok: false, error: 'Payload too large' });
        if (error?.status === 404 || error?.statusCode === 404)
            return res.status(404).json({ ok: false, error: 'not_found' });
        return res.status(500).json({ ok: false, error: 'Internal server error' });
    });
    return app;
}
async function main() {
    await runMigrations();
    try {
        await seedDefaultData();
    }
    catch (error) {
        console.error('[seed] Failed to seed default products:', error);
    }
    startPaymentPolling();
    startKeepAlive();
    void getStatus();
    const server = createApp().listen(config.port, () => {
        console.log(`LeonXLab API running on http://localhost:${config.port} (${getDb().dialect})`);
    });
    const shutdown = () => server.close(() => process.exit(0));
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
}
if (process.env.NODE_ENV !== 'test') {
    main().catch((error) => {
        console.error('[api] startup failed:', error);
        process.exit(1);
    });
}
