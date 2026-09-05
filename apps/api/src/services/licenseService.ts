import { generateKeyPairSync, randomUUID, sign, verify } from 'node:crypto';
import { z } from 'zod';
import { getDatabase } from '@database/connection';
import { LicensePayloadSchema } from '@shared/schemas';
import { config } from '../config.js';

const ephemeralPrivateKeys = new Map<string, string>();
const ephemeralPublicKeys = new Map<string, string>();

function getOrCreateEphemeralKeyPair(environment: 'production' | 'development') {
  const keyName = environment;

  if (!ephemeralPrivateKeys.has(keyName)) {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    ephemeralPrivateKeys.set(keyName, privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
    ephemeralPublicKeys.set(keyName, publicKey.export({ type: 'spki', format: 'pem' }).toString());
  }

  return {
    privateKey: ephemeralPrivateKeys.get(keyName)!,
    publicKey: ephemeralPublicKeys.get(keyName)!,
  };
}

export type LicensePayload = z.infer<typeof LicensePayloadSchema> & {
  productId: string;
  appId?: string | null;
  customerId?: string | null;
};

export class LicenseService {
  private static canonicalize(value: unknown): string {
    const record = value as Record<string, unknown>;
    return JSON.stringify(record, Object.keys(record).sort());
  }

  generateReferenceCode() {
    const random = randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase();
    return `${random.slice(0, 3)}-${random.slice(3, 7)}-${random.slice(7, 11)}-${random.slice(11, 15)}-${random.slice(15, 20)}`;
  }

  async signLicense(payload: LicensePayload) {
    const privateKey = payload.environment === 'production'
      ? process.env.LICENSE_PROD_PRIVATE_KEY || getOrCreateEphemeralKeyPair('production').privateKey
      : process.env.LICENSE_DEV_PRIVATE_KEY || getOrCreateEphemeralKeyPair('development').privateKey;

    const canonical = LicenseService.canonicalize(payload);
    const signature = sign(null, Buffer.from(canonical), privateKey).toString('base64');
    return { signature, keyId: payload.environment === 'production' ? 'prod-key' : 'dev-key' };
  }

  verifyLicenseSignature(payload: unknown, signature: string, publicKey: string) {
    const obj = payload as Record<string, unknown>;
    const canonical = LicenseService.canonicalize(obj);
    return verify(null, Buffer.from(canonical), publicKey, Buffer.from(signature, 'base64'));
  }

  createLicense(input: unknown) {
    const payload = LicensePayloadSchema.safeParse(input);
    if (!payload.success) {
      throw new Error('Invalid license payload');
    }

    const db = getDatabase();
    const compactSource = payload.data.referenceCode.replace(/-/g, '').toUpperCase();
    const compactCode = `${compactSource.slice(0, 4)}-${compactSource.slice(4, 8)}-${compactSource.slice(8, 12)}-${compactSource.slice(12, 16)}`;
    const offlineLicenseCode = 'DX3.' + Buffer.from(JSON.stringify(payload.data)).toString('base64url');

    const record = {
      id: randomUUID(),
      productId: payload.data.productId,
      customerId: payload.data.customerId || null,
      compactCode,
      referenceCode: payload.data.referenceCode,
      licenseId: payload.data.licenseId,
      title: payload.data.title || null,
      organizer: payload.data.organizer || null,
      year: payload.data.year || null,
      licenseType: payload.data.licenseType,
      environment: payload.data.environment,
      issuedAt: payload.data.issuedAt,
      operatingDate: payload.data.operatingDate,
      expiresAt: payload.data.expiresAt || null,
      status: 'active',
      maxActivations: payload.data.maxActivations,
      features: JSON.stringify(payload.data.features),
      offlineLicenseCode,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };

    db.prepare(`INSERT INTO licenses (id, productId, customerId, compactCode, referenceCode, licenseId, title, organizer, year, licenseType, environment, issuedAt, operatingDate, expiresAt, status, maxActivations, features, offlineLicenseCode, revokedAt, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      record.id,
      record.productId,
      record.customerId,
      record.compactCode,
      record.referenceCode,
      record.licenseId,
      record.title,
      record.organizer,
      record.year,
      record.licenseType,
      record.environment,
      record.issuedAt,
      record.operatingDate,
      record.expiresAt,
      record.status,
      record.maxActivations,
      record.features,
      record.offlineLicenseCode,
      record.revokedAt,
      record.createdAt,
    );

    return record;
  }

  getLicenseByReference(referenceCode: string) {
    const db = getDatabase();
    return db.prepare('SELECT * FROM licenses WHERE UPPER(referenceCode) = UPPER(?)').get(referenceCode) as any;
  }

  getLicenseByCompactCode(compactCode: string) {
    const normalized = compactCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    const db = getDatabase();
    return db.prepare(`
      SELECT * FROM licenses
      WHERE REPLACE(UPPER(compactCode), '-', '') = ?
    `).get(normalized) as any;
  }

  listLicenses() {
    const db = getDatabase();
    return db.prepare('SELECT * FROM licenses ORDER BY createdAt DESC').all();
  }

  updateLicense(id: string, updates: Partial<{ title: string; organizer: string; year: number; status: string; expiresAt: string | null; operatingDate: string; licenseType: string; environment: 'production' | 'development'; }>) {
    const db = getDatabase();
    const fields: string[] = [];
    const values: any[] = [];

    if (updates.title !== undefined) {
      fields.push('title = ?');
      values.push(updates.title);
    }

    if (updates.organizer !== undefined) {
      fields.push('organizer = ?');
      values.push(updates.organizer);
    }

    if (updates.year !== undefined) {
      fields.push('year = ?');
      values.push(updates.year);
    }

    if (updates.status !== undefined) {
      fields.push('status = ?');
      values.push(updates.status);
    }

    if (updates.expiresAt !== undefined) {
      fields.push('expiresAt = ?');
      values.push(updates.expiresAt);
    }

    if (updates.operatingDate !== undefined) {
      fields.push('operatingDate = ?');
      values.push(updates.operatingDate);
    }

    if (updates.licenseType !== undefined) {
      fields.push('licenseType = ?');
      values.push(updates.licenseType);
    }

    if (updates.environment !== undefined) {
      fields.push('environment = ?');
      values.push(updates.environment);
    }

    if (!fields.length) {
      return this.getLicenseById(id);
    }

    values.push(id);
    db.prepare(`UPDATE licenses SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return this.getLicenseById(id);
  }

  getLicenseById(id: string) {
    const db = getDatabase();
    return db.prepare('SELECT * FROM licenses WHERE id = ?').get(id) as any;
  }

  revokeLicense(id: string) {
    const db = getDatabase();
    db.prepare('UPDATE licenses SET status = ?, revokedAt = ? WHERE id = ?').run('revoked', new Date().toISOString(), id);
  }

  async activateLicense(referenceCode: string) {
    const license = this.getLicenseByReference(referenceCode);
    if (!license) {
      return { ok: false, error: 'License not found' };
    }

    if (license.status === 'revoked') {
      return { ok: false, error: 'License has been revoked' };
    }

    const payload: LicensePayload = {
      licenseSchemaVersion: 1,
      licenseId: license.licenseId,
      productId: license.productId,
      appId: null,
      customerId: license.customerId,
      referenceCode: license.referenceCode,
      title: license.title || undefined,
      organizer: license.organizer || undefined,
      year: license.year || undefined,
      environment: license.environment,
      licenseType: license.licenseType,
      issuedAt: license.issuedAt,
      operatingDate: license.operatingDate,
      expiresAt: license.expiresAt,
      maxActivations: license.maxActivations,
      features: JSON.parse(license.features || '[]'),
    };

    const key = payload.environment === 'production' ? config.licenseProdPublicKey : config.licenseDevPublicKey;
    const signed = await this.signLicense(payload);
    return { ok: true, payload, signature: signed.signature, keyId: signed.keyId, publicKey: key };
  }
}

export const licenseService = new LicenseService();
