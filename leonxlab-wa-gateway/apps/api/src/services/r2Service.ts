import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Readable } from 'node:stream';

let client: S3Client | null = null;

export function isR2Configured() {
  return Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_BUCKET && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY);
}

function bucketName() {
  const bucket = process.env.R2_BUCKET;
  if (!bucket) throw new Error('R2_BUCKET is required');
  return bucket;
}

function getClient() {
  if (!isR2Configured()) throw new Error('R2 configuration is incomplete');
  if (!client) {
    const accountId = process.env.R2_ACCOUNT_ID!;
    client = new S3Client({
      region: 'auto',
      endpoint: process.env.R2_ENDPOINT || `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! },
    });
  }
  return client;
}

export async function r2UploadUrl(key: string) {
  return getSignedUrl(getClient(), new PutObjectCommand({ Bucket: bucketName(), Key: key }), { expiresIn: 300 });
}

export async function r2Put(key: string, body: Buffer | Readable, contentLength?: number, contentType = 'application/octet-stream') {
  await new Upload({
    client: getClient(),
    params: { Bucket: bucketName(), Key: key, Body: body, ...(contentLength ? { ContentLength: contentLength } : {}), ContentType: contentType },
    leavePartsOnError: false,
  }).done();
}

export async function r2Head(key: string) {
  try {
    const result = await getClient().send(new HeadObjectCommand({ Bucket: bucketName(), Key: key }));
    return Number(result.ContentLength || 0) || null;
  } catch (error) {
    if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}

export async function r2Get(key: string) {
  try {
    const result = await getClient().send(new GetObjectCommand({ Bucket: bucketName(), Key: key }));
    if (!result.Body) return null;
    return { body: result.Body as Readable, size: Number(result.ContentLength || 0) || null };
  } catch (error) {
    if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}

export async function r2Delete(key: string) {
  await getClient().send(new DeleteObjectCommand({ Bucket: bucketName(), Key: key }));
}
