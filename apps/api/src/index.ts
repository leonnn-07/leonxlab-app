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
import { startPaymentPolling } from './services/paymentPollingService.js';
import { runKeepAlive, startKeepAlive } from './services/keepAliveService.js';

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
  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/licenses', licenseRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/dx3', dx3Routes);
  // License Manager public API (customer apps call this cross-origin with an API key / account id).
  app.use('/api/lm', cors({ origin: true, credentials: false }), licenseManagerRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/downloads', downloadRoutes);
  app.use('/api/config', configRoutes);
  // Legacy upload URLs now go through the access-checked proof endpoint.
  app.use('/uploads', (_req, res) => res.status(410).json({ error: 'Moved: use /api/orders/:id/proof' }));

  app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[api] unhandled request error:', error);
    if (error?.type === 'entity.too.large') return res.status(413).json({ ok: false, error: 'Payload too large' });
    return res.status(500).json({ ok: false, error: 'Internal server error' });
  });
  return app;
}

async function main() {
  await runMigrations();
  try {
    await seedDefaultData();
  } catch (error) {
    console.error('[seed] Failed to seed default products:', error);
  }
  startPaymentPolling();
  startKeepAlive();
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
