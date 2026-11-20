import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, randomUUID, sign, timingSafeEqual, verify } from 'node:crypto';
import { z } from 'zod';
import { getDb, type Db } from '@database/connection';
import { LicensePayloadSchema } from '@shared/schemas';
import {
  canonicalLicensePayload,
  decodeOfflineCode,
  encodeOfflineCode,
  generateCompactCode,
  isOfflineCode,
  normalizeCompactInput,
} from '@shared/licenseCode';
import { config } from '../config.js';

export type Environment = 'production' | 'development';
export type LicensePayload = z.infer<typeof LicensePayloadSchema>;

type SigningKey = { privateKey: string; publicKey: string; keyId: string };

const ephemeralKeys = new Map<Environment, SigningKey>();

function keyIdFor(environment: Environment, publicKeyPem: string) {
  const der = createPublicKey(publicKeyPem).export({ type: 'spki', format: 'der' });
  const prefix = environment === 'production' ? 'prod' : 'dev';
  return `${prefix}-${createHash('sha256').update(der).digest('hex').slice(0, 8)}`;
}

/**
 * Returns the signing key for an environment. Missing keys are a configuration error in every
 * environment except automated tests — signing with a random key would produce licenses that the
 * desktop app can never verify ("Invalid license signature").
 */
export function getSigningKey(environment: Environment): SigningKey {
  const privateKey = environment === 'production' ? config.licenseProdPrivateKey : config.licenseDevPrivateKey;
  if (privateKey) {
    const publicKey = createPublicKey(createPrivateKey(privateKey)).export({ type: 'spki', format: 'pem' }).toString();
    return { privateKey, publicKey, keyId: keyIdFor(environment, publicKey) };
  }
  if (process.env.NODE_ENV !== 'test') {
    throw new Error(`LICENSE_${environment === 'production' ? 'PROD' : 'DEV'}_PRIVATE_KEY is not configured`);
  }
  if (!ephemeralKeys.has(environment)) {
    const pair = generateKeyPairSync('ed25519');
    const publicKey = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    ephemeralKeys.set(environment, {
      privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      publicKey,
      keyId: keyIdFor(environment, publicKey),
    });
  }
  return ephemeralKeys.get(environment)!;
}

export function signLicensePayload(payload: LicensePayload) {
  const key = getSigningKey(payload.environment);
  const signature = sign(null, Buffer.from(canonicalLicensePayload(payload as Record<string, unknown>)), key.privateKey).toString('base64');
  return { signature, keyId: key.keyId };
}

export function verifyLicensePayload(payload: LicensePayload, signature: string) {
  const key = getSigningKey(payload.environment);
  return verify(null, Buffer.from(canonicalLicensePayload(payload as Record<string, unknown>)), key.publicKey, Buffer.from(signature, 'base64'));
}

function hashSecret(secret: string) {
  return createHash('sha256').update(secret).digest('hex');
}

