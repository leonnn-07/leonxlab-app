"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.licenseService = exports.LicenseService = void 0;
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const schemas_1 = require("@shared/schemas");
const config_js_1 = require("../config.js");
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
            ? process.env.LICENSE_PROD_PRIVATE_KEY
            : process.env.LICENSE_DEV_PRIVATE_KEY;
        if (!privateKey) {
            throw new Error('Missing private key for environment');
        }
        const canonical = LicenseService.canonicalize(payload);
        const signer = (0, node_crypto_1.createSign)('sha256');
        signer.update(canonical);
        const signature = signer.sign(privateKey, 'base64');
        return { signature, keyId: payload.environment === 'production' ? 'prod-key' : 'dev-key' };
    }
    verifyLicenseSignature(payload, signature, publicKey) {
        const obj = payload;
        const canonical = LicenseService.canonicalize(obj);
        const verifier = (0, node_crypto_1.createVerify)('sha256');
        verifier.update(canonical);
        return verifier.verify(publicKey, signature, 'base64');
    }
    createLicense(input) {
        const payload = schemas_1.LicensePayloadSchema.safeParse(input);
        if (!payload.success) {
            throw new Error('Invalid license payload');
        }
        const db = (0, connection_1.getDatabase)();
        const record = {
            id: (0, node_crypto_1.randomUUID)(),
            productId: payload.data.productId,
            customerId: payload.data.customerId || null,
            referenceCode: payload.data.referenceCode,
            licenseId: payload.data.licenseId,
            licenseType: payload.data.licenseType,
            environment: payload.data.environment,
            issuedAt: payload.data.issuedAt,
            operatingDate: payload.data.operatingDate,
            expiresAt: payload.data.expiresAt || null,
            status: 'active',
            maxActivations: payload.data.maxActivations,
            features: JSON.stringify(payload.data.features),
            revokedAt: null,
            createdAt: new Date().toISOString(),
        };
        db.prepare(`INSERT INTO licenses (id, productId, customerId, referenceCode, licenseId, licenseType, environment, issuedAt, operatingDate, expiresAt, status, maxActivations, features, revokedAt, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(record.id, record.productId, record.customerId, record.referenceCode, record.licenseId, record.licenseType, record.environment, record.issuedAt, record.operatingDate, record.expiresAt, record.status, record.maxActivations, record.features, record.revokedAt, record.createdAt);
        return record;
    }
    getLicenseByReference(referenceCode) {
        const db = (0, connection_1.getDatabase)();
        return db.prepare('SELECT * FROM licenses WHERE referenceCode = ?').get(referenceCode);
    }
    listLicenses() {
        const db = (0, connection_1.getDatabase)();
        return db.prepare('SELECT * FROM licenses ORDER BY createdAt DESC').all();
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
