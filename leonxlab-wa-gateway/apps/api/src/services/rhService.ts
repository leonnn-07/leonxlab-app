import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Readable } from 'node:stream';
import { getDb, type Db } from '@database/connection';
import { config } from '../config.js';
import { deletePrivateFile, privateObjectSize, privateUploadUrl, savePrivateFile } from './storageService.js';
import { isR2Configured, r2Put } from './r2Service.js';

/**
 * ReleaseHub (SaaS product): update & installer distribution for the customer's own desktop apps.
 *
 *  - One purchase = one project (Rp/bulan). Renewal extends a project instead of creating a new one.
 *  - A project has versions (semver) per channel; each version carries a JSON change list and exactly
 *    one installer file (a silent installer) stored in the private R2 bucket.
 *  - Apps poll `GET /api/rh/v1/projects/:projectId/latest?current=x.y.z` (no secret) or receive a
 *    signed webhook when a version is published.
 */

export class RhError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
  }
}

export const RELEASE_BUCKET = 'releases';
export const MAX_RELEASE_BYTES = Number(process.env.RELEASEHUB_MAX_FILE_MB || 500) * 1024 * 1024;
/** Raw upload through the API (local dev / no Supabase). Large files must use the signed upload URL. */
export const MAX_DIRECT_UPLOAD_BYTES = 95 * 1024 * 1024;

export type RhProject = {
  id: string; projectId: string; name: string; customerId: string | null; waNumber: string | null; apiKey: string;
  webhookUrl: string | null; webhookSecret: string; status: string; expiresAt: string; lastOrderId: string | null; createdAt: string; updatedAt: string;
};

type RhVersion = {
  id: string; projectId: string; version: string; channel: string; notes: string | ChangeNote[]; mandatory: number; status: string;
  fileName: string | null; filePath: string | null; fileUrl: string | null; fileSize: number | null; sha256: string | null;
  silentArgs: string | null; publishedAt: string | null; createdAt: string; updatedAt: string;
};

export type ChangeNote = { type: 'added' | 'changed' | 'fixed' | 'removed' | 'security'; text: string };
type VersionPatch = { notes?: ChangeNote[]; mandatory?: boolean; silentArgs?: string };

const sha = (value: string) => createHash('sha256').update(value).digest();
const newProjectId = () => `rh_${randomBytes(6).toString('hex')}`;
const newApiKey = () => `rhk_live_${randomBytes(24).toString('base64url')}`;
const newWebhookSecret = () => `rhs_${randomBytes(24).toString('base64url')}`;

export const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?$/;

/** Semver precedence (build metadata not supported). Returns <0, 0, >0. */
export function compareVersions(a: string, b: string) {
  const pa = SEMVER.exec(a);
  const pb = SEMVER.exec(b);
  if (!pa || !pb) return a.localeCompare(b);
  for (let i = 1; i <= 3; i += 1) {
    const diff = Number(pa[i]) - Number(pb[i]);
    if (diff) return diff;
  }
  if (!pa[4] && !pb[4]) return 0;
  if (!pa[4]) return 1;
  if (!pb[4]) return -1;
  const xa = pa[4].split('.');
  const xb = pb[4].split('.');
  for (let i = 0; i < Math.max(xa.length, xb.length); i += 1) {
    if (xa[i] === undefined) return -1;
    if (xb[i] === undefined) return 1;
    const na = /^\d+$/.test(xa[i]);
    const nb = /^\d+$/.test(xb[i]);
    if (na && nb && Number(xa[i]) !== Number(xb[i])) return Number(xa[i]) - Number(xb[i]);
    if (na !== nb) return na ? -1 : 1;
    if (xa[i] !== xb[i]) return xa[i] < xb[i] ? -1 : 1;
  }
  return 0;
}

function projectActive(project: RhProject) {
  return project.status === 'active' && Date.parse(project.expiresAt) > Date.now();
}

export function parseNotes(raw: unknown): ChangeNote[] {
  let value: unknown;
  if (Array.isArray(raw)) value = raw;
  else if (typeof raw === 'string') {
    try { value = JSON.parse(raw || '[]'); } catch { return []; }
  } else return [];
  return Array.isArray(value) ? value as ChangeNote[] : [];
}