function secretMatches(secret: string, hash: string | null | undefined) {
  if (!hash || !secret) return false;
  const a = Buffer.from(hashSecret(secret), 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function generateReferenceCode() {
  const random = randomBytes(10).toString('hex').toUpperCase();
  return `${random.slice(0, 3)}-${random.slice(3, 7)}-${random.slice(7, 11)}-${random.slice(11, 15)}-${random.slice(15, 20)}`;
}

function parseFeatures(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  try {
    const parsed = JSON.parse(String(raw || '[]'));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/** Rebuilds the exact signed payload from a stored license row. */
export function payloadFromRow(row: any): LicensePayload {
  const payload: Record<string, unknown> = {
    licenseSchemaVersion: 1,
    licenseId: row.licenseId,
    productId: row.productId,
    appId: null,
    customerId: row.customerId || null,
    referenceCode: row.referenceCode,
    environment: row.environment,
    licenseType: row.licenseType,
    issuedAt: row.issuedAt,
    operatingDate: row.operatingDate,
    expiresAt: row.expiresAt || null,
    maxActivations: Number(row.maxActivations),
    features: parseFeatures(row.features),
  };
  if (row.title) payload.title = row.title;
  if (row.organizer) payload.organizer = row.organizer;
  if (row.year) payload.year = Number(row.year);
  return payload as LicensePayload;
}

export function effectiveStatus(row: { status: string; expiresAt?: string | null }) {
  if (row.status === 'revoked') return 'revoked';
  if (row.expiresAt && Date.parse(row.expiresAt) < Date.now()) return 'expired';
  return row.status === 'active' ? 'active' : row.status;
}

export type CreateLicenseInput = {
  productId: string;
  customerId?: string | null;
  orderId?: string | null;
  title?: string | null;
  organizer?: string | null;
  year?: number | null;
  licenseType: string;
  environment: Environment;
  operatingDate?: string;
  expiresAt?: string | null;
  maxActivations: number;
  features: string[];
  compactCode?: string;
  licenseId?: string;
  referenceCode?: string;
  issuedAt?: string;
};

async function insertLicense(db: Db, input: CreateLicenseInput) {
  const issuedAt = input.issuedAt || new Date().toISOString();
  const payload = LicensePayloadSchema.parse({
    licenseSchemaVersion: 1,
    licenseId: input.licenseId || `LIC-${randomUUID().slice(0, 8).toUpperCase()}`,
    productId: input.productId,
    appId: null,
    customerId: input.customerId || null,
    referenceCode: input.referenceCode || generateReferenceCode(),
    ...(input.title ? { title: input.title } : {}),
    ...(input.organizer ? { organizer: input.organizer } : {}),
    ...(input.year ? { year: input.year } : {}),
    environment: input.environment,
    licenseType: input.licenseType,
    issuedAt,
    operatingDate: input.operatingDate || issuedAt.slice(0, 10),
    expiresAt: input.expiresAt || null,
    maxActivations: input.maxActivations,
    features: input.features,
  });
  const signed = signLicensePayload(payload);
  const compactCode = input.compactCode || generateCompactCode();
  const row = {
    id: randomUUID(),
    productId: payload.productId,
    customerId: payload.customerId || null,
    orderId: input.orderId || null,
    compactCode,
    referenceCode: payload.referenceCode,
    licenseId: payload.licenseId,
    title: payload.title || null,
    organizer: payload.organizer || null,
    year: payload.year || null,
    licenseType: payload.licenseType,
    environment: payload.environment,
    issuedAt: payload.issuedAt,
    operatingDate: payload.operatingDate,
    expiresAt: payload.expiresAt || null,
    status: 'active',
    maxActivations: payload.maxActivations,
    features: JSON.stringify(payload.features),
    offlineLicenseCode: encodeOfflineCode({ payload, signature: signed.signature, keyId: signed.keyId }),
    keyId: signed.keyId,
    revokedAt: null,
    createdAt: new Date().toISOString(),
  };
  await db.run(
    `INSERT INTO licenses (id, productId, customerId, orderId, compactCode, referenceCode, licenseId, title, organizer, year, licenseType, environment, issuedAt, operatingDate, expiresAt, status, maxActivations, features, offlineLicenseCode, keyId, revokedAt, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [row.id, row.productId, row.customerId, row.orderId, row.compactCode, row.referenceCode, row.licenseId, row.title, row.organizer, row.year,
      row.licenseType, row.environment, row.issuedAt, row.operatingDate, row.expiresAt, row.status, row.maxActivations, row.features,
      row.offlineLicenseCode, row.keyId, row.revokedAt, row.createdAt],
  );
  return { ...row, payload, signature: signed.signature };
}

export const licenseService = {
  async createLicense(input: CreateLicenseInput, db: Db = getDb()) {
    // Compact codes are random; retry on the (very unlikely) unique collision.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await insertLicense(db, input);
      } catch (error: any) {
        const message = String(error?.message || '');
        if (!input.compactCode && /unique|duplicate/i.test(message) && /compact/i.test(message)) continue;
        throw error;
      }
    }
    throw new Error('Could not allocate a unique license code');
  },

  async getById(id: string) {
    return getDb().get('SELECT * FROM licenses WHERE id = ?', [id]);
  },

  async getByLicenseId(licenseId: string) {
    return getDb().get('SELECT * FROM licenses WHERE licenseId = ?', [licenseId]);
  },

  async getByOrderId(orderId: string, db: Db = getDb()) {
    return db.get('SELECT * FROM licenses WHERE orderId = ?', [orderId]);
  },

  /** Resolves any code a customer may paste: compact (4 or 5 groups), reference code, licenseId or DX3.<offline>. */
  async findByAnyCode(code: string) {
    const db = getDb();
    if (isOfflineCode(code)) {
      const decoded = decodeOfflineCode(code);
      const licenseId = decoded?.payload?.licenseId;
      return typeof licenseId === 'string' ? db.get('SELECT * FROM licenses WHERE licenseId = ?', [licenseId]) : undefined;
    }
    const normalized = normalizeCompactInput(code);
    if (normalized.length < 4) return undefined;
    return db.get(
      `SELECT * FROM licenses
       WHERE REPLACE(UPPER(compactCode), '-', '') = ?
          OR REPLACE(UPPER(referenceCode), '-', '') = ?
          OR REPLACE(UPPER(licenseId), '-', '') = ?
       LIMIT 1`,
      [normalized, normalized, normalized],
    );
  },

  async list(filter: { customerId?: string } = {}) {
    const db = getDb();
    const select = `SELECT l.*, p.name AS productName, p.slug AS productSlug, p.icon AS productIcon, c.name AS customerName, c.phone AS customerPhone
      FROM licenses l LEFT JOIN products p ON p.id = l.productId LEFT JOIN customers c ON c.id = l.customerId`;
    if (filter.customerId) return db.all(`${select} WHERE l.customerId = ? ORDER BY l.createdAt DESC`, [filter.customerId]);
    return db.all(`${select} ORDER BY l.createdAt DESC`);
  },

  async activeActivationCount(licenseRowId: string, db: Db = getDb()) {
    const row = await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM license_activations WHERE licenseId = ? AND deactivatedAt IS NULL', [licenseRowId]);
    return Number(row?.count || 0);
  },

  /**
   * Activates a license on a device. Re-activating the same device rotates its secret and does not
   * consume another slot. Returns the signed payload the desktop app stores.
   */
  async activate(input: { code: string; deviceId: string; deviceName?: string; appVersion?: string }) {
    const license = await this.findByAnyCode(input.code);
    if (!license) return { ok: false as const, status: 404, error: 'Kode lisensi tidak ditemukan' };
    const status = effectiveStatus(license);
    if (status === 'revoked') return { ok: false as const, status: 403, error: 'Lisensi telah dicabut' };
    if (status === 'expired') return { ok: false as const, status: 403, error: 'Lisensi sudah kedaluwarsa' };

    const db = getDb();
    const secret = randomBytes(24).toString('base64url');
    const now = new Date().toISOString();
    const result = await db.tx(async (tx) => {
      const existing = await tx.get('SELECT * FROM license_activations WHERE licenseId = ? AND deviceId = ?', [license.id, input.deviceId]);
      if (existing) {
        await tx.run('UPDATE license_activations SET secretHash = ?, deviceName = ?, lastValidatedAt = ?, deactivatedAt = NULL, metadata = ? WHERE id = ?',
          [hashSecret(secret), input.deviceName || existing.deviceName || null, now, JSON.stringify({ appVersion: input.appVersion || null }), existing.id]);
        return { ok: true as const };
      }
      const used = await this.activeActivationCount(license.id, tx);
      if (used >= Number(license.maxActivations)) {
        return { ok: false as const, status: 409, error: `Batas aktivasi tercapai (${license.maxActivations} perangkat). Nonaktifkan perangkat lama terlebih dahulu.` };
      }
      await tx.run(
        'INSERT INTO license_activations (id, licenseId, appId, activatedAt, metadata, deviceId, deviceName, secretHash, lastValidatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [randomUUID(), license.id, null, now, JSON.stringify({ appVersion: input.appVersion || null }), input.deviceId, input.deviceName || null, hashSecret(secret), now],
      );
      return { ok: true as const };
    });
    if (!result.ok) return result;

    const payload = payloadFromRow(license);
    const signed = signLicensePayload(payload);
    await this.audit('license', 'LICENSE_ACTIVATED', license.id, { deviceId: input.deviceId });
    return {
      ok: true as const,
      payload,
      signature: signed.signature,
      keyId: signed.keyId,
      activationSecret: secret,
      compactCode: license.compactCode,
      status: 'active',
    };
  },

  /** Online re-validation used by the desktop app (revocation / expiry / key rotation). */
  async validate(input: { licenseId: string; deviceId: string; activationSecret: string }) {
    const db = getDb();
    const license = await db.get('SELECT * FROM licenses WHERE licenseId = ?', [input.licenseId]);
    if (!license) return { ok: false as const, status: 404, error: 'License not found', licenseStatus: 'unknown' };
    const activation = await db.get('SELECT * FROM license_activations WHERE licenseId = ? AND deviceId = ? AND deactivatedAt IS NULL', [license.id, input.deviceId]);
    if (!activation || !secretMatches(input.activationSecret, activation.secretHash)) {
      return { ok: false as const, status: 401, error: 'Perangkat ini belum diaktifkan untuk lisensi tersebut', licenseStatus: 'unactivated' };
    }
    await db.run('UPDATE license_activations SET lastValidatedAt = ? WHERE id = ?', [new Date().toISOString(), activation.id]);
    const licenseStatus = effectiveStatus(license);
    const payload = payloadFromRow(license);
    const signed = signLicensePayload(payload);
    return { ok: true as const, licenseStatus, payload, signature: signed.signature, keyId: signed.keyId, serverTime: new Date().toISOString() };
  },

  async deactivate(input: { licenseId: string; deviceId: string; activationSecret: string }) {
    const db = getDb();
    const license = await db.get('SELECT id FROM licenses WHERE licenseId = ?', [input.licenseId]);
    if (!license) return { ok: false as const, status: 404, error: 'License not found' };
    const activation = await db.get('SELECT * FROM license_activations WHERE licenseId = ? AND deviceId = ? AND deactivatedAt IS NULL', [license.id, input.deviceId]);
    if (!activation || !secretMatches(input.activationSecret, activation.secretHash)) return { ok: false as const, status: 401, error: 'Activation not found' };
    await db.run('UPDATE license_activations SET deactivatedAt = ? WHERE id = ?', [new Date().toISOString(), activation.id]);
    return { ok: true as const };
  },

  /** Verifies a device activation (used by the DonasiX3 registration API). */
  async verifyActivation(licenseId: string, deviceId: string, activationSecret: string) {
    const db = getDb();
    const license = await db.get('SELECT * FROM licenses WHERE licenseId = ?', [licenseId]);
    if (!license || effectiveStatus(license) !== 'active') return null;
    const activation = await db.get('SELECT * FROM license_activations WHERE licenseId = ? AND deviceId = ? AND deactivatedAt IS NULL', [license.id, deviceId]);
    if (!activation || !secretMatches(activationSecret, activation.secretHash)) return null;
    return license;
  },

  async update(id: string, updates: Partial<{ title: string; organizer: string; year: number; status: string; expiresAt: string | null; licenseType: string; environment: Environment; maxActivations: number }>) {
    const db = getDb();
    const allowed = ['title', 'organizer', 'year', 'status', 'expiresAt', 'licenseType', 'environment', 'maxActivations'] as const;
    const fields: string[] = [];
    const values: unknown[] = [];
    for (const key of allowed) {
      if (updates[key] !== undefined) {
        fields.push(`${key} = ?`);
        values.push(updates[key]);
      }
    }
    if (updates.status === 'revoked') {
      fields.push('revokedAt = ?');
      values.push(new Date().toISOString());
    } else if (updates.status === 'active') {
      fields.push('revokedAt = NULL');
    }
    if (fields.length) {
      await db.run(`UPDATE licenses SET ${fields.join(', ')} WHERE id = ?`, [...values, id]);
      // Keep the stored offline code in sync with the (re-)signed payload.
      const row = await db.get('SELECT * FROM licenses WHERE id = ?', [id]);
      if (row) {
        const payload = payloadFromRow(row);
        const signed = signLicensePayload(payload);
        await db.run('UPDATE licenses SET offlineLicenseCode = ?, keyId = ? WHERE id = ?', [encodeOfflineCode({ payload, signature: signed.signature, keyId: signed.keyId }), signed.keyId, id]);
      }
    }
    return db.get('SELECT * FROM licenses WHERE id = ?', [id]);
  },

  async remove(id: string) {
    const db = getDb();
    const result = await db.run('DELETE FROM licenses WHERE id = ?', [id]);
    await db.run('DELETE FROM license_activations WHERE licenseId = ?', [id]);
    return result.changes > 0;
  },

  async activations(licenseRowId: string) {
    return getDb().all('SELECT id, deviceId, deviceName, activatedAt, lastValidatedAt, deactivatedAt FROM license_activations WHERE licenseId = ? ORDER BY activatedAt DESC', [licenseRowId]);
  },

  async audit(actor: string, action: string, entityId: string | null, metadata: Record<string, unknown> = {}) {
    try {
      await getDb().run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [randomUUID(), actor, action, 'license', entityId, new Date().toISOString(), JSON.stringify(metadata)]);
    } catch (error) {
      console.error('[audit] failed:', error instanceof Error ? error.message : error);
    }
  },
};
