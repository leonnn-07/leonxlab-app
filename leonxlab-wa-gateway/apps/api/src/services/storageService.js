import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { isR2Configured, r2Delete, r2Get, r2Head, r2Put, r2UploadUrl } from './r2Service.js';
/**
 * Payment-proof storage. Uses a private Supabase Storage bucket when configured (Heroku's disk is
 * wiped on every restart), otherwise falls back to the local data directory for development.
 */
const localDir = path.resolve(process.cwd(), 'data', 'payment-proofs');
let bucketReady = null;
export function isSupabaseStorageConfigured() {
    // Tests always use local disk, even when a developer .env points at the production project.
    return process.env.NODE_ENV !== 'test' && Boolean(config.supabaseUrl && config.supabaseServiceRoleKey);
}
function supabaseHeaders(extra = {}) {
    return { apikey: config.supabaseServiceRoleKey, Authorization: `Bearer ${config.supabaseServiceRoleKey}`, ...extra };
}
async function ensureBucket() {
    if (!bucketReady) {
        bucketReady = (async () => {
            const response = await fetch(`${config.supabaseUrl}/storage/v1/bucket/${config.supabaseStorageBucket}`, { headers: supabaseHeaders() });
            if (response.ok)
                return;
            const create = await fetch(`${config.supabaseUrl}/storage/v1/bucket`, {
                method: 'POST',
                headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({ id: config.supabaseStorageBucket, name: config.supabaseStorageBucket, public: false, file_size_limit: 5 * 1024 * 1024 }),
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
export async function saveProofImage(fileName, contentType, data) {
    if (isSupabaseStorageConfigured()) {
        await ensureBucket();
        const objectPath = `proofs/${fileName}`;
        const response = await fetch(`${config.supabaseUrl}/storage/v1/object/${config.supabaseStorageBucket}/${objectPath}`, {
            method: 'POST',
            headers: supabaseHeaders({ 'Content-Type': contentType, 'x-upsert': 'false' }),
            body: new Uint8Array(data),
        });
        if (!response.ok)
            throw new Error(`Supabase upload failed: HTTP ${response.status}`);
        return `supabase:${objectPath}`;
    }
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(path.join(localDir, fileName), data);
    return `local:${fileName}`;
}
/** Resolves a stored proof to something the browser can display (signed URL or local path). */
export async function resolveProof(stored) {
    if (stored.startsWith('supabase:')) {
        if (!isSupabaseStorageConfigured())
            return null;
        const objectPath = stored.slice('supabase:'.length);
        const response = await fetch(`${config.supabaseUrl}/storage/v1/object/sign/${config.supabaseStorageBucket}/${objectPath}`, {
            method: 'POST',
            headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ expiresIn: 300 }),
        });
        if (!response.ok)
            return null;
        const body = await response.json();
        const signed = body.signedURL || body.signedUrl;
        return signed ? { redirect: `${config.supabaseUrl}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}` } : null;
    }
    const localName = stored.startsWith('local:') ? stored.slice('local:'.length) : stored.replace(/^\/uploads\/(payment-proofs\/)?/, '');
    if (/^https?:\/\//.test(stored))
        return { redirect: stored };
    const file = path.join(localDir, path.basename(localName));
    return fs.existsSync(file) ? { file } : null;
}
// ── Public assets (product icons/screenshots) and release files ─────────────
const publicBuckets = new Map();
/** Creates a public-read bucket once (product media, release installers). */
async function ensurePublicBucket(bucket, isPublic = true) {
    if (!publicBuckets.has(bucket)) {
        publicBuckets.set(bucket, (async () => {
            const response = await fetch(`${config.supabaseUrl}/storage/v1/bucket/${bucket}`, { headers: supabaseHeaders() });
            if (response.ok)
                return;
            const create = await fetch(`${config.supabaseUrl}/storage/v1/bucket`, {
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
export const localPublicDir = path.resolve(process.env.LOCAL_PUBLIC_DIR || path.join(process.cwd(), 'data', 'public'));
export function publicUrl(bucket, objectPath) {
    return isSupabaseStorageConfigured()
        ? `${config.supabaseUrl}/storage/v1/object/public/${bucket}/${objectPath}`
        : `/api/media/${bucket}/${objectPath}`;
}
/** Stores a small public file (≤ 5 MB images) and returns its public URL. */
export async function savePublicFile(bucket, objectPath, contentType, data) {
    if (isSupabaseStorageConfigured()) {
        await ensurePublicBucket(bucket);
        const response = await fetch(`${config.supabaseUrl}/storage/v1/object/${bucket}/${objectPath}`, {
            method: 'POST',
            headers: supabaseHeaders({ 'Content-Type': contentType, 'x-upsert': 'true' }),
            body: new Uint8Array(data),
        });
        if (!response.ok)
            throw new Error(`Upload gagal: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
    }
    else {
        const file = path.join(localPublicDir, bucket, objectPath);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, data);
    }
    return publicUrl(bucket, objectPath);
}
export async function deletePublicFile(bucket, objectPath) {
    // Never send an empty prefix: Supabase would treat it as "everything in the bucket".
    if (!objectPath || objectPath.endsWith('/'))
        return;
    if (isSupabaseStorageConfigured()) {
        await fetch(`${config.supabaseUrl}/storage/v1/object/${bucket}`, {
            method: 'DELETE',
            headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ prefixes: [objectPath] }),
        }).catch(() => undefined);
    }
    else {
        fs.rmSync(path.join(localPublicDir, bucket, objectPath), { force: true });
    }
}
/**
 * Large uploads go straight from the customer to Supabase Storage with a one-time signed URL, so
 * installers never pass through (or time out on) the Heroku dyno.
 */
export async function signedUploadUrl(bucket, objectPath) {
    if (!isSupabaseStorageConfigured())
        return null;
    await ensurePublicBucket(bucket);
    const response = await fetch(`${config.supabaseUrl}/storage/v1/object/upload/sign/${bucket}/${objectPath}`, {
        method: 'POST',
        headers: supabaseHeaders({ 'Content-Type': 'application/json', 'x-upsert': 'true' }),
        body: '{}',
    });
    if (!response.ok)
        throw new Error(`Signed upload URL gagal: HTTP ${response.status}`);
    const body = await response.json();
    if (!body.url)
        throw new Error('Signed upload URL kosong');
    return `${config.supabaseUrl}/storage/v1${body.url.startsWith('/') ? '' : '/'}${body.url}`;
}
/** Size of a stored public object (null when missing). */
export async function publicObjectSize(bucket, objectPath) {
    if (isSupabaseStorageConfigured()) {
        const response = await fetch(publicUrl(bucket, objectPath), { method: 'HEAD' });
        if (!response.ok)
            return null;
        return Number(response.headers.get('content-length') || 0);
    }
    try {
        return fs.statSync(path.join(localPublicDir, bucket, objectPath)).size;
    }
    catch {
        return null;
    }
}
// ── Private files (protected app installers) ─────────────────────────────────
const PRIVATE_BUCKET = 'app-files';
export const localPrivateDir = path.resolve(process.env.LOCAL_PRIVATE_DIR || path.join(process.cwd(), 'data', 'private'));
function privateLocalPath(objectPath) {
    const file = path.resolve(localPrivateDir, PRIVATE_BUCKET, objectPath);
    if (!file.startsWith(path.resolve(localPrivateDir, PRIVATE_BUCKET) + path.sep))
        throw new Error('invalid path');
    return file;
}
/** One-time signed upload URL into the private bucket (null when Supabase is not configured). */
export async function privateUploadUrl(objectPath) {
    if (isR2Configured())
        return r2UploadUrl(objectPath);
    if (!isSupabaseStorageConfigured())
        return null;
    await ensurePublicBucket(PRIVATE_BUCKET, false);
    const response = await fetch(`${config.supabaseUrl}/storage/v1/object/upload/sign/${PRIVATE_BUCKET}/${objectPath}`, {
        method: 'POST',
        headers: supabaseHeaders({ 'Content-Type': 'application/json', 'x-upsert': 'true' }),
        body: '{}',
    });
    if (!response.ok)
        throw new Error(`Signed upload URL gagal: HTTP ${response.status}`);
    const body = await response.json();
    if (!body.url)
        throw new Error('Signed upload URL kosong');
    return `${config.supabaseUrl}/storage/v1${body.url.startsWith('/') ? '' : '/'}${body.url}`;
}
export async function savePrivateFile(objectPath, data) {
    if (isR2Configured()) {
        await r2Put(objectPath, data, data.length);
        return;
    }
    if (isSupabaseStorageConfigured()) {
        await ensurePublicBucket(PRIVATE_BUCKET, false);
        const response = await fetch(`${config.supabaseUrl}/storage/v1/object/${PRIVATE_BUCKET}/${objectPath}`, {
            method: 'POST',
            headers: supabaseHeaders({ 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' }),
            body: new Uint8Array(data),
        });
        if (!response.ok)
            throw new Error(`Upload gagal: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
        return;
    }
    const file = privateLocalPath(objectPath);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
}
export async function privateObjectSize(objectPath) {
    if (isR2Configured())
        return r2Head(objectPath);
    if (isSupabaseStorageConfigured()) {
        const response = await fetch(`${config.supabaseUrl}/storage/v1/object/authenticated/${PRIVATE_BUCKET}/${objectPath}`, { method: 'HEAD', headers: supabaseHeaders() });
        if (!response.ok)
            return null;
        return Number(response.headers.get('content-length') || 0) || null;
    }
    try {
        return fs.statSync(privateLocalPath(objectPath)).size;
    }
    catch {
        return null;
    }
}
/** Opens a private object for streaming to an authorised user. */
export async function openPrivateObject(objectPath) {
    if (isR2Configured())
        return r2Get(objectPath);
    if (isSupabaseStorageConfigured()) {
        const response = await fetch(`${config.supabaseUrl}/storage/v1/object/authenticated/${PRIVATE_BUCKET}/${objectPath}`, { headers: supabaseHeaders() });
        if (!response.ok || !response.body)
            return null;
        const { Readable } = await import('node:stream');
        return { body: Readable.fromWeb(response.body), size: Number(response.headers.get('content-length') || 0) || null };
    }
    try {
        const file = privateLocalPath(objectPath);
        return { body: fs.createReadStream(file), size: fs.statSync(file).size };
    }
    catch {
        return null;
    }
}
export async function deletePrivateFile(objectPath) {
    if (!objectPath || objectPath.endsWith('/'))
        return;
    if (isR2Configured()) {
        await r2Delete(objectPath);
        return;
    }
    if (isSupabaseStorageConfigured()) {
        await fetch(`${config.supabaseUrl}/storage/v1/object/${PRIVATE_BUCKET}`, {
            method: 'DELETE',
            headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ prefixes: [objectPath] }),
        }).catch(() => undefined);
    }
    else {
        try {
            fs.rmSync(privateLocalPath(objectPath), { force: true });
        }
        catch { /* ignore */ }
    }
}
