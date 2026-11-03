"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rhService = exports.GITHUB_ASSET = exports.SEMVER = exports.MAX_DIRECT_UPLOAD_BYTES = exports.MAX_RELEASE_BYTES = exports.RELEASE_BUCKET = exports.RhError = void 0;
exports.compareVersions = compareVersions;
exports.isPublicHttpsUrl = isPublicHttpsUrl;
const node_crypto_1 = require("node:crypto");
const connection_1 = require("@database/connection");
const storageService_js_1 = require("./storageService.js");
/**
 * ReleaseHub (SaaS product): update & installer distribution for the customer's own desktop apps.
 *
 *  - One purchase = one project (Rp/bulan). Renewal extends a project instead of creating a new one.
 *  - A project has versions (semver) per channel; each version carries a JSON change list and exactly
 *    one installer file (a silent installer) stored in the public `releases` bucket.
 *  - Apps poll `GET /api/rh/v1/projects/:projectId/latest?current=x.y.z` (no secret) or receive a
 *    signed webhook when a version is published.
 */
class RhError extends Error {
    status;
    code;
    constructor(message, status, code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}
exports.RhError = RhError;
exports.RELEASE_BUCKET = 'releases';
exports.MAX_RELEASE_BYTES = Number(process.env.RELEASEHUB_MAX_FILE_MB || 500) * 1024 * 1024;
/** Raw upload through the API (local dev / no Supabase). Large files must use the signed upload URL. */
exports.MAX_DIRECT_UPLOAD_BYTES = 95 * 1024 * 1024;
const sha = (value) => (0, node_crypto_1.createHash)('sha256').update(value).digest();
const newProjectId = () => `rh_${(0, node_crypto_1.randomBytes)(6).toString('hex')}`;
const newApiKey = () => `rhk_live_${(0, node_crypto_1.randomBytes)(24).toString('base64url')}`;
const newWebhookSecret = () => `rhs_${(0, node_crypto_1.randomBytes)(24).toString('base64url')}`;
exports.SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?$/;
/** Semver precedence (build metadata not supported). Returns <0, 0, >0. */
function compareVersions(a, b) {
    const pa = exports.SEMVER.exec(a);
    const pb = exports.SEMVER.exec(b);
    if (!pa || !pb)
        return a.localeCompare(b);
    for (let i = 1; i <= 3; i += 1) {
        const diff = Number(pa[i]) - Number(pb[i]);
        if (diff)
            return diff;
    }
    if (!pa[4] && !pb[4])
        return 0;
    if (!pa[4])
        return 1;
    if (!pb[4])
        return -1;
    const xa = pa[4].split('.');
    const xb = pb[4].split('.');
    for (let i = 0; i < Math.max(xa.length, xb.length); i += 1) {
        if (xa[i] === undefined)
            return -1;
        if (xb[i] === undefined)
            return 1;
        const na = /^\d+$/.test(xa[i]);
        const nb = /^\d+$/.test(xb[i]);
        if (na && nb && Number(xa[i]) !== Number(xb[i]))
            return Number(xa[i]) - Number(xb[i]);
        if (na !== nb)
            return na ? -1 : 1;
        if (xa[i] !== xb[i])
            return xa[i] < xb[i] ? -1 : 1;
    }
    return 0;
}
function projectActive(project) {
    return project.status === 'active' && Date.parse(project.expiresAt) > Date.now();
}
function parseNotes(raw) {
    try {
        const value = JSON.parse(raw || '[]');
        return Array.isArray(value) ? value : [];
    }
    catch {
        return [];
    }
}
function publicVersion(row) {
    return {
        version: row.version,
        channel: row.channel,
        status: row.status,
        mandatory: Boolean(Number(row.mandatory)),
        notes: parseNotes(row.notes),
        publishedAt: row.publishedAt,
        file: row.fileUrl ? {
            name: row.fileName, url: row.fileUrl, size: Number(row.fileSize || 0), sha256: row.sha256, silentArgs: row.silentArgs || '',
            // upload = stored by ReleaseHub; github / url = hosted elsewhere and linked.
            source: row.filePath ? 'upload' : exports.GITHUB_ASSET.test(row.fileUrl) ? 'github' : 'url',
        } : null,
        createdAt: row.createdAt,
    };
}
/** Public https URL with a real domain name (no localhost, private suffixes or IP literals). */
function isPublicHttpsUrl(value) {
    let url;
    try {
        url = new URL(value);
    }
    catch {
        return false;
    }
    if (url.protocol !== 'https:' || url.username || url.password)
        return false;
    const host = url.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local'))
        return false;
    if (/^\[?[0-9a-f:]+\]?$/i.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host))
        return false;
    return true;
}
/** https://github.com/{owner}/{repo}/releases/download/{tag}/{asset} */
exports.GITHUB_ASSET = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/releases\/download\/([^/?#]+)\/([^/?#]+)$/;
/** Looks the asset up through the GitHub API: size and the sha256 digest GitHub computes for release assets. */
async function githubAsset(url) {
    const [, owner, repo, tag, asset] = exports.GITHUB_ASSET.exec(url);
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'LeonXLab-ReleaseHub', 'X-GitHub-Api-Version': '2022-11-28' };
    if (process.env.GITHUB_TOKEN)
        headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/tags/${tag}`, { headers, signal: AbortSignal.timeout(8000) });
    if (response.status === 403 || response.status === 429)
        return 'rate_limited';
    if (response.status === 404)
        throw new RhError('Release GitHub tidak ditemukan. Pastikan repo publik dan tag benar (aplikasi pelanggan tidak bisa mengunduh dari repo private).', 404, 'github_release_not_found');
    if (!response.ok)
        throw new RhError(`GitHub API membalas HTTP ${response.status}`, 502, 'github_unavailable');
    const release = await response.json();
    if (release.draft)
        throw new RhError('Release GitHub masih draft; publikasikan dulu di GitHub', 409, 'github_release_draft');
    const name = decodeURIComponent(asset);
    const found = release.assets?.find((a) => a.name === name);
    if (!found)
        throw new RhError(`File "${name}" tidak ada di release ${tag}`, 404, 'github_asset_not_found');
    const digest = found.digest && /^sha256:[a-f0-9]{64}$/i.test(found.digest) ? found.digest.slice(7).toLowerCase() : null;
    return { name, size: found.size, sha256: digest };
}
/** HEAD with manually followed redirects, so a redirect can never lead to a private address. */
async function probeUrl(url) {
    let current = url;
    for (let hop = 0; hop < 5; hop += 1) {
        if (!isPublicHttpsUrl(current))
            throw new RhError('URL (atau redirect-nya) harus https publik', 400, 'invalid_url');
        let response;
        try {
            response = await fetch(current, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(8000) });
        }
        catch {
            throw new RhError('URL file tidak dapat dihubungi', 502, 'url_unreachable');
        }
        const location = response.headers.get('location');
        if (response.status >= 300 && response.status < 400 && location) {
            current = new URL(location, current).toString();
            continue;
        }
        if (!response.ok)
            throw new RhError(`URL file membalas HTTP ${response.status}. File harus bisa diunduh publik tanpa login.`, 400, 'url_not_downloadable');
        const length = Number(response.headers.get('content-length') || 0);
        return { name: decodeURIComponent(new URL(url).pathname.split('/').pop() || ''), size: length || null, sha256: null };
    }
    throw new RhError('Terlalu banyak redirect', 400, 'invalid_url');
}
function safeFileName(name) {
    const cleaned = name.replace(/[^\w.-]+/g, '_').replace(/^\.+/, '').slice(0, 120);
    if (!/\.(exe|msi|msix|appx|dmg|pkg|deb|rpm|appimage|zip)$/i.test(cleaned))
        throw new RhError('File harus installer (.exe, .msi, .msix, .dmg, .pkg, .deb, .rpm, .AppImage atau .zip)', 400, 'invalid_file');
    return cleaned;
}
exports.rhService = {
    /** First purchase creates the project; a renewal order (renewRef = projectId) extends it. */
    async provision(input, db = (0, connection_1.getDb)()) {
        const now = new Date();
        const existing = input.renewRef
            ? await db.get('SELECT * FROM rh_projects WHERE projectId = ?', [input.renewRef])
            : await db.get('SELECT * FROM rh_projects WHERE lastOrderId = ?', [input.orderId]);
        if (existing) {
            if (existing.lastOrderId === input.orderId)
                return existing;
            const base = Math.max(Date.parse(existing.expiresAt), now.getTime());
            const expiresAt = new Date(base + input.days * 86_400_000).toISOString();
            await db.run("UPDATE rh_projects SET expiresAt = ?, status = 'active', lastOrderId = ?, updatedAt = ? WHERE id = ?", [expiresAt, input.orderId, now.toISOString(), existing.id]);
            return { ...existing, expiresAt, status: 'active', lastOrderId: input.orderId };
        }
        const project = {
            id: (0, node_crypto_1.randomUUID)(),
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
        await db.run(`INSERT INTO rh_projects (id, projectId, name, customerId, waNumber, apiKey, webhookUrl, webhookSecret, status, expiresAt, lastOrderId, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [project.id, project.projectId, project.name, project.customerId, project.waNumber, project.apiKey, project.webhookUrl, project.webhookSecret,
            project.status, project.expiresAt, project.lastOrderId, project.createdAt, project.updatedAt]);
        return project;
    },
    async byProjectId(projectId) {
        return (0, connection_1.getDb)().get('SELECT * FROM rh_projects WHERE projectId = ?', [projectId]);
    },
    /** Owner view for the order page (includes secrets; the order id itself is the access secret). */
    async ownerView(projectId) {
        const project = await this.byProjectId(projectId);
        if (!project)
            return null;
        const count = await (0, connection_1.getDb)().get('SELECT COUNT(*) AS n FROM rh_versions WHERE projectId = ?', [project.projectId]);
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
    async authenticate(header) {
        const key = String(header || '').replace(/^Bearer\s+/i, '').trim();
        if (!key.startsWith('rhk_'))
            throw new RhError('API key tidak ada atau salah format', 401, 'unauthorized');
        const project = await (0, connection_1.getDb)().get('SELECT * FROM rh_projects WHERE apiKey = ?', [key]);
        if (!project || !(0, node_crypto_1.timingSafeEqual)(sha(project.apiKey), sha(key)))
            throw new RhError('API key tidak valid', 401, 'unauthorized');
        if (!projectActive(project))
            throw new RhError('Langganan ReleaseHub sudah berakhir. Perpanjang di leonxlab.app.', 402, 'subscription_expired');
        return project;
    },
    projectView(project) {
        return {
            projectId: project.projectId,
            name: project.name,
            webhookUrl: project.webhookUrl,
            status: projectActive(project) ? 'active' : 'expired',
            expiresAt: project.expiresAt,
        };
    },
    async updateProject(project, patch) {
        const next = { name: patch.name ?? project.name, webhookUrl: patch.webhookUrl === undefined ? project.webhookUrl : patch.webhookUrl };
        await (0, connection_1.getDb)().run('UPDATE rh_projects SET name = ?, webhookUrl = ?, updatedAt = ? WHERE id = ?', [next.name, next.webhookUrl, new Date().toISOString(), project.id]);
        return this.projectView({ ...project, ...next });
    },
    async rotate(project, what) {
        const value = what === 'apiKey' ? newApiKey() : newWebhookSecret();
        await (0, connection_1.getDb)().run(`UPDATE rh_projects SET ${what === 'apiKey' ? 'apiKey' : 'webhookSecret'} = ?, updatedAt = ? WHERE id = ?`, [value, new Date().toISOString(), project.id]);
        return value;
    },
    // ── versions ────────────────────────────────────────────────────────────
    async getVersion(projectId, version) {
        return (0, connection_1.getDb)().get('SELECT * FROM rh_versions WHERE projectId = ? AND version = ?', [projectId, version]);
    },
    async listVersions(projectId, opts) {
        const rows = await (0, connection_1.getDb)().all(`SELECT * FROM rh_versions WHERE projectId = ?${opts.includeDrafts ? '' : " AND status = 'published'"}${opts.channel ? ' AND channel = ?' : ''}`, opts.channel ? [projectId, opts.channel] : [projectId]);
        return rows.sort((a, b) => compareVersions(b.version, a.version)).slice(0, opts.limit ?? 100).map(publicVersion);
    },
    async createVersion(project, input) {
        if (await this.getVersion(project.projectId, input.version))
            throw new RhError(`Versi ${input.version} sudah ada`, 409, 'version_exists');
        const now = new Date().toISOString();
        await (0, connection_1.getDb)().run(`INSERT INTO rh_versions (id, projectId, version, channel, notes, mandatory, status, silentArgs, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`, [(0, node_crypto_1.randomUUID)(), project.projectId, input.version, input.channel, JSON.stringify(input.notes), input.mandatory ? 1 : 0, input.silentArgs ?? '', now, now]);
        return publicVersion((await this.getVersion(project.projectId, input.version)));
    },
    async updateVersion(project, version, patch) {
        const row = await this.requireVersion(project, version);
        const next = {
            notes: patch.notes ? JSON.stringify(patch.notes) : row.notes,
            mandatory: patch.mandatory === undefined ? Number(row.mandatory) : patch.mandatory ? 1 : 0,
            silentArgs: patch.silentArgs ?? row.silentArgs,
            channel: patch.channel ?? row.channel,
        };
        await (0, connection_1.getDb)().run('UPDATE rh_versions SET notes = ?, mandatory = ?, silentArgs = ?, channel = ?, updatedAt = ? WHERE id = ?', [next.notes, next.mandatory, next.silentArgs, next.channel, new Date().toISOString(), row.id]);
        return publicVersion({ ...row, ...next });
    },
    async requireVersion(project, version) {
        const row = await this.getVersion(project.projectId, version);
        if (!row)
            throw new RhError(`Versi ${version} tidak ditemukan`, 404, 'version_not_found');
        return row;
    },
    /** Exactly one installer per version: a new upload replaces the previous file of that (draft) version. */
    async prepareUpload(project, version, fileName) {
        const row = await this.requireVersion(project, version);
        if (row.status === 'published')
            throw new RhError('Versi sudah dipublikasikan; buat versi baru untuk file baru', 409, 'already_published');
        const name = safeFileName(fileName);
        const objectPath = `${project.projectId}/${version}/${name}`;
        if (row.filePath && row.filePath !== objectPath)
            await (0, storageService_js_1.deletePublicFile)(exports.RELEASE_BUCKET, row.filePath);
        await (0, connection_1.getDb)().run('UPDATE rh_versions SET fileName = ?, filePath = ?, fileUrl = NULL, fileSize = NULL, sha256 = NULL, updatedAt = ? WHERE id = ?', [name, objectPath, new Date().toISOString(), row.id]);
        const uploadUrl = await (0, storageService_js_1.signedUploadUrl)(exports.RELEASE_BUCKET, objectPath);
        return { fileName: name, objectPath, uploadUrl, method: 'PUT', maxBytes: exports.MAX_RELEASE_BYTES, direct: !uploadUrl };
    },
    /**
     * Links an installer hosted elsewhere (typically a GitHub Release asset) instead of uploading it.
     * The URL must be publicly downloadable because the customer's app fetches it directly.
     */
    async linkExternalFile(project, version, input) {
        const row = await this.requireVersion(project, version);
        if (row.status === 'published')
            throw new RhError('Versi sudah dipublikasikan; buat versi baru untuk file baru', 409, 'already_published');
        const url = input.url.trim();
        if (!isPublicHttpsUrl(url))
            throw new RhError('URL harus https publik dengan nama domain', 400, 'invalid_url');
        const supplied = input.sha256?.trim().toLowerCase() || null;
        if (supplied && !/^[a-f0-9]{64}$/.test(supplied))
            throw new RhError('sha256 harus 64 karakter hex', 400, 'invalid_request');
        let info;
        if (exports.GITHUB_ASSET.test(url)) {
            const asset = await githubAsset(url);
            info = asset === 'rate_limited' ? await probeUrl(url) : asset;
        }
        else {
            info = await probeUrl(url);
        }
        if (info.sha256 && supplied && info.sha256 !== supplied)
            throw new RhError('sha256 tidak cocok dengan digest file di GitHub', 400, 'checksum_mismatch');
        if (info.size && info.size > 4 * 1024 * 1024 * 1024)
            throw new RhError('File terlalu besar', 413, 'too_large');
        const name = safeFileName(input.fileName || info.name);
        if (row.filePath)
            await (0, storageService_js_1.deletePublicFile)(exports.RELEASE_BUCKET, row.filePath);
        const sha256 = info.sha256 || supplied;
        await (0, connection_1.getDb)().run('UPDATE rh_versions SET fileName = ?, filePath = NULL, fileUrl = ?, fileSize = ?, sha256 = ?, updatedAt = ? WHERE id = ?', [name, url, info.size, sha256, new Date().toISOString(), row.id]);
        return publicVersion({ ...row, fileName: name, filePath: null, fileUrl: url, fileSize: info.size, sha256 });
    },
    /** Direct upload through the API (development, or small files). */
    async uploadDirect(project, version, fileName, data) {
        if ((0, storageService_js_1.isSupabaseStorageConfigured)() && data.length > exports.MAX_DIRECT_UPLOAD_BYTES)
            throw new RhError('File besar harus memakai upload-url (signed upload)', 413, 'too_large');
        const prepared = await this.prepareUpload(project, version, fileName);
        await (0, storageService_js_1.savePublicFile)(exports.RELEASE_BUCKET, prepared.objectPath, 'application/octet-stream', data);
        return this.finalizeFile(project, version, (0, node_crypto_1.createHash)('sha256').update(data).digest('hex'));
    },
    /** Confirms the stored file (size check) and records its checksum supplied by the uploader. */
    async finalizeFile(project, version, sha256) {
        const row = await this.requireVersion(project, version);
        if (!row.filePath)
            throw new RhError('Belum ada file untuk versi ini', 409, 'no_file');
        const size = await (0, storageService_js_1.publicObjectSize)(exports.RELEASE_BUCKET, row.filePath);
        if (!size)
            throw new RhError('File belum terunggah ke storage', 409, 'file_missing');
        if (size > exports.MAX_RELEASE_BYTES) {
            await (0, storageService_js_1.deletePublicFile)(exports.RELEASE_BUCKET, row.filePath);
            throw new RhError(`File melebihi batas ${Math.round(exports.MAX_RELEASE_BYTES / 1048576)} MB`, 413, 'too_large');
        }
        const fileUrl = (0, storageService_js_1.publicUrl)(exports.RELEASE_BUCKET, row.filePath);
        const checksum = sha256 && /^[a-f0-9]{64}$/i.test(sha256) ? sha256.toLowerCase() : row.sha256;
        await (0, connection_1.getDb)().run('UPDATE rh_versions SET fileUrl = ?, fileSize = ?, sha256 = ?, updatedAt = ? WHERE id = ?', [fileUrl, size, checksum, new Date().toISOString(), row.id]);
        return publicVersion({ ...row, fileUrl, fileSize: size, sha256: checksum });
    },
    async publish(project, version) {
        let row = await this.requireVersion(project, version);
        if (!row.fileUrl) {
            await this.finalizeFile(project, version);
            row = await this.requireVersion(project, version);
        }
        const now = new Date().toISOString();
        if (row.status !== 'published') {
            await (0, connection_1.getDb)().run("UPDATE rh_versions SET status = 'published', publishedAt = ?, updatedAt = ? WHERE id = ?", [now, now, row.id]);
        }
        const published = publicVersion({ ...row, status: 'published', publishedAt: row.publishedAt || now });
        void this.fireWebhook(project, published);
        return published;
    },
    async unpublish(project, version) {
        const row = await this.requireVersion(project, version);
        await (0, connection_1.getDb)().run("UPDATE rh_versions SET status = 'draft', updatedAt = ? WHERE id = ?", [new Date().toISOString(), row.id]);
        return publicVersion({ ...row, status: 'draft' });
    },
    async deleteVersion(project, version) {
        const row = await this.requireVersion(project, version);
        if (row.filePath)
            await (0, storageService_js_1.deletePublicFile)(exports.RELEASE_BUCKET, row.filePath);
        await (0, connection_1.getDb)().run('DELETE FROM rh_versions WHERE id = ?', [row.id]);
    },
    /** Public update check used by the customer's app. */
    async latest(projectId, opts) {
        const project = await this.byProjectId(projectId);
        if (!project)
            throw new RhError('Project tidak ditemukan', 404, 'project_not_found');
        if (!projectActive(project))
            throw new RhError('Langganan project ini sudah berakhir', 402, 'subscription_expired');
        const versions = (await this.listVersions(projectId, { channel: opts.channel })).filter((v) => v.file);
        const latest = versions[0] || null;
        const current = opts.current && exports.SEMVER.test(opts.current) ? opts.current : null;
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
    signWebhook(secret, timestamp, body) {
        return `sha256=${(0, node_crypto_1.createHmac)('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
    },
    async fireWebhook(project, version, test = false) {
        if (!project.webhookUrl)
            return { delivered: false, status: null, error: 'Webhook URL belum diatur' };
        const body = JSON.stringify({ event: test ? 'webhook.test' : 'version.published', projectId: project.projectId, version, sentAt: new Date().toISOString() });
        const timestamp = String(Math.floor(Date.now() / 1000));
        let status = null;
        let error = null;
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
            if (!response.ok)
                error = `HTTP ${response.status}`;
        }
        catch (cause) {
            error = cause instanceof Error ? cause.message : String(cause);
        }
        await (0, connection_1.getDb)().run('INSERT INTO rh_webhook_deliveries (id, projectId, version, url, status, error, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)', [(0, node_crypto_1.randomUUID)(), project.projectId, version.version, project.webhookUrl, status, error, new Date().toISOString()]).catch(() => undefined);
        return { delivered: !error, status, error };
    },
    async deliveries(project) {
        return (0, connection_1.getDb)().all('SELECT version, url, status, error, createdAt FROM rh_webhook_deliveries WHERE projectId = ? ORDER BY createdAt DESC LIMIT 20', [project.projectId]);
    },
};
