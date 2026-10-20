import { randomUUID } from 'node:crypto';
import { getDb } from '@database/connection';
import { slugify } from '@shared/utils';
import { licenseService } from './services/licenseService.js';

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

  await db.run("UPDATE products SET status = 'archived' WHERE slug NOT IN ('donasix3', 'leonxlab-suite', 'license-manager')");
  await db.run('DELETE FROM users WHERE email = ?', ['admin@leonxlab.app']);

  const catalog = [
    {
      slug: 'donasix3',
      name: 'DonasiX3',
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
      slug: 'leonxlab-suite',
      name: 'LeonXLab Suite',
      description: 'Operational dashboard for products, customers, licenses, and payment workflows.',
      category: 'SaaS',
      platform: 'Web',
      version: '1.0.0',
      price: 490000,
      features: ['Customer portal', 'Order tracking', 'Billing dashboard', 'Audit logs', 'Licensing workflow'],
      license: { name: 'Business License', durationDays: 365, maxActivations: 5 },
    },
    {
      slug: 'license-manager',
      name: 'License Manager',
      description: 'Secure licensing, activation controls, and product access management for software teams.',
      category: 'Utilities',
      platform: 'Web',
      version: '1.0.0',
      price: 290000,
      features: ['License generation', 'Activation tracking', 'Environment validation', 'Reference codes'],
      license: { name: 'Utility License', durationDays: 365, maxActivations: 3 },
    },
  ];

  const now = new Date().toISOString();
  for (const item of catalog) {
    const existing = await db.get('SELECT id FROM products WHERE slug = ?', [item.slug]);
    if (existing) {
      // Price and screenshots are owned by the admin dashboard; only descriptive fields are refreshed.
      await db.run("UPDATE products SET name = ?, description = ?, category = ?, platform = ?, version = ?, currency = 'IDR', status = 'published', features = ?, updatedAt = ? WHERE slug = ?",
        [item.name, item.description, item.category, item.platform, item.version, JSON.stringify(item.features), now, item.slug]);
      continue;
    }

    const productId = randomUUID();
    await db.run(
      `INSERT INTO products (id, slug, name, description, category, platform, version, price, currency, status, features, screenshots, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'IDR', 'published', ?, '[]', ?, ?)`,
      [productId, item.slug, item.name, item.description, item.category, item.platform, item.version, item.price, JSON.stringify(item.features), now, now],
    );
    await db.run(
      `INSERT INTO license_types (id, productId, name, slug, durationDays, price, currency, maxActivations, features, environment, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, 'IDR', ?, ?, 'production', ?)`,
      [randomUUID(), productId, item.license.name, slugify(item.license.name), item.license.durationDays, item.price, item.license.maxActivations, JSON.stringify(item.features), now],
    );
  }

  await seedDemoLicense();
}

async function seedDemoLicense() {
  const db = getDb();
  const product = await db.get("SELECT id FROM products WHERE slug = 'donasix3'");
  if (!product) return;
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
  } catch (error) {
    // Typically: LICENSE_DEV_PRIVATE_KEY missing. The desktop app still has its embedded copy.
    console.warn('[seed] demo license not seeded:', error instanceof Error ? error.message : error);
  }
}
