import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

/**
 * Payment-proof storage. Uses a private Supabase Storage bucket when configured (Heroku's disk is
 * wiped on every restart), otherwise falls back to the local data directory for development.
 */

const localDir = path.resolve(process.cwd(), 'data', 'payment-proofs');
let bucketReady: Promise<void> | null = null;

export function isSupabaseStorageConfigured() {
  return Boolean(config.supabaseUrl && config.supabaseServiceRoleKey);
}

function supabaseHeaders(extra: Record<string, string> = {}) {
  return { apikey: config.supabaseServiceRoleKey, Authorization: `Bearer ${config.supabaseServiceRoleKey}`, ...extra };
}

async function ensureBucket() {
  if (!bucketReady) {
    bucketReady = (async () => {
      const response = await fetch(`${config.supabaseUrl}/storage/v1/bucket/${config.supabaseStorageBucket}`, { headers: supabaseHeaders() });
      if (response.ok) return;
      const create = await fetch(`${config.supabaseUrl}/storage/v1/bucket`, {
        method: 'POST',
        headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id: config.supabaseStorageBucket, name: config.supabaseStorageBucket, public: false, file_size_limit: 5 * 1024 * 1024 }),
      });
      if (!create.ok && create.status !== 409) throw new Error(`Supabase bucket create failed: HTTP ${create.status} ${await create.text()}`);
    })().catch((error) => {
      bucketReady = null;
      throw error;
    });
  }
  return bucketReady;
}

/** Stores an image and returns an opaque storage key (`supabase:<path>` or `local:<file>`). */
export async function saveProofImage(fileName: string, contentType: string, data: Buffer) {
  if (isSupabaseStorageConfigured()) {
    await ensureBucket();
    const objectPath = `proofs/${fileName}`;
    const response = await fetch(`${config.supabaseUrl}/storage/v1/object/${config.supabaseStorageBucket}/${objectPath}`, {
      method: 'POST',
      headers: supabaseHeaders({ 'Content-Type': contentType, 'x-upsert': 'false' }),
      body: new Uint8Array(data),
    });
    if (!response.ok) throw new Error(`Supabase upload failed: HTTP ${response.status}`);
    return `supabase:${objectPath}`;
  }
  fs.mkdirSync(localDir, { recursive: true });
  fs.writeFileSync(path.join(localDir, fileName), data);
  return `local:${fileName}`;
}

/** Resolves a stored proof to something the browser can display (signed URL or local path). */
export async function resolveProof(stored: string): Promise<{ redirect: string } | { file: string } | null> {
  if (stored.startsWith('supabase:')) {
    if (!isSupabaseStorageConfigured()) return null;
    const objectPath = stored.slice('supabase:'.length);
    const response = await fetch(`${config.supabaseUrl}/storage/v1/object/sign/${config.supabaseStorageBucket}/${objectPath}`, {
      method: 'POST',
      headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expiresIn: 300 }),
    });
    if (!response.ok) return null;
    const body = await response.json() as { signedURL?: string; signedUrl?: string };
    const signed = body.signedURL || body.signedUrl;
    return signed ? { redirect: `${config.supabaseUrl}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}` } : null;
  }
  const localName = stored.startsWith('local:') ? stored.slice('local:'.length) : stored.replace(/^\/uploads\/(payment-proofs\/)?/, '');
  if (/^https?:\/\//.test(stored)) return { redirect: stored };
  const file = path.join(localDir, path.basename(localName));
  return fs.existsSync(file) ? { file } : null;
}
