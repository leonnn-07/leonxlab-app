import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { runMigrations } from '@database/migrations';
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
import { startPaymentPolling } from './services/paymentPollingService.js';
import path from 'node:path';

const app = express();

app.use(helmet({
  contentSecurityPolicy: false,
}));
app.use(cors({
  origin: true,
  credentials: true,
}));
app.use(express.json({ limit: '2mb' }));
const paymentProofsDir = path.resolve(process.cwd(), 'data', 'payment-proofs');
app.use('/uploads/payment-proofs', express.static(paymentProofsDir));
app.use('/uploads', express.static(paymentProofsDir));
app.use(cookieParser());
app.use(rateLimit({ windowMs: 60 * 1000, max: 200 }));

runMigrations();
try {
  seedDefaultData();
} catch (error) {
  console.error('[seed] Failed to seed default products:', error);
}
startPaymentPolling();

app.get('/health', (_, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/licenses', licenseRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/downloads', downloadRoutes);
app.use('/api/config', configRoutes);

app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[api] unhandled request error:', error);
  return res.status(500).json({ ok: false, error: 'Internal server error' });
});

app.listen(config.port, () => {
  console.log(`LeonXLab API running on http://localhost:${config.port}`);
});
