"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.releaseHubRoutes = void 0;
const express_1 = __importStar(require("express"));
const zod_1 = require("zod");
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const auth_js_1 = require("../middleware/auth.js");
const rhService_js_1 = require("../services/rhService.js");
/** Public ReleaseHub API v1 — documented at /docs/releasehub. */
exports.releaseHubRoutes = (0, express_1.Router)();
const publicLimiter = (0, express_rate_limit_1.default)({ windowMs: 60 * 1000, max: 240, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited' } });
const managementLimiter = (0, express_rate_limit_1.default)({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'rate_limited' } });
function fail(res, error) {
    if (error instanceof rhService_js_1.RhError)
        return res.status(error.status).json({ ok: false, error: error.code, message: error.message });
    throw error;
}
const ProjectId = zod_1.z.string().regex(/^rh_[0-9a-f]{12}$/);
const Version = zod_1.z.string().max(40).regex(rhService_js_1.SEMVER, 'Versi harus semver, contoh 1.4.0 atau 2.0.0-beta.1');
const Channel = zod_1.z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9-]{0,19}$/).default('stable');
const Notes = zod_1.z.array(zod_1.z.object({ type: zod_1.z.enum(['added', 'changed', 'fixed', 'removed', 'security']).default('changed'), text: zod_1.z.string().trim().min(1).max(500) })).max(100);
/** Webhooks must be public https endpoints (no loopback/private targets). */
const WebhookUrl = zod_1.z.string().url().max(500).refine(rhService_js_1.isPublicHttpsUrl, 'Webhook harus URL https publik dengan nama domain');
// ── public (inside the customer's app, no secret) ───────────────────────────
exports.releaseHubRoutes.get('/v1/projects/:projectId/latest', publicLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const projectId = ProjectId.safeParse(req.params.projectId);
    const channel = Channel.safeParse(req.query.channel ?? undefined);
    if (!projectId.success || !channel.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: 'projectId atau channel tidak valid' });
    try {
        res.setHeader('Cache-Control', 'public, max-age=30');
        return res.json({ ok: true, ...(await rhService_js_1.rhService.latest(projectId.data, { channel: channel.data, current: typeof req.query.current === 'string' ? req.query.current : undefined })) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.get('/v1/projects/:projectId/versions', publicLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const projectId = ProjectId.safeParse(req.params.projectId);
    const channel = typeof req.query.channel === 'string' ? Channel.safeParse(req.query.channel) : null;
    if (!projectId.success || (channel && !channel.success))
        return res.status(400).json({ ok: false, error: 'invalid_request' });
    const project = await rhService_js_1.rhService.byProjectId(projectId.data);
    if (!project)
        return res.status(404).json({ ok: false, error: 'project_not_found' });
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    return res.json({ ok: true, versions: await rhService_js_1.rhService.listVersions(project.projectId, { channel: channel?.success ? channel.data : undefined, limit }) });
}));
exports.releaseHubRoutes.get('/v1/projects/:projectId/versions/:version', publicLimiter, (0, auth_js_1.asyncRoute)(async (req, res) => {
    const projectId = ProjectId.safeParse(req.params.projectId);
    if (!projectId.success)
        return res.status(400).json({ ok: false, error: 'invalid_request' });
    const row = await rhService_js_1.rhService.getVersion(projectId.data, String(req.params.version));
    if (!row || row.status !== 'published')
        return res.status(404).json({ ok: false, error: 'version_not_found' });
    const [version] = (await rhService_js_1.rhService.listVersions(projectId.data, { limit: 100 })).filter((v) => v.version === row.version);
    return res.json({ ok: true, version });
}));
// ── management (server-side / console, Authorization: Bearer rhk_live_...) ──
exports.releaseHubRoutes.use('/v1/project', managementLimiter);
exports.releaseHubRoutes.get('/v1/project', (0, auth_js_1.asyncRoute)(async (req, res) => {
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, project: rhService_js_1.rhService.projectView(project), versions: await rhService_js_1.rhService.listVersions(project.projectId, { includeDrafts: true }), deliveries: await rhService_js_1.rhService.deliveries(project) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.patch('/v1/project', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({ name: zod_1.z.string().trim().min(2).max(80).optional(), webhookUrl: WebhookUrl.nullable().optional() }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, project: await rhService_js_1.rhService.updateProject(project, parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.post('/v1/project/rotate', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const what = req.body?.what === 'webhookSecret' ? 'webhookSecret' : 'apiKey';
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, [what]: await rhService_js_1.rhService.rotate(project, what) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.post('/v1/project/webhook/test', (0, auth_js_1.asyncRoute)(async (req, res) => {
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        const result = await rhService_js_1.rhService.fireWebhook(project, { version: '0.0.0-test', channel: 'stable', status: 'published', mandatory: false, notes: [{ type: 'changed', text: 'Webhook test' }], publishedAt: new Date().toISOString(), file: null, createdAt: new Date().toISOString() }, true);
        return res.json({ ok: true, ...result });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.post('/v1/project/versions', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        version: Version,
        channel: Channel,
        notes: Notes.default([]),
        mandatory: zod_1.z.boolean().default(false),
        silentArgs: zod_1.z.string().max(200).optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        return res.status(201).json({ ok: true, version: await rhService_js_1.rhService.createVersion(project, parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.patch('/v1/project/versions/:version', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({ notes: Notes.optional(), mandatory: zod_1.z.boolean().optional(), silentArgs: zod_1.z.string().max(200).optional(), channel: Channel.optional() }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: parsed.error.issues[0]?.message });
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService_js_1.rhService.updateVersion(project, String(req.params.version), parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.post('/v1/project/versions/:version/upload-url', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const fileName = zod_1.z.string().min(3).max(160).safeParse(req.body?.fileName);
    if (!fileName.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: 'fileName wajib diisi' });
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        const prepared = await rhService_js_1.rhService.prepareUpload(project, String(req.params.version), fileName.data);
        return res.json({
            ok: true,
            fileName: prepared.fileName,
            maxBytes: prepared.maxBytes,
            // Supabase signed upload: PUT the raw bytes to uploadUrl, then call /complete.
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
exports.releaseHubRoutes.put('/v1/project/versions/:version/file', express_1.default.raw({ type: () => true, limit: rhService_js_1.MAX_DIRECT_UPLOAD_BYTES }), (0, auth_js_1.asyncRoute)(async (req, res) => {
    const fileName = typeof req.query.fileName === 'string' ? req.query.fileName : '';
    if (!Buffer.isBuffer(req.body) || !req.body.length)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: 'Body file kosong' });
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService_js_1.rhService.uploadDirect(project, String(req.params.version), fileName, req.body) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
// Link an installer hosted elsewhere (GitHub Release asset or any public https URL) instead of uploading.
exports.releaseHubRoutes.post('/v1/project/versions/:version/file-url', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const parsed = zod_1.z.object({
        url: zod_1.z.string().url().max(800),
        sha256: zod_1.z.string().max(64).optional(),
        fileName: zod_1.z.string().min(3).max(160).optional(),
    }).safeParse(req.body ?? {});
    if (!parsed.success)
        return res.status(400).json({ ok: false, error: 'invalid_request', message: 'url wajib diisi (https)' });
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService_js_1.rhService.linkExternalFile(project, String(req.params.version), parsed.data) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.post('/v1/project/versions/:version/complete', (0, auth_js_1.asyncRoute)(async (req, res) => {
    const sha256 = typeof req.body?.sha256 === 'string' ? req.body.sha256 : undefined;
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService_js_1.rhService.finalizeFile(project, String(req.params.version), sha256) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.post('/v1/project/versions/:version/publish', (0, auth_js_1.asyncRoute)(async (req, res) => {
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService_js_1.rhService.publish(project, String(req.params.version)) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.post('/v1/project/versions/:version/unpublish', (0, auth_js_1.asyncRoute)(async (req, res) => {
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        return res.json({ ok: true, version: await rhService_js_1.rhService.unpublish(project, String(req.params.version)) });
    }
    catch (error) {
        return fail(res, error);
    }
}));
exports.releaseHubRoutes.delete('/v1/project/versions/:version', (0, auth_js_1.asyncRoute)(async (req, res) => {
    try {
        const project = await rhService_js_1.rhService.authenticate(req.headers.authorization);
        await rhService_js_1.rhService.deleteVersion(project, String(req.params.version));
        return res.json({ ok: true });
    }
    catch (error) {
        return fail(res, error);
    }
}));
