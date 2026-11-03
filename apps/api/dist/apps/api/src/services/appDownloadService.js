"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.appDownloadService = exports.DownloadError = void 0;
exports.publicDownloadInfo = publicDownloadInfo;
const node_crypto_1 = require("node:crypto");
const node_stream_1 = require("node:stream");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const connection_1 = require("@database/connection");
const storageService_js_1 = require("./storageService.js");
const rhService_js_1 = require("./rhService.js");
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
class DownloadError extends Error {
    status;
    code;
    constructor(message, status, code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}
exports.DownloadError = DownloadError;
const TICKET_TTL_MS = 60_000;
const tickets = new Map();
function sweepTickets() {
    const now = Date.now();
    for (const [key, ticket] of tickets)
        if (ticket.expiresAt < now)
            tickets.delete(key);
}
const INSTALLER = /\.(exe|msi|msix|appx|zip|7z|dmg|pkg|deb|rpm|appimage)$/i;
function cleanFileName(name) {
    const cleaned = name.replace(/[^\w.-]+/g, '_').replace(/^\.+/, '').slice(0, 120);
    if (!INSTALLER.test(cleaned))
        throw new DownloadError('File harus installer (.exe, .msi, .msix, .zip, .7z, .dmg, .pkg, .deb, .rpm, .AppImage)', 400, 'invalid_file');
    return cleaned;
}
function publicDownloadInfo(row) {
    if (!row?.sourceType || !row.sourceRef)
        return null;
    return {
        version: row.version,
        fileName: row.fileName,
        fileSize: row.fileSize ? Number(row.fileSize) : null,
        requiresPassword: Boolean(row.passwordHash),
        access: row.access,
    };
}
async function upsert(productId, patch) {
    const db = (0, connection_1.getDb)();
    const now = new Date().toISOString();
    const existing = await db.get('SELECT * FROM product_downloads WHERE productId = ?', [productId]);
    const next = { access: 'login', downloads: 0, ...existing, ...patch, productId, updatedAt: now };
    if (existing) {
        await db.run('UPDATE product_downloads SET version = ?, fileName = ?, fileSize = ?, sha256 = ?, sourceType = ?, sourceRef = ?, passwordHash = ?, access = ?, updatedAt = ? WHERE productId = ?', [next.version, next.fileName, next.fileSize, next.sha256, next.sourceType, next.sourceRef, next.passwordHash, next.access, now, productId]);
    }
    else {
        await db.run(`INSERT INTO product_downloads (productId, version, fileName, fileSize, sha256, sourceType, sourceRef, passwordHash, access, downloads, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`, [productId, next.version ?? null, next.fileName ?? null, next.fileSize ?? null, next.sha256 ?? null, next.sourceType ?? null, next.sourceRef ?? null, next.passwordHash ?? null, next.access, now]);
    }
    return next;
}
async function githubDownload(url) {
    const [, owner, repo, tag, asset] = rhService_js_1.GITHUB_ASSET.exec(url);
    const headers = { 'User-Agent': 'LeonXLab-Store', 'X-GitHub-Api-Version': '2022-11-28', Accept: 'application/vnd.github+json' };
    if (process.env.GITHUB_TOKEN)
        headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const release = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/tags/${tag}`, { headers, signal: AbortSignal.timeout(10_000) });
    if (!release.ok)
        throw new DownloadError(`Release GitHub tidak dapat dibaca (HTTP ${release.status}). Untuk repo private isi GITHUB_TOKEN di server.`, 502, 'source_unavailable');
    const body = await release.json();
    const found = body.assets?.find((a) => a.name === decodeURIComponent(asset));
    if (!found)
        throw new DownloadError('File tidak ditemukan di release GitHub', 404, 'source_missing');
    return { apiUrl: `https://api.github.com/repos/${owner}/${repo}/releases/assets/${found.id}`, headers: { ...headers, Accept: 'application/octet-stream' }, size: found.size };
}
exports.appDownloadService = {
    async get(productId) {
        return (0, connection_1.getDb)().get('SELECT * FROM product_downloads WHERE productId = ?', [productId]);
    },
    async infoMap() {
        const rows = await (0, connection_1.getDb)().all('SELECT * FROM product_downloads');
        return new Map(rows.map((row) => [row.productId, publicDownloadInfo(row)]));
    },
    /** Admin view: everything except the password hash. */
    async adminView(productId) {
        const row = await this.get(productId);
        if (!row)
            return null;
        const { passwordHash, ...rest } = row;
        return { ...rest, hasPassword: Boolean(passwordHash), downloads: Number(row.downloads || 0) };
    },
    async updateSettings(productId, input) {
        const patch = {};
        if (input.version !== undefined)
            patch.version = input.version || null;
        if (input.access)
            patch.access = input.access;
        if (input.password !== undefined)
            patch.passwordHash = input.password ? await bcryptjs_1.default.hash(input.password, 10) : null;
        await upsert(productId, patch);
        return this.adminView(productId);
    },
    /** Admin upload, step 1: signed URL straight into private storage (or the local direct-upload route). */
    async prepareUpload(productId, fileName) {
        const name = cleanFileName(fileName);
        const objectPath = `${productId}/${(0, node_crypto_1.randomUUID)().slice(0, 8)}-${name}`;
        const url = await (0, storageService_js_1.privateUploadUrl)(objectPath);
        return { fileName: name, objectPath, uploadUrl: url };
    },
    /** Admin upload, step 2: the object exists; point the product's download at it. */
    async completeUpload(productId, input) {
        if (!input.objectPath.startsWith(`${productId}/`))
            throw new DownloadError('Path tidak valid', 400, 'invalid_request');
        const size = await (0, storageService_js_1.privateObjectSize)(input.objectPath);
        if (!size)
            throw new DownloadError('File belum terunggah ke storage', 409, 'file_missing');
        const previous = await this.get(productId);
        await upsert(productId, {
            sourceType: 'storage', sourceRef: input.objectPath, fileName: cleanFileName(input.fileName), fileSize: size,
            sha256: input.sha256 && /^[a-f0-9]{64}$/i.test(input.sha256) ? input.sha256.toLowerCase() : null,
            ...(input.version !== undefined ? { version: input.version || null } : {}),
        });
        if (previous?.sourceType === 'storage' && previous.sourceRef && previous.sourceRef !== input.objectPath)
            await (0, storageService_js_1.deletePrivateFile)(previous.sourceRef);
        return this.adminView(productId);
    },
    async uploadDirect(productId, fileName, data, version) {
        const prepared = await this.prepareUpload(productId, fileName);
        await (0, storageService_js_1.savePrivateFile)(prepared.objectPath, data);
        return this.completeUpload(productId, { objectPath: prepared.objectPath, fileName: prepared.fileName, version });
    },
    /** Admin: serve the installer from a URL (e.g. GitHub Release asset). The URL is never shown to users. */
    async setSourceUrl(productId, input) {
        const url = input.url.trim();
        if (!(0, rhService_js_1.isPublicHttpsUrl)(url))
            throw new DownloadError('URL harus https publik', 400, 'invalid_url');
        let size = null;
        if (rhService_js_1.GITHUB_ASSET.test(url))
            size = (await githubDownload(url)).size;
        const fileName = cleanFileName(input.fileName || decodeURIComponent(new URL(url).pathname.split('/').pop() || ''));
        const previous = await this.get(productId);
        await upsert(productId, { sourceType: 'url', sourceRef: url, fileName, fileSize: size, sha256: null, ...(input.version !== undefined ? { version: input.version || null } : {}) });
        if (previous?.sourceType === 'storage' && previous.sourceRef)
            await (0, storageService_js_1.deletePrivateFile)(previous.sourceRef);
        return this.adminView(productId);
    },
    async removeFile(productId) {
        const previous = await this.get(productId);
        if (previous?.sourceType === 'storage' && previous.sourceRef)
            await (0, storageService_js_1.deletePrivateFile)(previous.sourceRef);
        await (0, connection_1.getDb)().run('DELETE FROM product_downloads WHERE productId = ?', [productId]);
    },
    async hasGrant(productId, phone) {
        const row = await (0, connection_1.getDb)().get('SELECT id FROM app_grants WHERE productId = ? AND phone = ? AND revokedAt IS NULL', [productId, phone]);
        return Boolean(row);
    },
    /** Signed-in user asks to download; returns a short-lived, IP-bound ticket URL. */
    async issueTicket(slug, who, password) {
        const product = await (0, connection_1.getDb)().get('SELECT id, status FROM products WHERE slug = ?', [slug]);
        if (!product || product.status === 'archived')
            throw new DownloadError('Aplikasi tidak ditemukan', 404, 'not_found');
        const row = await this.get(product.id);
        if (!row?.sourceType || !row.sourceRef)
            throw new DownloadError('File aplikasi belum tersedia', 404, 'no_file');
        if (!who.isAdmin && row.access === 'granted' && !(await this.hasGrant(product.id, who.phone))) {
            throw new DownloadError('Akun Anda belum diberi akses ke aplikasi ini. Hubungi CS LeonXLab.', 403, 'not_granted');
        }
        if (row.passwordHash && !who.isAdmin) {
            if (!password)
                throw new DownloadError('Masukkan password instalasi', 401, 'password_required');
            if (!(await bcryptjs_1.default.compare(password, row.passwordHash)))
                throw new DownloadError('Password instalasi salah', 401, 'password_invalid');
        }
        sweepTickets();
        const token = (0, node_crypto_1.randomBytes)(24).toString('base64url');
        tickets.set(token, { productId: product.id, userId: who.userId, phone: who.phone, ip: who.ip, expiresAt: Date.now() + TICKET_TTL_MS });
        return { url: `/api/downloads/t/${token}`, expiresIn: TICKET_TTL_MS / 1000 };
    },
    /** Resolves a ticket into a stream. Valid for 60 s from the IP that requested it. */
    async openTicket(token, ip) {
        sweepTickets();
        const ticket = tickets.get(token);
        if (!ticket || ticket.ip !== ip)
            throw new DownloadError('Link unduhan tidak berlaku. Unduh ulang dari leonxlab.app.', 410, 'ticket_invalid');
        const row = await this.get(ticket.productId);
        if (!row?.sourceType || !row.sourceRef)
            throw new DownloadError('File aplikasi belum tersedia', 404, 'no_file');
        let body;
        let size = row.fileSize ? Number(row.fileSize) : null;
        if (row.sourceType === 'storage') {
            const object = await (0, storageService_js_1.openPrivateObject)(row.sourceRef);
            if (!object)
                throw new DownloadError('File tidak ditemukan di storage', 404, 'source_missing');
            body = object.body;
            size = object.size ?? size;
        }
        else {
            let response;
            if (rhService_js_1.GITHUB_ASSET.test(row.sourceRef)) {
                const asset = await githubDownload(row.sourceRef);
                response = await fetch(asset.apiUrl, { headers: asset.headers, redirect: 'follow' });
            }
            else {
                response = await fetch(row.sourceRef, { redirect: 'follow' });
            }
            if (!response.ok || !response.body)
                throw new DownloadError(`Sumber file membalas HTTP ${response.status}`, 502, 'source_unavailable');
            body = node_stream_1.Readable.fromWeb(response.body);
            size = Number(response.headers.get('content-length') || 0) || size;
        }
        const db = (0, connection_1.getDb)();
        await db.run('UPDATE product_downloads SET downloads = downloads + 1 WHERE productId = ?', [ticket.productId]);
        await db.run('INSERT INTO download_logs (id, productId, userId, phone, ip, createdAt) VALUES (?, ?, ?, ?, ?, ?)', [(0, node_crypto_1.randomUUID)(), ticket.productId, ticket.userId, ticket.phone, ip, new Date().toISOString()]);
        return { body, size, fileName: row.fileName || 'installer.exe' };
    },
};
