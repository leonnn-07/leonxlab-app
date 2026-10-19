"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.licenseService = exports.LicenseService = void 0;
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const schemas_1 = require("@shared/schemas");
const config_js_1 = require("../config.js");
const ephemeralPrivateKeys = new Map();
const ephemeralPublicKeys = new Map();
function getOrCreateEphemeralKeyPair(environment) {
    const keyName = environment;
    if (!ephemeralPrivateKeys.has(keyName)) {
        const { publicKey, privateKey } = (0, node_crypto_1.generateKeyPairSync)('ed25519');
        ephemeralPrivateKeys.set(keyName, privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
        ephemeralPublicKeys.set(keyName, publicKey.export({ type: 'spki', format: 'pem' }).toString());
    }
    return {
        privateKey: ephemeralPrivateKeys.get(keyName),
        publicKey: ephemeralPublicKeys.get(keyName),
    };
}
class LicenseService {
    static canonicalize(value) {
        const record = value;
        return JSON.stringify(record, Object.keys(record).sort());
    }
    generateReferenceCode() {
        const random = (0, node_crypto_1.randomUUID)().replace(/-/g, '').slice(0, 20).toUpperCase();
        return `${random.slice(0, 3)}-${random.slice(3, 7)}-${random.slice(7, 11)}-${random.slice(11, 15)}-${random.slice(15, 20)}`;
    }
    async signLicense(payload) {
        const privateKey = payload.environment === 'production'
            ? process.env.LICENSE_PROD_PRIVATE_KEY || getOrCreateEphemeralKeyPair('production').privateKey
            : process.env.LICENSE_DEV_PRIVATE_KEY || getOrCreateEphemeralKeyPair('development').privateKey;
        const canonical = LicenseService.canonicalize(payload);
        const signature = (0, node_crypto_1.sign)(null, Buffer.from(canonical), privateKey).toString('base64');
        return { signature, keyId: payload.environment === 'production' ? 'prod-key' : 'dev-key' };
    }
    verifyLicenseSignature(payload, signature, publicKey) {
        const obj = payload;
        const canonical = LicenseService.canonicalize(obj);
        return (0, node_crypto_1.verify)(null, Buffer.from(canonical), publicKey, Buffer.from(signature, 'base64'));
    }
    createLicense(input) {
        const payload = schemas_1.LicensePayloadSchema.safeParse(input);
        if (!payload.success) {
            throw new Error('Invalid license payload');
        }
        const db = (0, connection_1.getDatabase)();
        const compactSource = payload.data.referenceCode.replace(/-/g, '').toUpperCase();
        const compactCode = `${compactSource.slice(0, 4)}-${compactSource.slice(4, 8)}-${compactSource.slice(8, 12)}-${compactSource.slice(12, 16)}`;
        const offlineLicenseCode = 'DX3.' + Buffer.from(JSON.stringify(payload.data)).toString('base64url');
        const record = {
            id: (0, node_crypto_1.randomUUID)(),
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
        db.prepare(`INSERT INTO licenses (id, productId, customerId, compactCode, referenceCode, licenseId, title, organizer, year, licenseType, environment, issuedAt, operatingDate, expiresAt, status, maxActivations, features, offlineLicenseCode, revokedAt, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(record.id, record.productId, record.customerId, record.compactCode, record.referenceCode, record.licenseId, record.title, record.organizer, record.year, record.licenseType, record.environment, record.issuedAt, record.operatingDate, record.expiresAt, record.status, record.maxActivations, record.features, record.offlineLicenseCode, record.revokedAt, record.createdAt);
        return record;
    }
    getLicenseByReference(referenceCode) {
        const db = (0, connection_1.getDatabase)();
        return db.prepare('SELECT * FROM licenses WHERE UPPER(referenceCode) = UPPER(?)').get(referenceCode);
    }
    getLicenseByCompactCode(compactCode) {
        const normalized = compactCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        const db = (0, connection_1.getDatabase)();
        return db.prepare(`
      SELECT * FROM licenses
      WHERE REPLACE(UPPER(compactCode), '-', '') = ?
    `).get(normalized);
    }
    listLicenses() {
        const db = (0, connection_1.getDatabase)();
        return db.prepare('SELECT * FROM licenses ORDER BY createdAt DESC').all();
    }
    updateLicense(id, updates) {
        const db = (0, connection_1.getDatabase)();
        const fields = [];
        const values = [];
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
    getLicenseById(id) {
        const db = (0, connection_1.getDatabase)();
        return db.prepare('SELECT * FROM licenses WHERE id = ?').get(id);
    }
    revokeLicense(id) {
        const db = (0, connection_1.getDatabase)();
        db.prepare('UPDATE licenses SET status = ?, revokedAt = ? WHERE id = ?').run('revoked', new Date().toISOString(), id);
    }
    async activateLicense(referenceCode) {
        const license = this.getLicenseByReference(referenceCode);
        if (!license) {
            return { ok: false, error: 'License not found' };
        }
        if (license.status === 'revoked') {
            return { ok: false, error: 'License has been revoked' };
        }
        const payload = {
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
        const key = payload.environment === 'production' ? config_js_1.config.licenseProdPublicKey : config_js_1.config.licenseDevPublicKey;
        const signed = await this.signLicense(payload);
        return { ok: true, payload, signature: signed.signature, keyId: signed.keyId, publicKey: key };
    }
}
exports.LicenseService = LicenseService;
exports.licenseService = new LicenseService();
