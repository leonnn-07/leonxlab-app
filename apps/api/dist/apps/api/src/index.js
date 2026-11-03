"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const migrations_1 = require("@database/migrations");
const connection_1 = require("@database/connection");
const config_js_1 = require("./config.js");
const seed_js_1 = require("./seed.js");
const auth_js_1 = require("./routes/auth.js");
const products_js_1 = require("./routes/products.js");
const licenses_js_1 = require("./routes/licenses.js");
const orders_js_1 = require("./routes/orders.js");
const admin_js_1 = require("./routes/admin.js");
const customers_js_1 = require("./routes/customers.js");
const downloads_js_1 = require("./routes/downloads.js");
const config_js_2 = require("./routes/config.js");
const payments_js_1 = require("./routes/payments.js");
const dx3_js_1 = require("./routes/dx3.js");
const licenseManager_js_1 = require("./routes/licenseManager.js");
const releaseHub_js_1 = require("./routes/releaseHub.js");
const statusService_js_1 = require("./services/statusService.js");
const paymentPollingService_js_1 = require("./services/paymentPollingService.js");
const keepAliveService_js_1 = require("./services/keepAliveService.js");
const storageService_js_1 = require("./services/storageService.js");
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
                'GET  /api/rh/v1/project                                  (Bearer rhk_live_…)',
                'PATCH /api/rh/v1/project                                 (Bearer rhk_live_…)',
                'POST /api/rh/v1/project/versions                         (Bearer rhk_live_…)',
                'POST /api/rh/v1/project/versions/:version/upload-url     (Bearer rhk_live_…)',
                'POST /api/rh/v1/project/versions/:version/file-url       (Bearer rhk_live_…)  GitHub Release / URL publik',
                'POST /api/rh/v1/project/versions/:version/complete       (Bearer rhk_live_…)',
                'POST /api/rh/v1/project/versions/:version/publish        (Bearer rhk_live_…)',
            ],
        },
    },
};
function createApp() {
    const app = (0, express_1.default)();
    // Heroku router → server.js proxy → API: trust both hops so rate limits see the real client IP.
    app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 2));
    app.disable('x-powered-by');
    app.use((0, helmet_1.default)({ contentSecurityPolicy: false }));
    const siteOrigin = config_js_1.config.appUrl.replace(/\/$/, '');
    const allowedOrigins = new Set([siteOrigin, siteOrigin.replace('://', '://www.'), 'http://localhost:5175', 'http://localhost:5000']);
    app.use((0, cors_1.default)({
        // The desktop app calls without an Origin header; browsers must come from our own site.
        origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
        credentials: true,
    }));
    app.use(express_1.default.json({ limit: '8mb' }));
    app.use((0, cookie_parser_1.default)());
    app.use((0, express_rate_limit_1.default)({ windowMs: 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false }));
    app.get('/health', (_req, res) => res.json({ ok: true }));
    // Hit daily by .github/workflows/keepalive.yml so Supabase never sees an idle week.
    const keepAliveLimiter = (0, express_rate_limit_1.default)({ windowMs: 60 * 60 * 1000, max: 12, standardHeaders: true, legacyHeaders: false });
    app.get('/api/health/keepalive', keepAliveLimiter, async (_req, res) => {
        const result = await (0, keepAliveService_js_1.runKeepAlive)('external-schedule');
        res.status(result.database ? 200 : 503).json({ ok: result.database, at: result.at });
    });
    app.get('/api/status', async (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.json(await (0, statusService_js_1.getStatus)());
    });
    app.get(['/api', '/api/'], (_req, res) => res.json(API_INDEX));
    app.use('/api/auth', auth_js_1.authRoutes);
    app.use('/api/products', products_js_1.productRoutes);
    app.use('/api/licenses', licenses_js_1.licenseRoutes);
    app.use('/api/orders', orders_js_1.orderRoutes);
    app.use('/api/payments', payments_js_1.paymentRoutes);
    app.use('/api/dx3', dx3_js_1.dx3Routes);
    // License Manager public API (customer apps call this cross-origin with an API key / account id).
    app.get(['/api/lm', '/api/lm/v1'], (_req, res) => res.json(API_INDEX.apis.licenseManager));
    app.use('/api/lm', (0, cors_1.default)({ origin: true, credentials: false }), licenseManager_js_1.licenseManagerRoutes);
    // ReleaseHub public API (update checks from customer apps; console uploads from the browser).
    app.get(['/api/rh', '/api/rh/v1'], (_req, res) => res.json(API_INDEX.apis.releaseHub));
    app.use('/api/rh', (0, cors_1.default)({ origin: true, credentials: false }), releaseHub_js_1.releaseHubRoutes);
    app.use('/api/admin', admin_js_1.adminRoutes);
    app.use('/api/customers', customers_js_1.customerRoutes);
    app.use('/api/downloads', downloads_js_1.downloadRoutes);
    app.use('/api/config', config_js_2.configRoutes);
    // Local fallback for public media when Supabase Storage is not configured (development).
    app.use('/api/media', express_1.default.static(storageService_js_1.localPublicDir, { fallthrough: false, maxAge: '7d', dotfiles: 'deny', index: false }));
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
    await (0, migrations_1.runMigrations)();
    try {
        await (0, seed_js_1.seedDefaultData)();
    }
    catch (error) {
        console.error('[seed] Failed to seed default products:', error);
    }
    (0, paymentPollingService_js_1.startPaymentPolling)();
    (0, keepAliveService_js_1.startKeepAlive)();
    void (0, statusService_js_1.getStatus)();
    const server = createApp().listen(config_js_1.config.port, () => {
        console.log(`LeonXLab API running on http://localhost:${config_js_1.config.port} (${(0, connection_1.getDb)().dialect})`);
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
