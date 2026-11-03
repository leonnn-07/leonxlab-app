import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import Database from 'better-sqlite3';
import { z } from 'zod';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const db = new Database('licenses.sqlite');

db.exec(`
  CREATE TABLE IF NOT EXISTS licenses (
    licenseId TEXT PRIMARY KEY,
    compactCode TEXT UNIQUE,
    appId TEXT,
    title TEXT,
    organizer TEXT,
    year INTEGER,
    operatingDate TEXT,
    licenseType TEXT,
    environment TEXT,
    issuedAt TEXT,
    expiresAt TEXT,
    status TEXT,
    createdAt TEXT,
    revokedAt TEXT,
    revokeReason TEXT,
    payload TEXT,
    signature TEXT
  );
  
  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT,
    action TEXT,
    licenseId TEXT,
    environment TEXT
  );
`);

const JWT_SECRET = process.env.JWT_SECRET || process.env.ADMIN_PASSWORD || 'super-secure-admin-secret-2026';

// Auth middleware
const requireAuth = (req: any, res: any, next: any) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'UNAUTHORIZED' });
  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    res.status(401).json({ error: 'UNAUTHORIZED' });
  }
};

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100 });
app.use('/api/', limiter);

// Admin Login
app.post('/api/auth/login', (req, res) => {
  if (req.body.password === process.env.ADMIN_PASSWORD) {
    const token = jwt.sign({ admin: true }, JWT_SECRET, { expiresIn: '1d' });
    res.json({ token });
  } else {
    res.status(401).json({ error: 'UNAUTHORIZED' });
  }
});

const generateCompactCode = () => {
  const bytes = crypto.randomBytes(10).toString('hex').toUpperCase();
  const parts = bytes.match(/.{1,4}/g);
  return parts ? parts.join('-') : bytes;
};

const normalizeCompactCode = (code: string) => code.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();

const formatCompactCode = (code: string) => {
  const normalized = normalizeCompactCode(code);
  const parts = normalized.match(/.{1,4}/g);
  return parts ? parts.join('-') : normalized;
};

const signPayload = (payload: any, privKey: string) => {
  const sortedKeys = Object.keys(payload).sort();
  const sortedPayload: any = {};
  for (const k of sortedKeys) {
    sortedPayload[k] = payload[k];
  }
  const dataStr = JSON.stringify(sortedPayload);
  const formattedKey = privKey.replace(/\\n/g, '\n');
  const signature = crypto.sign(null, Buffer.from(dataStr, 'utf-8'), formattedKey).toString('base64');
  return { sortedPayload, signature };
};

const createOfflineLicenseCode = (payload: any, signature: string) => {
  const encoded = Buffer.from(JSON.stringify({ payload, signature }), 'utf-8').toString('base64url');
  return `DX3.${encoded}`;
};

const LicenseSchema = z.object({
  appId: z.string().nullable().optional(),
  title: z.string(),
  organizer: z.string(),
  year: z.number(),
  operatingDate: z.string(),
  licenseType: z.string(),
  expiresAt: z.string().nullable().optional(),
});

const createLicense = (req: any, res: any, environment: 'production' | 'development') => {
  try {
    const data = LicenseSchema.parse(req.body);
    const licenseId = crypto.randomUUID();
    const compactCode = generateCompactCode();
    const payload = {
      licenseId,
      appId: data.appId || null,
      title: data.title,
      organizer: data.organizer,
      year: data.year,
      operatingDate: data.operatingDate,
      environment,
      expiresAt: data.expiresAt || null,
      licenseType: data.licenseType,
      version: 1
    };

    const privKey = environment === 'production' ? process.env.PROD_PRIVATE_KEY : process.env.DEV_PRIVATE_KEY;
    if (!privKey) throw new Error('Missing private key');

    const { sortedPayload, signature } = signPayload(payload, privKey);

    db.prepare(`
      INSERT INTO licenses (
        licenseId, compactCode, appId, title, organizer, year, operatingDate, 
        licenseType, environment, issuedAt, expiresAt, status, createdAt, payload, signature
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      licenseId, compactCode, data.appId, data.title, data.organizer, data.year, data.operatingDate,
      data.licenseType, environment, new Date().toISOString(), data.expiresAt, 'active', new Date().toISOString(),
      JSON.stringify(sortedPayload), signature
    );

    db.prepare('INSERT INTO audit_log (timestamp, action, licenseId, environment) VALUES (?, ?, ?, ?)').run(
      new Date().toISOString(), 'generated', licenseId, environment
    );

    res.json({ compactCode, licenseId, offlineLicenseCode: createOfflineLicenseCode(sortedPayload, signature) });
  } catch (err: any) {
    res.status(400).json({ error: 'INVALID_INPUT', details: err.errors || err.message });
  }
};

app.post('/api/licenses', requireAuth, (req, res) => createLicense(req, res, 'production'));
app.post('/api/dev/licenses', requireAuth, (req, res) => createLicense(req, res, 'development'));

app.get('/api/licenses', requireAuth, (req, res) => {
  const licenses = db.prepare('SELECT licenseId, compactCode, appId, title, organizer, environment, licenseType, operatingDate, expiresAt, status, createdAt, payload, signature FROM licenses ORDER BY createdAt DESC').all() as any[];
  res.json(licenses.map((license) => ({
    licenseId: license.licenseId,
    compactCode: license.compactCode,
    appId: license.appId,
    title: license.title,
    organizer: license.organizer,
    environment: license.environment,
    licenseType: license.licenseType,
    operatingDate: license.operatingDate,
    expiresAt: license.expiresAt,
    status: license.status,
    createdAt: license.createdAt,
    offlineLicenseCode: createOfflineLicenseCode(JSON.parse(license.payload), license.signature)
  })));
});

app.post('/api/licenses/:id/revoke', requireAuth, (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;
  const license = db.prepare('SELECT * FROM licenses WHERE licenseId = ?').get(id) as any;
  if (!license) return res.status(404).json({ error: 'LICENSE_NOT_FOUND' });
  if (license.status === 'revoked') return res.status(400).json({ error: 'LICENSE_ALREADY_REVOKED' });

  db.prepare('UPDATE licenses SET status = ?, revokedAt = ?, revokeReason = ? WHERE licenseId = ?').run('revoked', new Date().toISOString(), reason || 'Manual revocation', id);
  db.prepare('INSERT INTO audit_log (timestamp, action, licenseId, environment) VALUES (?, ?, ?, ?)').run(new Date().toISOString(), 'revoked', id, license.environment);
  res.json({ success: true });
});

app.get('/api/licenses/activate/:code', (req, res) => {
  const code = formatCompactCode(req.params.code);
  const license = db.prepare('SELECT * FROM licenses WHERE compactCode = ?').get(code) as any;
  if (!license) return res.status(404).json({ error: 'LICENSE_NOT_FOUND' });
  if (license.status === 'revoked') return res.status(403).json({ error: 'REVOKED', reason: license.revokeReason });
  res.json({ payload: JSON.parse(license.payload), signature: license.signature });
});

const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, () => console.log(`License API running on port ${PORT}`));
