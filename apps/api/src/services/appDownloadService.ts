import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getDb } from '@database/connection';
import { deletePrivateFile, openPrivateObject, privateObjectSize, privateUploadUrl, savePrivateFile } from './storageService.js';
import { isR2Configured } from './r2Service.js';

/**
 * Protected app downloads (store apps such as DonasiX3 or DSTC Agitator).
 *
 * Files are stored in private R2. The Worker validates a 60-second, IP-bound ticket and asks this
 * service to consume it once before returning the object.
 */

export class DownloadError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
  }
}

type DownloadRow = {
  productId: string; version: string | null; fileName: string | null; fileSize: number | null; sha256: string | null;
  sourceType: 'storage' | 'url' | null; sourceRef: string | null; passwordHash: string | null; access: 'login' | 'granted'; downloads: number; updatedAt: string;
};

export type Requester = { userId: string | null; phone: string; isAdmin: boolean; ip: string };

const TICKET_TTL_MS = 60_000;
const tickets = new Map<string, {
  ticketId: string; productId: string; userId: string | null; phone: string | null; ip: string; expiresAt: number;
  objectKey: string; fileName: string;
}>();

function sweepTickets() {
  const now = Date.now();
  for (const [key, ticket] of tickets) if (ticket.expiresAt < now) tickets.delete(key);
}

const INSTALLER = /\.(exe|msi|msix|appx|zip|7z|dmg|pkg|deb|rpm|appimage)$/i;

function cleanFileName(name: string) {
  const cleaned = name.replace(/[^\w.-]+/g, '_').replace(/^\.+/, '').slice(0, 120);
  if (!INSTALLER.test(cleaned)) throw new DownloadError('File harus installer (.exe, .msi, .msix, .zip, .7z, .dmg, .pkg, .deb, .rpm, .AppImage)', 400, 'invalid_file');
  return cleaned;
}

export function publicDownloadInfo(row: DownloadRow | undefined) {
  if (!row?.sourceType || !row.sourceRef) return null;
  return {
    version: row.version,
    fileName: row.fileName,
    fileSize: row.fileSize ? Number(row.fileSize) : null,
    requiresPassword: Boolean(row.passwordHash),
    access: row.access,
  };
}

