import express, { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { asyncRoute } from '../middleware/auth.js';
import { getDb } from '@database/connection';
import { appDownloadService, DownloadError } from '../services/appDownloadService.js';
import { MAX_DIRECT_UPLOAD_BYTES, RhError, SEMVER, isPublicHttpsUrl, rhService } from '../services/rhService.js';
import { clientIp } from '../utils/clientIp.js';
/** Public ReleaseHub API v1 — documented at /docs/releasehub. */
export const releaseHubRoutes = Router();
const publicLimiter = rateLimit({ windowMs: 60 * 1000, max: 240, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited' } });
const releaseDownloadLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited' } });
const managementLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited' } });
function fail(res, error) {
    if (error instanceof RhError)
        return res.status(error.status).json({ ok: false, error: error.code, message: error.message });
    throw error;
}
const ProjectId = z.string().regex(/^rh_[0-9a-f]{12}$/);
const Version = z.string().max(40).regex(SEMVER, 'Versi harus semver, contoh 1.4.0 atau 2.0.0-beta.1');
const Channel = z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9-]{0,19}$/).default('stable');
const Notes = z.array(z.object({ type: z.enum(['added', 'changed', 'fixed', 'removed', 'security']).default('changed'), text: z.string().trim().min(1).max(500) })).max(100);
/** Webhooks must be public https endpoints (no loopback/private targets). */
const WebhookUrl = z.string().url().max(500).refine(isPublicHttpsUrl, 'Webhook harus URL https publik dengan nama domain');
// ── public (inside the customer's app, no secret) ───────────────────────────
releaseHubRoutes.get('/v1/projects/:projectId/latest', publicLimiter, asyncRoute(async (req, res) => {
    const projectId = ProjectId.safeParse(req.params.projectId);
    const channel = Channel.safeParse(req.query.channel ?? undefined);
    if (!projectId.success || !channel.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: 'projectId atau channel tidak valid' });
    try {
        res.setHeader('Cache-Control', 'public, max-age=30');
        return res.json({ ok: true, ...(await rhService.latest(projectId.data, { channel: channel.data, current: typeof req.query.current === 'string' ? req.query.current : undefined })) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.get('/v1/projects/:projectId/versions', publicLimiter, asyncRoute(async (req, res) => {
    const projectId = ProjectId.safeParse(req.params.projectId);
    const channel = typeof req.query.channel === 'string' ? Channel.safeParse(req.query.channel) : null;
    if (!projectId.success || (channel && !channel.success))
        return res.status(400).json({ ok: false, error: 'invalid_request' });
    const project = await rhService.byProjectId(projectId.data);
    if (!project)
        return res.status(404).json({ ok: false, error: 'project_not_found' });
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    return res.json({ ok: true, versions: await rhService.listVersions(project.projectId, { channel: channel?.success ? channel.data : undefined, limit }) });
}));
releaseHubRoutes.get('/v1/projects/:projectId/versions/:version', publicLimiter, asyncRoute(async (req, res) => {
    const projectId = ProjectId.safeParse(req.params.projectId);
    if (!projectId.success)
        return res.status(400).json({ ok: false, error: 'invalid_request' });
    const row = await rhService.getVersion(projectId.data, String(req.params.version));
    if (!row || row.status !== 'published')
        return res.status(404).json({ ok: false, error: 'version_not_found' });
    const [version] = (await rhService.listVersions(projectId.data, { limit: 100 })).filter((v) => v.version === row.version);
    return res.json({ ok: true, version });
}));
releaseHubRoutes.get('/v1/projects/:projectId/versions/:version/download', releaseDownloadLimiter, asyncRoute(async (req, res) => {
    const projectId = ProjectId.safeParse(req.params.projectId);
    if (!projectId.success)
        return res.status(400).json({ ok: false, error: 'invalid_request' });
    try {
        const project = await rhService.requireActiveProject(projectId.data);
        const version = await rhService.getVersion(project.projectId, String(req.params.version));
        if (!version || version.status !== 'published')
            return res.status(404).json({ ok: false, error: 'version_not_found' });
        if (!version.filePath || !version.fileName)
            return res.status(409).json({ ok: false, error: 'migration_required', message: 'File versi ini belum dipindahkan ke R2.' });
        const product = await getDb().get("SELECT id FROM products WHERE slug = 'releasehub'");
        if (!product)
            throw new RhError('Produk ReleaseHub tidak tersedia', 503, 'product_unavailable');
        const user = project.waNumber
            ? await getDb().get('SELECT id FROM users WHERE phone = ?', [project.waNumber])
            : null;
        const ticket = await appDownloadService.issueReleaseHubTicket({
            productId: product.id,
            projectId: project.projectId,
            orderId: project.lastOrderId,
            userId: user?.id || null,
            phone: project.waNumber || '',
            ip: clientIp(req),
            objectKey: version.filePath,
            fileName: version.fileName,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        return res.redirect(302, ticket.url);
    }
    catch (error) {
        if (error instanceof DownloadError)
            return res.status(error.status).json({ ok: false, error: error.code, message: error.message });
        return fail(res, error);
    }
}));
// ── management (server-side / console, Authorization: Bearer rhk_live_...) ──
releaseHubRoutes.use('/v1/project', managementLimiter);
releaseHubRoutes.get('/v1/project', asyncRoute(async (req, res) => {
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, project: rhService.projectView(project), versions: await rhService.listVersions(project.projectId, { includeDrafts: true }), deliveries: await rhService.deliveries(project) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.patch('/v1/project', asyncRoute(async (req, res) => {
    const parsed = z.object({ name: z.string().trim().min(2).max(80).optional(), webhookUrl: WebhookUrl.nullable().optional() }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, project: await rhService.updateProject(project, parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.post('/v1/project/rotate', asyncRoute(async (req, res) => {
    const what = req.body?.what === 'webhookSecret' ? 'webhookSecret' : 'apiKey';
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, [what]: await rhService.rotate(project, what) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.post('/v1/project/webhook/test', asyncRoute(async (req, res) => {
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        const result = await rhService.fireWebhook(project, { version: '0.0.0-test', channel: 'stable', status: 'published', mandatory: false, notes: [{ type: 'changed', text: 'Webhook test' }], publishedAt: new Date().toISOString(), file: null, createdAt: new Date().toISOString() }, true);
        return res.json({ ok: true, ...result });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.post('/v1/project/versions', asyncRoute(async (req, res) => {
    const parsed = z.object({
        version: Version,
        channel: Channel,
        notes: Notes.default([]),
        mandatory: z.boolean().default(false),
        silentArgs: z.string().max(200).optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        return res.status(201).json({ ok: true, version: await rhService.createVersion(project, parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.patch('/v1/project/versions/:version', asyncRoute(async (req, res) => {
    const parsed = z.object({ notes: Notes.optional(), mandatory: z.boolean().optional(), silentArgs: z.string().max(200).optional(), channel: Channel.optional() }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService.updateVersion(project, String(req.params.version), parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.post('/v1/project/versions/:version/upload-url', asyncRoute(async (req, res) => {
    const fileName = z.string().min(3).max(160).safeParse(req.body?.fileName);
    if (!fileName.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: 'fileName wajib diisi' });
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        const prepared = await rhService.prepareUpload(project, String(req.params.version), fileName.data);
        return res.json({
            ok: true,
            fileName: prepared.fileName,
            maxBytes: prepared.maxBytes,
            // Private-storage signed upload: PUT the raw bytes to uploadUrl, then call /complete.
            upload: prepared.uploadUrl
                ? { method: 'PUT', url: prepared.uploadUrl, headers: { 'Content-Type': 'application/octet-stream' } }
                : { method: 'PUT', url: `/api/rh/v1/project/versions/${encodeURIComponent(String(req.params.version))}/file?fileName=${encodeURIComponent(prepared.fileName)}`, headers: { Authorization: 'Bearer <api key>' } },
        });
    }
    catch (error) {
        return fail(res, error);
    }
}));
// Direct upload (development without Supabase, or files ≤ 95 MB).
releaseHubRoutes.put('/v1/project/versions/:version/file', express.raw({ type: () => true, limit: MAX_DIRECT_UPLOAD_BYTES }), asyncRoute(async (req, res) => {
    const fileName = typeof req.query.fileName === 'string' ? req.query.fileName : '';
    if (!Buffer.isBuffer(req.body) || !req.body.length)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: 'Body file kosong' });
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService.uploadDirect(project, String(req.params.version), fileName, req.body) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
// Import a GitHub Release asset into private storage; public external URLs are not accepted.
releaseHubRoutes.post('/v1/project/versions/:version/file-url', asyncRoute(async (req, res) => {
    const parsed = z.object({
        url: z.string().url().max(800),
        sha256: z.string().max(64).optional(),
        fileName: z.string().min(3).max(160).optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: 'url wajib diisi (https)' });
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService.linkExternalFile(project, String(req.params.version), parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.post('/v1/project/versions/:version/complete', asyncRoute(async (req, res) => {
    const sha256 = typeof req.body?.sha256 === 'string' ? req.body.sha256 : undefined;
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService.finalizeFile(project, String(req.params.version), sha256) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.post('/v1/project/versions/:version/publish', asyncRoute(async (req, res) => {
    const parsed = z.object({
        notes: Notes.optional(),
        mandatory: z.boolean().optional(),
        silentArgs: z.string().max(200).optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService.publish(project, String(req.params.version), parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.post('/v1/project/versions/:version/unpublish', asyncRoute(async (req, res) => {
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService.unpublish(project, String(req.params.version)) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
releaseHubRoutes.delete('/v1/project/versions/:version', asyncRoute(async (req, res) => {
    try {
        const project = await rhService.authenticate(req.headers.authorization);
        await rhService.deleteVersion(project, String(req.params.version));
        return res.json({ ok: true });
    }
    catch (error) {
        return fail(res, error);
    }
}));
