import { randomUUID } from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import sharp from 'sharp';

const MAX_VIDEO_BYTES = 15 * 1024 * 1024;
const CACHE_CONTROL = 'public, max-age=2592000';
const MEDIA_TYPES = {
  image: { extension: 'jpg', contentType: 'image/jpeg' },
  audio: { extension: 'ogg', contentType: 'audio/ogg' },
  video: { extension: 'mp4', contentType: 'video/mp4' },
};

function declaredMediaSize(message, mediaType) {
  const value = message?.message?.[`${mediaType}Message`]?.fileLength;
  if (typeof value === 'number' || typeof value === 'string') return Number(value);
  if (typeof value === 'bigint') return Number(value);
  if (typeof value?.toNumber === 'function') return value.toNumber();
  return null;
}

function publicObjectUrl(baseUrl, key) {
  if (!baseUrl) throw new Error('R2_PUBLIC_URL is required');
  const base = baseUrl.trim().replace(/\/+$/, '');
  if (!base) throw new Error('R2_PUBLIC_URL is required');
  return `${base}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

export function createIncomingMediaToR2({
  downloadMediaMessage,
  sharpFactory = sharp,
  s3Client,
  env = process.env,
  now = () => new Date(),
  createId = randomUUID,
  reuploadRequest = undefined,
} = {}) {
  if (typeof downloadMediaMessage !== 'function') throw new TypeError('downloadMediaMessage is required');

  let client = s3Client;
  function getClient() {
    if (!env.R2_ACCOUNT_ID || !env.R2_BUCKET || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
      throw new Error('R2 configuration is incomplete');
    }
    if (!client) {
      client = new S3Client({
        region: 'auto',
        endpoint: env.R2_ENDPOINT || `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
      });
    }
    return client;
  }

  return async function uploadIncomingMedia(message, mediaType) {
    const media = MEDIA_TYPES[mediaType];
    if (!media) throw new TypeError(`Unsupported WhatsApp media type: ${mediaType}`);

    if (mediaType === 'video' && declaredMediaSize(message, mediaType) > MAX_VIDEO_BYTES) {
      return { status: 'skipped', reason: 'video_too_large' };
    }

    const downloaded = reuploadRequest
      ? await downloadMediaMessage(message, 'buffer', {}, { reuploadRequest })
      : await downloadMediaMessage(message, 'buffer', {});
    if (!Buffer.isBuffer(downloaded) && !(downloaded instanceof Uint8Array)) {
      throw new TypeError('Baileys media download did not return a buffer');
    }
    const original = Buffer.from(downloaded);
    if (mediaType === 'video' && original.length > MAX_VIDEO_BYTES) {
      return { status: 'skipped', reason: 'video_too_large' };
    }

    const body = mediaType === 'image'
      ? await sharpFactory(original)
        .resize({ width: 1080, withoutEnlargement: true })
        .jpeg({ quality: 75 })
        .toBuffer()
      : original;
    const key = `wa-media/${now().toISOString().slice(0, 7)}/${createId()}.${media.extension}`;
    const url = publicObjectUrl(env.R2_PUBLIC_URL, key);

    await getClient().send(new PutObjectCommand({
      Bucket: env.R2_BUCKET,
      Key: key,
      Body: body,
      ContentLength: body.length,
      ContentType: media.contentType,
      CacheControl: CACHE_CONTROL,
    }));

    return { status: 'uploaded', key, url, contentType: media.contentType, size: body.length, buffer: body };
  };
}

export { CACHE_CONTROL, MAX_VIDEO_BYTES };
