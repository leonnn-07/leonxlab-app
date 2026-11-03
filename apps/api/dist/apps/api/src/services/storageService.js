"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.localPrivateDir = exports.localPublicDir = void 0;
exports.isSupabaseStorageConfigured = isSupabaseStorageConfigured;
exports.saveProofImage = saveProofImage;
exports.resolveProof = resolveProof;
exports.publicUrl = publicUrl;
exports.savePublicFile = savePublicFile;
exports.deletePublicFile = deletePublicFile;
exports.signedUploadUrl = signedUploadUrl;
exports.publicObjectSize = publicObjectSize;
exports.privateUploadUrl = privateUploadUrl;
exports.savePrivateFile = savePrivateFile;
exports.privateObjectSize = privateObjectSize;
exports.openPrivateObject = openPrivateObject;
exports.deletePrivateFile = deletePrivateFile;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const config_js_1 = require("../config.js");
/**
 * Payment-proof storage. Uses a private Supabase Storage bucket when configured (Heroku's disk is
 * wiped on every restart), otherwise falls back to the local data directory for development.
 */
const localDir = node_path_1.default.resolve(process.cwd(), 'data', 'payment-proofs');
let bucketReady = null;
function isSupabaseStorageConfigured() {
    // Tests always use local disk, even when a developer .env points at the production project.
    return process.env.NODE_ENV !== 'test' && Boolean(config_js_1.config.supabaseUrl && config_js_1.config.supabaseServiceRoleKey);
}
function supabaseHeaders(extra = {}) {
    return { apikey: config_js_1.config.supabaseServiceRoleKey, Authorization: `Bearer ${config_js_1.config.supabaseServiceRoleKey}`, ...extra };
}
async function ensureBucket() {
    if (!bucketReady) {
        bucketReady = (async () => {
            const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/bucket/${config_js_1.config.supabaseStorageBucket}`, { headers: supabaseHeaders() });
            if (response.ok)
                return;
            const create = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/bucket`, {
                method: 'POST',
                headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ id: config_js_1.config.supabaseStorageBucket, name: config_js_1.config.supabaseStorageBucket, public: false, file_size_limit: 5 * 1024 * 1024 }),
            });
            if (!create.ok && create.status !== 409)
                throw new Error(`Supabase bucket create failed: HTTP ${create.status} ${await create.text()}`);
        })().catch((error) => {
            bucketReady = null;
            throw error;
        });
    }
    return bucketReady;
}
/** Stores an image and returns an opaque storage key (`supabase:<path>` or `local:<file>`). */
async function saveProofImage(fileName, contentType, data) {
    if (isSupabaseStorageConfigured()) {
        await ensureBucket();
        const objectPath = `proofs/${fileName}`;
        const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/object/${config_js_1.config.supabaseStorageBucket}/${objectPath}`, {
            method: 'POST',
            headers: supabaseHeaders({ 'Content-Type': contentType, 'x-upsert': 'false' }),
            body: new Uint8Array(data),
        });
        if (!response.ok)
            throw new Error(`Supabase upload failed: HTTP ${response.status}`);
        return `supabase:${objectPath}`;
    }
    node_fs_1.default.mkdirSync(localDir, { recursive: true });
    node_fs_1.default.writeFileSync(node_path_1.default.join(localDir, fileName), data);
    return `local:${fileName}`;
}
/** Resolves a stored proof to something the browser can display (signed URL or local path). */
async function resolveProof(stored) {
    if (stored.startsWith('supabase:')) {
        if (!isSupabaseStorageConfigured())
            return null;
        const objectPath = stored.slice('supabase:'.length);
        const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/object/sign/${config_js_1.config.supabaseStorageBucket}/${objectPath}`, {
            method: 'POST',
            headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ expiresIn: 300 }),
        });
        if (!response.ok)
            return null;
        const body = await response.json();
        const signed = body.signedURL || body.signedUrl;
        return signed ? { redirect: `${config_js_1.config.supabaseUrl}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}` } : null;
    }
    const localName = stored.startsWith('local:') ? stored.slice('local:'.length) : stored.replace(/^\/uploads\/(payment-proofs\/)?/, '');
    if (/^https?:\/\//.test(stored))
        return { redirect: stored };
    const file = node_path_1.default.join(localDir, node_path_1.default.basename(localName));
    return node_fs_1.default.existsSync(file) ? { file } : null;
}
// ── Public assets (product icons/screenshots) and release files ─────────────
const publicBuckets = new Map();
/** Creates a public-read bucket once (product media, release installers). */
async function ensurePublicBucket(bucket, isPublic = true) {
    if (!publicBuckets.has(bucket)) {
        publicBuckets.set(bucket, (async () => {
            const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/bucket/${bucket}`, { headers: supabaseHeaders() });
            if (response.ok)
                return;
            const create = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/bucket`, {
                method: 'POST',
                headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
                // Release installers follow the project's global upload limit (Supabase plan); images are capped at 5 MB.
                body: JSON.stringify({ id: bucket, name: bucket, public: isPublic, ...(bucket === 'product-media' ? { file_size_limit: 5 * 1024 * 1024 } : {}) }),
            });
            if (!create.ok && create.status !== 409)
                throw new Error(`Supabase bucket ${bucket}: HTTP ${create.status} ${await create.text()}`);
        })().catch((error) => {
            publicBuckets.delete(bucket);
            throw error;
        }));
    }
    return publicBuckets.get(bucket);
}
exports.localPublicDir = node_path_1.default.resolve(process.env.LOCAL_PUBLIC_DIR || node_path_1.default.join(process.cwd(), 'data', 'public'));
function publicUrl(bucket, objectPath) {
    return isSupabaseStorageConfigured()
        ? `${config_js_1.config.supabaseUrl}/storage/v1/object/public/${bucket}/${objectPath}`
        : `/api/media/${bucket}/${objectPath}`;
}
/** Stores a small public file (≤ 5 MB images) and returns its public URL. */
async function savePublicFile(bucket, objectPath, contentType, data) {
    if (isSupabaseStorageConfigured()) {
        await ensurePublicBucket(bucket);
        const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/object/${bucket}/${objectPath}`, {
            method: 'POST',
            headers: supabaseHeaders({ 'Content-Type': contentType, 'x-upsert': 'true' }),
            body: new Uint8Array(data),
        });
        if (!response.ok)
            throw new Error(`Upload gagal: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
    }
    else {
        const file = node_path_1.default.join(exports.localPublicDir, bucket, objectPath);
        node_fs_1.default.mkdirSync(node_path_1.default.dirname(file), { recursive: true });
        node_fs_1.default.writeFileSync(file, data);
    }
    return publicUrl(bucket, objectPath);
}
async function deletePublicFile(bucket, objectPath) {
    // Never send an empty prefix: Supabase would treat it as "everything in the bucket".
    if (!objectPath || objectPath.endsWith('/'))
        return;
    if (isSupabaseStorageConfigured()) {
        await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/object/${bucket}`, {
            method: 'DELETE',
            headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ prefixes: [objectPath] }),
        }).catch(() => undefined);
    }
    else {
        node_fs_1.default.rmSync(node_path_1.default.join(exports.localPublicDir, bucket, objectPath), { force: true });
    }
}
/**
 * Large uploads go straight from the customer to Supabase Storage with a one-time signed URL, so
 * installers never pass through (or time out on) the Heroku dyno.
 */
async function signedUploadUrl(bucket, objectPath) {
    if (!isSupabaseStorageConfigured())
        return null;
    await ensurePublicBucket(bucket);
    const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/object/upload/sign/${bucket}/${objectPath}`, {
        method: 'POST',
        headers: supabaseHeaders({ 'Content-Type': 'application/json', 'x-upsert': 'true' }),
        body: '{}',
    });
    if (!response.ok)
        throw new Error(`Signed upload URL gagal: HTTP ${response.status}`);
    const body = await response.json();
    if (!body.url)
        throw new Error('Signed upload URL kosong');
    return `${config_js_1.config.supabaseUrl}/storage/v1${body.url.startsWith('/') ? '' : '/'}${body.url}`;
}
/** Size of a stored public object (null when missing). */
async function publicObjectSize(bucket, objectPath) {
    if (isSupabaseStorageConfigured()) {
        const response = await fetch(publicUrl(bucket, objectPath), { method: 'HEAD' });
        if (!response.ok)
            return null;
        return Number(response.headers.get('content-length') || 0);
    }
    try {
        return node_fs_1.default.statSync(node_path_1.default.join(exports.localPublicDir, bucket, objectPath)).size;
    }
    catch {
        return null;
    }
}
// ── Private files (protected app installers) ─────────────────────────────────
const PRIVATE_BUCKET = 'app-files';
exports.localPrivateDir = node_path_1.default.resolve(process.env.LOCAL_PRIVATE_DIR || node_path_1.default.join(process.cwd(), 'data', 'private'));
function privateLocalPath(objectPath) {
    const file = node_path_1.default.resolve(exports.localPrivateDir, PRIVATE_BUCKET, objectPath);
    if (!file.startsWith(node_path_1.default.resolve(exports.localPrivateDir, PRIVATE_BUCKET) + node_path_1.default.sep))
        throw new Error('invalid path');
    return file;
}
/** One-time signed upload URL into the private bucket (null when Supabase is not configured). */
async function privateUploadUrl(objectPath) {
    if (!isSupabaseStorageConfigured())
        return null;
    await ensurePublicBucket(PRIVATE_BUCKET, false);
    const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/object/upload/sign/${PRIVATE_BUCKET}/${objectPath}`, {
        method: 'POST',
        headers: supabaseHeaders({ 'Content-Type': 'application/json', 'x-upsert': 'true' }),
        body: '{}',
    });
    if (!response.ok)
        throw new Error(`Signed upload URL gagal: HTTP ${response.status}`);
    const body = await response.json();
    if (!body.url)
        throw new Error('Signed upload URL kosong');
    return `${config_js_1.config.supabaseUrl}/storage/v1${body.url.startsWith('/') ? '' : '/'}${body.url}`;
}
async function savePrivateFile(objectPath, data) {
    if (isSupabaseStorageConfigured()) {
        await ensurePublicBucket(PRIVATE_BUCKET, false);
        const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/object/${PRIVATE_BUCKET}/${objectPath}`, {
            method: 'POST',
            headers: supabaseHeaders({ 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' }),
            body: new Uint8Array(data),
        });
        if (!response.ok)
            throw new Error(`Upload gagal: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
        return;
    }
    const file = privateLocalPath(objectPath);
    node_fs_1.default.mkdirSync(node_path_1.default.dirname(file), { recursive: true });
    node_fs_1.default.writeFileSync(file, data);
}
async function privateObjectSize(objectPath) {
    if (isSupabaseStorageConfigured()) {
        const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/object/authenticated/${PRIVATE_BUCKET}/${objectPath}`, { method: 'HEAD', headers: supabaseHeaders() });
        if (!response.ok)
            return null;
        return Number(response.headers.get('content-length') || 0) || null;
    }
    try {
        return node_fs_1.default.statSync(privateLocalPath(objectPath)).size;
    }
    catch {
        return null;
    }
}
/** Opens a private object for streaming to an authorised user. */
async function openPrivateObject(objectPath) {
    if (isSupabaseStorageConfigured()) {
        const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/object/authenticated/${PRIVATE_BUCKET}/${objectPath}`, { headers: supabaseHeaders() });
        if (!response.ok || !response.body)
            return null;
        const { Readable } = await import('node:stream');
        return { body: Readable.fromWeb(response.body), size: Number(response.headers.get('content-length') || 0) || null };
    }
    try {
        const file = privateLocalPath(objectPath);
        return { body: node_fs_1.default.createReadStream(file), size: node_fs_1.default.statSync(file).size };
    }
    catch {
        return null;
    }
}
async function deletePrivateFile(objectPath) {
    if (!objectPath || objectPath.endsWith('/'))
        return;
    if (isSupabaseStorageConfigured()) {
        await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/object/${PRIVATE_BUCKET}`, {
            method: 'DELETE',
            headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ prefixes: [objectPath] }),
        }).catch(() => undefined);
    }
    else {
        try {
            node_fs_1.default.rmSync(privateLocalPath(objectPath), { force: true });
        }
        catch { /* ignore */ }
    }
}
