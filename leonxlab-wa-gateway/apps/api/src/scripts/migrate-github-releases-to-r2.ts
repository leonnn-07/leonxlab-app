import { createHash } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { getDb } from '@database/connection';
import { config } from '../config.js';
import { r2Delete, r2Put } from '../services/r2Service.js';
import fs from 'node:fs';
import path from 'node:path';

type Asset = { id: number; name: string; size: number; digest?: string | null };
type Release = { assets?: Asset[] };
type MigrationRow = {
  id: string;
  product: string;
  version: string | null;
  fileName: string | null;
  fileSize: number | null;
  sourceUrl: string;
  kind: 'app' | 'releasehub';
  source: 'github' | 'private-storage' | 'public-storage';
  assetName?: string;
};

function argumentsMap(argv: string[]) {
  const parsed = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i];
    if (!value.startsWith('--')) throw new Error(`Unexpected argument: ${value}`);
    if (value === '--dry-run') parsed.set(value, true);
    else {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) throw new Error(`Missing value for ${value}`);
      parsed.set(value, next);
      i += 1;
    }
  }
  return parsed;
}

function segment(value: string) {
  const cleaned = value.replace(/[^\w.-]+/g, '_').replace(/^\.+/, '').slice(0, 120);
  if (!cleaned || cleaned === '.' || cleaned === '..') throw new Error('Invalid R2 key segment');
  return cleaned;
}

function matchAsset(url: string, repo: string, tag: string) {
  const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/releases\/download\/([^/?#]+)\/([^/?#]+)$/.exec(url);
  if (!match || `${match[1]}/${match[2]}`.toLowerCase() !== repo.toLowerCase()) return null;
  let releaseTag: string;
  let fileName: string;
  try {
    releaseTag = decodeURIComponent(match[3]);
    fileName = decodeURIComponent(match[4]);
  } catch {
    throw new Error(`Malformed GitHub Release URL in database: ${url}`);
  }
  return releaseTag === tag ? fileName : null;
}

async function githubHeaders(accept: string) {
  const headers: Record<string, string> = { Accept: accept, 'User-Agent': 'LeonXLab-R2-Migrator', 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return headers;
}

async function loadRelease(repo: string, tag: string) {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`, {
    headers: await githubHeaders('application/vnd.github+json'),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`GitHub Release lookup failed (HTTP ${response.status}) for ${repo}@${tag}`);
  return await response.json() as Release;
}

async function copyAsset(repo: string, asset: Asset, key: string) {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/assets/${asset.id}`, {
    headers: await githubHeaders('application/octet-stream'),
    redirect: 'follow',
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || !response.body) throw new Error(`GitHub asset download failed (HTTP ${response.status}): ${asset.name}`);

  return copyStream(
    key,
    Readable.fromWeb(response.body as import('node:stream/web').ReadableStream),
    asset.digest,
    asset.size,
  );
}

async function copyStream(key: string, source: Readable, expectedDigest?: string | null, size?: number) {
  const digest = createHash('sha256');
  const hashingStream = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      digest.update(chunk);
      callback(null, chunk);
    },
  });
  await r2Put(key, source.pipe(hashingStream), size);
  const checksum = digest.digest('hex');
  const expected = expectedDigest && /^sha256:[a-f0-9]{64}$/i.test(expectedDigest) ? expectedDigest.slice(7).toLowerCase() : null;
  if (expected && checksum !== expected) {
    await r2Delete(key);
    throw new Error(`SHA-256 mismatch; removed uploaded object ${key}`);
  }
  return checksum;
}

async function copyLegacyAppFile(sourceRef: string, key: string, fileSize: number | null) {
  if (config.supabaseUrl && config.supabaseServiceRoleKey) {
    const response = await fetch(`${config.supabaseUrl}/storage/v1/object/authenticated/app-files/${sourceRef}`, {
      headers: { apikey: config.supabaseServiceRoleKey, Authorization: `Bearer ${config.supabaseServiceRoleKey}` },
      signal: AbortSignal.timeout(120_000),
    });
    if (response.ok && response.body) {
      return copyStream(key, Readable.fromWeb(response.body as import('node:stream/web').ReadableStream), null,
        Number(response.headers.get('content-length') || 0) || fileSize || undefined);
    }
    if (response.status !== 404) throw new Error(`Supabase private file download failed (HTTP ${response.status}): ${sourceRef}`);
  }
  const localRoot = path.resolve(process.env.LOCAL_PRIVATE_DIR || path.join(process.cwd(), 'data', 'private'), 'app-files');
  const localPath = path.resolve(localRoot, sourceRef);
  if (!localPath.startsWith(localRoot + path.sep)) throw new Error('Invalid local private file path');
  const stat = await fs.promises.stat(localPath);
  return copyStream(key, fs.createReadStream(localPath), null, stat.size);
}

async function copyLegacyReleaseFile(sourcePath: string, key: string, fileSize: number | null) {
  const localRoot = path.resolve(process.env.LOCAL_PUBLIC_DIR || path.join(process.cwd(), 'data', 'public'), 'releases');
  const localPath = path.resolve(localRoot, sourcePath);
  if (localPath.startsWith(localRoot + path.sep) && fs.existsSync(localPath)) {
    const stat = await fs.promises.stat(localPath);
    return copyStream(key, fs.createReadStream(localPath), null, stat.size);
  }
  if (!config.supabaseUrl) throw new Error('SUPABASE_URL is required to migrate existing public ReleaseHub files');
  const response = await fetch(`${config.supabaseUrl}/storage/v1/object/public/releases/${sourcePath}`, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok || !response.body) throw new Error(`Supabase public release download failed (HTTP ${response.status}): ${sourcePath}`);
  return copyStream(key, Readable.fromWeb(response.body as import('node:stream/web').ReadableStream), null,
    Number(response.headers.get('content-length') || 0) || fileSize || undefined);
}