async function upsert(productId: string, patch: Partial<DownloadRow>) {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = await db.get<DownloadRow>('SELECT * FROM product_downloads WHERE productId = ?', [productId]);
  const next = { access: 'login', downloads: 0, ...existing, ...patch, productId, updatedAt: now } as DownloadRow;
  if (existing) {
    await db.run(
      'UPDATE product_downloads SET version = ?, fileName = ?, fileSize = ?, sha256 = ?, sourceType = ?, sourceRef = ?, passwordHash = ?, access = ?, updatedAt = ? WHERE productId = ?',
      [next.version, next.fileName, next.fileSize, next.sha256, next.sourceType, next.sourceRef, next.passwordHash, next.access, now, productId],
    );
  } else {
    await db.run(
      `INSERT INTO product_downloads (productId, version, fileName, fileSize, sha256, sourceType, sourceRef, passwordHash, access, downloads, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [productId, next.version ?? null, next.fileName ?? null, next.fileSize ?? null, next.sha256 ?? null, next.sourceType ?? null, next.sourceRef ?? null, next.passwordHash ?? null, next.access, now],
    );
  }
  return next;
}

function maxDownloadsPerPurchase() {
  const limit = Number(process.env.MAX_DOWNLOADS_PER_PURCHASE || 5);
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('MAX_DOWNLOADS_PER_PURCHASE must be a positive integer');
  return limit;
}

async function purchasedEntitlement(productId: string, phone: string) {
  const now = new Date().toISOString();
  return getDb().get<{ orderId: string }>(
    `SELECT o.id AS orderId
     FROM orders o
     JOIN customers c ON c.id = o.customerId
     JOIN products p ON p.id = o.productId
     LEFT JOIN licenses l ON l.orderId = o.id AND l.productId = o.productId
     LEFT JOIN lm_accounts a ON a.lastOrderId = o.id
     LEFT JOIN rh_projects r ON r.lastOrderId = o.id
     WHERE o.productId = ? AND c.phone = ? AND o.status = 'PAID'
       AND (
         (l.id IS NOT NULL AND l.status = 'active' AND (l.expiresAt IS NULL OR l.expiresAt > ?))
         OR (p.slug = 'license-manager' AND a.status = 'active' AND a.expiresAt > ?)
         OR (p.slug = 'releasehub' AND r.status = 'active' AND r.expiresAt > ?)
       )
     ORDER BY o.updatedAt DESC LIMIT 1`,
    [productId, phone, now, now, now],
  );
}

async function issueWorkerTicket(input: {
  productId: string; entitlementId: string; orderId: string | null; userId: string | null; phone: string | null;
  ip: string; fileName: string; objectKey: string;
}) {
  const baseUrl = process.env.DOWNLOAD_WORKER_URL?.replace(/\/+$/, '');
  const secret = process.env.DOWNLOAD_SIGNING_SECRET;
  if (secret && secret.length < 32) throw new DownloadError('DOWNLOAD_SIGNING_SECRET harus minimal 32 karakter', 503, 'download_unavailable');
  if (!baseUrl || !secret || !isR2Configured()) {
    if (process.env.NODE_ENV === 'production') throw new DownloadError('Unduhan privat belum dikonfigurasi', 503, 'download_unavailable');
    const token = randomBytes(24).toString('base64url');
    const ticketId = randomUUID();
    const expiresAt = new Date(Date.now() + TICKET_TTL_MS).toISOString();
    await getDb().run(
      `INSERT INTO download_tickets (id, productId, entitlementId, orderId, userId, phone, ip, fileName, objectKey, expiresAt, createdAt, usedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      [ticketId, input.productId, input.entitlementId, input.orderId, input.userId, input.phone, input.ip, input.fileName, input.objectKey, expiresAt, new Date().toISOString()],
    );
    tickets.set(token, {
      ticketId, productId: input.productId, userId: input.userId, phone: input.phone, ip: input.ip,
      expiresAt: Date.parse(expiresAt), objectKey: input.objectKey, fileName: input.fileName,
    });
    return { url: `/api/downloads/t/${token}`, expiresIn: TICKET_TTL_MS / 1000 };
  }

  const ticketId = randomUUID();
  const expiresAt = new Date(Date.now() + TICKET_TTL_MS).toISOString();
  const claims = {
    ticketId,
    objectKey: input.objectKey,
    fileName: input.fileName,
    ip: input.ip,
    exp: Math.floor(Date.parse(expiresAt) / 1000),
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  await getDb().run(
    `INSERT INTO download_tickets (id, productId, entitlementId, orderId, userId, phone, ip, fileName, objectKey, expiresAt, createdAt, usedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [ticketId, input.productId, input.entitlementId, input.orderId, input.userId, input.phone, input.ip, input.fileName, input.objectKey, expiresAt, new Date().toISOString()],
  );
  return { url: `${baseUrl}/${payload}.${signature}`, expiresIn: TICKET_TTL_MS / 1000 };
}

export const appDownloadService = {
  async get(productId: string) {
    return getDb().get<DownloadRow>('SELECT * FROM product_downloads WHERE productId = ?', [productId]);
  },

  async infoMap() {
    const rows = await getDb().all<DownloadRow>('SELECT * FROM product_downloads');
    return new Map(rows.map((row) => [row.productId, publicDownloadInfo(row)]));
  },

  /** Admin view: everything except the password hash. */
  async adminView(productId: string) {
    const row = await this.get(productId);
    if (!row) return null;
    const { passwordHash, ...rest } = row;
    return { ...rest, hasPassword: Boolean(passwordHash), downloads: Number(row.downloads || 0) };
  },

  async updateSettings(productId: string, input: { version?: string; access?: 'login' | 'granted'; password?: string | null }) {
    const patch: Partial<DownloadRow> = {};
    if (input.version !== undefined) patch.version = input.version || null;
    if (input.access) patch.access = input.access;
    if (input.password !== undefined) patch.passwordHash = input.password ? await bcrypt.hash(input.password, 10) : null;
    await upsert(productId, patch);
    return this.adminView(productId);
  },

  /** Admin upload, step 1: signed URL straight into private storage (or the local direct-upload route). */
  async prepareUpload(productId: string, fileName: string, version?: string) {
    if (process.env.NODE_ENV === 'production' && !isR2Configured()) {
      throw new DownloadError('R2 belum dikonfigurasi untuk upload installer', 503, 'storage_unavailable');
    }
    const name = cleanFileName(fileName);
    const product = await getDb().get<{ slug: string }>('SELECT slug FROM products WHERE id = ?', [productId]);
    if (!product) throw new DownloadError('Produk tidak ditemukan', 404, 'not_found');
    const versionKey = (version || 'unversioned').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 40);
    const objectPath = `${product.slug}/${versionKey}/${name}`;
    const url = await privateUploadUrl(objectPath);
    return { fileName: name, objectPath, uploadUrl: url };
  },

  /** Admin upload, step 2: the object exists; point the product's download at it. */
  async completeUpload(productId: string, input: { objectPath: string; fileName: string; version?: string; sha256?: string }) {
    const product = await getDb().get<{ slug: string }>('SELECT slug FROM products WHERE id = ?', [productId]);
    if (!product || !input.objectPath.startsWith(`${product.slug}/`)) throw new DownloadError('Path tidak valid', 400, 'invalid_request');
    const size = await privateObjectSize(input.objectPath);
    if (!size) throw new DownloadError('File belum terunggah ke storage', 409, 'file_missing');
    const previous = await this.get(productId);
    await upsert(productId, {
      sourceType: 'storage', sourceRef: input.objectPath, fileName: cleanFileName(input.fileName), fileSize: size,
      sha256: input.sha256 && /^[a-f0-9]{64}$/i.test(input.sha256) ? input.sha256.toLowerCase() : null,
      ...(input.version !== undefined ? { version: input.version || null } : {}),
    });
    if (previous?.sourceType === 'storage' && previous.sourceRef && previous.sourceRef !== input.objectPath) await deletePrivateFile(previous.sourceRef);
    return this.adminView(productId);
  },

  async uploadDirect(productId: string, fileName: string, data: Buffer, version?: string) {
    const prepared = await this.prepareUpload(productId, fileName, version);
    await savePrivateFile(prepared.objectPath, data);
    return this.completeUpload(productId, { objectPath: prepared.objectPath, fileName: prepared.fileName, version });
  },

  async removeFile(productId: string) {
    const previous = await this.get(productId);
    if (previous?.sourceType === 'storage' && previous.sourceRef) await deletePrivateFile(previous.sourceRef);
    await getDb().run('DELETE FROM product_downloads WHERE productId = ?', [productId]);
  },

  async hasGrant(productId: string, phone: string) {
    const row = await getDb().get('SELECT id FROM app_grants WHERE productId = ? AND phone = ? AND revokedAt IS NULL', [productId, phone]);
    return Boolean(row);
  },

  /** Signed-in user asks to download; returns a short-lived, IP-bound ticket URL. */
  async issueTicket(slug: string, who: Requester, password?: string) {
    const product = await getDb().get<{ id: string; status: string }>('SELECT id, status FROM products WHERE slug = ?', [slug]);
    if (!product || product.status === 'archived') throw new DownloadError('Aplikasi tidak ditemukan', 404, 'not_found');
    const row = await this.get(product.id);
    if (!row?.sourceType || !row.sourceRef) throw new DownloadError('File aplikasi belum tersedia', 404, 'no_file');
    if (!who.isAdmin && row.access === 'granted' && !(await this.hasGrant(product.id, who.phone))) {
      throw new DownloadError('Akun Anda belum diberi akses ke aplikasi ini. Hubungi CS LeonXLab.', 403, 'not_granted');
    }
    const grant = await getDb().get<{ id: string }>(
      'SELECT id FROM app_grants WHERE productId = ? AND phone = ? AND revokedAt IS NULL ORDER BY createdAt DESC LIMIT 1',
      [product.id, who.phone],
    );
    const purchase = await purchasedEntitlement(product.id, who.phone);
    if (!purchase && !grant) throw new DownloadError('Unduhan hanya tersedia untuk pembelian atau lisensi yang masih aktif.', 403, 'license_required');
    if (row.passwordHash && !who.isAdmin) {
      if (!password) throw new DownloadError('Masukkan password instalasi', 401, 'password_required');
      if (!(await bcrypt.compare(password, row.passwordHash))) throw new DownloadError('Password instalasi salah', 401, 'password_invalid');
    }
    if (row.sourceType !== 'storage') throw new DownloadError('File lama perlu dipindahkan ke R2 sebelum dapat diunduh.', 409, 'migration_required');
    sweepTickets();
    const entitlementId = purchase?.orderId || `grant:${grant!.id}`;
    const usage = await getDb().get<{ downloads: number }>('SELECT downloads FROM download_usage WHERE entitlementId = ?', [entitlementId]);
    if (Number(usage?.downloads || 0) >= maxDownloadsPerPurchase()) {
      throw new DownloadError('Batas unduhan untuk pembelian ini sudah tercapai.', 429, 'download_limit_reached');
    }
    return issueWorkerTicket({
      productId: product.id, entitlementId, orderId: purchase?.orderId || null, userId: who.userId,
      phone: who.phone, ip: who.ip, fileName: row.fileName || 'installer.exe', objectKey: row.sourceRef,
    });
  },

  /** One-time WhatsApp link; access is checked against the sender's active phone entitlement. */
  async issueWhatsAppTicket(slug: string, phone: string, password?: string) {
    const phoneForms = [...new Set([phone, `0${phone.slice(2)}`, `+${phone}`])];
    let entitlementError: DownloadError | undefined;
    for (const phoneForm of phoneForms) {
      try {
        return await this.issueTicket(slug, { userId: null, phone: phoneForm, isAdmin: false, ip: '' }, password);
      } catch (error) {
        if (!(error instanceof DownloadError) || !['not_granted', 'license_required'].includes(error.code)) throw error;
        entitlementError = error;
      }
    }
    throw entitlementError || new DownloadError('Unduhan hanya tersedia untuk pembelian atau lisensi yang masih aktif.', 403, 'license_required');
  },

  /** Resolves a ticket into a stream. Normal browser tickets remain IP-bound. */
  async openTicket(token: string, ip: string) {
    sweepTickets();
    const ticket = tickets.get(token);
    if (!ticket || (ticket.ip && ticket.ip !== ip)) throw new DownloadError('Link unduhan tidak berlaku. Unduh ulang dari leonxlab.app.', 410, 'ticket_invalid');
    const object = await openPrivateObject(ticket.objectKey);
    if (!object) throw new DownloadError('File tidak ditemukan di storage', 404, 'source_missing');
    await this.consumeWorkerTicket(ticket.ticketId);
    tickets.delete(token);
    return { body: object.body, size: object.size, fileName: ticket.fileName };
  },

  /** Guest links use a random bearer token; only its SHA-256 hash is persisted. */
  async getGuestLinkProduct(token: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const row = await getDb().get(
      `SELECT p.*, o.name AS organizationName,
              d.version AS downloadVersion, d.fileName AS downloadFileName,
              d.fileSize AS downloadFileSize, d.passwordHash AS downloadPasswordHash,
              d.access AS downloadAccess, d.sourceType AS downloadSourceType, d.sourceRef AS downloadSourceRef
       FROM guest_download_links gl
       JOIN organizations o ON o.id = gl.organizationId
       JOIN organization_products op ON op.organizationId = gl.organizationId AND op.productId = gl.productId
       JOIN organization_members m ON m.organizationId = gl.organizationId AND m.userId = gl.createdBy AND m.status = 'active'
       JOIN products p ON p.id = gl.productId
       JOIN product_downloads d ON d.productId = p.id
       WHERE gl.tokenHash = ? AND gl.revokedAt IS NULL AND gl.expiresAt > ?
         AND o.status = 'active' AND p.status = 'published'
         AND d.sourceType IS NOT NULL AND d.sourceRef IS NOT NULL`,
      [tokenHash, new Date().toISOString()],
    );
    if (!row) throw new DownloadError('Link unduhan sudah kedaluwarsa atau dicabut.', 410, 'guest_link_invalid');
    const download = publicDownloadInfo({
      productId: row.id,
      version: row.downloadVersion,
      fileName: row.downloadFileName,
      fileSize: row.downloadFileSize,
      passwordHash: row.downloadPasswordHash,
      access: row.downloadAccess,
      sourceType: row.downloadSourceType,
      sourceRef: row.downloadSourceRef,
    } as DownloadRow);
    const { downloadVersion, downloadFileName, downloadFileSize, downloadPasswordHash, downloadAccess, downloadSourceType, downloadSourceRef, ...product } = row;
    return { ...product, plans: [], download };
  },

  async issueGuestTicket(token: string, ip: string) {
    const product = await this.getGuestLinkProduct(token);
    const row = await this.get(product.id);
    if (!row?.sourceRef || row.sourceType !== 'storage') throw new DownloadError('File lama perlu dipindahkan ke R2 sebelum dapat diunduh.', 409, 'migration_required');
    const entitlementId = `guest:${createHash('sha256').update(token).digest('hex')}`;
    return issueWorkerTicket({
      productId: product.id, entitlementId, orderId: null, userId: null, phone: null, ip,
      fileName: row.fileName || 'installer.exe', objectKey: row.sourceRef,
    });
  },

  async issueReleaseHubTicket(input: {
    productId: string; projectId: string; orderId: string | null; userId: string | null;
    phone: string; ip: string; objectKey: string; fileName: string;
  }) {
    const entitlementId = input.orderId || `releasehub:${input.projectId}`;
    const usage = await getDb().get<{ downloads: number }>('SELECT downloads FROM download_usage WHERE entitlementId = ?', [entitlementId]);
    if (Number(usage?.downloads || 0) >= maxDownloadsPerPurchase()) {
      throw new DownloadError('Batas unduhan untuk pembelian ini sudah tercapai.', 429, 'download_limit_reached');
    }
    return issueWorkerTicket({ ...input, entitlementId });
  },

  async consumeWorkerTicket(ticketId: string) {
    const db = getDb();
    const now = new Date().toISOString();
    return db.tx(async (tx) => {
      const lock = tx.dialect === 'postgres' ? ' FOR UPDATE' : '';
      const ticket = await tx.get<{
        id: string; productId: string; entitlementId: string; orderId: string | null; userId: string | null;
        phone: string | null; ip: string; fileName: string; expiresAt: string; usedAt: string | null;
      }>(`SELECT * FROM download_tickets WHERE id = ?${lock}`, [ticketId]);
      if (!ticket || ticket.usedAt || ticket.expiresAt <= now) throw new DownloadError('Tiket unduhan tidak berlaku atau sudah digunakan.', 410, 'ticket_invalid');

      await tx.run('INSERT INTO download_usage (entitlementId, downloads) VALUES (?, 0) ON CONFLICT (entitlementId) DO NOTHING', [ticket.entitlementId]);
      const usage = await tx.get<{ downloads: number }>(`SELECT downloads FROM download_usage WHERE entitlementId = ?${lock}`, [ticket.entitlementId]);
      if (Number(usage?.downloads || 0) >= maxDownloadsPerPurchase()) {
        throw new DownloadError('Batas unduhan untuk pembelian ini sudah tercapai.', 429, 'download_limit_reached');
      }

      await tx.run('UPDATE download_usage SET downloads = downloads + 1 WHERE entitlementId = ?', [ticket.entitlementId]);
      await tx.run('UPDATE download_tickets SET usedAt = ? WHERE id = ? AND usedAt IS NULL', [now, ticketId]);
      await tx.run(
        'INSERT INTO download_logs (id, productId, userId, phone, ip, createdAt, orderId, entitlementId, fileName) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [randomUUID(), ticket.productId, ticket.userId, ticket.phone, ticket.ip, now, ticket.orderId, ticket.entitlementId, ticket.fileName],
      );
      await tx.run('UPDATE product_downloads SET downloads = downloads + 1 WHERE productId = ?', [ticket.productId]);
      return { ok: true as const };
    });
  },

};
