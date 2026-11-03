"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getStatus = getStatus;
const connection_1 = require("@database/connection");
const config_js_1 = require("../config.js");
const pakasirService_js_1 = require("./pakasirService.js");
const storageService_js_1 = require("./storageService.js");
const CACHE_MS = 15_000;
let cached = null;
const startedAt = Date.now();
async function timed(fn) {
    const start = performance.now();
    const value = await fn();
    return { value, ms: Math.round(performance.now() - start) };
}
async function probe(id, name, description, fn) {
    try {
        const { value, ms } = await timed(fn);
        return { id, name, description, latencyMs: value.latencyMs === undefined ? ms : value.latencyMs, state: value.state, detail: value.detail };
    }
    catch (error) {
        const timeout = error instanceof Error && error.name === 'TimeoutError';
        return { id, name, description, state: 'down', latencyMs: null, detail: timeout ? 'Tidak merespons (timeout)' : 'Tidak dapat dihubungi' };
    }
}
async function botStatus() {
    const response = await fetch(`${config_js_1.config.botBaseUrl}/bot/status`, { signal: AbortSignal.timeout(4000) });
    if (!response.ok)
        throw new Error(`HTTP ${response.status}`);
    return response.json();
}
async function collect() {
    const bot = botStatus().catch(() => null);
    const components = await Promise.all([
        probe('store', 'Toko web', 'Halaman leonxlab.app dan katalog produk', async () => {
            await (0, connection_1.getDb)().get("SELECT COUNT(*) AS n FROM products WHERE status = 'published'");
            return { state: 'operational', detail: 'Normal' };
        }),
        probe('api', 'API publik', 'License Manager API dan ReleaseHub API', async () => ({ state: 'operational', detail: 'Menerima permintaan', latencyMs: 0 })),
        probe('database', 'Database', 'Penyimpanan order, lisensi dan project', async () => {
            const { ms } = await timed(() => (0, connection_1.getDb)().get('SELECT 1 AS ok'));
            return { state: ms > 1500 ? 'degraded' : 'operational', detail: ms > 1500 ? 'Lambat' : 'Normal', latencyMs: ms };
        }),
        probe('otp', 'Layanan OTP', 'Kode login dikirim lewat WhatsApp', async () => {
            const status = await bot;
            if (!status)
                return { state: 'down', detail: 'Bot WhatsApp tidak merespons' };
            return status.ready ? { state: 'operational', detail: 'Normal' } : { state: 'down', detail: status.pairing ? 'Menunggu pemindaian QR' : 'WhatsApp terputus, mencoba menyambung' };
        }),
        probe('support', 'Customer service', 'WhatsApp CS dan notifikasi pembayaran', async () => {
            const status = await bot;
            if (!status)
                return { state: 'degraded', detail: 'Notifikasi otomatis tertunda; CS tetap dapat dihubungi' };
            return status.ready ? { state: 'operational', detail: 'Normal' } : { state: 'degraded', detail: 'Notifikasi otomatis tertunda' };
        }),
        probe('payments', 'Pembayaran', 'QRIS lewat Pakasir, GoPay sebagai cadangan', async () => {
            if (!(0, pakasirService_js_1.isPakasirConfigured)())
                return { state: 'degraded', detail: 'Hanya pembayaran cadangan (GoPay)' };
            const response = await fetch('https://app.pakasir.com', { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(4000) });
            return response.status < 500 ? { state: 'operational', detail: 'Normal' } : { state: 'degraded', detail: 'Gateway utama bermasalah, cadangan GoPay aktif' };
        }),
        probe('storage', 'Penyimpanan file', 'Installer ReleaseHub, ikon dan screenshot', async () => {
            if (!(0, storageService_js_1.isSupabaseStorageConfigured)())
                return { state: 'unconfigured', detail: 'Penyimpanan lokal (development)' };
            const response = await fetch(`${config_js_1.config.supabaseUrl}/storage/v1/bucket`, {
                headers: { apikey: config_js_1.config.supabaseServiceRoleKey, Authorization: `Bearer ${config_js_1.config.supabaseServiceRoleKey}` },
                signal: AbortSignal.timeout(4000),
            });
            return response.ok ? { state: 'operational', detail: 'Normal' } : { state: 'degraded', detail: `HTTP ${response.status}` };
        }),
        probe('realtime', 'Realtime DonasiX3', 'Sinkronisasi Input App ↔ Output (Firebase)', async () => {
            if (!config_js_1.config.firebaseDatabaseUrl)
                return { state: 'unconfigured', detail: 'Belum dikonfigurasi' };
            const response = await fetch(`${config_js_1.config.firebaseDatabaseUrl.replace(/\/$/, '')}/.json?shallow=true`, { signal: AbortSignal.timeout(4000) });
            // 401 = rules deny anonymous root reads, which proves the database is up.
            return response.status === 200 || response.status === 401 ? { state: 'operational', detail: 'Normal' } : { state: 'degraded', detail: `HTTP ${response.status}` };
        }),
    ]);
    const counted = components.filter((c) => c.state !== 'unconfigured');
    const state = counted.some((c) => c.state === 'down') ? 'down' : counted.some((c) => c.state === 'degraded') ? 'degraded' : 'operational';
    return { state, checkedAt: new Date().toISOString(), uptimeSeconds: Math.round((Date.now() - startedAt) / 1000), components };
}
let refreshing = null;
function refresh() {
    refreshing ??= collect().then((value) => {
        cached = { at: Date.now(), value: Promise.resolve(value) };
        return value;
    }).finally(() => { refreshing = null; });
    return refreshing;
}
/** Stale-while-revalidate: visitors get the last report immediately while a fresh one is collected. */
function getStatus() {
    if (!cached)
        return refresh();
    if (Date.now() - cached.at > CACHE_MS)
        void refresh();
    return cached.value;
}