function publicVersion(row: RhVersion) {
  return {
    version: row.version,
    channel: row.channel,
    status: row.status,
    mandatory: Boolean(Number(row.mandatory)),
    notes: parseNotes(row.notes),
    publishedAt: row.publishedAt,
    file: row.fileUrl ? {
        name: row.fileName, url: `${config.appUrl}/api/rh/v1/projects/${encodeURIComponent(row.projectId)}/versions/${encodeURIComponent(row.version)}/download`,
        size: Number(row.fileSize || 0), sha256: row.sha256, silentArgs: row.silentArgs || '',
        source: row.filePath ? 'r2' : 'migration_required',
    } : null,
    createdAt: row.createdAt,
  };
}

/** Public https URL with a real domain name (no localhost, private suffixes or IP literals). */
export function isPublicHttpsUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return false;
  if (/^\[?[0-9a-f:]+\]?$/i.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return false;
  return true;
}

/** https://github.com/{owner}/{repo}/releases/download/{tag}/{asset} */
export const GITHUB_ASSET = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/releases\/download\/([^/?#]+)\/([^/?#]+)$/;

type ExternalFile = { name: string; size: number | null; sha256: string | null; downloadUrl: string };

/** Looks the asset up through the GitHub API: size and the sha256 digest GitHub computes for release assets. */
async function githubAsset(url: string): Promise<ExternalFile | 'rate_limited'> {
  const [, owner, repo, tag, asset] = GITHUB_ASSET.exec(url)!;
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'LeonXLab-ReleaseHub', 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/tags/${tag}`, { headers, signal: AbortSignal.timeout(8000) });
  if (response.status === 403 || response.status === 429) return 'rate_limited';
  if (response.status === 404) throw new RhError('Release GitHub tidak ditemukan. Pastikan repo publik dan tag benar (aplikasi pelanggan tidak bisa mengunduh dari repo private).', 404, 'github_release_not_found');
  if (!response.ok) throw new RhError(`GitHub API membalas HTTP ${response.status}`, 502, 'github_unavailable');
  const release = await response.json() as { draft?: boolean; assets?: { id: number; name: string; size: number; digest?: string | null }[] };
  if (release.draft) throw new RhError('Release GitHub masih draft; publikasikan dulu di GitHub', 409, 'github_release_draft');
  const name = decodeURIComponent(asset);
  const found = release.assets?.find((a) => a.name === name);
  if (!found) throw new RhError(`File "${name}" tidak ada di release ${tag}`, 404, 'github_asset_not_found');
  const digest = found.digest && /^sha256:[a-f0-9]{64}$/i.test(found.digest) ? found.digest.slice(7).toLowerCase() : null;
  return { name, size: found.size, sha256: digest, downloadUrl: `https://api.github.com/repos/${owner}/${repo}/releases/assets/${found.id}` };
}

function safeFileName(name: string) {
  const cleaned = name.replace(/[^\w.-]+/g, '_').replace(/^\.+/, '').slice(0, 120);
  if (!/\.(exe|msi|msix|appx|dmg|pkg|deb|rpm|appimage|zip)$/i.test(cleaned)) throw new RhError('File harus installer (.exe, .msi, .msix, .dmg, .pkg, .deb, .rpm, .AppImage atau .zip)', 400, 'invalid_file');
  return cleaned;
}

export const rhService = {
  /** First purchase creates the project; a renewal order (renewRef = projectId) extends it. */
  async provision(input: { orderId: string; customerId: string | null; waNumber: string | null; name: string | null; days: number; renewRef?: string | null }, db: Db = getDb()) {
    const now = new Date();
    const existing = input.renewRef
      ? await db.get<RhProject>('SELECT * FROM rh_projects WHERE projectId = ?', [input.renewRef])
      : await db.get<RhProject>('SELECT * FROM rh_projects WHERE lastOrderId = ?', [input.orderId]);
    if (existing) {
      if (existing.lastOrderId === input.orderId) return existing;
      const base = Math.max(Date.parse(existing.expiresAt), now.getTime());
      const expiresAt = new Date(base + input.days * 86_400_000).toISOString();
      await db.run("UPDATE rh_projects SET expiresAt = ?, status = 'active', lastOrderId = ?, updatedAt = ? WHERE id = ?", [expiresAt, input.orderId, now.toISOString(), existing.id]);
      return { ...existing, expiresAt, status: 'active', lastOrderId: input.orderId };
    }
    const project: RhProject = {
      id: randomUUID(),
      projectId: newProjectId(),
      name: (input.name || 'Project').slice(0, 80),
      customerId: input.customerId,
      waNumber: input.waNumber,
      apiKey: newApiKey(),
      webhookUrl: null,
      webhookSecret: newWebhookSecret(),
      status: 'active',
      expiresAt: new Date(now.getTime() + input.days * 86_400_000).toISOString(),
      lastOrderId: input.orderId,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    await db.run(
      `INSERT INTO rh_projects (id, projectId, name, customerId, waNumber, apiKey, webhookUrl, webhookSecret, status, expiresAt, lastOrderId, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [project.id, project.projectId, project.name, project.customerId, project.waNumber, project.apiKey, project.webhookUrl, project.webhookSecret,
        project.status, project.expiresAt, project.lastOrderId, project.createdAt, project.updatedAt],
    );
    return project;
  },

  async byProjectId(projectId: string) {
    return getDb().get<RhProject>('SELECT * FROM rh_projects WHERE projectId = ?', [projectId]);
  },

  async requireActiveProject(projectId: string) {
    const project = await this.byProjectId(projectId);
    if (!project) throw new RhError('Project tidak ditemukan', 404, 'project_not_found');
    if (!projectActive(project)) throw new RhError('Langganan project ini sudah berakhir', 402, 'subscription_expired');
    return project;
  },

  /** Owner view for the order page (includes secrets; the order id itself is the access secret). */
  async ownerView(projectId: string) {
    const project = await this.byProjectId(projectId);
    if (!project) return null;
    const count = await getDb().get<{ n: number }>('SELECT COUNT(*) AS n FROM rh_versions WHERE projectId = ?', [project.projectId]);
    return {
      projectId: project.projectId,
      name: project.name,
      apiKey: project.apiKey,
      webhookSecret: project.webhookSecret,
      webhookUrl: project.webhookUrl,
      status: projectActive(project) ? 'active' : 'expired',
      expiresAt: project.expiresAt,
      versions: Number(count?.n || 0),
    };
  },

  async authenticate(header: string | undefined) {
    const key = String(header || '').replace(/^Bearer\s+/i, '').trim();
    if (!key.startsWith('rhk_')) throw new RhError('API key tidak ada atau salah format', 401, 'unauthorized');
    const project = await getDb().get<RhProject>('SELECT * FROM rh_projects WHERE apiKey = ?', [key]);
    if (!project || !timingSafeEqual(sha(project.apiKey), sha(key))) throw new RhError('API key tidak valid', 401, 'unauthorized');
    if (!projectActive(project)) throw new RhError('Langganan ReleaseHub sudah berakhir. Perpanjang di leonxlab.app.', 402, 'subscription_expired');
    return project;
  },

  projectView(project: RhProject) {
    return {
      projectId: project.projectId,
      name: project.name,
      webhookUrl: project.webhookUrl,
      status: projectActive(project) ? 'active' : 'expired',
      expiresAt: project.expiresAt,
    };
  },

  async updateProject(project: RhProject, patch: { name?: string; webhookUrl?: string | null }) {
    const next = { name: patch.name ?? project.name, webhookUrl: patch.webhookUrl === undefined ? project.webhookUrl : patch.webhookUrl };
    await getDb().run('UPDATE rh_projects SET name = ?, webhookUrl = ?, updatedAt = ? WHERE id = ?', [next.name, next.webhookUrl, new Date().toISOString(), project.id]);
    return this.projectView({ ...project, ...next });
  },

  async rotate(project: RhProject, what: 'apiKey' | 'webhookSecret') {
    const value = what === 'apiKey' ? newApiKey() : newWebhookSecret();
    await getDb().run(`UPDATE rh_projects SET ${what === 'apiKey' ? 'apiKey' : 'webhookSecret'} = ?, updatedAt = ? WHERE id = ?`, [value, new Date().toISOString(), project.id]);
    return value;
  },

  // ── versions ────────────────────────────────────────────────────────────

  async getVersion(projectId: string, version: string) {
    return getDb().get<RhVersion>('SELECT * FROM rh_versions WHERE projectId = ? AND version = ?', [projectId, version]);
  },

  async listVersions(projectId: string, opts: { channel?: string; includeDrafts?: boolean; limit?: number }) {
    const rows = await getDb().all<RhVersion>(
      `SELECT * FROM rh_versions WHERE projectId = ?${opts.includeDrafts ? '' : " AND status = 'published'"}${opts.channel ? ' AND channel = ?' : ''}`,
      opts.channel ? [projectId, opts.channel] : [projectId],
    );
    return rows.sort((a, b) => compareVersions(b.version, a.version)).slice(0, opts.limit ?? 100).map(publicVersion);
  },

  async createVersion(project: RhProject, input: { version: string; channel: string; notes: ChangeNote[]; mandatory: boolean; silentArgs?: string }) {
    if (await this.getVersion(project.projectId, input.version)) throw new RhError(`Versi ${input.version} sudah ada`, 409, 'version_exists');
    const now = new Date().toISOString();
    await getDb().run(
      `INSERT INTO rh_versions (id, projectId, version, channel, notes, mandatory, status, silentArgs, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
      [randomUUID(), project.projectId, input.version, input.channel, JSON.stringify(input.notes), input.mandatory ? 1 : 0, input.silentArgs ?? '', now, now],
    );
    return publicVersion((await this.getVersion(project.projectId, input.version))!);
  },

  async updateVersion(project: RhProject, version: string, patch: VersionPatch & { channel?: string }) {
    const row = await this.requireVersion(project, version);
    const next = {
      notes: patch.notes === undefined ? JSON.stringify(parseNotes(row.notes)) : JSON.stringify(patch.notes),
      mandatory: patch.mandatory === undefined ? Number(row.mandatory) : patch.mandatory ? 1 : 0,
      silentArgs: patch.silentArgs ?? row.silentArgs,
      channel: patch.channel ?? row.channel,
    };
    await getDb().run('UPDATE rh_versions SET notes = ?, mandatory = ?, silentArgs = ?, channel = ?, updatedAt = ? WHERE id = ?',
      [next.notes, next.mandatory, next.silentArgs, next.channel, new Date().toISOString(), row.id]);
    return publicVersion({ ...row, ...next });
  },

  async requireVersion(project: RhProject, version: string) {
    const row = await this.getVersion(project.projectId, version);
    if (!row) throw new RhError(`Versi ${version} tidak ditemukan`, 404, 'version_not_found');
    return row;
  },

  /** Exactly one installer per version: a new upload replaces the previous file of that (draft) version. */
  async prepareUpload(project: RhProject, version: string, fileName: string) {
    if (process.env.NODE_ENV === 'production' && !isR2Configured()) {
      throw new RhError('R2 belum dikonfigurasi untuk upload installer', 503, 'storage_unavailable');
    }
    const row = await this.requireVersion(project, version);
    if (row.status === 'published') throw new RhError('Versi sudah dipublikasikan; buat versi baru untuk file baru', 409, 'already_published');
    const name = safeFileName(fileName);
    const objectPath = `${project.projectId}/${version}/${name}`;
    if (row.filePath && row.filePath !== objectPath) await deletePrivateFile(row.filePath);
    await getDb().run('UPDATE rh_versions SET fileName = ?, filePath = ?, fileUrl = NULL, fileSize = NULL, sha256 = NULL, updatedAt = ? WHERE id = ?',
      [name, objectPath, new Date().toISOString(), row.id]);
    const uploadUrl = await privateUploadUrl(objectPath);
    return { fileName: name, objectPath, uploadUrl, method: 'PUT' as const, maxBytes: MAX_RELEASE_BYTES, direct: !uploadUrl };
  },

  /** Copies a GitHub Release asset into private R2; client updaters never receive the GitHub URL. */
  async linkExternalFile(project: RhProject, version: string, input: { url: string; sha256?: string; fileName?: string }) {
    const row = await this.requireVersion(project, version);
    if (row.status === 'published') throw new RhError('Versi sudah dipublikasikan; buat versi baru untuk file baru', 409, 'already_published');
    if (process.env.NODE_ENV === 'production' && !isR2Configured()) {
      throw new RhError('R2 belum dikonfigurasi untuk impor installer', 503, 'storage_unavailable');
    }
    const url = input.url.trim();
    if (!GITHUB_ASSET.test(url)) throw new RhError('Hanya aset GitHub Release yang dapat diimpor. Unggah URL lain sebagai file.', 400, 'github_asset_required');
    const supplied = input.sha256?.trim().toLowerCase() || null;
    if (supplied && !/^[a-f0-9]{64}$/.test(supplied)) throw new RhError('sha256 harus 64 karakter hex', 400, 'invalid_request');

    const info = await githubAsset(url);
    if (info === 'rate_limited') throw new RhError('GitHub API membatasi permintaan. Coba lagi atau gunakan token read-only.', 429, 'github_rate_limited');
    if (info.sha256 && supplied && info.sha256 !== supplied) throw new RhError('sha256 tidak cocok dengan digest file di GitHub', 400, 'checksum_mismatch');
    if (info.size && info.size > 4 * 1024 * 1024 * 1024) throw new RhError('File terlalu besar', 413, 'too_large');
    const name = safeFileName(input.fileName || info.name);

    const objectPath = `${project.projectId}/${version}/${name}`;
    const headers: Record<string, string> = { Accept: 'application/octet-stream', 'User-Agent': 'LeonXLab-ReleaseHub' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const response = await fetch(info.downloadUrl, { headers, redirect: 'follow', signal: AbortSignal.timeout(60_000) });
    if (!response.ok || !response.body) throw new RhError(`File GitHub tidak dapat diunduh (HTTP ${response.status})`, 502, 'github_asset_unavailable');
    if (isR2Configured()) await r2Put(objectPath, Readable.fromWeb(response.body as import('node:stream/web').ReadableStream), info.size || undefined);
    else await savePrivateFile(objectPath, Buffer.from(await response.arrayBuffer()));
    if (row.filePath && row.filePath !== objectPath) await deletePrivateFile(row.filePath);
    const sha256 = info.sha256 || supplied;
    const fileUrl = `${config.appUrl}/api/rh/v1/projects/${encodeURIComponent(project.projectId)}/versions/${encodeURIComponent(version)}/download`;
    await getDb().run('UPDATE rh_versions SET fileName = ?, filePath = ?, fileUrl = ?, fileSize = ?, sha256 = ?, updatedAt = ? WHERE id = ?',
      [name, objectPath, fileUrl, info.size, sha256, new Date().toISOString(), row.id]);
    return publicVersion({ ...row, fileName: name, filePath: objectPath, fileUrl, fileSize: info.size, sha256 });
  },

  /** Direct upload through the API (development, or small files). */
  async uploadDirect(project: RhProject, version: string, fileName: string, data: Buffer) {
    if (isR2Configured() && data.length > MAX_DIRECT_UPLOAD_BYTES) throw new RhError('File besar harus memakai upload-url (signed upload)', 413, 'too_large');
    const prepared = await this.prepareUpload(project, version, fileName);
    await savePrivateFile(prepared.objectPath, data);
    return this.finalizeFile(project, version, createHash('sha256').update(data).digest('hex'));
  },

  /** Confirms the stored file (size check) and records its checksum supplied by the uploader. */
  async finalizeFile(project: RhProject, version: string, sha256?: string) {
    const row = await this.requireVersion(project, version);
    if (!row.filePath) throw new RhError('Belum ada file untuk versi ini', 409, 'no_file');
    const size = await privateObjectSize(row.filePath);
    if (!size) throw new RhError('File belum terunggah ke storage', 409, 'file_missing');
    if (size > MAX_RELEASE_BYTES) {
      await deletePrivateFile(row.filePath);
      throw new RhError(`File melebihi batas ${Math.round(MAX_RELEASE_BYTES / 1048576)} MB`, 413, 'too_large');
    }
    const fileUrl = `${config.appUrl}/api/rh/v1/projects/${encodeURIComponent(project.projectId)}/versions/${encodeURIComponent(version)}/download`;
    const checksum = sha256 && /^[a-f0-9]{64}$/i.test(sha256) ? sha256.toLowerCase() : row.sha256;
    await getDb().run('UPDATE rh_versions SET fileUrl = ?, fileSize = ?, sha256 = ?, updatedAt = ? WHERE id = ?', [fileUrl, size, checksum, new Date().toISOString(), row.id]);
    return publicVersion({ ...row, fileUrl, fileSize: size, sha256: checksum });
  },

  async publish(project: RhProject, version: string, patch: VersionPatch = {}) {
    let row = await this.requireVersion(project, version);
    if (!row.fileUrl) {
      await this.finalizeFile(project, version);
      row = await this.requireVersion(project, version);
    }
    const now = new Date().toISOString();
    const releaseNotes = patch.notes === undefined ? parseNotes(row.notes) : patch.notes;
    if (!releaseNotes.length) throw new RhError('Tambahkan minimal satu catatan perubahan sebelum publikasi.', 400, 'notes_required');
    const notes = JSON.stringify(releaseNotes);
    const mandatory = patch.mandatory === undefined ? Number(row.mandatory) : patch.mandatory ? 1 : 0;
    const silentArgs = patch.silentArgs ?? row.silentArgs ?? '';
    await getDb().run(
      "UPDATE rh_versions SET notes = ?, mandatory = ?, silentArgs = ?, status = 'published', publishedAt = COALESCE(publishedAt, ?), updatedAt = ? WHERE id = ?",
      [notes, mandatory, silentArgs, now, now, row.id],
    );
    const published = publicVersion((await this.requireVersion(project, version)));
    void this.fireWebhook(project, published);
    return published;
  },

  async unpublish(project: RhProject, version: string) {
    const row = await this.requireVersion(project, version);
    await getDb().run("UPDATE rh_versions SET status = 'draft', updatedAt = ? WHERE id = ?", [new Date().toISOString(), row.id]);
    return publicVersion({ ...row, status: 'draft' });
  },

  async deleteVersion(project: RhProject, version: string) {
    const row = await this.requireVersion(project, version);
    if (row.filePath) await deletePrivateFile(row.filePath);
    await getDb().run('DELETE FROM rh_versions WHERE id = ?', [row.id]);
  },

  /** Public update check used by the customer's app. */
  async latest(projectId: string, opts: { channel: string; current?: string }) {
    const project = await this.byProjectId(projectId);
    if (!project) throw new RhError('Project tidak ditemukan', 404, 'project_not_found');
    if (!projectActive(project)) throw new RhError('Langganan project ini sudah berakhir', 402, 'subscription_expired');
    const versions = (await this.listVersions(projectId, { channel: opts.channel })).filter((v) => v.file);
    const latest = versions[0] || null;
    const current = opts.current && SEMVER.test(opts.current) ? opts.current : null;
    const newer = current ? versions.filter((v) => compareVersions(v.version, current) > 0) : versions;
    return {
      projectId,
      channel: opts.channel,
      current,
      updateAvailable: Boolean(latest && (!current || compareVersions(latest.version, current) > 0)),
      // Mandatory if any skipped version was mandatory.
      mandatory: newer.some((v) => v.mandatory),
      latest,
      // Combined change list of everything newer than `current` (newest first).
      changes: newer.map((v) => ({ version: v.version, publishedAt: v.publishedAt, notes: v.notes })),
    };
  },

  signWebhook(secret: string, timestamp: string, body: string) {
    return `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
  },

  async fireWebhook(project: RhProject, version: ReturnType<typeof publicVersion>, test = false) {
    if (!project.webhookUrl) return { delivered: false, status: null as number | null, error: 'Webhook URL belum diatur' };
    const body = JSON.stringify({ event: test ? 'webhook.test' : 'version.published', projectId: project.projectId, version, sentAt: new Date().toISOString() });
    const timestamp = String(Math.floor(Date.now() / 1000));
    let status: number | null = null;
    let error: string | null = null;
    try {
      const response = await fetch(project.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'LeonXLab-ReleaseHub/1.0',
          'X-ReleaseHub-Event': test ? 'webhook.test' : 'version.published',
          'X-ReleaseHub-Timestamp': timestamp,
          'X-ReleaseHub-Signature': this.signWebhook(project.webhookSecret, timestamp, body),
        },
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      });
      status = response.status;
      if (!response.ok) error = `HTTP ${response.status}`;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
    await getDb().run('INSERT INTO rh_webhook_deliveries (id, projectId, version, url, status, error, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [randomUUID(), project.projectId, version.version, project.webhookUrl, status, error, new Date().toISOString()]).catch(() => undefined);
    return { delivered: !error, status, error };
  },

  async deliveries(project: RhProject) {
    return getDb().all('SELECT version, url, status, error, createdAt FROM rh_webhook_deliveries WHERE projectId = ? ORDER BY createdAt DESC LIMIT 20', [project.projectId]);
  },
};
