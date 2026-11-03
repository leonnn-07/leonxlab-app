"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lmService = exports.LmError = void 0;
exports.signForAccount = signForAccount;
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const licenseCode_1 = require("@shared/licenseCode");
/**
 * License Manager (SaaS product): customers call this API from their own apps.
 *
 *  - Account:   bought on leonxlab.app (Rp100.000 / month). Has a public accountId, a secret API key
 *               for server-side management, and its own Ed25519 key pair (public key handed out so
 *               apps can verify license responses offline).
 *  - Licenses:  5×4 keys created by the account, with device limits and optional expiry.
 *  - Clients:   activate / validate / deactivate with accountId + licenseKey + deviceId (no secret).
 */
class LmError extends Error {
    status;
    code;
    constructor(message, status, code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}
exports.LmError = LmError;
const sha = (value) => (0, node_crypto_1.createHash)('sha256').update(value).digest();
function newAccountId() {
    return `lm_${(0, node_crypto_1.randomBytes)(6).toString('hex')}`;
}
function newApiKey() {
    return `lmk_live_${(0, node_crypto_1.randomBytes)(24).toString('base64url')}`;
}
function signForAccount(privateKeyPem, payload) {
    return (0, node_crypto_1.sign)(null, Buffer.from((0, licenseCode_1.canonicalLicensePayload)(payload)), privateKeyPem).toString('base64');
}
function accountActive(account) {
    return account.status === 'active' && Date.parse(account.expiresAt) > Date.now();
}
function publicLicense(row, activations) {
    let metadata = null;
    try {
        metadata = row.metadata ? JSON.parse(row.metadata) : null;
    }
    catch {
        metadata = null;
    }
    const expired = row.expiresAt ? Date.parse(row.expiresAt) < Date.now() : false;
    return {
        licenseKey: row.licenseKey,
        product: row.product,
        customerRef: row.customerRef,
        status: row.status === 'active' && expired ? 'expired' : row.status,
        maxActivations: Number(row.maxActivations),
        ...(activations !== undefined ? { activations } : {}),
        expiresAt: row.expiresAt,
        metadata,
        createdAt: row.createdAt,
    };
}
exports.lmService = {
    /** Creates the account on first purchase, or extends it on renewal (same WhatsApp number). */
    async provision(input, db = (0, connection_1.getDb)()) {
        const now = new Date();
        const existing = input.waNumber
            ? await db.get('SELECT * FROM lm_accounts WHERE waNumber = ? ORDER BY createdAt ASC LIMIT 1', [input.waNumber])
            : undefined;
        if (existing) {
            if (existing.lastOrderId === input.orderId)
                return existing;
            const base = Math.max(Date.parse(existing.expiresAt), now.getTime());
            const expiresAt = new Date(base + input.days * 86_400_000).toISOString();
            await db.run("UPDATE lm_accounts SET expiresAt = ?, status = 'active', lastOrderId = ?, updatedAt = ? WHERE id = ?", [expiresAt, input.orderId, now.toISOString(), existing.id]);
            return { ...existing, expiresAt, status: 'active', lastOrderId: input.orderId };
        }
        const pair = (0, node_crypto_1.generateKeyPairSync)('ed25519');
        const account = {
            id: (0, node_crypto_1.randomUUID)(),
            accountId: newAccountId(),
            customerId: input.customerId,
            waNumber: input.waNumber,
            name: input.name,
            apiKey: newApiKey(),
            publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
            privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
            status: 'active',
            expiresAt: new Date(now.getTime() + input.days * 86_400_000).toISOString(),
            lastOrderId: input.orderId,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        };
        await db.run(`INSERT INTO lm_accounts (id, accountId, customerId, waNumber, name, apiKey, publicKey, privateKey, status, expiresAt, lastOrderId, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [account.id, account.accountId, account.customerId, account.waNumber, account.name, account.apiKey, account.publicKey, account.privateKey,
            account.status, account.expiresAt, account.lastOrderId, account.createdAt, account.updatedAt]);
        return account;
    },
    async byAccountId(accountId) {
        return (0, connection_1.getDb)().get('SELECT * FROM lm_accounts WHERE accountId = ?', [accountId]);
    },
    /** Owner view for the order page (includes the API key; the order id itself is the access secret). */
    async ownerView(accountId) {
        const account = await this.byAccountId(accountId);
        if (!account)
            return null;
        const count = await (0, connection_1.getDb)().get('SELECT COUNT(*) AS n FROM lm_licenses WHERE accountId = ?', [account.accountId]);
        return {
            accountId: account.accountId,
            apiKey: account.apiKey,
            publicKey: account.publicKey,
            status: accountActive(account) ? 'active' : 'expired',
            expiresAt: account.expiresAt,
            licenses: Number(count?.n || 0),
        };
    },
    async authenticate(header) {
        const key = String(header || '').replace(/^Bearer\s+/i, '').trim();
        if (!key.startsWith('lmk_'))
            throw new LmError('API key tidak ada atau salah format', 401, 'unauthorized');
        const account = await (0, connection_1.getDb)().get('SELECT * FROM lm_accounts WHERE apiKey = ?', [key]);
        if (!account || !(0, node_crypto_1.timingSafeEqual)(sha(account.apiKey), sha(key)))
            throw new LmError('API key tidak valid', 401, 'unauthorized');
        if (!accountActive(account))
            throw new LmError('Langganan License Manager sudah berakhir. Perpanjang di leonxlab.app.', 402, 'subscription_expired');
        return account;
    },
    async rotateKey(account) {
        const apiKey = newApiKey();
        await (0, connection_1.getDb)().run('UPDATE lm_accounts SET apiKey = ?, updatedAt = ? WHERE id = ?', [apiKey, new Date().toISOString(), account.id]);
        return apiKey;
    },
    // ── management (secret API key) ───────────────────────────────────────────
    async createLicense(account, input) {
        const db = (0, connection_1.getDb)();
        const now = new Date().toISOString();
        for (let attempt = 0; attempt < 5; attempt += 1) {
            const row = {
                id: (0, node_crypto_1.randomUUID)(), accountId: account.accountId, licenseKey: (0, licenseCode_1.generateCompactCode)(), product: input.product || 'default',
                customerRef: input.customerRef || null, status: 'active', maxActivations: input.maxActivations ?? 1, expiresAt: input.expiresAt || null,
                metadata: input.metadata === undefined ? null : JSON.stringify(input.metadata), createdAt: now, updatedAt: now,
            };
            const result = await db.run(`INSERT INTO lm_licenses (id, accountId, licenseKey, product, customerRef, status, maxActivations, expiresAt, metadata, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`, [row.id, row.accountId, row.licenseKey, row.product, row.customerRef, row.status, row.maxActivations, row.expiresAt, row.metadata, row.createdAt, row.updatedAt]);
            if (result.changes)
                return publicLicense(row, 0);
        }
        throw new LmError('Gagal membuat kode unik', 500, 'internal');
    },
    async listLicenses(account, filter) {
        const where = ['l.accountId = ?'];
        const params = [account.accountId];
        if (filter.product) {
            where.push('l.product = ?');
            params.push(filter.product);
        }
        if (filter.status) {
            where.push('l.status = ?');
            params.push(filter.status);
        }
        const rows = await (0, connection_1.getDb)().all(`SELECT l.*, (SELECT COUNT(*) FROM lm_activations a WHERE a.licenseId = l.id AND a.deactivatedAt IS NULL) AS activations
       FROM lm_licenses l WHERE ${where.join(' AND ')} ORDER BY l.createdAt DESC LIMIT ? OFFSET ?`, [...params, filter.limit, filter.offset]);
        return rows.map((row) => publicLicense(row, Number(row.activations)));
    },
    async findLicense(accountId, licenseKey) {
        const normalized = (0, licenseCode_1.normalizeCompactInput)(licenseKey);
        return (0, connection_1.getDb)().get("SELECT * FROM lm_licenses WHERE accountId = ? AND REPLACE(UPPER(licenseKey), '-', '') = ?", [accountId, normalized]);
    },
    async updateLicense(account, licenseKey, patch) {
        const row = await this.findLicense(account.accountId, licenseKey);
        if (!row)
            throw new LmError('Lisensi tidak ditemukan', 404, 'not_found');
        const next = {
            status: patch.status ?? row.status,
            maxActivations: patch.maxActivations ?? Number(row.maxActivations),
            expiresAt: patch.expiresAt === undefined ? row.expiresAt : patch.expiresAt,
            customerRef: patch.customerRef ?? row.customerRef,
            metadata: patch.metadata === undefined ? row.metadata : JSON.stringify(patch.metadata),
        };
        await (0, connection_1.getDb)().run('UPDATE lm_licenses SET status = ?, maxActivations = ?, expiresAt = ?, customerRef = ?, metadata = ?, updatedAt = ? WHERE id = ?', [next.status, next.maxActivations, next.expiresAt, next.customerRef, next.metadata, new Date().toISOString(), row.id]);
        return publicLicense({ ...row, ...next });
    },
    // ── client endpoints (no secret) ──────────────────────────────────────────
    async clientContext(accountId, licenseKey) {
        const account = await this.byAccountId(accountId);
        if (!account)
            throw new LmError('Account ID tidak dikenal', 404, 'unknown_account');
        if (!accountActive(account))
            throw new LmError('Layanan lisensi penerbit sedang tidak aktif', 402, 'subscription_expired');
        const license = await this.findLicense(accountId, licenseKey);
        if (!license)
            throw new LmError('Kode lisensi tidak ditemukan', 404, 'invalid_license');
        return { account, license };
    },
    signed(account, license, deviceId, valid, reason) {
        const payload = {
            accountId: account.accountId,
            licenseKey: license.licenseKey,
            product: license.product,
            deviceId,
            valid,
            status: publicLicense(license).status,
            reason,
            expiresAt: license.expiresAt,
            issuedAt: new Date().toISOString(),
        };
        return { ...payload, signature: signForAccount(account.privateKey, payload) };
    },
    async activate(input) {
        const { account, license } = await this.clientContext(input.accountId, input.licenseKey);
        const status = publicLicense(license).status;
        if (status !== 'active')
            return this.signed(account, license, input.deviceId, false, status);
        const db = (0, connection_1.getDb)();
        const now = new Date().toISOString();
        const existing = await db.get('SELECT * FROM lm_activations WHERE licenseId = ? AND deviceId = ?', [license.id, input.deviceId]);
        if (existing && !existing.deactivatedAt) {
            await db.run('UPDATE lm_activations SET lastSeenAt = ? WHERE id = ?', [now, existing.id]);
            return this.signed(account, license, input.deviceId, true, null);
        }
        const used = Number((await db.get('SELECT COUNT(*) AS n FROM lm_activations WHERE licenseId = ? AND deactivatedAt IS NULL', [license.id]))?.n || 0);
        if (used >= Number(license.maxActivations))
            return this.signed(account, license, input.deviceId, false, 'activation_limit');
        if (existing) {
            await db.run('UPDATE lm_activations SET deactivatedAt = NULL, lastSeenAt = ?, deviceName = ? WHERE id = ?', [now, input.deviceName || null, existing.id]);
        }
        else {
            await db.run('INSERT INTO lm_activations (id, licenseId, deviceId, deviceName, activatedAt, lastSeenAt) VALUES (?, ?, ?, ?, ?, ?)', [(0, node_crypto_1.randomUUID)(), license.id, input.deviceId, input.deviceName || null, now, now]);
        }
        return this.signed(account, license, input.deviceId, true, null);
    },
    async validate(input) {
        const { account, license } = await this.clientContext(input.accountId, input.licenseKey);
        const status = publicLicense(license).status;
        if (status !== 'active')
            return this.signed(account, license, input.deviceId, false, status);
        const db = (0, connection_1.getDb)();
        const activation = await db.get('SELECT id FROM lm_activations WHERE licenseId = ? AND deviceId = ? AND deactivatedAt IS NULL', [license.id, input.deviceId]);
        if (!activation)
            return this.signed(account, license, input.deviceId, false, 'not_activated');
        await db.run('UPDATE lm_activations SET lastSeenAt = ? WHERE id = ?', [new Date().toISOString(), activation.id]);
        return this.signed(account, license, input.deviceId, true, null);
    },
    async deactivate(input) {
        const { account, license } = await this.clientContext(input.accountId, input.licenseKey);
        await (0, connection_1.getDb)().run('UPDATE lm_activations SET deactivatedAt = ? WHERE licenseId = ? AND deviceId = ? AND deactivatedAt IS NULL', [new Date().toISOString(), license.id, input.deviceId]);
        return this.signed(account, license, input.deviceId, false, 'deactivated');
    },
};