async function main() {
  const args = argumentsMap(process.argv.slice(2));
  const repo = String(args.get('--repo') || '');
  const tag = String(args.get('--tag') || '');
  const product = String(args.get('--product') || '');
  const version = String(args.get('--version') || '');
  const dryRun = args.has('--dry-run');
  if (Boolean(repo) !== Boolean(tag) || (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo))) {
    throw new Error('Use --repo owner/repo and --tag v1.2.3 together; both are optional when migrating existing storage files.');
  }
  if (!dryRun && (!process.env.R2_ACCOUNT_ID || !process.env.R2_BUCKET || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY)) {
    throw new Error('R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY are required');
  }

  const [apps, releases] = await Promise.all([
    getDb().all<{
      productId: string; slug: string; version: string | null; fileName: string | null; fileSize: number | null;
      sourceRef: string; sourceType: string;
    }>(
      `SELECT d.productId, p.slug, d.version, d.fileName, d.fileSize, d.sourceRef, d.sourceType
       FROM product_downloads d JOIN products p ON p.id = d.productId
       WHERE d.sourceType IN ('storage', 'url')`,
    ),
    getDb().all<{
      id: string; projectId: string; version: string; fileName: string | null; fileSize: number | null;
      fileUrl: string | null; filePath: string | null;
    }>(
      `SELECT id, projectId, version, fileName, fileSize, fileUrl, filePath
       FROM rh_versions
       WHERE fileUrl LIKE 'https://github.com/%'
          OR fileUrl LIKE '%/storage/v1/object/public/releases/%'
          OR fileUrl LIKE '/api/media/releases/%'`,
    ),
  ]);
  const candidates: MigrationRow[] = [
    ...apps.filter((row) => row.sourceType === 'url' || !row.sourceRef.startsWith(`${row.slug}/`)).map((row) => ({
      id: row.productId, product: row.slug, version: row.version, fileName: row.fileName, fileSize: row.fileSize,
      sourceUrl: row.sourceRef, kind: 'app' as const, source: row.sourceType === 'storage' ? 'private-storage' as const : 'github' as const,
    })),
    ...releases.map((row) => ({
      id: row.id, product: row.projectId, version: row.version, fileName: row.fileName, fileSize: row.fileSize,
      sourceUrl: row.filePath || row.fileUrl || '', kind: 'releasehub' as const,
      source: row.fileUrl?.startsWith('https://github.com/') ? 'github' as const : 'public-storage' as const,
    })),
  ];
  const rows = candidates.flatMap((row): MigrationRow[] => {
    if ((product && row.product !== product) || (version && row.version !== version)) return [];
    if (row.source !== 'github') return [row];
    if (!repo || !tag) return [];
    const assetName = matchAsset(row.sourceUrl, repo, tag);
    return assetName ? [{ ...row, assetName }] : [];
  });

  if (!rows.length) {
    console.log(`No matching database references found${repo ? ` for ${repo}@${tag}` : ''}${product ? ` (${product})` : ''}.`);
    return;
  }
  if (!dryRun && (rows.some((row) => row.source !== 'github') || repo)) {
    if (!process.env.R2_ACCOUNT_ID || !process.env.R2_BUCKET || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
      throw new Error('R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY are required');
    }
  }
  const githubRows = rows.filter((row) => row.source === 'github');
  const release = dryRun || !githubRows.length ? null : await loadRelease(repo, tag);
  console.log(`${dryRun ? 'Would migrate' : 'Migrating'} ${rows.length} reference(s)${repo ? `, including GitHub ${repo}@${tag}` : ''}:`);
  for (const row of rows) {
    const fileName = segment(row.fileName || row.assetName || path.basename(row.sourceUrl));
    const objectKey = `${segment(row.product)}/${segment(row.version || tag || 'unversioned')}/${fileName}`;
    if (dryRun) {
      console.log(`${row.kind} (${row.source}): ${row.sourceUrl} -> ${objectKey}`);
      continue;
    }
    let checksum: string;
    let size: number | null = row.fileSize;
    if (row.source === 'github') {
      const asset = release?.assets?.find((item) => item.name === row.assetName);
      if (!asset) throw new Error(`Asset ${row.assetName} is missing from ${repo}@${tag}`);
      checksum = await copyAsset(repo, asset, objectKey);
      size = asset.size || size;
    } else if (row.source === 'private-storage') {
      checksum = await copyLegacyAppFile(row.sourceUrl, objectKey, row.fileSize);
    } else {
      checksum = await copyLegacyReleaseFile(row.sourceUrl, objectKey, row.fileSize);
    }
    if (row.kind === 'app') {
      await getDb().run(
        `UPDATE product_downloads SET sourceType = 'storage', sourceRef = ?, fileName = ?, fileSize = ?, sha256 = ?, updatedAt = ? WHERE productId = ?`,
        [objectKey, fileName, size, checksum, new Date().toISOString(), row.id],
      );
    } else {
      const downloadUrl = `${config.appUrl}/api/rh/v1/projects/${encodeURIComponent(row.product)}/versions/${encodeURIComponent(row.version!)}/download`;
      await getDb().run(
        'UPDATE rh_versions SET filePath = ?, fileUrl = ?, fileName = ?, fileSize = ?, sha256 = ?, updatedAt = ? WHERE id = ?',
        [objectKey, downloadUrl, fileName, size, checksum, new Date().toISOString(), row.id],
      );
    }
    console.log(`${row.kind} (${row.source}): ${row.sourceUrl} -> ${objectKey}`);
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
