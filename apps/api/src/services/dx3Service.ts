import { createHash, randomBytes, randomInt, randomUUID, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getDb } from '@database/connection';
import { COMPACT_ALPHABET } from '@shared/licenseCode';
import { licenseService } from './licenseService.js';
import { firebaseClientConfig, isFirebaseConfigured, mintCustomToken } from './firebaseTokenService.js';

/**
 * DonasiX3 Output-app registration and Input-app access.
 *
 * appId     — one per license (= one event namespace in Firebase: /dx3/{appId}).
 * PIN       — 6 digits shown on the Output control panel; stored only as a scrypt hash.
 *             The Input app also uses it client-side to unwrap the event's data key, so the
 *             Firebase data stays encrypted end-to-end.
 * device    — every Output PC gets its own secret (sha256 stored) to fetch Firebase tokens.
 */

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number, options: { N: number; r: number; p: number }) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1 };
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60_000;
const LOCK_MS = 15 * 60_000;
const ONLINE_WINDOW_MS = 3 * 60_000;

export async function hashPin(pin: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(pin, salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPin(pin: string, stored: string) {
  const [scheme, n, saltB64, hashB64] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(pin, Buffer.from(saltB64, 'base64'), expected.length, { ...SCRYPT, N: Number(n) || SCRYPT.N });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

function secretMatches(secret: string, hash: string) {
  const a = Buffer.from(sha256(secret), 'hex');
  const b = Buffer.from(String(hash || ''), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function generatePin() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

function generateAppId() {
  const bytes = randomBytes(8);
  let out = '';
  for (const byte of bytes) out += COMPACT_ALPHABET[byte % COMPACT_ALPHABET.length];
  return `DX3-${out}`;
}

async function authenticateDevice(appId: string, deviceId: string, appSecret: string) {
  const db = getDb();
  const device = await db.get('SELECT * FROM dx3_app_devices WHERE appId = ? AND deviceId = ?', [appId, deviceId]);
  if (!device || !secretMatches(appSecret, device.secretHash)) return null;
  const app = await db.get("SELECT * FROM dx3_apps WHERE appId = ? AND status = 'active'", [appId]);
  if (!app) return null;
  const now = new Date().toISOString();
  await db.run('UPDATE dx3_app_devices SET lastSeenAt = ? WHERE id = ?', [now, device.id]);
  await db.run('UPDATE dx3_apps SET lastSeenAt = ? WHERE appId = ?', [now, appId]);
  return { app, device };
}

function tokenFor(app: any, role: 'output' | 'input', subject: string) {
  return mintCustomToken(`dx3:${app.appId}:${role}:${subject}`, { appId: app.appId, role, pinVersion: Number(app.pinVersion) || 1 });
}

export const dx3Service = {
  isRealtimeConfigured: isFirebaseConfigured,

  /** Registers (or re-attaches) an activated Output device. The PIN is only returned when it is created. */
  async register(input: { licenseId: string; deviceId: string; activationSecret: string; deviceName?: string }) {
    const license = await licenseService.verifyActivation(input.licenseId, input.deviceId, input.activationSecret);
    if (!license) return { ok: false as const, status: 403, error: 'Lisensi belum aktif di perangkat ini' };
    const db = getDb();
    const now = new Date().toISOString();
    let pin: string | null = null;

    let app = await db.get('SELECT * FROM dx3_apps WHERE licenseId = ?', [license.licenseId]);
    if (!app) {
      pin = generatePin();
      const pinHash = await hashPin(pin);
      for (let attempt = 0; attempt < 5 && !app; attempt += 1) {
        const appId = generateAppId();
        const inserted = await db.run(
          `INSERT INTO dx3_apps (appId, licenseRowId, licenseId, title, organizer, year, pinHash, pinVersion, status, createdAt, pinUpdatedAt, lastSeenAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?, ?) ON CONFLICT DO NOTHING`,
          [appId, license.id, license.licenseId, license.title || null, license.organizer || null, license.year || null, pinHash, now, now, now],
        );
        app = await db.get('SELECT * FROM dx3_apps WHERE licenseId = ?', [license.licenseId]);
        if (!inserted.changes && app) pin = null; // another device registered concurrently
      }
      if (!app) return { ok: false as const, status: 500, error: 'Gagal membuat App ID' };
    }

    const appSecret = randomBytes(32).toString('base64url');
    await db.run(
      `INSERT INTO dx3_app_devices (id, appId, deviceId, deviceName, secretHash, createdAt, lastSeenAt) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (appId, deviceId) DO UPDATE SET secretHash = excluded.secretHash, deviceName = excluded.deviceName, lastSeenAt = excluded.lastSeenAt`,
      [randomUUID(), app.appId, input.deviceId, input.deviceName || null, sha256(appSecret), now, now],
    );
    return {
      ok: true as const,
      appId: app.appId,
      appSecret,
      pin,
      pinVersion: Number(app.pinVersion) || 1,
      title: app.title,
      organizer: app.organizer,
      realtime: isFirebaseConfigured() ? firebaseClientConfig() : null,
    };
  },

  async outputToken(appId: string, input: { deviceId: string; appSecret: string }) {
    const auth = await authenticateDevice(appId, input.deviceId, input.appSecret);
    if (!auth) return { ok: false as const, status: 401, error: 'Perangkat tidak terdaftar untuk App ID ini' };
    if (!isFirebaseConfigured()) return { ok: false as const, status: 503, error: 'Realtime database belum dikonfigurasi di server' };
    return {
      ok: true as const,
      token: tokenFor(auth.app, 'output', input.deviceId),
      pinVersion: Number(auth.app.pinVersion) || 1,
      realtime: firebaseClientConfig(),
    };
  },

  async heartbeat(appId: string, input: { deviceId: string; appSecret: string }) {
    const auth = await authenticateDevice(appId, input.deviceId, input.appSecret);
    return auth ? { ok: true as const, serverTime: new Date().toISOString() } : { ok: false as const, status: 401, error: 'Unauthorized' };
  },

  async regeneratePin(appId: string, input: { deviceId: string; appSecret: string }) {
    const auth = await authenticateDevice(appId, input.deviceId, input.appSecret);
    if (!auth) return { ok: false as const, status: 401, error: 'Unauthorized' };
    const pin = generatePin();
    const now = new Date().toISOString();
    const db = getDb();
    await db.run('UPDATE dx3_apps SET pinHash = ?, pinVersion = pinVersion + 1, pinUpdatedAt = ? WHERE appId = ?', [await hashPin(pin), now, appId]);
    const app = await db.get('SELECT pinVersion FROM dx3_apps WHERE appId = ?', [appId]);
    await db.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [randomUUID(), `device:${input.deviceId}`, 'PIN_REGENERATED', 'dx3_app', appId, now, '{}']);
    const pinVersion = Number(app?.pinVersion) || 1;
    return { ok: true as const, pin, pinVersion, token: isFirebaseConfigured() ? tokenFor({ ...auth.app, pinVersion }, 'output', input.deviceId) : null };
  },

  /** Input app: exchange appId + PIN for a short-lived Firebase token scoped to that event. */
  async inputSession(appId: string, input: { pin: string; operator?: string }, clientKey: string) {
    const db = getDb();
    const app = await db.get("SELECT * FROM dx3_apps WHERE appId = ? AND status = 'active'", [appId]);
    const attemptKey = `${appId}|${clientKey}`;
    const now = Date.now();
    const attempt = await db.get('SELECT * FROM dx3_pin_attempts WHERE attemptKey = ?', [attemptKey]);
    if (attempt?.lockedUntil && Date.parse(attempt.lockedUntil) > now) {
      const minutes = Math.ceil((Date.parse(attempt.lockedUntil) - now) / 60_000);
      return { ok: false as const, status: 429, error: `Terlalu banyak percobaan PIN. Coba lagi dalam ${minutes} menit.` };
    }
    const pinOk = Boolean(app) && /^\d{6}$/.test(input.pin) && await verifyPin(input.pin, app.pinHash);
    if (!pinOk) {
      const withinWindow = attempt && now - Date.parse(attempt.firstFailedAt) < FAILURE_WINDOW_MS;
      const failedCount = withinWindow ? Number(attempt.failedCount) + 1 : 1;
      const lockedUntil = failedCount >= MAX_FAILURES ? new Date(now + LOCK_MS).toISOString() : null;
      await db.run(
        `INSERT INTO dx3_pin_attempts (attemptKey, failedCount, firstFailedAt, lockedUntil) VALUES (?, ?, ?, ?)
         ON CONFLICT (attemptKey) DO UPDATE SET failedCount = excluded.failedCount, firstFailedAt = excluded.firstFailedAt, lockedUntil = excluded.lockedUntil`,
        [attemptKey, failedCount, withinWindow ? attempt.firstFailedAt : new Date(now).toISOString(), lockedUntil],
      );
      if (lockedUntil) {
        console.warn(`[dx3] PIN locked for ${appId} from ${clientKey} after ${failedCount} failures`);
        await db.run('INSERT INTO audit_logs (id, actor, action, entity, entityId, timestamp, metadata) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [randomUUID(), `client:${clientKey}`, 'PIN_LOCKOUT', 'dx3_app', appId, new Date(now).toISOString(), JSON.stringify({ failedCount })]);
      }
      return { ok: false as const, status: 401, error: 'App ID atau PIN salah' };
    }
    await db.run('DELETE FROM dx3_pin_attempts WHERE attemptKey = ?', [attemptKey]);
    if (!isFirebaseConfigured()) return { ok: false as const, status: 503, error: 'Realtime database belum dikonfigurasi di server' };
    const subject = `${(input.operator || 'input').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'input'}-${randomBytes(4).toString('hex')}`;
    return {
      ok: true as const,
      token: tokenFor(app, 'input', subject),
      realtime: firebaseClientConfig(),
      app: { appId: app.appId, title: app.title, organizer: app.organizer, year: app.year },
    };
  },

  /** Public directory for the Input app (no secrets; online = heartbeat within 3 minutes). */
  async directory(search = '') {
    const db = getDb();
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const q = `%${search.trim().toLowerCase()}%`;
    const rows = await db.all(
      `SELECT appId, title, organizer, year, lastSeenAt FROM dx3_apps
       WHERE status = 'active' AND lastSeenAt >= ? AND (LOWER(COALESCE(title, '')) LIKE ? OR LOWER(COALESCE(organizer, '')) LIKE ? OR LOWER(appId) LIKE ?)
       ORDER BY lastSeenAt DESC LIMIT 50`,
      [since, q, q, q],
    );
    return rows.map((row) => ({ ...row, online: Boolean(row.lastSeenAt) && Date.now() - Date.parse(row.lastSeenAt) < ONLINE_WINDOW_MS }));
  },
};
