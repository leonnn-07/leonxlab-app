"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dx3Service = void 0;
exports.hashPin = hashPin;
exports.verifyPin = verifyPin;
exports.generatePin = generatePin;
const node_crypto_1 = require("node:crypto");
const node_util_1 = require("node:util");
const connection_1 = require("@database/connection");
const licenseCode_1 = require("@shared/licenseCode");
const licenseService_js_1 = require("./licenseService.js");
const firebaseTokenService_js_1 = require("./firebaseTokenService.js");
/**
 * DonasiX3 Output-app registration and Input-app access.
 *
 * appId     — one per license (= one event namespace in Firebase: /dx3/{appId}).
 * PIN       — 6 digits shown on the Output control panel; stored only as a scrypt hash.
 *             The Input app also uses it client-side to unwrap the event's data key, so the
 *             Firebase data stays encrypted end-to-end.
 * device    — every Output PC gets its own secret (sha256 stored) to fetch Firebase tokens.
 */
const scrypt = (0, node_util_1.promisify)(node_crypto_1.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1 };
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60_000;
const LOCK_MS = 15 * 60_000;
const ONLINE_WINDOW_MS = 3 * 60_000;
async function hashPin(pin) {
    const salt = (0, node_crypto_1.randomBytes)(16);
    const hash = await scrypt(pin, salt, 32, SCRYPT);
    return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${hash.toString('base64')}`;
}
async function verifyPin(pin, stored) {
    const [scheme, n, saltB64, hashB64] = String(stored || '').split('$');
    if (scheme !== 'scrypt' || !saltB64 || !hashB64)
        return false;
    const expected = Buffer.from(hashB64, 'base64');
    const actual = await scrypt(pin, Buffer.from(saltB64, 'base64'), expected.length, { ...SCRYPT, N: Number(n) || SCRYPT.N });
    return actual.length === expected.length && (0, node_crypto_1.timingSafeEqual)(actual, expected);
}
function sha256(value) {
    return (0, node_crypto_1.createHash)('sha256').update(value).digest('hex');
}
function secretMatches(secret, hash) {
    const a = Buffer.from(sha256(secret), 'hex');
    const b = Buffer.from(String(hash || ''), 'hex');
    return a.length === b.length && (0, node_crypto_1.timingSafeEqual)(a, b);
}
function generatePin() {
    return String((0, node_crypto_1.randomInt)(0, 1_000_000)).padStart(6, '0');
}
function generateAppId() {
    const bytes = (0, node_crypto_1.randomBytes)(8);
    let out = '';
    for (const byte of bytes)
        out += licenseCode_1.COMPACT_ALPHABET[byte % licenseCode_1.COMPACT_ALPHABET.length];
    return `DX3-${out}`;
}
async function authenticateDevice(appId, deviceId, appSecret) {
    const db = (0, connection_1.getDb)();
    const device = await db.get('SELECT * FROM dx3_app_devices WHERE appId = ? AND deviceId = ?', [appId, deviceId]);
    if (!device || !secretMatches(appSecret, device.secretHash))
        return null;
    const app = await db.get("SELECT * FROM dx3_apps WHERE appId = ? AND status = 'active'", [appId]);
    if (!app)
        return null;
    const now = new Date().toISOString();
    await db.run('UPDATE dx3_app_devices SET lastSeenAt = ? WHERE id = ?', [now, device.id]);
    await db.run('UPDATE dx3_apps SET lastSeenAt = ? WHERE appId = ?', [now, appId]);
    return { app, device };
}
function tokenFor(app, role, subject) {
    return (0, firebaseTokenService_js_1.mintCustomToken)(`dx3:${app.appId}:${role}:${subject}`, { appId: app.appId, role, pinVersion: Number(app.pinVersion) || 1 });
}
exports.dx3Service = {
    isRealtimeConfigured: firebaseTokenService_js_1.isFirebaseConfigured,
    /** Registers (or re-attaches) an activated Output device. The PIN is only returned when it is created. */
    async register(input) {
        const license = await licenseService_js_1.licenseService.verifyActivation(input.licenseId, input.deviceId, input.activationSecret);
        if (!license)
            return { ok: false, status: 403, error: 'Lisensi belum aktif di perangkat ini' };
        const db = (0, connection_1.getDb)();
        const now = new Date().toISOString();
        let pin = null;
        let app = await db.get('SELECT * FROM dx3_apps WHERE licenseId = ?', [license.licenseId]);
        if (!app) {
            pin = generatePin();
            const pinHash = await hashPin(pin);
            for (let attempt = 0; attempt < 5 && !app; attempt += 1) {
                const appId = generateAppId();
                const inserted = await db.run(`INSERT INTO dx3_apps (appId, licenseRowId, licenseId, title, organizer, year, pinHash, pinVersion, status, createdAt, pinUpdatedAt, lastSeenAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?, ?) ON CONFLICT DO NOTHING`, [appId, license.id, license.licenseId, license.title || null, license.organizer || null, license.year || null, pinHash, now, now, now]);
                app = await db.get('SELECT * FROM dx3_apps WHERE licenseId = ?', [license.licenseId]);
                if (!inserted.changes && app)
                    pin = null; // another device registered concurrently
            }
            if (!app)
                return { ok: false, status: 500, error: 'Gagal membuat App ID' };
        }
        const appSecret = (0, node_crypto_1.randomBytes)(32).toString('base64url');
        await db.run(`INSERT INTO dx3_app_devices (id, appId, deviceId, deviceName, secretHash, createdAt, lastSeenAt) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (appId, deviceId) DO UPDATE SET secretHash = excluded.secretHash, deviceName = excluded.deviceName, lastSeenAt = excluded.lastSeenAt`, [(0, node_crypto_1.randomUUID)(), app.appId, input.deviceId, input.deviceName || null, sha256(appSecret), now, now]);
        return {
            ok: true,
            appId: app.appId,
            appSecret,
            pin,
            pinVersion: Number(app.pinVersion) || 1,
            title: app.title,
            organizer: app.organizer,
            realtime: (0, firebaseTokenService_js_1.isFirebaseConfigured)() ? (0, firebaseTokenService_js_1.firebaseClientConfig)() : null,
        };
    },
    async outputToken(appId, input) {
        const auth = await authenticateDevice(appId, input.deviceId, input.appSecret);
        if (!auth)
            return { ok: false, status: 401, error: 'Perangkat tidak terdaftar untuk App ID ini' };
        if (!(0, firebaseTokenService_js_1.isFirebaseConfigured)())
            return { ok: false, status: 503, error: 'Realtime database belum dikonfigurasi di server' };
        return {
            ok: true,
            token: tokenFor(auth.app, 'output', input.deviceId),
            pinVersion: Number(auth.app.pinVersion) || 1,
            realtime: (0, firebaseTokenService_js_1.firebaseClientConfig)(),
        };
    },
    async heartbeat(appId, input) {
        const auth = await authenticateDevice(appId, input.deviceId, input.appSecret);
        return auth ? { ok: true, serverTime: new Date().toISOString() } : { ok: false, status: 401, error: 'Unauthorized' };
    },
    async regeneratePin(appId, input) {
        const auth = await authenticateDevice(appId, input.deviceId, input.appSecret);
        if (!auth)
            return { ok: false, status: 401, error: 'Unauthorized' };
        const pin = generatePin();
        const now = new Date().toISOString();
        const db = (0, connection_1.getDb)();
        await db.run('UPDATE dx3_apps SET pinHash = ?, pinVersion = pinVersion + 1, pinUpdatedAt = ? WHERE appId = ?', [await hashPin(pin), now, appId]);
        const app = await db.get('SELECT pinVersion FROM dx3_apps WHERE appId = ?', [appId]);
        await db.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)', [(0, node_crypto_1.randomUUID)(), `device:${input.deviceId}`, 'PIN_REGENERATED', 'dx3_app', appId, now, '{}']);
        const pinVersion = Number(app?.pinVersion) || 1;
        return { ok: true, pin, pinVersion, token: (0, firebaseTokenService_js_1.isFirebaseConfigured)() ? tokenFor({ ...auth.app, pinVersion }, 'output', input.deviceId) : null };
    },
    /** Input app: exchange appId + PIN for a short-lived Firebase token scoped to that event. */
    async inputSession(appId, input, clientKey) {
        const db = (0, connection_1.getDb)();
        const app = await db.get("SELECT * FROM dx3_apps WHERE appId = ? AND status = 'active'", [appId]);
        const attemptKey = `${appId}|${clientKey}`;
        const now = Date.now();
        const attempt = await db.get('SELECT * FROM dx3_pin_attempts WHERE attemptKey = ?', [attemptKey]);
        if (attempt?.lockedUntil && Date.parse(attempt.lockedUntil) > now) {
            const minutes = Math.ceil((Date.parse(attempt.lockedUntil) - now) / 60_000);
            return { ok: false, status: 429, error: `Terlalu banyak percobaan PIN. Coba lagi dalam ${minutes} menit.` };
        }
        const pinOk = Boolean(app) && /^\d{6}$/.test(input.pin) && await verifyPin(input.pin, app.pinHash);
        if (!pinOk) {
            const withinWindow = attempt && now - Date.parse(attempt.firstFailedAt) < FAILURE_WINDOW_MS;
            const failedCount = withinWindow ? Number(attempt.failedCount) + 1 : 1;
            const lockedUntil = failedCount >= MAX_FAILURES ? new Date(now + LOCK_MS).toISOString() : null;
            await db.run(`INSERT INTO dx3_pin_attempts (attemptKey, failedCount, firstFailedAt, lockedUntil) VALUES (?, ?, ?, ?)
         ON CONFLICT (attemptKey) DO UPDATE SET failedCount = excluded.failedCount, firstFailedAt = excluded.firstFailedAt, lockedUntil = excluded.lockedUntil`, [attemptKey, failedCount, withinWindow ? attempt.firstFailedAt : new Date(now).toISOString(), lockedUntil]);
            if (lockedUntil) {
                console.warn(`[dx3] PIN locked for ${appId} from ${clientKey} after ${failedCount} failures`);
                await db.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)', [(0, node_crypto_1.randomUUID)(), `client:${clientKey}`, 'PIN_LOCKOUT', 'dx3_app', appId, new Date(now).toISOString(), JSON.stringify({ failedCount })]);
            }
            return { ok: false, status: 401, error: 'App ID atau PIN salah' };
        }
        await db.run('DELETE FROM dx3_pin_attempts WHERE attemptKey = ?', [attemptKey]);
        if (!(0, firebaseTokenService_js_1.isFirebaseConfigured)())
            return { ok: false, status: 503, error: 'Realtime database belum dikonfigurasi di server' };
        const subject = `${(input.operator || 'input').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'input'}-${(0, node_crypto_1.randomBytes)(4).toString('hex')}`;
        return {
            ok: true,
            token: tokenFor(app, 'input', subject),
            realtime: (0, firebaseTokenService_js_1.firebaseClientConfig)(),
            app: { appId: app.appId, title: app.title, organizer: app.organizer, year: app.year },
        };
    },
    /** Public directory for the Input app (no secrets; online = heartbeat within 3 minutes). */
    async directory(search = '') {
        const db = (0, connection_1.getDb)();
        const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
        const q = `%${search.trim().toLowerCase()}%`;
        const rows = await db.all(`SELECT appId, title, organizer, year, lastSeenAt FROM dx3_apps
       WHERE status = 'active' AND lastSeenAt >= ? AND (LOWER(COALESCE(title, '')) LIKE ? OR LOWER(COALESCE(organizer, '')) LIKE ? OR LOWER(appId) LIKE ?)
       ORDER BY lastSeenAt DESC LIMIT 50`, [since, q, q, q]);
        return rows.map((row) => ({ ...row, online: Boolean(row.lastSeenAt) && Date.now() - Date.parse(row.lastSeenAt) < ONLINE_WINDOW_MS }));
    },
};
