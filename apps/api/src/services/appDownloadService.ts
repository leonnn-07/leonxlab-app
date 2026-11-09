import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import bcrypt from 'bcryptjs';
import { getDb } from '@database/connection';
import { deletePrivateFile, openPrivateObject, privateObjectSize, privateUploadUrl, savePrivateFile } from './storageService.js';
import { GITHUB_ASSET, isPublicHttpsUrl } from './rhService.js';

/**
 * Protected app downloads (store apps such as DonasiX3 or DSTC Agitator).
 *
 *  - The installer lives in the private `app-files` bucket or behind a URL the server fetches
 *    (a private GitHub Release asset with GITHUB_TOKEN works). The real location is never sent to
 *    the browser.
 *  - A signed-in user asks for a ticket (optionally entering the install password); the ticket is a
 *    random token valid for 60 seconds and only from the same IP, so a copied link is useless.
 *  - access 'login' = any signed-in user; 'granted' = only users the admin assigned the app to.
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

export type Requester = { userId: string; phone: string; isAdmin: boolean; ip: string };

const TICKET_TTL_MS = 60_000;
const tickets = new Map<string, { productId: string; userId: string | null; phone: string | null; ip: string; expiresAt: number }>();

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

async function githubDownload(url: string) {
  const [, owner, repo, tag, asset] = GITHUB_ASSET.exec(url)!;
  const headers: Record<string, string> = { 'User-Agent': 'LeonXLab-Store', 'X-GitHub-Api-Version': '2022-11-28', Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const release = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/tags/${tag}`, { headers, signal: AbortSignal.timeout(10_000) });
  if (!release.ok) throw new DownloadError(`Release GitHub tidak dapat dibaca (HTTP ${release.status}). Untuk repo private isi GITHUB_TOKEN di server.`, 502, 'source_unavailable');
  const body = await release.json() as { assets?: { id: number; name: string; size: number }[] };
  const found = body.assets?.find((a) => a.name === decodeURIComponent(asset));
  if (!found) throw new DownloadError('File tidak ditemukan di release GitHub', 404, 'source_missing');
  return { apiUrl: `https://api.github.com/repos/${owner}/${repo}/releases/assets/${found.id}`, headers: { ...headers, Accept: 'application/octet-stream' }, size: found.size };
}

async function streamProductDownload(productId: string, userId: string | null, phone: string | null, ip: string) {
  const row = await getDb().get<DownloadRow>('SELECT * FROM product_downloads WHERE productId = ?', [productId]);
  if (!row?.sourceType || !row.sourceRef) throw new DownloadError('File aplikasi belum tersedia', 404, 'no_file');

  let body: NodeJS.ReadableStream;
  let size: number | null = row.fileSize ? Number(row.fileSize) : null;
  if (row.sourceType === 'storage') {
    const object = await openPrivateObject(row.sourceRef);
    if (!object) throw new DownloadError('File tidak ditemukan di storage', 404, 'source_missing');
    body = object.body;
    size = object.size ?? size;
  } else {
    let response: Response;
    if (GITHUB_ASSET.test(row.sourceRef)) {
      const asset = await githubDownload(row.sourceRef);
      response = await fetch(asset.apiUrl, { headers: asset.headers, redirect: 'follow' });
    } else {
      response = await fetch(row.sourceRef, { redirect: 'follow' });
    }
    if (!response.ok || !response.body) throw new DownloadError(`Sumber file membalas HTTP ${response.status}`, 502, 'source_unavailable');
    body = Readable.fromWeb(response.body as any);
    size = Number(response.headers.get('content-length') || 0) || size;
  }

  const db = getDb();
  await db.run('UPDATE product_downloads SET downloads = downloads + 1 WHERE productId = ?', [productId]);
  await db.run('INSERT INTO download_logs (id, productId, userId, phone, ip, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
    [randomUUID(), productId, userId, phone, ip, new Date().toISOString()]);
  return { body, size, fileName: row.fileName || 'installer.exe' };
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
  async prepareUpload(productId: string, fileName: string) {
    const name = cleanFileName(fileName);
    const objectPath = `${productId}/${randomUUID().slice(0, 8)}-${name}`;
    const url = await privateUploadUrl(objectPath);
    return { fileName: name, objectPath, uploadUrl: url };
  },

  /** Admin upload, step 2: the object exists; point the product's download at it. */
  async completeUpload(productId: string, input: { objectPath: string; fileName: string; version?: string; sha256?: string }) {
    if (!input.objectPath.startsWith(`${productId}/`)) throw new DownloadError('Path tidak valid', 400, 'invalid_request');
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
    const prepared = await this.prepareUpload(productId, fileName);
    await savePrivateFile(prepared.objectPath, data);
    return this.completeUpload(productId, { objectPath: prepared.objectPath, fileName: prepared.fileName, version });
  },

  /** Admin: serve the installer from a URL (e.g. GitHub Release asset). The URL is never shown to users. */
  async setSourceUrl(productId: string, input: { url: string; fileName?: string; version?: string }) {
    const url = input.url.trim();
    if (!isPublicHttpsUrl(url)) throw new DownloadError('URL harus https publik', 400, 'invalid_url');
    let size: number | null = null;
    if (GITHUB_ASSET.test(url)) size = (await githubDownload(url)).size;
    const fileName = cleanFileName(input.fileName || decodeURIComponent(new URL(url).pathname.split('/').pop() || ''));
    const previous = await this.get(productId);
    await upsert(productId, { sourceType: 'url', sourceRef: url, fileName, fileSize: size, sha256: null, ...(input.version !== undefined ? { version: input.version || null } : {}) });
    if (previous?.sourceType === 'storage' && previous.sourceRef) await deletePrivateFile(previous.sourceRef);
    return this.adminView(productId);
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
    if (row.passwordHash && !who.isAdmin) {
      if (!password) throw new DownloadError('Masukkan password instalasi', 401, 'password_required');
      if (!(await bcrypt.compare(password, row.passwordHash))) throw new DownloadError('Password instalasi salah', 401, 'password_invalid');
    }
    sweepTickets();
    const token = randomBytes(24).toString('base64url');
    tickets.set(token, { productId: product.id, userId: who.userId, phone: who.phone, ip: who.ip, expiresAt: Date.now() + TICKET_TTL_MS });
    return { url: `/api/downloads/t/${token}`, expiresIn: TICKET_TTL_MS / 1000 };
  },

  /** Resolves a ticket into a stream. Valid for 60 s from the IP that requested it. */
  async openTicket(token: string, ip: string) {
    sweepTickets();
    const ticket = tickets.get(token);
    if (!ticket || ticket.ip !== ip) throw new DownloadError('Link unduhan tidak berlaku. Unduh ulang dari leonxlab.app.', 410, 'ticket_invalid');
    return streamProductDownload(ticket.productId, ticket.userId, ticket.phone, ip);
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
    sweepTickets();
    const ticket = randomBytes(24).toString('base64url');
    tickets.set(ticket, { productId: product.id, userId: null, phone: null, ip, expiresAt: Date.now() + TICKET_TTL_MS });
    return { url: `/api/downloads/t/${ticket}`, expiresIn: TICKET_TTL_MS / 1000 };
  },

  /** Backward-compatible direct download for guest links created before the product landing page. */
  async openGuestLink(token: string, ip: string) {
    const product = await this.getGuestLinkProduct(token);
    return streamProductDownload(product.id, null, null, ip);
  },
};
