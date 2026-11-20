import { randomUUID } from 'node:crypto';
import { getDb } from '@database/connection';
import { slugify } from '@shared/utils';
import { licenseService } from './services/licenseService.js';
import { otpService } from './services/otpService.js';
/**
 * The built-in DonasiX3 demo license. The desktop app embeds the same license (signed with the DEV
 * key) so the demo code also works offline; this row makes it visible/valid on leonxlab.app too.
 */
export const DEMO_LICENSE = {
    compactCode: 'LEON-XLAB-DX3E-DEMO',
    licenseId: 'LIC-DEMO-DF9C94F2',
    referenceCode: 'DEMO-FD7B3CD0C35247A7',
    title: 'PENGGALANGAN DANA PEMBANGUNAN',
    organizer: 'LEONXLAB',
    year: 2026,
    licenseType: 'Lifetime Demo',
    issuedAt: '2026-09-09T09:40:56.675Z',
    operatingDate: '2026-01-01',
    maxActivations: 99,
};
export async function seedDefaultData() {
    const db = getDb();
    // LeonXLab Suite was retired; admin-created products are left alone.
    await db.run("UPDATE products SET status = 'archived' WHERE slug = 'leonxlab-suite'");
    await db.run('DELETE FROM users WHERE email = ?', ['admin@leonxlab.app']);
    const catalog = [
        {
            slug: 'donasix3',
            name: 'Fabiola',
            description: 'Professional event donation management and live display system.',
            category: 'Event Software',
            platform: 'Windows',
            version: '2.0.0',
            price: 500000,
            features: [
                'Donation Input',
                'Donation Queue',
                'Popup Display',
                'Running Text',
                'Donation List',
                'Target Tracking',
                'Scenes / Presets',
                'Analytics',
                'Sessions',
                'Google Sheets realtime',
                'Public WebSocket Overlay',
                'Multi-event isolation',
                'Encrypted realtime input',
                'License protection',
            ],
            license: { name: 'Event License', durationDays: 365, maxActivations: 3 },
        },
        {
            slug: 'license-manager',
            name: 'License Manager',
            description: 'API lisensi siap pakai untuk aplikasi Anda: buat kode lisensi, aktivasi per perangkat, validasi online, dan tanda tangan Ed25519 untuk verifikasi offline.',
            category: 'Utilities',
            platform: 'API',
            version: '1.0.0',
            price: 100000,
            features: ['REST API + dokumentasi lengkap', 'Kode lisensi 5×4 karakter', 'Aktivasi & batas perangkat', 'Validasi online realtime', 'Tanda tangan Ed25519 (verifikasi offline)', 'Cabut / perpanjang lisensi kapan saja'],
            license: { name: 'Monthly Subscription', durationDays: 30, maxActivations: 1 },
        },
        {
            slug: 'releasehub',
            name: 'ReleaseHub',
            description: 'Distribusi update dan installer untuk aplikasi desktop Anda. Unggah satu silent installer per versi, tulis catatan perubahan dalam JSON, lalu aplikasi Anda cukup memanggil satu endpoint untuk mengecek dan mengunduh versi terbaru. Webhook bertanda tangan dikirim setiap kali versi baru dipublikasikan.',
            category: 'SaaS',
            platform: 'API',
            version: '1.0.0',
            price: 100000,
            features: ['1 langganan = 1 project', 'Versi semver + channel (stable, beta)', 'Satu silent installer per versi', 'Catatan perubahan JSON per versi', 'Endpoint update check publik', 'Webhook HMAC saat versi dipublikasikan', 'Checksum SHA-256 & ukuran file', 'Konsol web + REST API'],
            license: { name: 'Monthly Subscription', durationDays: 30, maxActivations: 1 },
        },
    ];
    const now = new Date().toISOString();
    await db.run("UPDATE products SET name = 'Fabiola', updatedAt = ? WHERE slug = 'donasix3' AND name = 'DonasiX3'", [now]);
    for (const item of catalog) {
        const existing = await db.get('SELECT id FROM products WHERE slug = ?', [item.slug]);
        // Once a product exists, every field belongs to the admin dashboard; the seed only creates.
        if (existing)
            continue;
        const productId = randomUUID();
        await db.run(`INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, icon, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'IDR', 'published', ?, '[]', ?, ?, ?)`, [productId, item.slug, item.name, item.description, item.category, item.platform, item.version, item.price, JSON.stringify(item.features), `/products/${item.slug}.png`, now, now]);
        await db.run(`INSERT INTO license_types (id, productId, name, slug, durationDays, price, currency, maxActivations, features, environment, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, 'IDR', ?, ?, 'production', ?)`, [randomUUID(), productId, item.license.name, slugify(item.license.name), item.license.durationDays, item.price, item.license.maxActivations, JSON.stringify(item.features), now]);
    }
    await seedOtpCatalog();
    await seedDemoLicense();
}
/**
 * The LxOTP price catalog has to exist before anyone can buy, so it is seeded at boot rather than
 * on first admin visit — otherwise a fresh deploy serves an empty /api/otp/services.
 */
async function seedOtpCatalog() {
    try {
        await otpService.ensureCatalog();
    }
    catch (error) {
        console.warn('[seed] OTP catalog not seeded:', error instanceof Error ? error.message : error);
    }
}
async function seedDemoLicense() {
    const db = getDb();
    const product = await db.get("SELECT id FROM products WHERE slug = 'donasix3'");
    if (!product)
        return;
    const existing = await db.get('SELECT id, compactCode FROM licenses WHERE licenseId = ?', [DEMO_LICENSE.licenseId]);
    try {
        if (existing) {
            if (existing.compactCode !== DEMO_LICENSE.compactCode) {
                await db.run('UPDATE licenses SET compactCode = ? WHERE id = ?', [DEMO_LICENSE.compactCode, existing.id]);
            }
            await licenseService.update(existing.id, { title: DEMO_LICENSE.title, organizer: DEMO_LICENSE.organizer, status: 'active' });
            return;
        }
        await licenseService.createLicense({
            ...DEMO_LICENSE,
            productId: product.id,
            environment: 'development',
            expiresAt: null,
            features: ['*'],
        });
    }
    catch (error) {
        // Typically: LICENSE_DEV_PRIVATE_KEY missing. The desktop app still has its embedded copy.
        console.warn('[seed] demo license not seeded:', error instanceof Error ? error.message : error);
    }
}
