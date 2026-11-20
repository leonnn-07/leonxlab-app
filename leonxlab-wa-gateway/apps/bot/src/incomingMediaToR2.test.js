import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JS module without type declarations
import { CACHE_CONTROL, createIncomingMediaToR2, MAX_VIDEO_BYTES } from './incomingMediaToR2.js';
const env = {
    R2_ACCOUNT_ID: 'account',
    R2_BUCKET: 'private-bucket',
    R2_ACCESS_KEY_ID: 'access-key',
    R2_SECRET_ACCESS_KEY: 'secret-key',
    R2_PUBLIC_URL: 'https://media.example.com/',
};
function fakeSharp(output = Buffer.from('jpeg-data')) {
    const chain = {
        resize: vi.fn(() => chain),
        jpeg: vi.fn(() => chain),
        toBuffer: vi.fn(async () => output),
    };
    return { factory: vi.fn(() => chain), chain };
}
function fakeS3() {
    const send = vi.fn(async (_command) => undefined);
    return { send, s3Client: { send } };
}
function commandAt(s3, index = 0) {
    const command = s3.send.mock.calls[index]?.[0];
    if (!command)
        throw new Error(`Expected upload command ${index}`);
    return command;
}
const fixedDate = () => new Date('2026-11-16T04:50:00.000Z');
describe('incoming WhatsApp media to R2', () => {
    it('downloads images, resizes and JPEG-encodes them, then uploads with public caching', async () => {
        const source = Buffer.from('image-data');
        const output = Buffer.from('jpeg-data');
        const downloadMediaMessage = vi.fn(async () => source);
        const reuploadRequest = vi.fn();
        const sharp = fakeSharp(output);
        const s3 = fakeS3();
        const upload = createIncomingMediaToR2({
            downloadMediaMessage,
            sharpFactory: sharp.factory,
            s3Client: s3.s3Client,
            reuploadRequest,
            env,
            now: fixedDate,
            createId: () => 'image-object',
        });
        const result = await upload({ message: { imageMessage: {} } }, 'image');
        const command = commandAt(s3);
        expect(downloadMediaMessage).toHaveBeenCalledWith({ message: { imageMessage: {} } }, 'buffer', {}, expect.objectContaining({ reuploadRequest }));
        expect(sharp.factory).toHaveBeenCalledWith(source);
        expect(sharp.chain.resize).toHaveBeenCalledWith({ width: 1080, withoutEnlargement: true });
        expect(sharp.chain.jpeg).toHaveBeenCalledWith({ quality: 75 });
        expect(command.input).toMatchObject({
            Bucket: env.R2_BUCKET,
            Key: 'wa-media/2026-11/image-object.jpg',
            Body: output,
            ContentLength: output.length,
            ContentType: 'image/jpeg',
            CacheControl: CACHE_CONTROL,
        });
        expect(result).toMatchObject({
            status: 'uploaded',
            url: 'https://media.example.com/wa-media/2026-11/image-object.jpg',
            contentType: 'image/jpeg',
            size: output.length,
        });
        expect(result.buffer).toBe(output);
        expect(result.buffer).toBe(command.input.Body);
    });
    it('uploads voice-note bytes unchanged as OGG', async () => {
        const original = Buffer.from([0, 1, 2, 255]);
        const downloadMediaMessage = vi.fn(async () => original);
        const sharpFactory = vi.fn();
        const s3 = fakeS3();
        const upload = createIncomingMediaToR2({
            downloadMediaMessage,
            sharpFactory,
            s3Client: s3.s3Client,
            env,
            now: fixedDate,
            createId: () => 'voice-object',
        });
        const result = await upload({ message: { audioMessage: { ptt: true } } }, 'audio');
        expect(commandAt(s3).input).toMatchObject({
            Key: 'wa-media/2026-11/voice-object.ogg',
            Body: original,
            ContentType: 'audio/ogg',
        });
        expect(sharpFactory).not.toHaveBeenCalled();
        expect(result.url).toBe('https://media.example.com/wa-media/2026-11/voice-object.ogg');
    });
    it('uses unique object names within the date-partitioned media prefix', async () => {
        const s3 = fakeS3();
        const upload = createIncomingMediaToR2({
            downloadMediaMessage: async () => Buffer.from('voice'),
            s3Client: s3.s3Client,
            env,
            now: fixedDate,
        });
        await upload({}, 'audio');
        await upload({}, 'audio');
        const keys = s3.send.mock.calls.map(([command]) => String(command.input.Key));
        expect(keys[0]).toMatch(/^wa-media\/2026-11\/[0-9a-f-]{36}\.ogg$/);
        expect(keys[1]).not.toBe(keys[0]);
    });
    it('uploads videos at the size limit unchanged and skips oversized videos', async () => {
        const video = Buffer.from('video-data');
        const downloadMediaMessage = vi.fn(async () => video);
        const s3 = fakeS3();
        const upload = createIncomingMediaToR2({
            downloadMediaMessage,
            s3Client: s3.s3Client,
            env,
            now: fixedDate,
            createId: () => 'video-object',
        });
        const accepted = await upload({ message: { videoMessage: { fileLength: MAX_VIDEO_BYTES } } }, 'video');
        expect(accepted.status).toBe('uploaded');
        expect(commandAt(s3).input).toMatchObject({
            Key: 'wa-media/2026-11/video-object.mp4',
            Body: video,
            ContentType: 'video/mp4',
        });
        const oversizedDownload = vi.fn(async () => Buffer.alloc(MAX_VIDEO_BYTES + 1));
        const oversizedUpload = createIncomingMediaToR2({
            downloadMediaMessage: oversizedDownload,
            s3Client: s3.s3Client,
            env,
        });
        expect(await oversizedUpload({ message: { videoMessage: {} } }, 'video')).toEqual({
            status: 'skipped',
            reason: 'video_too_large',
        });
        expect(s3.send).toHaveBeenCalledTimes(1);
    });
    it('skips declared oversized videos before downloading and rejects missing public URL config', async () => {
        const downloadMediaMessage = vi.fn(async () => Buffer.from('unused'));
        const s3 = fakeS3();
        const upload = createIncomingMediaToR2({ downloadMediaMessage, s3Client: s3.s3Client, env });
        expect(await upload({ message: { videoMessage: { fileLength: String(MAX_VIDEO_BYTES + 1) } } }, 'video'))
            .toEqual({ status: 'skipped', reason: 'video_too_large' });
        expect(downloadMediaMessage).not.toHaveBeenCalled();
        const noPublicDomain = createIncomingMediaToR2({
            downloadMediaMessage,
            s3Client: s3.s3Client,
            env: { ...env, R2_PUBLIC_URL: '' },
        });
        await expect(noPublicDomain({}, 'audio')).rejects.toThrow('R2_PUBLIC_URL is required');
        expect(s3.send).not.toHaveBeenCalled();
    });
});
